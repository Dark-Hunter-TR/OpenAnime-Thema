/**
 * `bun test` ile çalışır.
 *
 * Open-Meteo istekleri, yoğunluk formülü, 10 dakikalık yenileme, hata
 * sonrası koruma, 60 dakikalık bayat veri eşiği ve kar tanesi yardımcıları.
 */

import { expect, test } from "bun:test";

import {
	GEONAMES_URL,
	OPEN_METEO_LICENCE_URL,
	OPEN_METEO_URL,
	PLACE_SEARCH_COUNT,
	PLACE_SEARCH_MIN_CHARS,
	SNOW_AMBIENT_FLAKES,
	SNOW_CODE_MIN_INTENSITY,
	SNOW_COVERAGE_EPSILON,
	SNOW_FLAKE_FADE,
	SNOW_FORECAST_URL,
	SNOW_GEOCODING_URL,
	SNOW_MAX_CM_PER_HOUR,
	SNOW_MAX_FLAKES,
	SNOW_PILE_FILL_SECONDS,
	SNOW_PILE_MAX_PX,
	SNOW_PILE_MELT_SECONDS,
	SNOW_REFRESH_MS,
	SNOW_REFRESH_MINUTES,
	SNOW_STALE_AFTER_MS,
	SNOW_STALE_MINUTES,
	SNOW_WEATHER_CODES,
	WEATHER_TIMEOUT_MS,
	WeatherError,
	SnowWeatherPoller,
	advanceSnowCoverage,
	advanceSnowPileHeight,
	advanceSnowPileLevel,
	clampSnowIntensity,
	cmPerHourFromInterval,
	fetchSnowReading,
	formatPlaceLabel,
	formatPlaceRegion,
	geocodePlaces,
	initialSnowWeatherState,
	isSnowWeatherCode,
	isWinterSeason,
	normalizeSnowIntensity,
	parseForecastResponse,
	parseSnowLocation,
	placeKindLabel,
	snowCoverageForIntensity,
	snowFlakeWeight,
	snowLocationKey,
	snowPileHeightPx,
	toSnowLocation,
	windDirectionLabel,
	type FetchLike,
	type GeocodePlace,
	type SnowLocation,
	type SnowWeatherState,
	type TimerHandle
} from "$lib/services/weather";

const ISTANBUL: SnowLocation = {
	id: 745044,
	name: "İstanbul",
	latitude: 41.01384,
	longitude: 28.94966,
	countryCode: "TR",
	country: "Türkiye Cumhuriyeti",
	admin1: "İstanbul"
};

const ANKARA: SnowLocation = {
	id: 323786,
	name: "Ankara",
	latitude: 39.91987,
	longitude: 32.85427,
	countryCode: "TR",
	country: "Türkiye Cumhuriyeti",
	admin1: "Ankara"
};

function forecastBody(
	overrides: {
		snowfall?: number;
		interval?: number;
		weather_code?: number;
		wind_speed_10m?: number;
		wind_direction_10m?: number;
		time?: string;
	} = {}
) {
	return {
		current: {
			time: overrides.time ?? "2026-12-28T21:00",
			interval: overrides.interval ?? 900,
			snowfall: overrides.snowfall ?? 0.25,
			weather_code: overrides.weather_code ?? 73,
			wind_speed_10m: overrides.wind_speed_10m ?? 12.4,
			wind_direction_10m: overrides.wind_direction_10m ?? 225
		},
		current_units: {
			snowfall: "cm",
			weather_code: "wmo code",
			wind_speed_10m: "km/h",
			wind_direction_10m: "°",
			interval: "seconds"
		}
	};
}

function jsonResponse(body: unknown): Response {
	return {
		ok: true,
		status: 200,
		statusText: "OK",
		json: async () => body
	} as Response;
}

