/**
 * Open-Meteo tabanlı canlı kar verisi.
 *
 * Ağ istekleri, yanıt doğrulama, yoğunluk hesabı, 10 dakikalık yenileme ve
 * bayat veri davranışı burada toplanıyor; bileşenler yalnızca durumu gösteriyor.
 */

import { countryNameForCode } from "$lib/services/countries";

export const SNOW_GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
export const SNOW_FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
export const SNOW_REFRESH_MS = 10 * 60 * 1000;
export const SNOW_STALE_AFTER_MS = 60 * 60 * 1000;
export const SNOW_REFRESH_MINUTES = SNOW_REFRESH_MS / 60_000;
export const SNOW_STALE_MINUTES = SNOW_STALE_AFTER_MS / 60_000;
export const WEATHER_TIMEOUT_MS = 20_000;
export const WINTER_SEASON_CHECK_MS = 60 * 1000;
const TURKIYE_UTC_OFFSET_MS = 3 * 60 * 60 * 1000;
export const SNOW_MAX_CM_PER_HOUR = 4;
export const SNOW_CODE_MIN_INTENSITY = 0.08;
export const SNOW_WEATHER_CODES = [71, 73, 75, 77, 85, 86] as const;
export const SNOW_AMBIENT_FLAKES = 34;
export const SNOW_MAX_FLAKES = 120;
export const SNOW_FLAKE_FADE = 8;
export const SNOW_SMOOTHING_TAU_S = 0.9;
export const SNOW_COVERAGE_EPSILON = 0.01;
export const SNOW_PILE_MAX_PX = 64;
export const SNOW_PILE_FILL_SECONDS = 45;
export const SNOW_PILE_MELT_SECONDS = 24;
export const SNOW_PILE_HEIGHT_TAU_S = 3;
export const SNOW_PILE_EPSILON_PX = 0.05;
export const PLACE_SEARCH_MIN_CHARS = 2;
export const PLACE_SEARCH_DEBOUNCE_MS = 350;
export const PLACE_SEARCH_COUNT = 10;
export const OPEN_METEO_URL = "https://open-meteo.com/";
export const OPEN_METEO_LICENCE_URL = "https://creativecommons.org/licenses/by/4.0/";
export const GEONAMES_URL = "https://www.geonames.org/";

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
export type TimerHandle = ReturnType<typeof setTimeout>;
export type SetTimeoutFn = (handler: () => void, timeout: number) => TimerHandle;
export type ClearTimeoutFn = (handle: TimerHandle) => void;

export class WeatherError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "WeatherError";
	}
}

export interface GeocodePlace {
	id: number;
	name: string;
	latitude: number;
	longitude: number;
	countryCode: string;
	country?: string;
	admin1?: string;
	admin2?: string;
	timezone?: string;
	featureCode?: string;
	population?: number;
}

export interface SnowLocation {
	id: number;
	name: string;
	latitude: number;
	longitude: number;
	countryCode: string;
	country?: string;
	admin1?: string;
	admin2?: string;
	timezone?: string;
	featureCode?: string;
}

export interface SnowReading {
	snowfallCm: number;
	intervalSeconds: number;
	cmPerHour: number;
	weatherCode: number;
	windSpeedKmh: number;
	windDirectionDeg: number;
	isSnow: boolean;
	intensity: number;
	fetchedAtMs: number;
	time?: string;
}

export type SnowWeatherStatus = "idle" | "loading" | "ready" | "error";

export interface SnowWeatherState {
	status: SnowWeatherStatus;
	location: SnowLocation | null;
	reading: SnowReading | null;
	error: string;
	stale: boolean;
	/** `null`: konum seçilmedi (ortam karı); `0..1`: canlı/etkin yoğunluk. */
	intensity: number | null;
	lastSuccessAt: number | null;
}

export interface WeatherRequestOptions {
	signal?: AbortSignal;
	fetchImpl?: FetchLike;
	timeoutMs?: number;
	setTimeoutImpl?: SetTimeoutFn;
	clearTimeoutImpl?: ClearTimeoutFn;
}

