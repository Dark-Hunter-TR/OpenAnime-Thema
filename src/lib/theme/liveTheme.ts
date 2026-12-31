/**
 * Canlı site teması: openani.me önizlemesinin O ANKİ token değerleri.
 *
 * Neden katalog yetmiyor?
 *
 * `catalog.generated.ts` fluent-svelte-extra'nın derleme anındaki
 * varsayılanlarını taşır. Site ise mevsimsel/temasal kurallarla bunları
 * çalışma anında eziyor: örneğin yılbaşında `:root[data-new-year]` altında
 * accent rampası beyaz/griye dönüyor, `--fds-system-attention` accent'e
 * bağlanıyor. Editör katalogdaki maviyle tohumlandığında panel ile önizleme
 * birbirinden ayrışıyordu.
 *
 * Çözüm: preview webview'i kendi stilimizi geçici olarak kapatıp sitenin
 * gerçek `getComputedStyle` değerlerini okur (`preview_init.js` ->
 * `__OA_THEME_SNAPSHOT__`). Buradaki tipler/fonksiyonlar o anlık görüntüyü
 * normalize eder ve accent tabanını dokümana bağlar.
 */

import { invoke } from "@tauri-apps/api/core";

import { CARD_TOKENS, TEXT_TOKENS } from "$lib/theme/advanced";
import { FDS_TOKENS } from "$lib/theme/catalog.generated";
import {
	BUTTON_TOKENS,
	HOVER_TOKENS,
	LINK_TOKENS,
	SIDEBAR_SELECTED_TOKEN,
	SURFACE_TOKENS,
	SYSTEM_TOKENS
} from "$lib/theme/customization";
import { DEFAULT_ACCENT, type ThemeDoc } from "$lib/theme/theme";

/** Accent rampasının açıktan koyuya yedi basamağı (tokensız adlar). */
export const ACCENT_RAMP_NAMES = [
	"accent-light-3",
	"accent-light-2",
	"accent-light-1",
	"accent-base",
	"accent-dark-1",
	"accent-dark-2",
	"accent-dark-3"
] as const;

export const ACCENT_RAMP_TOKENS = ACCENT_RAMP_NAMES.map((name) => `--fds-${name}`);

/** Preview'den tek turda okunacak token adları. */
export const LIVE_TOKEN_NAMES: string[] = Array.from(
	new Set([
		...FDS_TOKENS.map((token) => token.name),
		...ACCENT_RAMP_TOKENS,
		...HOVER_TOKENS.map((spec) => spec.token),
		...BUTTON_TOKENS.map((spec) => spec.token),
		...LINK_TOKENS.map((spec) => spec.token),
		...SURFACE_TOKENS.map((spec) => spec.token),
		...SYSTEM_TOKENS.map((spec) => spec.token),
		...TEXT_TOKENS.map((spec) => spec.token),
		...CARD_TOKENS.map((spec) => spec.token),
		SIDEBAR_SELECTED_TOKEN.token
	])
);

export type LiveTokenMap = Record<string, string>;

/** Rust komutunun preview'den toplayıp döndürdüğü ham anlık görüntü. */
export interface RawLiveThemeSnapshot {
	ready: boolean;
	url: string;
	mode: string;
	newYear: boolean;
	ramp: string[];
	tokens: LiveTokenMap;
}

/** Normalize edilmiş, editörün kullanacağı canlı site teması. */
export interface LiveThemeData extends RawLiveThemeSnapshot {
	/** `--fds-accent-base` üçlüsü (H, S, L). Okunamadıysa `null`. */
	accent: [number, number, number] | null;
	fetchedAt: number;
}

/** Preview'deki sitenin güncel token anlık görüntüsünü ister. */
export const fetchLiveThemeSnapshot = (tokens: string[] = LIVE_TOKEN_NAMES) =>
	invoke<RawLiveThemeSnapshot>("live_theme_snapshot", { tokens });

function clampPercent(value: number): number {
	return Math.max(0, Math.min(100, value));
}