function httpError(status: number, statusText: string): Response {
	return {
		ok: false,
		status,
		statusText,
		json: async () => ({})
	} as Response;
}

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (reason: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

async function flush(): Promise<void> {
	await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

function createScheduler(startNow = 0) {
	let now = startNow;
	let nextId = 1;
	const timeouts = new Map<number, { handler: () => void; timeout: number }>();
	const intervals = new Map<number, { handler: () => void; timeout: number }>();
	return {
		timeouts,
		intervals,
		now: () => now,
		advance(ms: number) {
			now += ms;
		},
		setTimeoutImpl(handler: () => void, timeout: number): TimerHandle {
			const id = nextId++;
			timeouts.set(id, { handler, timeout });
			return id as unknown as TimerHandle;
		},
		clearTimeoutImpl(handle: TimerHandle) {
			timeouts.delete(handle as unknown as number);
		},
		setIntervalImpl(handler: () => void, timeout: number): TimerHandle {
			const id = nextId++;
			intervals.set(id, { handler, timeout });
			return id as unknown as TimerHandle;
		},
		clearIntervalImpl(handle: TimerHandle) {
			intervals.delete(handle as unknown as number);
		},
		runTimeout(handle: TimerHandle) {
			const id = handle as unknown as number;
			const entry = timeouts.get(id);
			if (!entry) throw new Error("timeout bulunamadı");
			timeouts.delete(id);
			entry.handler();
		}
	};
}

function createPoller(
	fetchImpl: FetchLike,
	scheduler: ReturnType<typeof createScheduler>,
	emissions: SnowWeatherState[] = []
) {
	const poller = new SnowWeatherPoller((state) => emissions.push(state), {
		fetchImpl,
		now: scheduler.now,
		setTimeoutImpl: scheduler.setTimeoutImpl,
		clearTimeoutImpl: scheduler.clearTimeoutImpl,
		setIntervalImpl: scheduler.setIntervalImpl,
		clearIntervalImpl: scheduler.clearIntervalImpl
	});
	return { poller, emissions };
}

function intervalHandler(scheduler: ReturnType<typeof createScheduler>): () => void {
	const entries = [...scheduler.intervals.values()];
	expect(entries.length).toBe(1);
	return entries[0].handler;
}

test("sabitler tek yerde ve beklenen değerlerde", () => {
	expect(SNOW_MAX_FLAKES).toBe(120);
	expect(SNOW_AMBIENT_FLAKES).toBe(34);
	expect(SNOW_FLAKE_FADE).toBe(8);
	expect(SNOW_MAX_CM_PER_HOUR).toBe(4);
	expect(SNOW_CODE_MIN_INTENSITY).toBe(0.08);
	expect(SNOW_WEATHER_CODES).toEqual([71, 73, 75, 77, 85, 86]);
	expect(SNOW_REFRESH_MS).toBe(10 * 60 * 1000);
	expect(SNOW_REFRESH_MINUTES).toBe(10);
	expect(SNOW_STALE_AFTER_MS).toBe(60 * 60 * 1000);
	expect(SNOW_STALE_MINUTES).toBe(60);
	expect(WEATHER_TIMEOUT_MS).toBe(20_000);
	expect(PLACE_SEARCH_MIN_CHARS).toBe(2);
	expect(PLACE_SEARCH_COUNT).toBe(10);
	expect(SNOW_COVERAGE_EPSILON).toBe(0.01);
	expect(OPEN_METEO_URL).toBe("https://open-meteo.com/");
	expect(OPEN_METEO_LICENCE_URL).toBe("https://creativecommons.org/licenses/by/4.0/");
	expect(GEONAMES_URL).toBe("https://www.geonames.org/");
});

test("kar yoğunluğu formülü interval ile normalize edilir", () => {
	expect(cmPerHourFromInterval(0.25, 900)).toBeCloseTo(1, 10);
	expect(cmPerHourFromInterval(0.5, 1800)).toBeCloseTo(1, 10);
	expect(normalizeSnowIntensity(0.25, 900, 73)).toEqual({ cmPerHour: 1, intensity: 0.5 });
	expect(normalizeSnowIntensity(1, 900, 73)).toEqual({ cmPerHour: 4, intensity: 1 });
	expect(normalizeSnowIntensity(10, 900, 73).intensity).toBe(1);
	expect(normalizeSnowIntensity(0, 900, 3)).toEqual({ cmPerHour: 0, intensity: 0 });
	expect(() => cmPerHourFromInterval(-1, 900)).toThrow(WeatherError);
	expect(() => cmPerHourFromInterval(1, 0)).toThrow(WeatherError);
	expect(() => cmPerHourFromInterval(1, -900)).toThrow(WeatherError);
	expect(() => cmPerHourFromInterval(Number.NaN, 900)).toThrow(WeatherError);
	expect(() => cmPerHourFromInterval(1, Number.POSITIVE_INFINITY)).toThrow(WeatherError);
});

test("kar kodu varken sıfır kar en az 0.08 yoğunluk verir", () => {
	for (const code of [71, 73, 75, 77, 85, 86]) {
		expect(isSnowWeatherCode(code)).toBe(true);
		const result = normalizeSnowIntensity(0, 900, code);
		expect(result.cmPerHour).toBe(0);
		expect(result.intensity).toBe(0.08);
	}
	for (const code of [0, 1, 3, 45, 51, 61, 80, 95]) {
		expect(isSnowWeatherCode(code)).toBe(false);
		expect(normalizeSnowIntensity(0, 900, code).intensity).toBe(0);
	}
	// Kar kodu olmasa da ölçülen kar formülü izler.
	expect(normalizeSnowIntensity(0.25, 900, 3).intensity).toBeCloseTo(0.5, 10);
});

test("rüzgâr yönü Türkçe sektör etiketiyle biçimlenir", () => {
	expect(windDirectionLabel(0)).toBe("Kuzey (0°)");
	expect(windDirectionLabel(45)).toBe("Kuzeydoğu (45°)");
	expect(windDirectionLabel(90)).toBe("Doğu (90°)");
	expect(windDirectionLabel(225)).toBe("Güneybatı (225°)");
	expect(windDirectionLabel(270)).toBe("Batı (270°)");
	expect(windDirectionLabel(350)).toBe("Kuzey (350°)");
	expect(windDirectionLabel(-90)).toBe("Batı (270°)");
	expect(windDirectionLabel(720)).toBe("Kuzey (0°)");
	expect(windDirectionLabel(Number.NaN)).toBe("");
});

test("geocodePlaces kısa sorgu ve geçersiz ülke kodunda istek atmaz", async () => {
	let calls = 0;
	const fetchImpl: FetchLike = async () => {
		calls++;
		return jsonResponse({ results: [] });
	};
	expect(await geocodePlaces("a", "TR", { fetchImpl })).toEqual([]);
	expect(await geocodePlaces("  a ", "TR", { fetchImpl })).toEqual([]);
	expect(await geocodePlaces("İstanbul", "TUR", { fetchImpl })).toEqual([]);
	expect(await geocodePlaces("İstanbul", "", { fetchImpl })).toEqual([]);
	expect(calls).toBe(0);
});

test("geocodePlaces Open-Meteo isteğini doğru kurar ve sonuçları doğrular", async () => {
	const calls: Array<{ url: string; init?: RequestInit }> = [];
	const fetchImpl: FetchLike = async (input, init) => {
		calls.push({ url: String(input), init });
		return jsonResponse({
			results: [
				{
					id: 745044,
					name: "İstanbul",
					latitude: 41.01384,
					longitude: 28.94966,
					country_code: "TR",
					country: "Türkiye Cumhuriyeti",
					admin1: "İstanbul",
					timezone: "Europe/Istanbul",
					feature_code: "PPLA",
					population: 14804116
				},
				{
					id: 10953465,
					name: "İstanbulboğazı",
					latitude: 41.0641,
					longitude: 37.71004,
					country_code: "TR",
					admin1: "Ordu",
					admin2: "Perşembe İlçesi",
					feature_code: "PPL"
				},
				// Eksik/geçersiz kayıtlar filtrelenir.
				{ id: "x", name: "Bozuk", latitude: 1, longitude: 1 },
				{ id: 5, name: "Kutup Dışı", latitude: 95, longitude: 1 },
				{ id: 6, name: "Geçersiz Kod", latitude: 1, longitude: 1, country_code: "TUR" }
			]
		});
	};

	const results = await geocodePlaces("  İstanbul ", "tr", { fetchImpl });
	expect(calls.length).toBe(1);
	const url = new URL(calls[0].url);
	expect(`${url.origin}${url.pathname}`).toBe(SNOW_GEOCODING_URL);
	expect(url.searchParams.get("name")).toBe("İstanbul");
	expect(url.searchParams.get("count")).toBe("10");
	expect(url.searchParams.get("language")).toBe("tr");
	expect(url.searchParams.get("format")).toBe("json");
	expect(url.searchParams.get("countryCode")).toBe("TR");

	expect(results.length).toBe(2);
	expect(results[0]).toEqual({
		id: 745044,
		name: "İstanbul",
		latitude: 41.01384,
		longitude: 28.94966,
		countryCode: "TR",
		country: "Türkiye Cumhuriyeti",
		admin1: "İstanbul",
		timezone: "Europe/Istanbul",
		featureCode: "PPLA",
		population: 14804116
	});
	expect(results[1].admin2).toBe("Perşembe İlçesi");
	expect(results[1].country).toBeUndefined();
});

test("geocodePlaces eksik results boş liste, bozuk yanıt hata verir", async () => {
	const emptyFetch: FetchLike = async () => jsonResponse({ generationtime_ms: 0.1 });
	expect(await geocodePlaces("Prishtina", "XK", { fetchImpl: emptyFetch })).toEqual([]);

	const badFetch: FetchLike = async () => jsonResponse({ results: "yok" });
	await expect(geocodePlaces("Paris", "FR", { fetchImpl: badFetch })).rejects.toThrow(WeatherError);

	const notObjectFetch: FetchLike = async () => jsonResponse([]);
	await expect(geocodePlaces("Paris", "FR", { fetchImpl: notObjectFetch })).rejects.toThrow(
		WeatherError
	);
});

test("HTTP hataları, ağ hataları ve bozuk JSON WeatherError'a dönüşür", async () => {
	await expect(
		geocodePlaces("Paris", "FR", {
			fetchImpl: async () => httpError(429, "Too Many Requests")
		})
	).rejects.toThrow("429 Too Many Requests");

	await expect(
		geocodePlaces("Paris", "FR", {
			fetchImpl: async () => {
				throw new Error("ağ koptu");
			}
		})
	).rejects.toThrow("ağ koptu");

	await expect(
		geocodePlaces("Paris", "FR", {
			fetchImpl: async () =>
				({
					ok: true,
					status: 200,
					statusText: "OK",
					json: async () => {
						throw new SyntaxError("bozuk");
					}
				}) as unknown as Response
		})
	).rejects.toThrow("okunamadı");
});

test("istek zaman aşımına uğrarsa zaman aşımı hatası verir ve zamanlayıcıyı temizler", async () => {
	let timeoutHandler: (() => void) | null = null;
	let cleared = false;
	let signal: AbortSignal | undefined;
	const fetchImpl: FetchLike = (_input, init) => {
		signal = init?.signal ?? undefined;
		return new Promise<Response>((_resolve, reject) => {
			signal?.addEventListener("abort", () => reject(new Error("aborted")));
		});
	};
	const promise = fetchSnowReading(41, 29, {
		fetchImpl,
		timeoutMs: 25,
		setTimeoutImpl: (handler) => {
			timeoutHandler = handler;
			return 1 as unknown as TimerHandle;
		},
		clearTimeoutImpl: () => {
			cleared = true;
		}
	});
	await Promise.resolve();
	expect(timeoutHandler).not.toBeNull();
	timeoutHandler!();
	await expect(promise).rejects.toThrow("zaman aşımı");
	expect(signal?.aborted).toBe(true);
	expect(cleared).toBe(true);
});

test("dışarıdan iptal edilen istek fetch'e hiç gitmez veya iptal hatası verir", async () => {
	let calls = 0;
	const fetchImpl: FetchLike = async () => {
		calls++;
		return jsonResponse(forecastBody());
	};
	const aborted = new AbortController();
	aborted.abort();
	await expect(
		fetchSnowReading(41, 29, { fetchImpl, signal: aborted.signal })
	).rejects.toThrow("İstek iptal edildi.");
	expect(calls).toBe(0);

	const controller = new AbortController();
	let activeSignal: AbortSignal | undefined;
	const hangingFetch: FetchLike = (_input, init) => {
		activeSignal = init?.signal ?? undefined;
		return new Promise<Response>((_resolve, reject) => {
			activeSignal?.addEventListener("abort", () => reject(new Error("aborted")));
		});
	};
	const promise = fetchSnowReading(41, 29, {
		fetchImpl: hangingFetch,
		signal: controller.signal,
		setTimeoutImpl: () => 2 as unknown as TimerHandle,
		clearTimeoutImpl: () => {}
	});
	await Promise.resolve();
	controller.abort();
	await expect(promise).rejects.toThrow("İstek iptal edildi.");
	expect(activeSignal?.aborted).toBe(true);
});

test("parseForecastResponse geçerli yanıtı okuma nesnesine çevirir", () => {
	const reading = parseForecastResponse(forecastBody(), 123456);
	expect(reading).toEqual({
		snowfallCm: 0.25,
		intervalSeconds: 900,
		cmPerHour: 1,
		weatherCode: 73,
		windSpeedKmh: 12.4,
		windDirectionDeg: 225,
		isSnow: true,
		intensity: 0.5,
		fetchedAtMs: 123456,
		time: "2026-12-28T21:00"
	});

	const snowy = parseForecastResponse(
		forecastBody({ snowfall: 0, weather_code: 75, wind_speed_10m: 0, wind_direction_10m: 0 }),
		7
	);
	expect(snowy.cmPerHour).toBe(0);
	expect(snowy.intensity).toBe(0.08);
	expect(snowy.isSnow).toBe(true);
});

test("parseForecastResponse eksik, geçersiz veya yanlış birimli yanıtı reddeder", () => {
	const cases: unknown[] = [
		null,
		[],
		{},
		{ current: {} },
		{ current: {}, current_units: {} },
		{ ...forecastBody(), current_units: { snowfall: "mm", wind_speed_10m: "km/h" } },
		{ ...forecastBody(), current_units: { snowfall: "cm", wind_speed_10m: "m/s" } },
		{ ...forecastBody(), current: { ...forecastBody().current, snowfall: -0.1 } },
		{ ...forecastBody(), current: { ...forecastBody().current, snowfall: null } },
		{ ...forecastBody(), current: { ...forecastBody().current, interval: 0 } },
		{ ...forecastBody(), current: { ...forecastBody().current, interval: null } },
		{ ...forecastBody(), current: { ...forecastBody().current, weather_code: 71.5 } },
		{ ...forecastBody(), current: { ...forecastBody().current, weather_code: "71" } },
		{ ...forecastBody(), current: { ...forecastBody().current, wind_speed_10m: -1 } },
		{ ...forecastBody(), current: { ...forecastBody().current, wind_direction_10m: null } }
	];
	for (const body of cases) {
		expect(() => parseForecastResponse(body, 1)).toThrow(WeatherError);
	}
});

test("fetchSnowReading tahmin URL'ini kurar ve koordinatları doğrular", async () => {
	const calls: Array<{ url: string; init?: RequestInit }> = [];
	const fetchImpl: FetchLike = async (input, init) => {
		calls.push({ url: String(input), init });
		return jsonResponse(forecastBody());
	};
	const reading = await fetchSnowReading(41.01384, 28.94966, {
		fetchImpl,
		now: () => 999
	});
	const url = new URL(calls[0].url);
	expect(`${url.origin}${url.pathname}`).toBe(SNOW_FORECAST_URL);
	expect(url.searchParams.get("latitude")).toBe("41.01384");
	expect(url.searchParams.get("longitude")).toBe("28.94966");
	expect(url.searchParams.get("current")).toBe(
		"snowfall,weather_code,wind_speed_10m,wind_direction_10m"
	);
	expect(reading.fetchedAtMs).toBe(999);
	expect(reading.intensity).toBe(0.5);

	let invalidCalls = 0;
	const countingFetch: FetchLike = async () => {
		invalidCalls++;
		return jsonResponse(forecastBody());
	};
	await expect(fetchSnowReading(91, 0, { fetchImpl: countingFetch })).rejects.toThrow(WeatherError);
	await expect(fetchSnowReading(0, 181, { fetchImpl: countingFetch })).rejects.toThrow(WeatherError);
	await expect(fetchSnowReading(Number.NaN, 0, { fetchImpl: countingFetch })).rejects.toThrow(
		WeatherError
	);
	expect(invalidCalls).toBe(0);
});

test("konum yardımcıları ayrıştırma, anahtar ve etiketleri doğru üretir", () => {
	const parsed = parseSnowLocation({
		id: 745044,
		name: " İstanbul ",
		latitude: 41.01384,
		longitude: 28.94966,
		countryCode: "tr",
		country: "Türkiye Cumhuriyeti",
		admin1: "İstanbul",
		admin2: "",
		timezone: "Europe/Istanbul",
		featureCode: "PPLA"
	});
	expect(parsed).toEqual({
		...ISTANBUL,
		timezone: "Europe/Istanbul",
		featureCode: "PPLA"
	});
	expect("admin2" in (parsed as object)).toBe(false);

	for (const bad of [
		null,
		"x",
		{ name: "A", latitude: 0, longitude: 0, countryCode: "TR" },
		{ id: 0, name: "A", latitude: 0, longitude: 0, countryCode: "TR" },
		{ id: 1.5, name: "A", latitude: 0, longitude: 0, countryCode: "TR" },
		{ id: 2, name: "", latitude: 0, longitude: 0, countryCode: "TR" },
		{ id: 3, name: "A", latitude: 91, longitude: 0, countryCode: "TR" },
		{ id: 4, name: "A", latitude: 0, longitude: -181, countryCode: "TR" },
		{ id: 5, name: "A", latitude: 0, longitude: 0, countryCode: "TUR" },
		{ id: 6, name: "A", latitude: "0", longitude: 0, countryCode: "TR" }
	]) {
		expect(parseSnowLocation(bad)).toBeNull();
	}

	const place: GeocodePlace = {
		...ISTANBUL,
		population: 14804116
	};
	expect(toSnowLocation(place)).toEqual(ISTANBUL);
	expect("population" in toSnowLocation(place)).toBe(false);
	expect(snowLocationKey(ISTANBUL)).not.toBe(snowLocationKey(ANKARA));

	expect(formatPlaceRegion({ admin1: "İstanbul", admin2: "Kadıköy", countryCode: "TR" })).toBe(
		"İstanbul, Kadıköy, Türkiye"
	);
	expect(formatPlaceRegion({ admin1: "İstanbul", country: "Türkiye Cumhuriyeti" })).toBe(
		"İstanbul, Türkiye Cumhuriyeti"
	);
	expect(formatPlaceRegion({ admin1: "Ankara", country: "Ankara" })).toBe("Ankara");
	expect(formatPlaceRegion({})).toBe("");
	expect(formatPlaceLabel(ISTANBUL)).toBe("İstanbul · İstanbul, Türkiye Cumhuriyeti");

	expect(placeKindLabel({ featureCode: "PPL" })).toBe("");
	expect(placeKindLabel({ featureCode: "PPLA" })).toBe("");
	expect(placeKindLabel({ featureCode: "PPLX" })).toBe("Mahalle");
	expect(placeKindLabel({ featureCode: "AIRP" })).toBe("Havalimanı");
	expect(placeKindLabel({ featureCode: "MT" })).toBe("Yerleşim dışı");
	expect(placeKindLabel({})).toBe("");
});

test("Snowfall yardımcıları: kapsama, ağırlık ve kare hızından bağımsız yumuşatma", () => {
	expect(clampSnowIntensity(-1)).toBe(0);
	expect(clampSnowIntensity(2)).toBe(1);
	expect(clampSnowIntensity(Number.NaN)).toBe(0);
	expect(snowCoverageForIntensity(0)).toBe(0);
	expect(snowCoverageForIntensity(0.5)).toBe(60);
	expect(snowCoverageForIntensity(1)).toBe(120);
	expect(snowCoverageForIntensity(5)).toBe(120);

	// 34 kapsamada ilk 34 tanecik tam görünür, kalanlar sıfır.
	for (let i = 0; i < SNOW_MAX_FLAKES; i++) {
		expect(snowFlakeWeight(i, 34)).toBe(i < SNOW_AMBIENT_FLAKES ? 1 : 0);
	}
	// 0 kapsamada hiçbiri görünmez, 120'de hepsi tam görünür.
	for (let i = 0; i < SNOW_MAX_FLAKES; i++) {
		expect(snowFlakeWeight(i, 0)).toBe(0);
		expect(snowFlakeWeight(i, 120)).toBe(1);
	}
	// Kapsama arttıkça ağırlık azalmaz; aynı kapsamada sıra ilerledikçe azalır.
	let previous = 0;
	for (let c = 0; c <= 120; c += 0.5) {
		const weight = snowFlakeWeight(50, c);
		expect(weight).toBeGreaterThanOrEqual(previous);
		previous = weight;
	}
	expect(snowFlakeWeight(42, 60)).toBeLessThanOrEqual(snowFlakeWeight(41, 60));
	expect(snowFlakeWeight(-1, 120)).toBe(0);
	expect(snowFlakeWeight(120, 120)).toBe(0);
	expect(snowFlakeWeight(0.5, 120)).toBe(0);
	expect(snowFlakeWeight(10, Number.NaN)).toBe(0);

	// Tek adım ile iki yarım adım aynı sonucu verir (üstel yaklaşma).
	const oneStep = advanceSnowCoverage(0, 120, 1);
	const half = advanceSnowCoverage(0, 120, 0.5);
	const twoSteps = advanceSnowCoverage(half, 120, 0.5);
	expect(twoSteps).toBeCloseTo(oneStep, 10);

	// Hedefe epsilon içinde kaldığında hedefe oturur.
	const nearTarget = 120 - SNOW_COVERAGE_EPSILON / 2;
	expect(advanceSnowCoverage(nearTarget, 120, 0.016)).toBe(120);
	expect(advanceSnowCoverage(120, 120, 1)).toBe(120);
	expect(advanceSnowCoverage(30, 60, 0)).toBe(30);
	expect(advanceSnowCoverage(30, 60, -1)).toBe(30);
	expect(advanceSnowCoverage(30, 60, Number.NaN)).toBe(30);
	expect(advanceSnowCoverage(200, 300, 0)).toBe(120);
	expect(advanceSnowCoverage(-5, 10, 0)).toBe(0);
});

test("kış mevsimi Türkiye saatiyle 1 Aralık – son Şubat arasıdır", () => {
	expect(isWinterSeason(new Date("2026-11-30T23:59:59+03:00"))).toBe(false);
	expect(isWinterSeason(new Date("2026-12-01T00:00:00+03:00"))).toBe(true);
	expect(isWinterSeason(new Date("2026-12-31T23:59:59+03:00"))).toBe(true);
	expect(isWinterSeason(new Date("2027-01-01T00:00:00+03:00"))).toBe(true);
	expect(isWinterSeason(new Date("2027-02-28T23:59:59+03:00"))).toBe(true);
	expect(isWinterSeason(new Date("2027-03-01T00:00:00+03:00"))).toBe(false);
	expect(isWinterSeason(new Date("2028-02-29T23:59:59+03:00"))).toBe(true);
	expect(isWinterSeason(new Date("2028-03-01T00:00:00+03:00"))).toBe(false);

	// UTC sınırları Türkiye saatiyle (UTC+3) kaydırılır.
	expect(isWinterSeason(new Date("2026-11-30T20:59:59Z"))).toBe(false);
	expect(isWinterSeason(new Date("2026-11-30T21:00:00Z"))).toBe(true);
	expect(isWinterSeason(new Date("2027-02-28T20:59:59Z"))).toBe(true);
	expect(isWinterSeason(new Date("2027-02-28T21:00:00Z"))).toBe(false);

	expect(isWinterSeason(new Date("2027-06-15T12:00:00+03:00"))).toBe(false);
	expect(isWinterSeason(new Date(Number.NaN))).toBe(false);
});

test("kar birikimi: yoğunlukla büyür, erir ve yükseklik kare hızından bağımsızdır", () => {
	expect(advanceSnowPileLevel(0, 0, 1)).toBe(0);
	expect(advanceSnowPileLevel(0, 1, SNOW_PILE_FILL_SECONDS / 2)).toBeCloseTo(0.5, 10);
	expect(advanceSnowPileLevel(0.5, 1, SNOW_PILE_FILL_SECONDS)).toBe(1);
	expect(advanceSnowPileLevel(0.5, 0, SNOW_PILE_MELT_SECONDS)).toBe(0);
	expect(advanceSnowPileLevel(0.5, 0, SNOW_PILE_MELT_SECONDS * 2)).toBe(0);
	expect(advanceSnowPileLevel(2, 0.5, 1)).toBe(1);
	expect(advanceSnowPileLevel(-1, 0.5, 1)).toBeGreaterThan(0);
	expect(advanceSnowPileLevel(0.5, 0.5, 0)).toBe(0.5);
	expect(advanceSnowPileLevel(0.5, 0.5, Number.NaN)).toBe(0.5);
	expect(advanceSnowPileLevel(Number.NaN, 1, 1)).toBeGreaterThan(0);

	const oneStep = advanceSnowPileLevel(0, 0.8, 2);
	const twoSteps = advanceSnowPileLevel(advanceSnowPileLevel(0, 0.8, 1), 0.8, 1);
	expect(twoSteps).toBeCloseTo(oneStep, 10);

	expect(snowPileHeightPx(0, 1)).toBe(0);
	expect(snowPileHeightPx(1, 0)).toBe(0);
	expect(snowPileHeightPx(1, 1)).toBe(SNOW_PILE_MAX_PX);
	expect(snowPileHeightPx(0.5, 0.5)).toBeCloseTo(SNOW_PILE_MAX_PX * 0.25, 10);
	expect(snowPileHeightPx(1, 2)).toBe(SNOW_PILE_MAX_PX);
	expect(snowPileHeightPx(Number.NaN, 1)).toBe(0);

	const heightOne = advanceSnowPileHeight(0, SNOW_PILE_MAX_PX, 1);
	const heightTwo = advanceSnowPileHeight(
		advanceSnowPileHeight(0, SNOW_PILE_MAX_PX, 0.5),
		SNOW_PILE_MAX_PX,
		0.5
	);
	expect(heightTwo).toBeCloseTo(heightOne, 10);
	expect(advanceSnowPileHeight(SNOW_PILE_MAX_PX - 0.01, SNOW_PILE_MAX_PX, 0.016)).toBe(
		SNOW_PILE_MAX_PX
	);
	expect(advanceSnowPileHeight(0, SNOW_PILE_MAX_PX, 0)).toBe(0);
	expect(advanceSnowPileHeight(-5, SNOW_PILE_MAX_PX, 0)).toBe(0);
	expect(advanceSnowPileHeight(Number.NaN, SNOW_PILE_MAX_PX, 0)).toBe(0);
	expect(advanceSnowPileHeight(SNOW_PILE_MAX_PX * 2, SNOW_PILE_MAX_PX, 0)).toBe(
		SNOW_PILE_MAX_PX
	);
});

test("poller: konum seçilince yükler, 10 dakikada bir yeniler", async () => {
	const scheduler = createScheduler(1000);
	const responses: Array<() => Promise<Response> | Response> = [
		() => jsonResponse(forecastBody({ snowfall: 0.25 })),
		() => jsonResponse(forecastBody({ snowfall: 1, weather_code: 75 }))
	];
	const calls: Array<{ url: string; init?: RequestInit }> = [];
	const fetchImpl: FetchLike = async (input, init) => {
		calls.push({ url: String(input), init });
		const next = responses.shift();
		if (!next) throw new Error("beklenmeyen istek");
		return typeof next === "function" ? next() : next;
	};
	const { poller, emissions } = createPoller(fetchImpl, scheduler);

	expect(poller.getState()).toEqual(initialSnowWeatherState(null));
	expect(initialSnowWeatherState(ISTANBUL)).toEqual({
		status: "loading",
		location: ISTANBUL,
		reading: null,
		error: "",
		stale: false,
		intensity: 0,
		lastSuccessAt: null
	});

	poller.setLocation(ISTANBUL);
	expect(poller.getState().status).toBe("loading");
	expect(poller.getState().intensity).toBe(0);
	expect(calls.length).toBe(1);
	const firstUrl = new URL(calls[0].url);
	expect(`${firstUrl.origin}${firstUrl.pathname}`).toBe(SNOW_FORECAST_URL);
	expect(firstUrl.searchParams.get("latitude")).toBe(String(ISTANBUL.latitude));
	expect(firstUrl.searchParams.get("longitude")).toBe(String(ISTANBUL.longitude));
	expect(scheduler.intervals.size).toBe(1);
	expect(intervalHandler(scheduler)).toBeTypeOf("function");
	expect([...scheduler.intervals.values()][0].timeout).toBe(SNOW_REFRESH_MS);

	await flush();
	let state = poller.getState();
	expect(state.status).toBe("ready");
	expect(state.stale).toBe(false);
	expect(state.intensity).toBe(0.5);
	expect(state.reading?.cmPerHour).toBe(1);
	expect(state.reading?.windSpeedKmh).toBe(12.4);
	expect(state.lastSuccessAt).toBe(1000);

	// Aynı konum tekrar verilirse istek/iç durum sıfırlanmaz.
	poller.setLocation({ ...ISTANBUL });
	expect(calls.length).toBe(1);
	expect(poller.getState().status).toBe("ready");

	// 10 dakika sonra aralık yenilemeyi tetikler; eski okuma hazır olana kadar korunur.
	scheduler.advance(SNOW_REFRESH_MS);
	intervalHandler(scheduler)();
	expect(calls.length).toBe(2);
	expect(poller.getState().status).toBe("loading");
	expect(poller.getState().reading?.intensity).toBe(0.5);
	expect(poller.getState().intensity).toBe(0.5);

	await flush();
	state = poller.getState();
	expect(state.status).toBe("ready");
	expect(state.intensity).toBe(1);
	expect(state.reading?.cmPerHour).toBe(4);
	expect(state.lastSuccessAt).toBe(1000 + SNOW_REFRESH_MS);
	expect(emissions.at(-1)).toEqual(state);
});

test("poller: yenileme hatası son okumayı ve yoğunluğu korur, aralık çalışmaya devam eder", async () => {
	const scheduler = createScheduler(0);
	let call = 0;
	const fetchImpl: FetchLike = async () => {
		call++;
		if (call === 1) return jsonResponse(forecastBody({ snowfall: 0.25 }));
		if (call === 2) throw new Error("ağ koptu");
		return jsonResponse(forecastBody({ snowfall: 0.25 }));
	};
	const { poller } = createPoller(fetchImpl, scheduler);

	poller.setLocation(ISTANBUL);
	await flush();
	const initialState = poller.getState();
	expect(initialState.status).toBe("ready");
	expect(initialState.intensity).toBe(0.5);

	scheduler.advance(SNOW_REFRESH_MS);
	intervalHandler(scheduler)();
	await flush();
	let state = poller.getState();
	expect(call).toBe(2);
	expect(state.status).toBe("error");
	expect(state.error).toContain("ağ koptu");
	expect(state.reading).toEqual(initialState.reading);
	expect(state.intensity).toBe(0.5);
	expect(state.stale).toBe(false);
	expect(state.lastSuccessAt).toBe(0);
	// 60 dakikalık bayatlama zamanlayıcısı kurulmuş olmalı; aralık hâlâ tek ve aktif.
	expect(scheduler.intervals.size).toBe(1);
	expect(scheduler.timeouts.size).toBe(1);
	expect([...scheduler.timeouts.values()][0].timeout).toBe(SNOW_STALE_AFTER_MS - SNOW_REFRESH_MS + 1);

	scheduler.advance(SNOW_REFRESH_MS);
	intervalHandler(scheduler)();
	await flush();
	state = poller.getState();
	expect(call).toBe(3);
	expect(state.status).toBe("ready");
	expect(state.intensity).toBe(0.5);
	expect(state.stale).toBe(false);
	expect(state.error).toBe("");
	expect(state.lastSuccessAt).toBe(2 * SNOW_REFRESH_MS);
	expect(scheduler.timeouts.size).toBe(0);
});

test("poller: son başarılı okuma 60 dakikadan eskiyince yoğunluk sıfırlanır ve bayat işaretlenir", async () => {
	const scheduler = createScheduler(0);
	let call = 0;
	const fetchImpl: FetchLike = async () => {
		call++;
		if (call === 1) return jsonResponse(forecastBody({ snowfall: 0.25 }));
		if (call <= 3) throw new Error("hâlâ kopuk");
		return jsonResponse(forecastBody({ snowfall: 0.25 }));
	};
	const { poller, emissions } = createPoller(fetchImpl, scheduler);

	poller.setLocation(ISTANBUL);
	await flush();
	expect(poller.getState().intensity).toBe(0.5);

	// 10. dakikadaki yenileme başarısız: okuma korunur, bayat zamanlayıcısı kurulur.
	scheduler.advance(SNOW_REFRESH_MS);
	intervalHandler(scheduler)();
	await flush();
	expect(poller.getState().status).toBe("error");
	expect(poller.getState().stale).toBe(false);
	expect(poller.getState().intensity).toBe(0.5);

	const staleTimers = [...scheduler.timeouts.entries()];
	expect(staleTimers.length).toBe(1);
	const [timerId, timerEntry] = staleTimers[0];
	expect(timerEntry.timeout).toBe(SNOW_STALE_AFTER_MS - SNOW_REFRESH_MS + 1);

	// Zamanlayıcı tetiklendiğinde geçen süre hâlâ eşiğin altındaysa yeniden kurulur.
	scheduler.advance(SNOW_REFRESH_MS);
	scheduler.runTimeout(timerId as unknown as TimerHandle);
	expect(poller.getState().stale).toBe(false);
	expect(poller.getState().intensity).toBe(0.5);
	expect(scheduler.timeouts.size).toBe(1);

	// Eşik geçtikten sonra tetiklenince yoğunluk 0'a düşer, okuma silinmez.
	const elapsed = 2 * SNOW_REFRESH_MS;
	scheduler.advance(SNOW_STALE_AFTER_MS - elapsed + 1);
	const [nextTimerId] = [...scheduler.timeouts.entries()][0];
	scheduler.runTimeout(nextTimerId as unknown as TimerHandle);
	const staleState = poller.getState();
	expect(staleState.stale).toBe(true);
	expect(staleState.intensity).toBe(0);
	expect(staleState.reading).not.toBeNull();
	expect(staleState.status).toBe("error");
	expect(emissions.at(-1)).toEqual(staleState);

	// Sonraki yenileme de başarısız olsa da yoğunluk 0 ve bayat kalır.
	scheduler.advance(SNOW_REFRESH_MS);
	intervalHandler(scheduler)();
	expect(poller.getState().stale).toBe(true);
	expect(poller.getState().intensity).toBe(0);
	await flush();
	expect(poller.getState().status).toBe("error");
	expect(poller.getState().stale).toBe(true);
	expect(poller.getState().intensity).toBe(0);
	expect(scheduler.timeouts.size).toBe(0);

	// Bağlantı düzelince yenileme bayatlığı ve yoğunluğu geri getirir.
	scheduler.advance(SNOW_REFRESH_MS);
	intervalHandler(scheduler)();
	await flush();
	const recovered = poller.getState();
	expect(call).toBe(4);
	expect(recovered.status).toBe("ready");
	expect(recovered.stale).toBe(false);
	expect(recovered.intensity).toBe(0.5);
	expect(recovered.error).toBe("");
});

test("poller: 60 dakikadan sonra başlayan yenileme beklemeden bayat sayılır", async () => {
	const scheduler = createScheduler(0);
	let call = 0;
	const fetchImpl: FetchLike = async () => {
		call++;
		if (call === 1) return jsonResponse(forecastBody({ snowfall: 0.25 }));
		throw new Error("kopuk");
	};
	const { poller } = createPoller(fetchImpl, scheduler);

	poller.setLocation(ISTANBUL);
	await flush();
	// Aralığı 60 dakikadan uzun süre sonra tetikle.
	scheduler.advance(SNOW_STALE_AFTER_MS + 1);
	intervalHandler(scheduler)();
	expect(poller.getState().status).toBe("loading");
	expect(poller.getState().stale).toBe(true);
	expect(poller.getState().intensity).toBe(0);
	await flush();
	expect(poller.getState().status).toBe("error");
	expect(poller.getState().stale).toBe(true);
	expect(poller.getState().intensity).toBe(0);
});

test("poller: hızlı şehir değişiminde eski istek iptal edilir ve yanıtı yok sayılır", async () => {
	const scheduler = createScheduler(0);
	const first = deferred<Response>();
	const second = deferred<Response>();
	const signals: Array<AbortSignal | undefined> = [];
	const urls: string[] = [];
	const fetchImpl: FetchLike = (input, init) => {
		urls.push(String(input));
		signals.push(init?.signal ?? undefined);
		return urls.length === 1 ? first.promise : second.promise;
	};
	const { poller } = createPoller(fetchImpl, scheduler);

	poller.setLocation(ISTANBUL);
	expect(urls.length).toBe(1);
	expect(urls[0]).toContain(`latitude=${ISTANBUL.latitude}`);
	expect(signals[0]?.aborted).toBe(false);

	// Yeni şehir seçilince eskisi iptal edilir, yoğunluk ilk yanıta kadar 0 kalır.
	poller.setLocation(ANKARA);
	expect(signals[0]?.aborted).toBe(true);
	expect(urls.length).toBe(2);
	expect(urls[1]).toContain(`latitude=${ANKARA.latitude}`);
	expect(scheduler.intervals.size).toBe(1);
	let state = poller.getState();
	expect(state.status).toBe("loading");
	expect(state.location).toEqual(ANKARA);
	expect(state.intensity).toBe(0);

	// Geç gelen eski yanıt yok sayılır.
	first.resolve(jsonResponse(forecastBody({ snowfall: 1 })));
	await flush();
	state = poller.getState();
	expect(state.location).toEqual(ANKARA);
	expect(state.status).toBe("loading");
	expect(state.intensity).toBe(0);
	expect(state.reading).toBeNull();

	second.resolve(jsonResponse(forecastBody({ snowfall: 0.25 })));
	await flush();
	state = poller.getState();
	expect(state.status).toBe("ready");
	expect(state.location).toEqual(ANKARA);
	expect(state.intensity).toBe(0.5);

	// Konum kaldırılınca ortam moduna dönülür ve aralık temizlenir.
	poller.setLocation(null);
	state = poller.getState();
	expect(state).toEqual(initialSnowWeatherState(null));
	expect(scheduler.intervals.size).toBe(0);
});

test("poller: destroy zamanlayıcıları temizler, isteği iptal eder ve olay yaymaz", async () => {
	const scheduler = createScheduler(0);
	let signal: AbortSignal | undefined;
	const fetchImpl: FetchLike = (_input, init) => {
		signal = init?.signal ?? undefined;
		return new Promise<Response>((_resolve, reject) => {
			signal?.addEventListener("abort", () => reject(new Error("aborted")));
		});
	};
	const { poller, emissions } = createPoller(fetchImpl, scheduler);

	poller.setLocation(ISTANBUL);
	expect(scheduler.intervals.size).toBe(1);
	scheduler.advance(SNOW_REFRESH_MS);
	const before = emissions.length;

	poller.destroy();
	expect(signal?.aborted).toBe(true);
	expect(scheduler.intervals.size).toBe(0);
	await flush();
	expect(scheduler.timeouts.size).toBe(0);
	expect(emissions.length).toBe(before);

	// Destroy sonrası çağrılar yok sayılır.
	poller.setLocation(ANKARA);
	poller.refresh();
	await flush();
	expect(emissions.length).toBe(before);
	expect(scheduler.intervals.size).toBe(0);
});

test("poller: varsayılan zamanlayıcılar tarayıcıda yanlış bağlamla çağrılmaz", async () => {
	const realSetTimeout = globalThis.setTimeout;
	const realClearTimeout = globalThis.clearTimeout;
	const realSetInterval = globalThis.setInterval;
	const realClearInterval = globalThis.clearInterval;
	const timerCalls: string[] = [];
	let nextId = 1;

	const fakeSetTimeout = function (this: unknown) {
		if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
		timerCalls.push("setTimeout");
		return ++nextId as unknown as ReturnType<typeof setTimeout>;
	} as unknown as typeof setTimeout;
	const fakeClearTimeout = function (this: unknown) {
		if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
		timerCalls.push("clearTimeout");
	} as unknown as typeof clearTimeout;
	const fakeSetInterval = function (this: unknown) {
		if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
		timerCalls.push("setInterval");
		return ++nextId as unknown as ReturnType<typeof setTimeout>;
	} as unknown as typeof setInterval;
	const fakeClearInterval = function (this: unknown) {
		if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
		timerCalls.push("clearInterval");
	} as unknown as typeof clearInterval;

	globalThis.setTimeout = fakeSetTimeout;
	globalThis.clearTimeout = fakeClearTimeout;
	globalThis.setInterval = fakeSetInterval;
	globalThis.clearInterval = fakeClearInterval;

	try {
		let call = 0;
		const fetchImpl: FetchLike = async () => {
			call++;
			if (call === 1) return jsonResponse(forecastBody());
			throw new Error("offline");
		};
		const poller = new SnowWeatherPoller(() => {}, { fetchImpl });
		poller.setLocation(ISTANBUL);
		await new Promise<void>((resolve) => realSetTimeout(resolve, 0));
		expect(timerCalls).toContain("setInterval");

		poller.refresh();
		await new Promise<void>((resolve) => realSetTimeout(resolve, 0));
		poller.destroy();
		expect(timerCalls).toContain("setTimeout");
		expect(timerCalls).toContain("clearTimeout");
		expect(timerCalls).toContain("clearInterval");
	} finally {
		globalThis.setTimeout = realSetTimeout;
		globalThis.clearTimeout = realClearTimeout;
		globalThis.setInterval = realSetInterval;
		globalThis.clearInterval = realClearInterval;
	}
});