export interface SnowWeatherPollerOptions extends WeatherRequestOptions {
	now?: () => number;
	setIntervalImpl?: (handler: () => void, timeout: number) => TimerHandle;
	clearIntervalImpl?: (handle: TimerHandle) => void;
	refreshMs?: number;
}

const defaultFetch: FetchLike = (input, init) => fetch(input, init);
const defaultSetTimeout: SetTimeoutFn = (handler, timeout) => setTimeout(handler, timeout);
const defaultClearTimeout: ClearTimeoutFn = (handle) => clearTimeout(handle);
const defaultSetInterval = (handler: () => void, timeout: number): TimerHandle =>
	setInterval(handler, timeout);
const defaultClearInterval = (handle: TimerHandle): void => clearInterval(handle);
const defaultNow = (): number => Date.now();

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function optionalText(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	const text = value.trim();
	return text || undefined;
}

const TIMEOUT_MESSAGE =
	"Open-Meteo yanıt vermedi (zaman aşımı). İnternet bağlantınızı kontrol edin.";
const ABORT_MESSAGE = "İstek iptal edildi.";

export function isSnowWeatherCode(code: number): boolean {
	return (SNOW_WEATHER_CODES as readonly number[]).includes(code);
}

const WIND_DIRECTIONS = [
	"Kuzey",
	"Kuzeydoğu",
	"Doğu",
	"Güneydoğu",
	"Güney",
	"Güneybatı",
	"Batı",
	"Kuzeybatı"
] as const;

export function windDirectionLabel(degrees: number): string {
	if (!Number.isFinite(degrees)) return "";
	const normalized = ((degrees % 360) + 360) % 360;
	const sector = Math.round(normalized / 45) % WIND_DIRECTIONS.length;
	return `${WIND_DIRECTIONS[sector]} (${Math.round(normalized) % 360}°)`;
}

export function cmPerHourFromInterval(snowfallCm: number, intervalSeconds: number): number {
	if (!Number.isFinite(snowfallCm) || snowfallCm < 0) {
		throw new WeatherError("Kar verisi geçersiz.");
	}
	if (!Number.isFinite(intervalSeconds) || intervalSeconds <= 0) {
		throw new WeatherError("Kar verisi geçersiz.");
	}
	return (snowfallCm * 3600) / intervalSeconds;
}

export function normalizeSnowIntensity(
	snowfallCm: number,
	intervalSeconds: number,
	weatherCode: number
): { cmPerHour: number; intensity: number } {
	const cmPerHour = cmPerHourFromInterval(snowfallCm, intervalSeconds);
	let intensity = Math.min(1, Math.sqrt(Math.max(0, cmPerHour) / SNOW_MAX_CM_PER_HOUR));
	if (snowfallCm === 0 && isSnowWeatherCode(weatherCode)) {
		intensity = Math.max(intensity, SNOW_CODE_MIN_INTENSITY);
	}
	return { cmPerHour, intensity };
}

async function requestJson(url: URL, options: WeatherRequestOptions = {}): Promise<unknown> {
	const fetchImpl = options.fetchImpl ?? defaultFetch;
	const timeoutMs = options.timeoutMs ?? WEATHER_TIMEOUT_MS;
	const setTimeoutImpl = options.setTimeoutImpl ?? defaultSetTimeout;
	const clearTimeoutImpl = options.clearTimeoutImpl ?? defaultClearTimeout;
	const externalSignal = options.signal;

	if (externalSignal?.aborted) {
		throw new WeatherError(ABORT_MESSAGE);
	}

	const controller = new AbortController();
	let timedOut = false;
	const onAbort = () => controller.abort();
	externalSignal?.addEventListener("abort", onAbort, { once: true });
	const timer = setTimeoutImpl(() => {
		timedOut = true;
		controller.abort();
	}, timeoutMs);

	try {
		let response: Response;
		try {
			response = await fetchImpl(url.toString(), {
				signal: controller.signal,
				headers: { Accept: "application/json" }
			});
		} catch (error) {
			if (timedOut) throw new WeatherError(TIMEOUT_MESSAGE);
			if (externalSignal?.aborted) throw new WeatherError(ABORT_MESSAGE);
			throw new WeatherError(
				`Open-Meteo'ya bağlanılamadı: ${error instanceof Error ? error.message : String(error)}`
			);
		}

		if (!response.ok) {
			throw new WeatherError(
				`Open-Meteo beklenmedik bir yanıt verdi: ${response.status} ${response.statusText}`.trim()
			);
		}

		try {
			return await response.json();
		} catch {
			if (timedOut) throw new WeatherError(TIMEOUT_MESSAGE);
			if (externalSignal?.aborted) throw new WeatherError(ABORT_MESSAGE);
			throw new WeatherError("Open-Meteo yanıtı okunamadı.");
		}
	} finally {
		clearTimeoutImpl(timer);
		externalSignal?.removeEventListener("abort", onAbort);
	}
}

