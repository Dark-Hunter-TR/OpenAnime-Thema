<script lang="ts">
	/**
	 * Canlı kar yağışı ayarları: ülke + şehir seçimi, Open-Meteo durumu ve
	 * atıf bağlantıları. Ağ ve zamanlayıcı mantığı `weather.ts` içinde.
	 */
	import { onDestroy } from "svelte";
	import { Button, ComboBox, TextBlock, TextBox } from "fluent-svelte-extra";
	import { openUrl } from "@tauri-apps/plugin-opener";

	import Expander from "$lib/components/ui/Expander.svelte";
	import Icon from "$lib/components/ui/Icon.svelte";
	import StatusBar from "$lib/components/ui/StatusBar.svelte";
	import { COUNTRIES } from "$lib/services/countries";
	import {
		GEONAMES_URL,
		OPEN_METEO_LICENCE_URL,
		OPEN_METEO_URL,
		PLACE_SEARCH_DEBOUNCE_MS,
		PLACE_SEARCH_MIN_CHARS,
		SNOW_REFRESH_MINUTES,
		SNOW_STALE_MINUTES,
		formatPlaceLabel,
		formatPlaceRegion,
		geocodePlaces,
		placeKindLabel,
		toSnowLocation,
		windDirectionLabel,
		type GeocodePlace,
		type SnowLocation,
		type SnowWeatherState
	} from "$lib/services/weather";

	export let location: SnowLocation | null;
	export let weather: SnowWeatherState;
	export let onChange: (location: SnowLocation | null) => void;

	const countryItems = COUNTRIES.map((country) => ({ name: country.name, value: country.code }));
	const numberFormat = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });
	const timeFormat = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit" });

	let countryCode = location?.countryCode ?? "TR";
	let query = "";
	let results: GeocodePlace[] = [];
	let searchError = "";
	let searching = false;
	let searched = false;
	let debounceTimer: ReturnType<typeof setTimeout> | null = null;
	let searchAbort: AbortController | null = null;
	let searchSeq = 0;

	$: trimmedQuery = query.trim();
	$: queryTooShort = trimmedQuery.length > 0 && trimmedQuery.length < PLACE_SEARCH_MIN_CHARS;
	$: scheduleSearch(query, countryCode);
	$: weatherSummary = summarizeWeather(location, weather);

	function summarizeWeather(place: SnowLocation | null, state: SnowWeatherState): string {
		if (!place) return "Konum seçilmedi — ortam karı (34 tanecik)";
		if (state.stale) return `${formatPlaceLabel(place)} · veriler güncel değil`;
		if (state.status === "error") return `${formatPlaceLabel(place)} · bağlantı hatası`;
		if (state.status === "loading" && !state.reading) {
			return `${formatPlaceLabel(place)} · veri alınıyor…`;
		}
		if (state.reading) {
			return `${formatPlaceLabel(place)} · ${formatNumber(state.reading.cmPerHour)} cm/saat`;
		}
		return formatPlaceLabel(place);
	}

	function formatNumber(value: number): string {
		return numberFormat.format(value);
	}

	function formatTime(ms: number): string {
		return timeFormat.format(new Date(ms));
	}

	function openLink(url: string) {
		openUrl(url).catch(() => {});
	}

	function resetSearchState() {
		if (debounceTimer) {
			clearTimeout(debounceTimer);
			debounceTimer = null;
		}
		searchAbort?.abort();
		searchAbort = null;
		searchSeq++;
		results = [];
		searchError = "";
		searched = false;
	}

	function scheduleSearch(rawQuery: string, code: string) {
		resetSearchState();
		const name = rawQuery.trim();
		if (name.length < PLACE_SEARCH_MIN_CHARS) {
			searching = false;
			return;
		}
		const seq = searchSeq;
		searching = true;
		debounceTimer = setTimeout(() => {
			debounceTimer = null;
			void runSearch(name, code, seq);
		}, PLACE_SEARCH_DEBOUNCE_MS);
	}

	async function runSearch(name: string, code: string, seq: number) {
		if (seq !== searchSeq) return;
		const controller = new AbortController();
		searchAbort = controller;
		try {
			const places = await geocodePlaces(name, code, { signal: controller.signal });
			if (seq !== searchSeq) return;
			results = places;
			searched = true;
		} catch (error) {
			if (seq !== searchSeq) return;
			searchError = error instanceof Error ? error.message : String(error);
			results = [];
			searched = false;
		} finally {
			if (seq === searchSeq) {
				searching = false;
				if (searchAbort === controller) searchAbort = null;
			}
		}
	}

	function selectPlace(place: GeocodePlace) {
		resetSearchState();
		query = "";
		searching = false;
		onChange(toSnowLocation(place));
	}

	onDestroy(() => {
		resetSearchState();
	});