function formatNumber(value: number): string {
	const rounded = Math.round(value * 100) / 100;
	return String(Object.is(rounded, -0) ? 0 : rounded);
}

/**
 * `"205, 100%, 49%"` biçimindeki accent üçlüsünü sayıya çevirir.
 *
 * Sitenin kendi CSS'i accent basamaklarını çıplak HSL üçlüsü olarak tutuyor;
 * `fromCssColor` bunu tek başına çözemez çünkü ortada `hsl(...)` yok.
 */
export function parseAccentTriplet(raw: string | null | undefined): [number, number, number] | null {
	if (!raw) return null;
	const match = raw
		.trim()
		.match(
			/^(-?(?:\d+\.?\d*|\.\d+))(?:deg)?\s*,\s*(-?(?:\d+\.?\d*|\.\d+))%\s*,\s*(-?(?:\d+\.?\d*|\.\d+))%$/i
		);
	if (!match) return null;
	const h = Number(match[1]);
	const s = Number(match[2]);
	const l = Number(match[3]);
	if (![h, s, l].every(Number.isFinite)) return null;
	return [((h % 360) + 360) % 360, clampPercent(s), clampPercent(l)];
}

/** Accent üçlüsünü CSS'in beklediği `"H, S%, L%"` metnine çevirir. */
export function formatAccentTriplet(hsl: [number, number, number]): string {
	return `${formatNumber(hsl[0])}, ${formatNumber(hsl[1])}%, ${formatNumber(hsl[2])}%`;
}

/**
 * Yedi basamağı normalize eder.
 *
 * Bir basamak bile okunamadıysa boş dizi döner: yarım rampa ile tohumlamak
 * `resolveTokenDefault` içinde accent'e bağlı renkleri yanlış basamağa
 * düşürürdü. Boş rampa çağıranı katalog yedeğine yönlendirir.
 */
export function normalizeAccentRamp(values: readonly string[] | undefined): string[] {
	if (!Array.isArray(values) || values.length < ACCENT_RAMP_NAMES.length) return [];
	const out: string[] = [];
	for (let i = 0; i < ACCENT_RAMP_NAMES.length; i++) {
		const parsed = parseAccentTriplet(values[i]);
		if (!parsed) return [];
		out.push(formatAccentTriplet(parsed));
	}
	return out;
}

/**
 * Token haritasındaki `var(--x)` bağlarını çözer.
 *
 * Chromium özel değişkenlerin hesaplanmış değerini genelde zaten çözer, ama
 * tarayıcı sürümüne/ifade biçimine göre çözülmemiş `var()` kalabiliyor.
 * Preview tarafındaki çözücünün ikinci güvencesi burada da duruyor.
 */
export function resolveLiveTokenVars(tokens: LiveTokenMap): LiveTokenMap {
	const map: LiveTokenMap = {};
	for (const [name, value] of Object.entries(tokens)) {
		if (typeof value === "string" && value.trim()) map[name] = value.trim();
	}

	const pattern = /var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^()]*))?\)/g;
	for (let pass = 0; pass < 8; pass++) {
		let changed = false;
		for (const [name, value] of Object.entries(map)) {
			if (!value.includes("var(")) continue;
			const next = value.replace(pattern, (whole, variable: string, fallback?: string) => {
				const replacement = map[variable] ?? fallback;
				return replacement === undefined ? whole : replacement.trim();
			});
			if (next !== value) {
				map[name] = next;
				changed = true;
			}
		}
		if (!changed) break;
	}
	return map;
}

/**
 * Ham anlık görüntüyü editörün kullanacağı biçime getirir.
 *
 * Rampayı hem Rust'ın döndürdüğü `ramp` dizisinden hem de token haritasından
 * okuyabiliyoruz: ilki asıl kaynak, ikincisi köprü eski sürümle konuşursa
 * (ya da dizi boş gelirse) güvenlik ağı.
 */