function parseGeocodePlace(raw: unknown, fallbackCountryCode: string): GeocodePlace | null {
	if (!isRecord(raw)) return null;
	const id = finiteNumber(raw.id);
	const name = optionalText(raw.name);
	const latitude = finiteNumber(raw.latitude);
	const longitude = finiteNumber(raw.longitude);
	const countryCode = (optionalText(raw.country_code) ?? fallbackCountryCode).toUpperCase();
	if (
		id === null ||
		!Number.isInteger(id) ||
		id <= 0 ||
		!name ||
		latitude === null ||
		longitude === null ||
		Math.abs(latitude) > 90 ||
		Math.abs(longitude) > 180 ||
		!/^[A-Z]{2}$/.test(countryCode)
	) {
		return null;
	}
	const place: GeocodePlace = { id, name, latitude, longitude, countryCode };
	const country = optionalText(raw.country);
	const admin1 = optionalText(raw.admin1);
	const admin2 = optionalText(raw.admin2);
	const timezone = optionalText(raw.timezone);
	const featureCode = optionalText(raw.feature_code);
	const population = finiteNumber(raw.population);
	if (country) place.country = country;
	if (admin1) place.admin1 = admin1;
	if (admin2) place.admin2 = admin2;
	if (timezone) place.timezone = timezone;
	if (featureCode) place.featureCode = featureCode;
	if (population !== null && population >= 0) place.population = population;
	return place;
}

export async function geocodePlaces(
	name: string,
	countryCode: string,
	options: WeatherRequestOptions = {}
): Promise<GeocodePlace[]> {
	const query = name.trim();
	const code = countryCode.trim().toUpperCase();
	if (query.length < PLACE_SEARCH_MIN_CHARS || !/^[A-Z]{2}$/.test(code)) return [];

	const url = new URL(SNOW_GEOCODING_URL);
	url.searchParams.set("name", query);
	url.searchParams.set("count", String(PLACE_SEARCH_COUNT));
	url.searchParams.set("language", "tr");
	url.searchParams.set("format", "json");
	url.searchParams.set("countryCode", code);

	const body = await requestJson(url, options);
	if (!isRecord(body)) {
		throw new WeatherError("Open-Meteo konum yanıtı beklenen biçimde değil.");
	}
	if (body.results === undefined || body.results === null) return [];
	if (!Array.isArray(body.results)) {
		throw new WeatherError("Open-Meteo konum yanıtı beklenen biçimde değil.");
	}
	return body.results
		.map((entry) => parseGeocodePlace(entry, code))
		.filter((place): place is GeocodePlace => place !== null);
}

