/**
 * openani.me sidebar Lottie ikonlarının (Ana Sayfa + Ayarlar) birebir
 * çözümleyicileri.
 *
 * Sitedeki `ed` bileşeni animasyon JSON'unu iki renk kaynağı üzerinden
 * renklendiriyor:
 *
 *   - `#ff0000` (kırmızı)  → `--fds-accent-default` (o anki accent rengi)
 *   - `#0000ff` (mavi)     → tema koyuysa beyaz, açıksa siyah
 *
 * Eşleştirme lottie-web'in `replaceColor` mantığıyla yapılır: animasyon
 * verisindeki tüm `[r, g, b]` / `[r, g, b, a]` renk dizileri (statik
 * renkler ve keyframe başlangıçları) hedef renkle değiştirilir. Renkler
 * 0–1 aralığına normalize edilirken 8-bit kanal → 3 ondalıklı Lottie
 * değeri dönüşümü kullanılır (site de aynı yuvarlamayı yapıyor).
 */
import { FAST_DURATION_MS, FASTER_DURATION_MS } from "$lib/components/ui/motion";

export type Rgb = [number, number, number];
export type NavLottieThemeColor = "white" | "black";

/** Site Lottie bileşeni `Zm - 2` (Zm = 10): basılı tutunca durulacak kare. */
export const NAV_LOTTIE_HOLD_FRAME = 8;
/** Animasyonun son karesi (`op` 20, 0–19 arası). */
export const NAV_LOTTIE_END_FRAME = 19;
/** Seçili değilken dönülen çerçeve (site `goToAndStop(1, true)`). */
export const NAV_LOTTIE_RESET_FRAME = 1;

/** Sitedeki renk kaynakları. */
export const NAV_LOTTIE_ACCENT_SOURCE: Rgb = [1, 0, 0];
export const NAV_LOTTIE_THEME_SOURCE: Rgb = [0, 0, 1];

/** Accent token'ı okunamazsa kullanılacak son çare (site yılbaşı beyazı). */
export const NAV_LOTTIE_FALLBACK_ACCENT: Rgb = [1, 1, 1];

export const NAV_LOTTIE_ACCENT_TOKEN = "--fds-accent-default";

/** NavRail'in hareket süreleri (`prefers-reduced-motion` altında 0ms yerine normal). */
export interface NavMotionDurations {
	fastMs: number;
	fasterMs: number;
}

export function navMotionDurations(
	readToken: (property: string, fallbackMs: number) => number
): NavMotionDurations {
	return {
		fastMs: readToken("--fds-control-fast-duration", FAST_DURATION_MS),
		fasterMs: readToken("--fds-control-faster-duration", FASTER_DURATION_MS)
	};
}

/** 0–255 aralığındaki kanalı Lottie'nin 0–1 aralığına çevirir (3 ondalık). */
export function channelToLottie(channel: number): number {
	const clamped = Math.min(255, Math.max(0, channel));
	return Math.round((clamped / 255) * 1000) / 1000;
}

export function rgb255ToLottie(r: number, g: number, b: number): Rgb {
	return [channelToLottie(r), channelToLottie(g), channelToLottie(b)];
}

function parseHexToRgb255(value: string): Rgb | null {
	const match = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value.trim());
	if (!match) return null;
	let hex = match[1];
	if (hex.length <= 4) {
		hex = hex
			.split("")
			.map((char) => char + char)
			.join("");
	}
	return [
		parseInt(hex.slice(0, 2), 16),
		parseInt(hex.slice(2, 4), 16),
		parseInt(hex.slice(4, 6), 16)
	];
}

function splitColorArgs(body: string): string[] {
	return body.trim().split(/[\s,/]+/).filter(Boolean);
}

function parseRgbChannel(token: string): number | null {
	if (token === "none") return 0;
	if (token.endsWith("%")) {
		const percent = parseFloat(token);
		return Number.isFinite(percent) ? (percent / 100) * 255 : null;
	}
	const numeric = parseFloat(token);
	return Number.isFinite(numeric) ? numeric : null;
}