export function normalizeLiveThemeSnapshot(
	raw: RawLiveThemeSnapshot,
	now: number = Date.now()
): LiveThemeData {
	const tokens = resolveLiveTokenVars(raw.tokens ?? {});
	let ramp = normalizeAccentRamp(raw.ramp);
	if (ramp.length !== ACCENT_RAMP_NAMES.length) {
		ramp = normalizeAccentRamp(ACCENT_RAMP_TOKENS.map((token) => tokens[token] ?? ""));
	}
	const accent =
		parseAccentTriplet(tokens["--fds-accent-base"]) ??
		(ramp.length === ACCENT_RAMP_NAMES.length ? parseAccentTriplet(ramp[3]) : null);

	return {
		ready: raw.ready !== false,
		url: raw.url ?? "",
		mode: raw.mode === "light" ? "light" : "dark",
		newYear: raw.newYear === true,
		ramp,
		tokens,
		accent,
		fetchedAt: now
	};
}

/** İki HSL değeri aynı mı? (Rust tarafındaki toleransla aynı.) */
export function sameHsl(a: readonly number[] | null | undefined, b: readonly number[] | null | undefined): boolean {
	if (!a || !b || a.length < 3 || b.length < 3) return false;
	return (
		Math.abs(a[0] - b[0]) < 0.001 &&
		Math.abs(a[1] - b[1]) < 0.001 &&
		Math.abs(a[2] - b[2]) < 0.001
	);
}

/**
 * Dokümanın vurgusu hâlâ "sitenin varsayılanı" mı?
 *
 * `importedAccent` doluysa doküman dışarıdan bir tema: kendi vurgusu
 * kullanıcının seçimi değil, canlı site varsayılanına bağlanmamalı.
 *
 * `siteAccent` yoksa (eski proje / ilk açılış) karşılaştırma kütüphane
 * varsayılanı üzerinden yapılır; proje bir kez canlı tabanla kaydedildikten
 * sonra mevsim değişince varsayılan vurgu da kendiliğinden takip eder.
 */
export function isDocAccentSiteDefault(
	doc: Pick<ThemeDoc, "accent" | "siteAccent" | "importedAccent">
): boolean {
	if (doc.importedAccent) return false;
	return sameHsl(doc.accent, doc.siteAccent ?? DEFAULT_ACCENT);
}

/**
 * Canlı site tabanını dokümana işler.
 *
 * `siteAccent`/`siteRamp` her zaman güncellenir (sıfırlama ve Rust'ın
 * "accent varsayılan mı?" kararı bu tabana bakıyor). `doc.accent` yalnızca
 * kullanıcı vurguya dokunmadıysa canlı tabana çekilir; özel vurgu korunur.
 */
export function reconcileDocWithLive(
	doc: ThemeDoc,
	live: LiveThemeData | null
): { doc: ThemeDoc; accentChanged: boolean; wasSiteDefault: boolean } {
	if (!live || !live.accent || live.ramp.length !== ACCENT_RAMP_NAMES.length) {
		return { doc, accentChanged: false, wasSiteDefault: false };
	}

	const wasSiteDefault = isDocAccentSiteDefault(doc);
	const nextAccent: [number, number, number] = wasSiteDefault
		? [...live.accent]
		: ([...doc.accent] as [number, number, number]);
	const accentChanged = !sameHsl(doc.accent, nextAccent);
	const siteChanged =
		!sameHsl(doc.siteAccent, live.accent) ||
		JSON.stringify(doc.siteRamp ?? []) !== JSON.stringify(live.ramp) ||
		Boolean(doc.siteNewYear) !== live.newYear;

	if (!accentChanged && !siteChanged) {
		return { doc, accentChanged: false, wasSiteDefault };
	}

	return {
		doc: {
			...doc,
			accent: nextAccent,
			siteAccent: [...live.accent],
			siteRamp: [...live.ramp],
			siteNewYear: live.newYear ? true : undefined
		},
		accentChanged,
		wasSiteDefault
	};
}