export function parseForecastResponse(body: unknown, fetchedAtMs: number): SnowReading {
	if (!isRecord(body)) {
		throw new WeatherError("Open-Meteo yanıtı beklenen biçimde değil.");
	}
	const current = body.current;
	const units = body.current_units;
	if (!isRecord(current) || !isRecord(units)) {
		throw new WeatherError("Open-Meteo yanıtı beklenen biçimde değil.");
	}
	if (units.snowfall !== "cm" || units.wind_speed_10m !== "km/h") {
		throw new WeatherError("Open-Meteo beklenmeyen birimler döndürdü.");
	}

	const snowfallCm = finiteNumber(current.snowfall);
	const intervalSeconds = finiteNumber(current.interval);
	const weatherCode = finiteNumber(current.weather_code);
	const windSpeedKmh = finiteNumber(current.wind_speed_10m);
	const windDirection = finiteNumber(current.wind_direction_10m);

	if (
		snowfallCm === null ||
		snowfallCm < 0 ||
		intervalSeconds === null ||
		intervalSeconds <= 0 ||
		weatherCode === null ||
		!Number.isInteger(weatherCode) ||
		windSpeedKmh === null ||
		windSpeedKmh < 0 ||
		windDirection === null
	) {
		throw new WeatherError("Open-Meteo yanıtı beklenen biçimde değil.");
	}

	const { cmPerHour, intensity } = normalizeSnowIntensity(
		snowfallCm,
		intervalSeconds,
		weatherCode
	);
	const reading: SnowReading = {
		snowfallCm,
		intervalSeconds,
		cmPerHour,
		weatherCode,
		windSpeedKmh,
		windDirectionDeg: windDirection,
		isSnow: isSnowWeatherCode(weatherCode),
		intensity,
		fetchedAtMs
	};
	const time = optionalText(current.time);
	if (time) reading.time = time;
	return reading;
}

export interface SnowReadingRequestOptions extends WeatherRequestOptions {
	now?: () => number;
}

export async function fetchSnowReading(
	latitude: number,
	longitude: number,
	options: SnowReadingRequestOptions = {}
): Promise<SnowReading> {
	if (
		!Number.isFinite(latitude) ||
		Math.abs(latitude) > 90 ||
		!Number.isFinite(longitude) ||
		Math.abs(longitude) > 180
	) {
		throw new WeatherError("Konum koordinatları geçersiz.");
	}
	const url = new URL(SNOW_FORECAST_URL);
	url.searchParams.set("latitude", String(latitude));
	url.searchParams.set("longitude", String(longitude));
	url.searchParams.set("current", "snowfall,weather_code,wind_speed_10m,wind_direction_10m");
	const body = await requestJson(url, options);
	return parseForecastResponse(body, (options.now ?? Date.now)());
}

export function snowLocationKey(location: SnowLocation): string {
	return `${location.id}|${location.latitude}|${location.longitude}|${location.countryCode}`;
}

export function toSnowLocation(place: GeocodePlace): SnowLocation {
	const location: SnowLocation = {
		id: place.id,
		name: place.name,
		latitude: place.latitude,
		longitude: place.longitude,
		countryCode: place.countryCode
	};
	if (place.country) location.country = place.country;
	if (place.admin1) location.admin1 = place.admin1;
	if (place.admin2) location.admin2 = place.admin2;
	if (place.timezone) location.timezone = place.timezone;
	if (place.featureCode) location.featureCode = place.featureCode;
	return location;
}

export function parseSnowLocation(value: unknown): SnowLocation | null {
	if (!isRecord(value)) return null;
	const id = finiteNumber(value.id);
	const name = optionalText(value.name);
	const latitude = finiteNumber(value.latitude);
	const longitude = finiteNumber(value.longitude);
	const countryCode = optionalText(value.countryCode)?.toUpperCase() ?? "";
	if (
		id === null ||
		!Number.isInteger(id) ||
		id <= 0 ||
		!name ||
		latitude === null ||
		longitude === null ||
		Math.abs(latitude) > 90 ||
		Math.abs(longitude) > 180 ||
		!/^[A-Z]{2}$/.test(countryCode)
	) {
		return null;
	}
	const location: SnowLocation = { id, name, latitude, longitude, countryCode };
	const country = optionalText(value.country);
	const admin1 = optionalText(value.admin1);
	const admin2 = optionalText(value.admin2);
	const timezone = optionalText(value.timezone);
	const featureCode = optionalText(value.featureCode);
	if (country) location.country = country;
	if (admin1) location.admin1 = admin1;
	if (admin2) location.admin2 = admin2;
	if (timezone) location.timezone = timezone;
	if (featureCode) location.featureCode = featureCode;
	return location;
}