function parseHueDegrees(token: string): number | null {
	const lower = token.toLowerCase();
	let multiplier = 1;
	let numericPart = lower;
	if (lower.endsWith("deg")) numericPart = lower.slice(0, -3);
	else if (lower.endsWith("grad")) {
		numericPart = lower.slice(0, -4);
		multiplier = 0.9;
	} else if (lower.endsWith("rad")) {
		numericPart = lower.slice(0, -3);
		multiplier = 180 / Math.PI;
	} else if (lower.endsWith("turn")) {
		numericPart = lower.slice(0, -4);
		multiplier = 360;
	}
	const numeric = parseFloat(numericPart);
	return Number.isFinite(numeric) ? numeric * multiplier : null;
}

function parsePercent(token: string): number | null {
	const numeric = parseFloat(token);
	if (!Number.isFinite(numeric)) return null;
	return numeric / 100;
}

function hslToRgb255(hueDeg: number, saturation: number, lightness: number): Rgb {
	const s = Math.min(1, Math.max(0, saturation));
	const l = Math.min(1, Math.max(0, lightness));
	const h = (((hueDeg % 360) + 360) % 360) / 60;
	const c = (1 - Math.abs(2 * l - 1)) * s;
	const x = c * (1 - Math.abs((h % 2) - 1));
	let r1 = 0;
	let g1 = 0;
	let b1 = 0;
	if (h < 1) [r1, g1, b1] = [c, x, 0];
	else if (h < 2) [r1, g1, b1] = [x, c, 0];
	else if (h < 3) [r1, g1, b1] = [0, c, x];
	else if (h < 4) [r1, g1, b1] = [0, x, c];
	else if (h < 5) [r1, g1, b1] = [x, 0, c];
	else [r1, g1, b1] = [c, 0, x];
	const m = l - c / 2;
	return [
		Math.round((r1 + m) * 255),
		Math.round((g1 + m) * 255),
		Math.round((b1 + m) * 255)
	];
}

const NAMED_COLORS: Record<string, Rgb> = {
	white: [255, 255, 255],
	black: [0, 0, 0]
};

/**
 * CSS renk metnini 8-bit RGB'ye çevirir (hex, rgb/rgba, hsl/hsla, white/black).
 * Uygulamanın `--fds-accent-default` değerleri hsl/hsla/hex biçimindedir.
 */
export function parseCssColorToRgb255(value: string): Rgb | null {
	const text = value.trim();
	if (!text) return null;
	const lower = text.toLowerCase();
	if (lower in NAMED_COLORS) return [...NAMED_COLORS[lower]];

	if (lower.startsWith("#")) return parseHexToRgb255(lower);

	const rgbMatch = /^rgba?\(([^)]+)\)$/i.exec(text);
	if (rgbMatch) {
		const parts = splitColorArgs(rgbMatch[1]);
		if (parts.length < 3) return null;
		const r = parseRgbChannel(parts[0]);
		const g = parseRgbChannel(parts[1]);
		const b = parseRgbChannel(parts[2]);
		if (r === null || g === null || b === null) return null;
		return [
			Math.round(Math.min(255, Math.max(0, r))),
			Math.round(Math.min(255, Math.max(0, g))),
			Math.round(Math.min(255, Math.max(0, b)))
		];
	}

	const hslMatch = /^hsla?\(([^)]+)\)$/i.exec(text);
	if (hslMatch) {
		const parts = splitColorArgs(hslMatch[1]);
		if (parts.length < 3) return null;
		const hue = parseHueDegrees(parts[0]);
		const saturation = parsePercent(parts[1]);
		const lightness = parsePercent(parts[2]);
		if (hue === null || saturation === null || lightness === null) return null;
		return hslToRgb255(hue, saturation, lightness);
	}

	return null;
}

/**
 * Tarayıcıda hesaplanmış CSS rengini Lottie rengine çevirir. Önce saf
 * ayrıştırıcı denenir; tanınmayan bir CSS renk biçimi gelirse geçici bir
 * öğenin `getComputedStyle(...).color` çıktısı okunur.
 */