</script>

<Expander>
	<Icon slot="icon" name="weatherSnowflake" size={20} />
	<div class="item-header">
		<TextBlock variant="body">Canlı kar yağışı</TextBlock>
		<TextBlock variant="caption" class="text-secondary">
			{weatherSummary}
		</TextBlock>
	</div>

	<svelte:fragment slot="content">
		<div class="items">
			<div class="item">
				<div class="item-text">
					<TextBlock variant="caption" class="text-secondary">
						Kar yağışı yalnızca kış mevsiminde (1 Aralık – 28/29 Şubat, Türkiye
						saati) ve Yılbaşı teması etkinken görünür. Temayı "Görünüm Ayarları →
						Tema" bölümündeki Yılbaşı teması ayarından açabilirsiniz.
					</TextBlock>
				</div>
			</div>

			<div class="item">
				<div class="item-text">
					<TextBlock variant="body">Seçili konum</TextBlock>
					<TextBlock variant="caption" class="text-secondary">
						{#if location}
							{formatPlaceLabel(location)}
						{:else}
							Henüz şehir seçilmedi; varsayılan ortam karı gösteriliyor.
						{/if}
					</TextBlock>
				</div>
				{#if location}
					<div class="expander-control">
						<Button variant="hyperlink" on:click={() => onChange(null)}>Kaldır</Button>
					</div>
				{/if}
			</div>

			<div class="item">
				<div class="item-text">
					<TextBlock variant="body">Ülke</TextBlock>
					<TextBlock variant="caption" class="text-secondary">
						Şehir aramasını seçilen ülkeyle sınırlar.
					</TextBlock>
				</div>
				<div class="expander-control">
					<div class="country-control">
						<ComboBox items={countryItems} bind:value={countryCode} />
					</div>
				</div>
			</div>

			<div class="item item-stack">
				<div class="item-text">
					<TextBlock variant="body">Şehir ara</TextBlock>
					<TextBlock variant="caption" class="text-secondary">
						En az {PLACE_SEARCH_MIN_CHARS} karakter yazın; ülke içindeki eşleşmeler
						listelenir ve hiçbiri otomatik seçilmez.
					</TextBlock>
				</div>
				<TextBox
					bind:value={query}
					placeholder="Şehir adı"
					clearButton={true}
					aria-label="Şehir ara"
				/>

				{#if queryTooShort}
					<TextBlock variant="caption" class="text-secondary">
						Aramak için en az {PLACE_SEARCH_MIN_CHARS} karakter yazın.
					</TextBlock>
				{:else if searching}
					<TextBlock variant="caption" class="text-secondary">Aranıyor…</TextBlock>
				{:else if searchError}
					<StatusBar
						severity="critical"
						title="Konum aranamadı"
						message={searchError}
						closable={false}
					/>
				{:else if searched && results.length === 0}
					<TextBlock variant="caption" class="text-secondary">
						Bu ülkede eşleşen yer bulunamadı.
					</TextBlock>
				{:else if results.length > 0}
					<ul class="results" aria-label="Arama sonuçları">
						{#each results as place (`${place.id}-${place.latitude}-${place.longitude}`)}
							<li>
								<button type="button" class="result" on:click={() => selectPlace(place)}>
									<span class="result-main">
										<span class="result-name">{place.name}</span>
										{#if placeKindLabel(place)}
											<span class="result-kind">{placeKindLabel(place)}</span>
										{/if}
									</span>
									<span class="result-region">{formatPlaceRegion(place)}</span>
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			</div>

			{#if weather.location && weather.stale}
				<div class="item item-stack">
					<StatusBar
						severity="caution"
						title="Hava durumu verileri güncel değil"
						message={`Son başarılı okuma ${SNOW_STALE_MINUTES} dakikadan eski. Kar yoğunluğu sıfıra alındı; bağlantı düzelince otomatik güncellenir.${weather.error ? ` Son hata: ${weather.error}` : ""}`}
						closable={false}
					/>
				</div>
			{:else if weather.location && weather.status === "error" && weather.error}
				<div class="item item-stack">
					<StatusBar
						severity="critical"
						title="Hava durumu alınamadı"
						message={`${weather.error}${weather.reading ? " Son başarılı okuma korunuyor." : ""}`}
						closable={false}
					/>
				</div>
			{:else if weather.location && weather.status === "loading" && !weather.reading}
				<div class="item item-stack">
					<StatusBar
						severity="information"
						title="Hava durumu alınıyor"
						message="Seçilen konum için Open-Meteo'dan güncel kar verisi isteniyor."
						closable={false}
					/>
				</div>
			{/if}

			{#if weather.reading}
				<div class="item">
					<div class="item-text">
						<TextBlock variant="body">Kar yağışı</TextBlock>
						<TextBlock variant="caption" class="text-secondary">
							{formatNumber(weather.reading.cmPerHour)} cm/saat · normalize yoğunluk
							%{Math.round(weather.reading.intensity * 100)}
							{#if weather.reading.isSnow}
								· kar kodu {weather.reading.weatherCode}
							{:else}
								· kar kodu algılanmadı
							{/if}
						</TextBlock>
					</div>
				</div>

				<div class="item">
					<div class="item-text">
						<TextBlock variant="body">Rüzgâr</TextBlock>
						<TextBlock variant="caption" class="text-secondary">
							{Math.round(weather.reading.windSpeedKmh)} km/sa · {windDirectionLabel(
								weather.reading.windDirectionDeg
							)}
						</TextBlock>
					</div>
				</div>

				<div class="item">
					<div class="item-text">
						<TextBlock variant="caption" class="text-secondary">
							Son güncelleme {formatTime(weather.reading.fetchedAtMs)} · her
							{SNOW_REFRESH_MINUTES} dakikada bir yenilenir.
						</TextBlock>
					</div>
				</div>
			{/if}

			<div class="item item-stack">
				<TextBlock variant="caption" class="text-secondary">
					Hava verileri
					<button type="button" class="link-button" on:click={() => openLink(OPEN_METEO_URL)}>
						Open-Meteo.com
					</button>
					tarafından sağlanır
					(<button
						type="button"
						class="link-button"
						on:click={() => openLink(OPEN_METEO_LICENCE_URL)}
					>
						CC BY 4.0
					</button>). Konum verileri
					<button type="button" class="link-button" on:click={() => openLink(GEONAMES_URL)}>
						GeoNames
					</button>
					kaynaklıdır. Kar yoğunluğu, saatlik kar kalınlığından türetilmiş normalize bir
					değerdir (4 cm/saat = %100).
				</TextBlock>
			</div>
		</div>
	</svelte:fragment>
</Expander>

<style>
	.item-header {
		display: flex;
		flex-direction: column;
		padding-top: 0.35rem;
		padding-bottom: 0.35rem;
	}

	.items {
		display: flex;
		flex-direction: column;
	}

	.item {
		display: flex;
		justify-content: space-between;
		align-items: center;
		width: 100%;
		box-sizing: border-box;
		padding: 0.5rem 3rem;
		gap: 5px;
		border-top: 1px solid var(--fds-card-stroke-default);
		background-clip: padding-box;
	}

	.item-stack {
		flex-direction: column;
		align-items: stretch;
		gap: 0.5rem;
	}

	.item-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.expander-control {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: fit-content;
	}

	.country-control {
		inline-size: 220px;
		max-inline-size: 100%;
	}

	.country-control :global(.combo-box),
	.country-control :global(.combo-box-button) {
		inline-size: 100%;
	}

	.results {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		max-block-size: 220px;
		overflow-y: auto;
	}

	.result {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
		width: 100%;
		box-sizing: border-box;
		padding: 6px 10px;
		border: 1px solid transparent;
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-control-fill-default);
		color: var(--fds-text-primary);
		font-family: var(--fds-font-family-text);
		font-size: var(--fds-body-font-size);
		text-align: start;
		cursor: pointer;
	}

	.result:hover {
		background-color: var(--fds-control-fill-secondary);
	}

	.result:focus-visible {
		outline: none;
		box-shadow: var(--fds-focus-stroke);
	}

	.result-main {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.result-name {
		font-weight: 600;
	}

	.result-kind {
		padding: 1px 6px;
		border-radius: 999px;
		background-color: var(--fds-control-fill-secondary);
		color: var(--fds-text-secondary);
		font-size: 11px;
	}

	.result-region {
		color: var(--fds-text-secondary);
		font-size: var(--fds-caption-font-size, 12px);
	}

	.link-button {
		display: inline;
		padding: 0;
		border: none;
		background: none;
		color: var(--fds-accent-text-primary);
		font: inherit;
		cursor: pointer;
		border-radius: 2px;
	}

	.link-button:hover {
		text-decoration: underline;
	}

	.link-button:focus-visible {
		outline: none;
		box-shadow: var(--fds-focus-stroke);
	}

	@media (max-width: 640px) {
		.item {
			padding: 0.5rem 1rem;
		}
	}
</style>