export function formatPlaceRegion(place: {
	admin1?: string;
	admin2?: string;
	country?: string;
	countryCode?: string;
}): string {
	const country =
		place.country?.trim() ||
		(place.countryCode ? countryNameForCode(place.countryCode) : "");
	const parts: string[] = [];
	for (const part of [place.admin1, place.admin2, country]) {
		const text = part?.trim();
		if (text && !parts.includes(text)) parts.push(text);
	}
	return parts.join(", ");
}

export function formatPlaceLabel(place: SnowLocation | GeocodePlace): string {
	const region = formatPlaceRegion(place);
	return region ? `${place.name} · ${region}` : place.name;
}

export function placeKindLabel(place: { featureCode?: string }): string {
	const code = place.featureCode;
	if (!code || (code.startsWith("PPL") && code !== "PPLX")) return "";
	if (code === "PPLX") return "Mahalle";
	if (code === "AIRP") return "Havalimanı";
	return "Yerleşim dışı";
}

export function initialSnowWeatherState(location: SnowLocation | null): SnowWeatherState {
	return {
		status: location ? "loading" : "idle",
		location,
		reading: null,
		error: "",
		stale: false,
		intensity: location ? 0 : null,
		lastSuccessAt: null
	};
}

export class SnowWeatherPoller {
	private readonly onChange: (state: SnowWeatherState) => void;
	private readonly fetchImpl: FetchLike;
	private readonly now: () => number;
	private readonly setTimeoutImpl: SetTimeoutFn;
	private readonly clearTimeoutImpl: ClearTimeoutFn;
	private readonly setIntervalImpl: (handler: () => void, timeout: number) => TimerHandle;
	private readonly clearIntervalImpl: (handle: TimerHandle) => void;
	private readonly refreshMs: number;
	private readonly timeoutMs: number;

	private state: SnowWeatherState;
	private location: SnowLocation | null = null;
	private locationKey = "";
	private seq = 0;
	private refreshTimer: TimerHandle | null = null;
	private staleTimer: TimerHandle | null = null;
	private abort: AbortController | null = null;
	private destroyed = false;

	constructor(onChange: (state: SnowWeatherState) => void, options: SnowWeatherPollerOptions = {}) {
		this.onChange = onChange;
		this.fetchImpl = options.fetchImpl ?? defaultFetch;
		this.now = options.now ?? defaultNow;
		this.setTimeoutImpl = options.setTimeoutImpl ?? defaultSetTimeout;
		this.clearTimeoutImpl = options.clearTimeoutImpl ?? defaultClearTimeout;
		this.setIntervalImpl = options.setIntervalImpl ?? defaultSetInterval;
		this.clearIntervalImpl = options.clearIntervalImpl ?? defaultClearInterval;
		this.refreshMs = options.refreshMs ?? SNOW_REFRESH_MS;
		this.timeoutMs = options.timeoutMs ?? WEATHER_TIMEOUT_MS;
		this.state = initialSnowWeatherState(null);
	}

	getState(): SnowWeatherState {
		return this.state;
	}

	setLocation(location: SnowLocation | null): void {
		if (this.destroyed) return;
		const nextKey = location ? snowLocationKey(location) : "";
		if (nextKey === this.locationKey) return;

		this.locationKey = nextKey;
		this.location = location;
		this.cancelScheduledWork();
		this.state = initialSnowWeatherState(location);
		this.emit();

		if (!location) return;

		this.startRequest(false);
		this.refreshTimer = this.setIntervalImpl(() => {
			if (!this.destroyed && this.location) this.startRequest(true);
		}, this.refreshMs);
	}

	refresh(): void {
		if (this.destroyed || !this.location) return;
		this.startRequest(true);
	}

	destroy(): void {
		if (this.destroyed) return;
		this.destroyed = true;
		this.seq++;
		this.clearRefreshTimer();
		this.clearStaleTimer();
		this.abort?.abort();
		this.abort = null;
	}