export function cssColorToLottieRgb(value: string): Rgb | null {
	const parsed = parseCssColorToRgb255(value);
	if (parsed) return rgb255ToLottie(parsed[0], parsed[1], parsed[2]);
	if (typeof document === "undefined" || !document.body) return null;

	const probe = document.createElement("span");
	probe.style.position = "absolute";
	probe.style.visibility = "hidden";
	probe.style.pointerEvents = "none";
	probe.style.color = value;
	if (!probe.style.color) return null;
	document.body.appendChild(probe);
	const computed = window.getComputedStyle(probe).color;
	probe.remove();
	const fallback = parseCssColorToRgb255(computed);
	if (!fallback) return null;
	return rgb255ToLottie(fallback[0], fallback[1], fallback[2]);
}

/** `document.documentElement` üzerindeki `--fds-accent-default` rengini okur. */
export function readNavLottieAccentRgb(): Rgb | null {
	if (typeof window === "undefined" || typeof document === "undefined") return null;
	const raw = window
		.getComputedStyle(document.documentElement)
		.getPropertyValue(NAV_LOTTIE_ACCENT_TOKEN)
		.trim();
	if (!raw) return null;
	return cssColorToLottieRgb(raw);
}

/**
 * Site kuralı: `html.fds-theme-dark` → beyaz, `html.fds-theme-light` → siyah;
 * sınıf yoksa (sistem teması) `prefers-color-scheme: dark` → beyaz, değilse siyah.
 */
export function resolveNavLottieThemeColor(
	html: { classList: { contains(token: string): boolean } } | null | undefined,
	prefersDark: boolean
): NavLottieThemeColor {
	if (html?.classList.contains("fds-theme-dark")) return "white";
	if (html?.classList.contains("fds-theme-light")) return "black";
	return prefersDark ? "white" : "black";
}

export function navLottieThemeRgb(theme: NavLottieThemeColor): Rgb {
	return theme === "white" ? [1, 1, 1] : [0, 0, 0];
}

export interface LottieColorReplacement {
	from: Rgb;
	to: Rgb;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNumericArray(value: unknown): value is number[] {
	return Array.isArray(value) && value.every((item) => typeof item === "number");
}

function findReplacement(
	values: number[],
	replacements: LottieColorReplacement[]
): Rgb | null {
	const r = Math.round(values[0] * 1000) / 1000;
	const g = Math.round(values[1] * 1000) / 1000;
	const b = Math.round(values[2] * 1000) / 1000;
	for (const replacement of replacements) {
		if (
			replacement.from[0] === r &&
			replacement.from[1] === g &&
			replacement.from[2] === b
		) {
			return replacement.to;
		}
	}
	return null;
}

function replaceColorsInPlace(node: unknown, replacements: LottieColorReplacement[]): void {
	if (Array.isArray(node)) {
		for (const item of node) replaceColorsInPlace(item, replacements);
		return;
	}
	if (!isRecord(node)) return;

	// Renk keyframe'lerinin başlangıç değeri: `s: [r, g, b, 1]`.
	if (isNumericArray(node.s) && node.s.length === 4) {
		const target = findReplacement(node.s, replacements);
		if (target) node.s = [...target, 1];
	}

	// Statik renk: `c.k: [r, g, b]` veya `[r, g, b, a]`.
	const color = node.c;
	if (isRecord(color) && isNumericArray(color.k) && color.k.length >= 3) {
		const target = findReplacement(color.k, replacements);
		if (target) color.k = [...target];
	}

	for (const value of Object.values(node)) {
		if (typeof value === "object" && value !== null) {
			replaceColorsInPlace(value, replacements);
		}
	}
}

/**
 * Animasyon verisinin derin kopyasını üretip renkleri değiştirir.
 * Kaynak JSON'a dokunulmaz (birden çok sidebar ikonu aynı modül nesnesini
 * paylaşıyor).
 */
export function prepareNavLottieData(
	json: unknown,
	replacements: LottieColorReplacement[]
): unknown {
	const clone = JSON.parse(JSON.stringify(json)) as unknown;
	replaceColorsInPlace(clone, replacements);
	return clone;
}

export function buildNavLottieData(
	json: unknown,
	accentRgb: Rgb | null,
	theme: NavLottieThemeColor
): unknown {
	return prepareNavLottieData(json, [
		{ from: NAV_LOTTIE_ACCENT_SOURCE, to: accentRgb ?? NAV_LOTTIE_FALLBACK_ACCENT },
		{ from: NAV_LOTTIE_THEME_SOURCE, to: navLottieThemeRgb(theme) }
	]);
}