	private cancelScheduledWork(): void {
		this.seq++;
		this.clearRefreshTimer();
		this.clearStaleTimer();
		this.abort?.abort();
		this.abort = null;
	}

	private clearRefreshTimer(): void {
		if (this.refreshTimer !== null) {
			this.clearIntervalImpl(this.refreshTimer);
			this.refreshTimer = null;
		}
	}

	private clearStaleTimer(): void {
		if (this.staleTimer !== null) {
			this.clearTimeoutImpl(this.staleTimer);
			this.staleTimer = null;
		}
	}

	private emit(): void {
		if (!this.destroyed) this.onChange(this.state);
	}

	private startRequest(isRefresh: boolean): void {
		const location = this.location;
		if (!location) return;

		const seq = ++this.seq;
		this.abort?.abort();
		const controller = new AbortController();
		this.abort = controller;

		if (isRefresh) {
			const reading = this.state.reading;
			const lastSuccessAt = this.state.lastSuccessAt;
			const stale =
				this.state.stale ||
				(reading !== null &&
					lastSuccessAt !== null &&
					this.now() - lastSuccessAt > SNOW_STALE_AFTER_MS);
			this.state = {
				...this.state,
				status: "loading",
				error: "",
				stale,
				intensity: reading && !stale ? reading.intensity : 0
			};
			this.emit();
		}

		void this.load(location, seq, controller);
	}

	private async load(
		location: SnowLocation,
		seq: number,
		controller: AbortController
	): Promise<void> {
		try {
			const reading = await fetchSnowReading(location.latitude, location.longitude, {
				signal: controller.signal,
				fetchImpl: this.fetchImpl,
				timeoutMs: this.timeoutMs,
				setTimeoutImpl: this.setTimeoutImpl,
				clearTimeoutImpl: this.clearTimeoutImpl,
				now: this.now
			});
			if (seq !== this.seq || this.destroyed) return;
			this.clearStaleTimer();
			this.state = {
				status: "ready",
				location,
				reading,
				error: "",
				stale: false,
				intensity: reading.intensity,
				lastSuccessAt: reading.fetchedAtMs
			};
			this.emit();
		} catch (error) {
			if (seq !== this.seq || this.destroyed) return;
			const reading = this.state.reading;
			const lastSuccessAt = this.state.lastSuccessAt;
			const stale =
				reading !== null &&
				lastSuccessAt !== null &&
				this.now() - lastSuccessAt > SNOW_STALE_AFTER_MS;
			this.state = {
				status: "error",
				location,
				reading,
				error: error instanceof Error ? error.message : String(error),
				stale,
				intensity: reading && !stale ? reading.intensity : 0,
				lastSuccessAt
			};
			this.emit();
			if (reading && !stale) this.scheduleStaleTimer();
		} finally {
			if (this.abort === controller) this.abort = null;
		}
	}

	private scheduleStaleTimer(): void {
		this.clearStaleTimer();
		const { reading, lastSuccessAt } = this.state;
		if (!reading || lastSuccessAt === null) return;
		const elapsed = this.now() - lastSuccessAt;
		const delay = Math.max(0, SNOW_STALE_AFTER_MS - elapsed) + 1;
		this.staleTimer = this.setTimeoutImpl(() => {
			this.staleTimer = null;
			if (this.destroyed) return;
			const current = this.state;
			if (!current.reading || current.lastSuccessAt === null) return;
			if (current.status === "ready") return;
			if (this.now() - current.lastSuccessAt > SNOW_STALE_AFTER_MS) {
				if (!current.stale || current.intensity !== 0) {
					this.state = { ...current, stale: true, intensity: 0 };
					this.emit();
				}
			} else {
				this.scheduleStaleTimer();
			}
		}, delay);
	}
}

/**
 * Türkiye saatiyle meteorolojik kış mevsimi: 1 Aralık – son Şubat.
 */
export function isWinterSeason(date: Date = new Date()): boolean {
	const time = date.getTime();
	if (!Number.isFinite(time)) return false;
	const month = new Date(time + TURKIYE_UTC_OFFSET_MS).getUTCMonth();
	return month === 11 || month === 0 || month === 1;
}

export function clampSnowIntensity(intensity: number): number {
	if (!Number.isFinite(intensity)) return 0;
	return Math.min(1, Math.max(0, intensity));
}

export function snowCoverageForIntensity(intensity: number): number {
	return clampSnowIntensity(intensity) * SNOW_MAX_FLAKES;
}

/**
 * `coverage` kar tanesi cinsindendir (0..120). İlk 34 tanesi 34 seviyesinde
 * tam görünür; kalanlar 34'ten sonra kademeli açılır.
 */
export function snowFlakeWeight(index: number, coverage: number): number {
	if (!Number.isInteger(index) || index < 0 || index >= SNOW_MAX_FLAKES) return 0;
	const c = Number.isFinite(coverage)
		? Math.min(SNOW_MAX_FLAKES, Math.max(0, coverage))
		: 0;
	const ambient = index < SNOW_AMBIENT_FLAKES;
	const end = ambient ? index + 1 : SNOW_AMBIENT_FLAKES + (index - SNOW_AMBIENT_FLAKES) + 1;
	const start = ambient
		? Math.max(0, end - SNOW_FLAKE_FADE)
		: Math.max(SNOW_AMBIENT_FLAKES, end - SNOW_FLAKE_FADE);
	if (c >= end) return 1;
	if (c <= start) return 0;
	const t = (c - start) / (end - start);
	return t * t * (3 - 2 * t);
}

/** Kare hızından bağımsız üstel yaklaşma: dt saniye, tau sabit. */
export function advanceSnowCoverage(current: number, target: number, dtSeconds: number): number {
	const boundedCurrent = Number.isFinite(current)
		? Math.min(SNOW_MAX_FLAKES, Math.max(0, current))
		: 0;
	const boundedTarget = Number.isFinite(target)
		? Math.min(SNOW_MAX_FLAKES, Math.max(0, target))
		: 0;
	if (!(dtSeconds > 0) || !Number.isFinite(dtSeconds)) return boundedCurrent;
	const next =
		boundedTarget +
		(boundedCurrent - boundedTarget) * Math.exp(-dtSeconds / SNOW_SMOOTHING_TAU_S);
	return Math.abs(boundedTarget - next) <= SNOW_COVERAGE_EPSILON ? boundedTarget : next;
}

/** Alttaki kar yığınının 0..1 arası birikim düzeyi; yoğunlukla büyür, kar durunca erir. */
export function advanceSnowPileLevel(
	current: number,
	intensity: number,
	dtSeconds: number
): number {
	const level = Number.isFinite(current) ? Math.min(1, Math.max(0, current)) : 0;
	const boundedIntensity = clampSnowIntensity(intensity);
	if (!(dtSeconds > 0) || !Number.isFinite(dtSeconds)) return level;
	if (boundedIntensity <= 0) {
		return Math.max(0, level - dtSeconds / SNOW_PILE_MELT_SECONDS);
	}
	return Math.min(1, level + (dtSeconds * boundedIntensity) / SNOW_PILE_FILL_SECONDS);
}

export function snowPileHeightPx(intensity: number, level: number): number {
	const boundedLevel = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
	return SNOW_PILE_MAX_PX * clampSnowIntensity(intensity) * boundedLevel;
}

export function advanceSnowPileHeight(
	currentPx: number,
	targetPx: number,
	dtSeconds: number
): number {
	const current = Number.isFinite(currentPx)
		? Math.min(SNOW_PILE_MAX_PX, Math.max(0, currentPx))
		: 0;
	const target = Number.isFinite(targetPx)
		? Math.min(SNOW_PILE_MAX_PX, Math.max(0, targetPx))
		: 0;
	if (!(dtSeconds > 0) || !Number.isFinite(dtSeconds)) return current;
	const next =
		target + (current - target) * Math.exp(-dtSeconds / SNOW_PILE_HEIGHT_TAU_S);
	return Math.abs(target - next) <= SNOW_PILE_EPSILON_PX ? target : next;
}
