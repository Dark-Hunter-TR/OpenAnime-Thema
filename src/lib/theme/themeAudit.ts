/**
 * Tema erişilebilirlik (WCAG 2.1 kontrast) ve CSS kalite denetimi çekirdeği.
 *
 * Bu modül DOM'a ya da Tauri'ye dokunmaz; tema editöründe hem canlı önizleme
 * panelinde hem de `bun test` altında aynı hesabı yapabilmek için saf
 * TypeScript olarak yazıldı. Renk çözümlemede openani.me / fluent-svelte-extra
 * token biçimleri bilinçli olarak desteklenir:
 *
 *   - `--fds-accent-base: 206, 100%, 42%` gibi çıplak HSL üçlüleri
 *   - `hsl(var(--fds-accent-dark-1))` / `hsla(var(--fds-accent-light-2))`
 *     gibi iç içe `var()` zincirleri
 *   - `hsla(0, 0%, 100%, 5.12%)` gibi yarı saydam katmanlar (etkin zemin
 *     rengi üzerine kompozitlenir)
 *
 * Kontrast hesabı WCAG 2.1 bağıl parlaklık formülünü kullanır; alfa kanalı
 * bağıl parlaklıkta yok sayılır, saydamlık ancak `contrastRatio` içinde
 * kompozitleme ile hesaba katılır. `suggestAccessibleColor` hedef oranı
 * karşılayan en yakın opak hex rengi arar; mümkün değilse siyah/beyazdan
 * hangisi daha yüksek kontrast veriyorsa onu döndürür.
 */

import { FDS_TOKENS } from "$lib/theme/catalog.generated";

// --- Temel tipler ------------------------------------------------------------

/** RGBA rengi; `r/g/b` 0-255 aralığında (yuvarlanmış), `a` 0-1 aralığındadır. */
export interface Rgba {
	r: number;
	g: number;
	b: number;
	a: number;
}

/** Renk parametreleri hem CSS metni hem de önceden ayrıştırılmış RGBA kabul eder. */
export type ColorInput = string | Rgba;

function toRgba(input: ColorInput | null | undefined): Rgba | null {
	if (typeof input === "string") return parseColor(input);
	if (!input || typeof input !== "object") return null;
	if (
		typeof input.r !== "number" ||
		typeof input.g !== "number" ||
		typeof input.b !== "number" ||
		typeof input.a !== "number"
	) {
		return null;
	}
	return { r: input.r, g: input.g, b: input.b, a: input.a };
}

/** Token adı → ham CSS değeri haritası. */
export type TokenMap = Record<string, string>;

/** Denetlenecek kontrast çifti. Token adı ya da doğrudan renk değeri olabilir. */
export interface ContrastPair {
	id: string;
	label?: string;
	foreground: string;
	background: string;
	/** Büyük metin (18pt / 14pt kalın) için AA 3:1, AAA 4.5:1 olur. */
	large?: boolean;
	/** AA için özel eşik; verilmezse `large` durumuna göre 4.5 / 3 kullanılır. */
	requiredRatio?: number;
}

export type WcagLevel = "AAA" | "AA" | "fail";

export interface ContrastFinding {
	id: string;
	label?: string;
	foreground: string;
	background: string;
	/** Çözümlenmiş ön plan değeri; çözülemezse null. */
	foregroundValue: string | null;
	backgroundValue: string | null;
	ratio: number | null;
	requiredRatio: number;
	passesAA: boolean;
	passesAAA: boolean;
	level: WcagLevel | null;
	severity: "error" | "warning" | "info";
	message: string;
	unresolved?: "foreground" | "background" | "both";
}

export interface ContrastAuditSummary {
	total: number;
	checked: number;
	passedAA: number;
	failedAA: number;
	errors: number;
	warnings: number;
	infos: number;
	unresolved: number;
	worst: ContrastFinding | null;
}

export interface ContrastAuditResult {
	findings: ContrastFinding[];
	summary: ContrastAuditSummary;
}

export interface AuditThemeOptions {
	/** Verilirse varsayılan çift listenin yerine geçer. */
	pairs?: ContrastPair[];
	/** Varsayılan (ya da `pairs`) listeye eklenir. */
	extraPairs?: ContrastPair[];
	/** Yarı saydam zeminin altına konacak renk; varsayılan beyaz. */
	backdrop?: string;
	/** Yarı saydam zemin için taban token adı; varsayılan `--fds-solid-background-base`. */
	backdropToken?: string;
	/** false ise çözülemeyen çiftler bulgulara hiç eklenmez. */
	reportUnresolved?: boolean;
}

export interface CssAnalysisOptions {
	/** Bilinen token adları; verilmezse `FDS_TOKENS` kullanılır. */
	knownTokens?: string[];
	/** Bu sayıya kadar `!important` sessizce kabul edilir; varsayılan 2. */
	importantLimit?: number;
}

export type CssIssueKind =
	| "important"
	| "empty-rule"
	| "duplicate-rule"
	| "unknown-token"
	| "unresolved-color";

export interface CssIssue {
	kind: CssIssueKind;
	severity: "info" | "warning" | "error";
	message: string;
	line: number;
	selector?: string;
	property?: string;
	value?: string;
	token?: string;
	count?: number;
}

export interface CssAnalysisSummary {
	ruleCount: number;
	declarationCount: number;
	importantCount: number;
	emptyRuleCount: number;
	duplicateRuleCount: number;
	unknownTokens: string[];
	unresolvedColorCount: number;
	issueCount: number;
}

export interface CssAnalysisResult {
	summary: CssAnalysisSummary;
	issues: CssIssue[];
}

export type ColorBlindnessType = "protanopia" | "deuteranopia" | "tritanopia" | "achromatopsia";

// --- Renk ayrıştırma ---------------------------------------------------------

const NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;
const PERCENT_RE = /^([+-]?(?:\d+\.?\d*|\.\d+))%$/;
const HUE_RE = /^([+-]?(?:\d+\.?\d*|\.\d+))(deg|grad|rad|turn)?$/i;

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

function parseAlphaToken(raw: string): number | null {
	const token = raw.trim();
	if (!token) return null;
	const percent = PERCENT_RE.exec(token);
	if (percent) {
		const value = Number(percent[1]);
		return Number.isFinite(value) ? clamp(value / 100, 0, 1) : null;
	}
	if (!NUMBER_RE.test(token)) return null;
	const value = Number(token);
	return Number.isFinite(value) ? clamp(value, 0, 1) : null;
}

function parseRgbChannel(raw: string): number | null {
	const token = raw.trim();
	if (!token) return null;
	const percent = PERCENT_RE.exec(token);
	if (percent) {
		const value = Number(percent[1]);
		if (!Number.isFinite(value)) return null;
		return Math.round(clamp((value / 100) * 255, 0, 255));
	}
	if (!NUMBER_RE.test(token)) return null;
	const value = Number(token);
	if (!Number.isFinite(value)) return null;
	return Math.round(clamp(value, 0, 255));
}

function parseHue(raw: string): number | null {
	const token = raw.trim();
	const match = HUE_RE.exec(token);
	if (!match) return null;
	const value = Number(match[1]);
	if (!Number.isFinite(value)) return null;
	const unit = (match[2] ?? "deg").toLowerCase();
	let degrees = value;
	if (unit === "turn") degrees = value * 360;
	else if (unit === "grad") degrees = value * 0.9;
	else if (unit === "rad") degrees = (value * 180) / Math.PI;
	degrees %= 360;
	if (degrees < 0) degrees += 360;
	return degrees;
}

function parsePercentRequired(raw: string): number | null {
	const token = raw.trim();
	const match = PERCENT_RE.exec(token);
	if (!match) return null;
	const value = Number(match[1]);
	if (!Number.isFinite(value)) return null;
	return clamp(value, 0, 100) / 100;
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
	const c = (1 - Math.abs(2 * l - 1)) * s;
	const hp = h / 60;
	const x = c * (1 - Math.abs((hp % 2) - 1));
	let r1 = 0;
	let g1 = 0;
	let b1 = 0;
	if (hp >= 0 && hp < 1) {
		r1 = c;
		g1 = x;
	} else if (hp < 2) {
		r1 = x;
		g1 = c;
	} else if (hp < 3) {
		g1 = c;
		b1 = x;
	} else if (hp < 4) {
		g1 = x;
		b1 = c;
	} else if (hp < 5) {
		r1 = x;
		b1 = c;
	} else {
		r1 = c;
		b1 = x;
	}
	const m = l - c / 2;
	return {
		r: clamp(Math.round((r1 + m) * 255), 0, 255),
		g: clamp(Math.round((g1 + m) * 255), 0, 255),
		b: clamp(Math.round((b1 + m) * 255), 0, 255)
	};
}

/**
 * CSS renk metnini RGBA'ya ayrıştırır. Desteklenen biçimler: hex (3/4/6/8),
 * `rgb()/rgba()`, `hsl()/hsla()`, `transparent` ve token'larda geçen çıplak
 * HSL üçlüsü (`206, 100%, 42%`). Geçersiz girdide null döner.
 */
export function parseColor(input: string | null | undefined): Rgba | null {
	if (typeof input !== "string") return null;
	const text = input.trim();
	if (!text) return null;
	const lower = text.toLowerCase();
	if (lower === "transparent") return { r: 0, g: 0, b: 0, a: 0 };

	// Hex: #rgb, #rgba, #rrggbb, #rrggbbaa
	if (lower.startsWith("#")) {
		const hex = lower.slice(1);
		if (!/^[0-9a-f]+$/.test(hex)) return null;
		if (hex.length === 3 || hex.length === 4) {
			const r = parseInt(hex[0] + hex[0], 16);
			const g = parseInt(hex[1] + hex[1], 16);
			const b = parseInt(hex[2] + hex[2], 16);
			const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
			return { r, g, b, a };
		}
		if (hex.length === 6 || hex.length === 8) {
			const r = parseInt(hex.slice(0, 2), 16);
			const g = parseInt(hex.slice(2, 4), 16);
			const b = parseInt(hex.slice(4, 6), 16);
			const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
			return { r, g, b, a };
		}
		return null;
	}

	// Çıplak HSL üçlüsü: "206, 100%, 42%" (yalnızca açık kaynak token'larda).
	if (!lower.startsWith("rgb") && !lower.startsWith("hsl")) {
		const bare = lower.split(",");
		if (bare.length !== 3) return null;
		const h = parseHue(bare[0]);
		const s = parsePercentRequired(bare[1]);
		const l = parsePercentRequired(bare[2]);
		if (h === null || s === null || l === null) return null;
		if (!/%\s*$/.test(bare[1].trim()) || !/%\s*$/.test(bare[2].trim())) return null;
		const rgb = hslToRgb(h, s, l);
		return { ...rgb, a: 1 };
	}

	const fn = /^(rgba?|hsla?)\(([^()]*)\)$/i.exec(lower);
	if (!fn) return null;
	const name = fn[1].toLowerCase();
	const body = fn[2].trim();
	if (!body) return null;

	const isRgb = name.startsWith("rgb");
	let channels: string[] = [];
	let alphaToken: string | null = null;

	if (body.includes(",")) {
		// Virgüllü sözdizimi: rgb(r, g, b) / rgba(r, g, b, a) / hsl(...)
		if (body.includes("/")) return null;
		const parts = body.split(",").map((part) => part.trim());
		if (parts.some((part) => part === "")) return null;
		if (parts.length === 4) {
			channels = parts.slice(0, 3);
			alphaToken = parts[3];
		} else if (parts.length === 3) {
			channels = parts;
		} else {
			return null;
		}
	} else {
		// Boşluklu sözdizimi: rgb(r g b / a)
		const slashParts = body.split("/");
		if (slashParts.length > 2) return null;
		if (slashParts.length === 2) {
			alphaToken = slashParts[1].trim();
			if (!alphaToken) return null;
		}
		const spaceParts = slashParts[0].trim().split(/\s+/).filter(Boolean);
		if (spaceParts.length !== 3) return null;
		channels = spaceParts;
	}

	const alpha = alphaToken === null ? 1 : parseAlphaToken(alphaToken);
	if (alpha === null) return null;

	if (isRgb) {
		const r = parseRgbChannel(channels[0]);
		const g = parseRgbChannel(channels[1]);
		const b = parseRgbChannel(channels[2]);
		if (r === null || g === null || b === null) return null;
		return { r, g, b, a: alpha };
	}

	const h = parseHue(channels[0]);
	if (h === null) return null;
	if (!/%\s*$/.test(channels[1].trim()) || !/%\s*$/.test(channels[2].trim())) return null;
	const s = parsePercentRequired(channels[1]);
	const l = parsePercentRequired(channels[2]);
	if (s === null || l === null) return null;
	const rgb = hslToRgb(h, s, l);
	return { ...rgb, a: alpha };
}

/** RGBA'yı hex metnine çevirir; alfa 1 değilse 8 haneli biçim kullanır. */
export function colorToHex(color: Rgba): string {
	const toHex = (value: number) =>
		clamp(Math.round(value), 0, 255).toString(16).padStart(2, "0");
	const base = `#${toHex(color.r)}${toHex(color.g)}${toHex(color.b)}`;
	if (color.a >= 1) return base;
	return `${base}${toHex(clamp(color.a, 0, 1) * 255)}`;
}

/** Ön plan rengini arka plan üzerine alfa kompozitler (src-over). */
export function compositeOver(foreground: Rgba, background: Rgba): Rgba {
	const fgA = clamp(foreground.a, 0, 1);
	const bgA = clamp(background.a, 0, 1);
	const outA = fgA + bgA * (1 - fgA);
	if (outA <= 0) return { r: 0, g: 0, b: 0, a: 0 };
	const blend = (fg: number, bg: number) =>
		Math.round((fg * fgA + bg * bgA * (1 - fgA)) / outA);
	return {
		r: clamp(blend(foreground.r, background.r), 0, 255),
		g: clamp(blend(foreground.g, background.g), 0, 255),
		b: clamp(blend(foreground.b, background.b), 0, 255),
		a: outA
	};
}

// --- WCAG kontrast -----------------------------------------------------------

export const WCAG_THRESHOLDS = {
	AA_NORMAL: 4.5,
	AA_LARGE: 3,
	AAA_NORMAL: 7,
	AAA_LARGE: 4.5
} as const;

function linearChannel(channel: number): number {
	const c = clamp(channel, 0, 255) / 255;
	return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** WCAG bağıl parlaklık; alfa yok sayılır, geçersiz renkte NaN döner. */
export function relativeLuminance(color: ColorInput): number {
	const parsed = toRgba(color);
	if (!parsed) return Number.NaN;
	return (
		0.2126 * linearChannel(parsed.r) +
		0.7152 * linearChannel(parsed.g) +
		0.0722 * linearChannel(parsed.b)
	);
}

function ratioFromLuminance(a: number, b: number): number {
	if (Number.isNaN(a) || Number.isNaN(b)) return Number.NaN;
	const lighter = Math.max(a, b);
	const darker = Math.min(a, b);
	return (lighter + 0.05) / (darker + 0.05);
}

function luminanceOfRgba(color: Rgba): number {
	return (
		0.2126 * linearChannel(color.r) +
		0.7152 * linearChannel(color.g) +
		0.0722 * linearChannel(color.b)
	);
}

/**
 * İki renk arasındaki WCAG kontrast oranını hesaplar. Yarı saydam ön plan
 * etkin arka plan üzerine, yarı saydam arka plan ise `backdrop` (varsayılan
 * beyaz) üzerine kompozitlenir. Geçersiz renkte NaN döner.
 */
export function contrastRatio(
	foreground: ColorInput,
	background: ColorInput,
	backdrop?: ColorInput
): number {
	const fg = toRgba(foreground);
	const bg = toRgba(background);
	if (!fg || !bg) return Number.NaN;

	let backdropColor: Rgba = { r: 255, g: 255, b: 255, a: 1 };
	if (backdrop !== undefined) {
		const parsedBackdrop = toRgba(backdrop);
		if (!parsedBackdrop) return Number.NaN;
		backdropColor = parsedBackdrop;
	}

	const effectiveBg = bg.a >= 1 ? bg : compositeOver(bg, backdropColor);
	const effectiveFg = fg.a >= 1 ? fg : compositeOver(fg, effectiveBg);
	return ratioFromLuminance(luminanceOfRgba(effectiveFg), luminanceOfRgba(effectiveBg));
}

export function requiredRatio(level: "AA" | "AAA", large = false): number {
	if (level === "AAA") return large ? WCAG_THRESHOLDS.AAA_LARGE : WCAG_THRESHOLDS.AAA_NORMAL;
	return large ? WCAG_THRESHOLDS.AA_LARGE : WCAG_THRESHOLDS.AA_NORMAL;
}

export function meetsAA(ratio: number, large = false): boolean {
	return ratio >= requiredRatio("AA", large);
}

export function meetsAAA(ratio: number, large = false): boolean {
	return ratio >= requiredRatio("AAA", large);
}

export function wcagLevel(ratio: number, large = false): WcagLevel {
	if (Number.isNaN(ratio)) return "fail";
	if (meetsAAA(ratio, large)) return "AAA";
	if (meetsAA(ratio, large)) return "AA";
	return "fail";
}

// --- Token çözümleme ---------------------------------------------------------

function cleanTokenDeclaration(raw: string): string {
	return raw
		.trim()
		.replace(/;+\s*$/, "")
		.replace(/\s*!important\s*$/i, "")
		.trim();
}

function findClosingParen(text: string, openIndex: number): number {
	let depth = 0;
	let quote: string | null = null;
	for (let i = openIndex; i < text.length; i++) {
		const ch = text[i];
		if (quote) {
			if (ch === "\\") {
				i++;
				continue;
			}
			if (ch === quote) quote = null;
			continue;
		}
		if (ch === '"' || ch === "'") {
			quote = ch;
			continue;
		}
		if (ch === "(") depth++;
		else if (ch === ")") {
			depth--;
			if (depth === 0) return i;
		}
	}
	return -1;
}

function splitVarArgument(inner: string): { name: string; fallback: string | null } {
	let depth = 0;
	for (let i = 0; i < inner.length; i++) {
		const ch = inner[i];
		if (ch === "(") depth++;
		else if (ch === ")") depth--;
		else if (ch === "," && depth === 0) {
			return { name: inner.slice(0, i).trim(), fallback: inner.slice(i + 1).trim() };
		}
	}
	return { name: inner.trim(), fallback: null };
}

type ResolveOutcome =
	| { kind: "value"; value: string }
	| { kind: "failed" }
	| { kind: "cycle" };

const VAR_RE = /var\(/gi;

function findNextVarStart(text: string, from: number): number {
	VAR_RE.lastIndex = from;
	const match = VAR_RE.exec(text);
	return match ? match.index : -1;
}

function resolveTokenOutcome(
	tokens: TokenMap,
	name: string,
	stack: string[]
): ResolveOutcome {
	if (stack.includes(name)) return { kind: "cycle" };
	if (!Object.prototype.hasOwnProperty.call(tokens, name)) return { kind: "failed" };
	const raw = tokens[name];
	if (typeof raw !== "string") return { kind: "failed" };
	const nextStack = [...stack, name];
	return resolveTemplate(cleanTokenDeclaration(raw), tokens, nextStack);
}

function resolveTemplate(text: string, tokens: TokenMap, stack: string[]): ResolveOutcome {
	let output = "";
	let cursor = 0;
	while (cursor < text.length) {
		const start = findNextVarStart(text, cursor);
		if (start === -1) {
			output += text.slice(cursor);
			break;
		}
		output += text.slice(cursor, start);
		const openParen = start + 3; // "var(" içindeki "("
		if (text[openParen] !== "(") return { kind: "failed" };
		const close = findClosingParen(text, openParen);
		if (close === -1) return { kind: "failed" };
		const inner = text.slice(openParen + 1, close);
		const { name, fallback } = splitVarArgument(inner);
		if (!/^--[A-Za-z0-9_-]+$/.test(name)) return { kind: "failed" };

		if (stack.includes(name)) {
			// Doğrudan kendine/döngüye referans: bu token'ın çözümü başarısızdır.
			return { kind: "cycle" };
		}
		const outcome = resolveTokenOutcome(tokens, name, stack);
		if (outcome.kind === "value") {
			output += outcome.value;
		} else if (outcome.kind === "cycle") {
			// Alt token döngüye girdi; bu var() çağrısı fallback ile kurtarılabilir.
			if (fallback === null) return { kind: "cycle" };
			const fallbackOutcome = resolveTemplate(fallback, tokens, stack);
			if (fallbackOutcome.kind !== "value") return fallbackOutcome;
			output += fallbackOutcome.value;
		} else {
			if (fallback === null) return { kind: "failed" };
			const fallbackOutcome = resolveTemplate(fallback, tokens, stack);
			if (fallbackOutcome.kind !== "value") return fallbackOutcome;
			output += fallbackOutcome.value;
		}
		cursor = close + 1;
	}
	return { kind: "value", value: output };
}

/** Bir CSS değerindeki `var(--x[, fallback])` zincirlerini çözer; çözülemezse null. */
export function resolveCssValue(value: string, tokens: TokenMap): string | null {
	if (typeof value !== "string") return null;
	const outcome = resolveTemplate(cleanTokenDeclaration(value), tokens, []);
	return outcome.kind === "value" ? outcome.value : null;
}

/** Token değerini tüm `var()` zincirleriyle birlikte metin olarak çözer. */
export function resolveTokenValue(tokens: TokenMap, name: string): string | null {
	const outcome = resolveTokenOutcome(tokens, name, []);
	return outcome.kind === "value" ? outcome.value : null;
}

/** Token'ı renk olarak çözer; zincir çözülemez ya da renk geçersizse null. */
export function resolveTokenColor(tokens: TokenMap, name: string): Rgba | null {
	const resolved = resolveTokenValue(tokens, name);
	if (resolved === null) return null;
	return parseColor(resolved);
}

// --- Tema denetimi -----------------------------------------------------------

export const DEFAULT_CONTRAST_PAIRS: ContrastPair[] = [
	{
		id: "text-primary-on-base",
		label: "Birincil metin / temel zemin",
		foreground: "--fds-text-primary",
		background: "--fds-solid-background-base"
	},
	{
		id: "text-secondary-on-base",
		label: "İkincil metin / temel zemin",
		foreground: "--fds-text-secondary",
		background: "--fds-solid-background-base"
	},
	{
		id: "text-tertiary-on-base",
		label: "Üçüncül metin / temel zemin",
		foreground: "--fds-text-tertiary",
		background: "--fds-solid-background-base"
	},
	{
		id: "text-primary-on-secondary",
		label: "Birincil metin / ikincil zemin",
		foreground: "--fds-text-primary",
		background: "--fds-solid-background-secondary"
	},
	{
		id: "text-primary-on-tertiary",
		label: "Birincil metin / üçüncül zemin",
		foreground: "--fds-text-primary",
		background: "--fds-solid-background-tertiary"
	},
	{
		id: "text-primary-on-quarternary",
		label: "Birincil metin / dördüncül zemin",
		foreground: "--fds-text-primary",
		background: "--fds-solid-background-quarternary"
	},
	{
		id: "text-primary-on-accent",
		label: "Vurgu üzerindeki birincil metin",
		foreground: "--fds-text-on-accent-primary",
		background: "--fds-accent-default"
	},
	{
		id: "text-primary-on-accent-secondary",
		label: "İkincil vurgu üzerindeki metin",
		foreground: "--fds-text-on-accent-primary",
		background: "--fds-accent-secondary"
	},
	{
		id: "system-critical-on-base",
		label: "Kritik durum rengi / temel zemin",
		foreground: "--fds-system-critical",
		background: "--fds-solid-background-base"
	},
	{
		id: "system-success-on-base",
		label: "Başarı durum rengi / temel zemin",
		foreground: "--fds-system-success",
		background: "--fds-solid-background-base"
	},
	{
		id: "system-caution-on-base",
		label: "Dikkat durum rengi / temel zemin",
		foreground: "--fds-system-caution",
		background: "--fds-solid-background-base"
	},
	{
		id: "text-secondary-on-tertiary",
		label: "İkincil metin / üçüncül zemin",
		foreground: "--fds-text-secondary",
		background: "--fds-solid-background-tertiary"
	},
	{
		id: "text-secondary-on-quarternary",
		label: "İkincil metin / dördüncül zemin",
		foreground: "--fds-text-secondary",
		background: "--fds-solid-background-quarternary"
	}
];

const FDS_TOKEN_NAMES = new Set(FDS_TOKENS.map((token) => token.name));

interface ResolvedEndpoint {
	value: string | null;
	color: Rgba | null;
}

function isTokenReference(ref: string): boolean {
	return ref.trim().startsWith("--");
}

function resolveEndpoint(tokens: TokenMap, ref: string): ResolvedEndpoint {
	const trimmed = ref.trim();
	if (isTokenReference(trimmed)) {
		const declared = tokens[trimmed];
		if (typeof declared !== "string") return { value: null, color: null };
		const resolved = resolveTokenValue(tokens, trimmed);
		if (resolved === null) return { value: null, color: null };
		const color = parseColor(resolved);
		if (!color) return { value: null, color: null };
		// Katalog dışı yerel token'lar doğrudan başka bir token'a takma ad
		// veriyorsa (ör. `--fds-yerel-yuzey: var(--fds-solid-background-base)`)
		// panelde bildirildiği gibi gösterilir; renk hesabı yine çözülür.
		const rawTrimmed = cleanTokenDeclaration(declared);
		const isPureAlias = /^var\([^()]+\)$/.test(rawTrimmed);
		const display = !FDS_TOKEN_NAMES.has(trimmed) && isPureAlias ? rawTrimmed : resolved;
		return { value: display, color };
	}
	const resolvedLiteral = resolveCssValue(trimmed, tokens) ?? trimmed;
	const color = parseColor(resolvedLiteral);
	if (!color) return { value: null, color: null };
	return { value: resolvedLiteral, color };
}

interface EvaluatedColors {
	foreground: Rgba;
	background: Rgba;
}

function evaluatePairColors(
	pair: ContrastPair,
	fgColor: Rgba | null,
	bgColor: Rgba | null,
	backdropColor: Rgba,
	backdropTokenColor: Rgba | null
): { ratio: number | null; unresolved?: "foreground" | "background" | "both" } {
	if (!fgColor && !bgColor) return { ratio: null, unresolved: "both" };
	if (!fgColor) return { ratio: null, unresolved: "foreground" };
	if (!bgColor) return { ratio: null, unresolved: "background" };

	let effectiveBg = bgColor;
	if (bgColor.a < 1) {
		effectiveBg = compositeOver(bgColor, backdropTokenColor ?? backdropColor);
	}
	let effectiveFg = fgColor;
	if (fgColor.a < 1) {
		effectiveFg = compositeOver(fgColor, effectiveBg);
	}
	const ratio = ratioFromLuminance(luminanceOfRgba(effectiveFg), luminanceOfRgba(effectiveBg));
	return { ratio };
}

function buildFinding(
	pair: ContrastPair,
	foregroundValue: string | null,
	backgroundValue: string | null,
	ratio: number | null,
	unresolved: "foreground" | "background" | "both" | undefined
): ContrastFinding {
	const large = Boolean(pair.large);
	const required = pair.requiredRatio ?? requiredRatio("AA", large);
	const aaaRequired = requiredRatio("AAA", large);
	const passesAA = ratio !== null && ratio >= required;
	const passesAAA = ratio !== null && ratio >= aaaRequired;
	let severity: ContrastFinding["severity"];
	let level: WcagLevel | null;
	let message: string;

	if (ratio === null || unresolved) {
		severity = "info";
		level = null;
		const targetText =
			unresolved === "both"
				? "ön plan ve arka plan renkleri"
				: unresolved === "background"
					? "arka plan rengi"
					: "ön plan rengi";
		message = `${targetText} çözülemedi; kontrast hesaplanamadı.`;
	} else if (passesAAA) {
		severity = "info";
		level = "AAA";
		message = `Kontrast ${ratio.toFixed(2)}:1 — AAA düzeyini karşılıyor.`;
	} else if (passesAA) {
		severity = "warning";
		level = "AA";
		message = `Kontrast ${ratio.toFixed(2)}:1 — AA için yeterli, AAA (${aaaRequired}:1) altında.`;
	} else {
		severity = "error";
		level = "fail";
		message = `Kontrast ${ratio.toFixed(2)}:1 — AA için en az ${required}:1 gerekli.`;
	}

	const finding: ContrastFinding = {
		id: pair.id,
		foreground: pair.foreground,
		background: pair.background,
		foregroundValue,
		backgroundValue,
		ratio,
		requiredRatio: required,
		passesAA,
		passesAAA,
		level,
		severity,
		message
	};
	if (pair.label !== undefined) finding.label = pair.label;
	if (unresolved) finding.unresolved = unresolved;
	return finding;
}

function summarizeFindings(findings: ContrastFinding[]): ContrastAuditSummary {
	let checked = 0;
	let passedAA = 0;
	let errors = 0;
	let warnings = 0;
	let infos = 0;
	let unresolved = 0;
	let worst: ContrastFinding | null = null;

	for (const finding of findings) {
		if (finding.severity === "error") errors++;
		else if (finding.severity === "warning") warnings++;
		else infos++;
		if (finding.ratio === null) {
			unresolved++;
		} else {
			checked++;
			if (finding.passesAA) passedAA++;
			if (worst === null || finding.ratio < worst.ratio!) worst = finding;
		}
	}

	return {
		total: findings.length,
		checked,
		passedAA,
		failedAA: checked - passedAA,
		errors,
		warnings,
		infos,
		unresolved,
		worst
	};
}

interface ResolvedPairInput {
	pair: ContrastPair;
	foregroundValue: string | null;
	backgroundValue: string | null;
	foregroundColor: Rgba | null;
	backgroundColor: Rgba | null;
}

function evaluateResolvedPairs(
	inputs: ResolvedPairInput[],
	backdropColor: Rgba,
	backdropTokenColor: Rgba | null,
	reportUnresolved: boolean
): ContrastAuditResult {
	const findings: ContrastFinding[] = [];
	for (const input of inputs) {
		const evaluated = evaluatePairColors(
			input.pair,
			input.foregroundColor,
			input.backgroundColor,
			backdropColor,
			backdropTokenColor
		);
		if (evaluated.ratio === null && !reportUnresolved) continue;
		const unresolved = evaluated.ratio === null ? evaluated.unresolved : undefined;
		findings.push(
			buildFinding(
				input.pair,
				input.foregroundValue,
				input.backgroundValue,
				evaluated.ratio,
				unresolved
			)
		);
	}
	return { findings, summary: summarizeFindings(findings) };
}

function parseAllowedColor(value: string): Rgba | null {
	return parseColor(value);
}

/** Doğrudan renk değerleriyle (token haritası olmadan) çift listesini denetler. */
export function auditColorPairs(
	pairs: ContrastPair[],
	options: { backdrop?: string; reportUnresolved?: boolean } = {}
): ContrastAuditResult {
	const backdropColor = parseColor(options.backdrop ?? "#ffffff") ?? { r: 255, g: 255, b: 255, a: 1 };
	const inputs: ResolvedPairInput[] = pairs.map((pair) => {
		const fgText = pair.foreground.trim();
		const bgText = pair.background.trim();
		const fgColor = parseAllowedColor(fgText);
		const bgColor = parseAllowedColor(bgText);
		return {
			pair,
			foregroundValue: fgColor ? fgText : null,
			backgroundValue: bgColor ? bgText : null,
			foregroundColor: fgColor,
			backgroundColor: bgColor
		};
	});
	return evaluateResolvedPairs(inputs, backdropColor, null, options.reportUnresolved !== false);
}

/** Token haritası üzerinde varsayılan/özel çiftleri denetler. */
export function auditTheme(tokens: TokenMap, options: AuditThemeOptions = {}): ContrastAuditResult {
	const basePairs = options.pairs ?? DEFAULT_CONTRAST_PAIRS;
	const pairs = [...basePairs, ...(options.extraPairs ?? [])];
	const backdropColor = parseColor(options.backdrop ?? "#ffffff") ?? { r: 255, g: 255, b: 255, a: 1 };
	const backdropTokenName = options.backdropToken ?? "--fds-solid-background-base";
	const backdropTokenColor = resolveTokenColor(tokens, backdropTokenName);

	const inputs: ResolvedPairInput[] = pairs.map((pair) => {
		const foreground = resolveEndpoint(tokens, pair.foreground);
		const background = resolveEndpoint(tokens, pair.background);
		return {
			pair,
			foregroundValue: foreground.value,
			backgroundValue: background.value,
			foregroundColor: foreground.color,
			backgroundColor: background.color
		};
	});

	return evaluateResolvedPairs(
		inputs,
		backdropColor,
		backdropTokenColor,
		options.reportUnresolved !== false
	);
}

// --- CSS metin taraması ------------------------------------------------------

interface ParsedDeclaration {
	property: string;
	value: string;
	line: number;
}

interface ParsedRule {
	selector: string;
	context: string;
	line: number;
	declarations: ParsedDeclaration[];
	isGroup: boolean;
}

function stripCssComments(css: string): string {
	return css.replace(/\/\*[\s\S]*?\*\//g, (comment) =>
		comment.replace(/[^\n]/g, " ")
	);
}

function skipQuoted(text: string, index: number, limit: number): number {
	const quote = text[index];
	let i = index + 1;
	while (i < limit) {
		if (text[i] === "\\") {
			i += 2;
			continue;
		}
		if (text[i] === quote) return i + 1;
		i++;
	}
	return limit;
}

function skipParens(text: string, index: number, limit: number): number {
	let depth = 0;
	let i = index;
	while (i < limit) {
		const ch = text[i];
		if (ch === '"' || ch === "'") {
			i = skipQuoted(text, i, limit);
			continue;
		}
		if (ch === "(") depth++;
		else if (ch === ")") {
			depth--;
			if (depth === 0) return i + 1;
		}
		i++;
	}
	return limit;
}

function lineAt(text: string, index: number): number {
	let line = 1;
	const end = Math.min(index, text.length);
	for (let i = 0; i < end; i++) {
		if (text[i] === "\n") line++;
	}
	return line;
}

function normalizeSelector(selector: string): string {
	return selector.replace(/\s+/g, " ").trim();
}

function splitTopLevel(text: string, delimiter: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let start = 0;
	let i = 0;
	while (i < text.length) {
		const ch = text[i];
		if (ch === '"' || ch === "'") {
			i = skipQuoted(text, i, text.length);
			continue;
		}
		if (ch === "(") depth++;
		else if (ch === ")") depth = Math.max(0, depth - 1);
		else if (ch === delimiter && depth === 0) {
			parts.push(text.slice(start, i));
			start = i + 1;
		}
		i++;
	}
	parts.push(text.slice(start));
	return parts;
}

function findTopLevelColon(text: string): number {
	let depth = 0;
	let i = 0;
	while (i < text.length) {
		const ch = text[i];
		if (ch === '"' || ch === "'") {
			i = skipQuoted(text, i, text.length);
			continue;
		}
		if (ch === "(") depth++;
		else if (ch === ")") depth = Math.max(0, depth - 1);
		else if (ch === ":" && depth === 0) return i;
		i++;
	}
	return -1;
}

function parseDeclarations(css: string, start: number, end: number): ParsedDeclaration[] {
	const body = css.slice(start, end);
	const declarations: ParsedDeclaration[] = [];
	let offset = 0;
	for (const chunk of splitTopLevel(body, ";")) {
		const chunkStart = offset;
		offset += chunk.length + 1;
		if (!chunk.trim()) continue;
		if (chunk.trim().startsWith("@")) continue;
		const colon = findTopLevelColon(chunk);
		if (colon === -1) continue;
		const property = chunk.slice(0, colon).trim().toLowerCase();
		const value = chunk.slice(colon + 1).trim();
		if (!property) continue;
		const leading = chunk.length - chunk.trimStart().length;
		declarations.push({
			property,
			value,
			line: lineAt(css, start + chunkStart + leading)
		});
	}
	return declarations;
}

const TRANSPARENT_AT_RULES =
	/^@(?:media|supports|container|layer|scope|document)\b/i;
const KEYFRAMES_AT_RULE = /^@(?:-[a-z]+-)?keyframes\b/i;

function parseRules(
	css: string,
	start: number,
	end: number,
	context: string,
	out: ParsedRule[]
): void {
	let i = start;
	while (i < end) {
		while (i < end && (/\s/.test(css[i]) || css[i] === ";")) i++;
		if (i >= end) break;
		const preludeStart = i;
		let j = i;
		let terminator = "";
		while (j < end) {
			const ch = css[j];
			if (ch === '"' || ch === "'") {
				j = skipQuoted(css, j, end);
				continue;
			}
			if (ch === "(") {
				j = skipParens(css, j, end);
				continue;
			}
			if (ch === "{") {
				terminator = "{";
				break;
			}
			if (ch === ";") {
				terminator = ";";
				break;
			}
			if (ch === "}") {
				terminator = "}";
				break;
			}
			j++;
		}
		if (terminator !== "{") {
			i = terminator === ";" ? j + 1 : j + 1;
			if (terminator === "") break;
			continue;
		}

		let k = j + 1;
		let depth = 1;
		while (k < end && depth > 0) {
			const ch = css[k];
			if (ch === '"' || ch === "'") {
				k = skipQuoted(css, k, end);
				continue;
			}
			if (ch === "{") depth++;
			else if (ch === "}") {
				depth--;
				if (depth === 0) break;
			}
			k++;
		}

		const prelude = css.slice(preludeStart, j).trim();
		const bodyStart = j + 1;
		const bodyEnd = Math.min(k, end);
		const line = lineAt(css, preludeStart);

		if (TRANSPARENT_AT_RULES.test(prelude)) {
			parseRules(css, bodyStart, bodyEnd, `${context}|${normalizeSelector(prelude)}`, out);
		} else if (KEYFRAMES_AT_RULE.test(prelude)) {
			out.push({
				selector: normalizeSelector(prelude),
				context,
				line,
				declarations: [],
				isGroup: true
			});
			parseRules(css, bodyStart, bodyEnd, `${context}|${normalizeSelector(prelude)}`, out);
		} else {
			out.push({
				selector: normalizeSelector(prelude),
				context,
				line,
				declarations: parseDeclarations(css, bodyStart, bodyEnd),
				isGroup: false
			});
		}
		i = k + 1;
	}
}

const COLOR_PROPERTIES = new Set([
	"color",
	"background",
	"background-color",
	"border",
	"border-color",
	"border-top",
	"border-right",
	"border-bottom",
	"border-left",
	"border-top-color",
	"border-right-color",
	"border-bottom-color",
	"border-left-color",
	"outline",
	"outline-color",
	"text-decoration",
	"text-decoration-color",
	"text-emphasis-color",
	"caret-color",
	"column-rule",
	"column-rule-color",
	"fill",
	"stroke",
	"stop-color",
	"flood-color",
	"lighting-color",
	"accent-color",
	"scrollbar-color"
]);

function isColorProperty(property: string): boolean {
	return COLOR_PROPERTIES.has(property);
}

function splitTopLevelWhitespace(value: string): string[] {
	const tokens: string[] = [];
	let depth = 0;
	let current = "";
	let i = 0;
	while (i < value.length) {
		const ch = value[i];
		if (ch === '"' || ch === "'") {
			const next = skipQuoted(value, i, value.length);
			current += value.slice(i, next);
			i = next;
			continue;
		}
		if (ch === "(") {
			depth++;
			current += ch;
		} else if (ch === ")") {
			depth = Math.max(0, depth - 1);
			current += ch;
		} else if (/\s/.test(ch) && depth === 0) {
			if (current) {
				tokens.push(current);
				current = "";
			}
		} else {
			current += ch;
		}
		i++;
	}
	if (current) tokens.push(current);
	return tokens;
}

function isUnresolvedColorValue(rawValue: string): boolean {
	let value = rawValue.trim();
	value = value.replace(/\s*!important\s*$/i, "").trim();
	if (!value) return false;
	if (/var\(/i.test(value)) return false; // var() ayrıca bilinmeyen token olarak denetlenir
	if (/^[a-z-]+\(/i.test(value) && !/^(?:rgba?|hsla?)\(/i.test(value)) return false;

	const tokens = splitTopLevelWhitespace(value);
	const candidates = tokens.filter((token) => {
		const lowered = token.toLowerCase();
		return lowered.startsWith("#") || /^(?:rgba?|hsla?)\(/i.test(token);
	});
	if (candidates.length === 0) {
		// Çıplak "rgb(...) / hsl(...)" dışındaki adlandırılmış renk ve anahtar
		// kelimeler (inherit, currentColor, rebeccapurple, auto...) geçerlidir.
		return false;
	}
	return candidates.some((token) => parseColor(token) === null);
}

function extractVarNames(value: string): string[] {
	const names: string[] = [];
	const regex = /var\(\s*(--[A-Za-z0-9_-]+)/g;
	let match: RegExpExecArray | null;
	while ((match = regex.exec(value)) !== null) names.push(match[1]);
	return names;
}

/** CSS metnini tarar; kalite ve erişilebilirlik sorunlarını satır numarasıyla döndürür. */
export function analyzeCss(css: string, options: CssAnalysisOptions = {}): CssAnalysisResult {
	const clean = stripCssComments(typeof css === "string" ? css : "");
	const rules: ParsedRule[] = [];
	parseRules(clean, 0, clean.length, "", rules);

	const knownTokens = new Set<string>(
		options.knownTokens ?? FDS_TOKENS.map((token) => token.name)
	);
	for (const rule of rules) {
		for (const declaration of rule.declarations) {
			if (declaration.property.startsWith("--")) knownTokens.add(declaration.property);
		}
	}
	const importantLimit = options.importantLimit ?? 2;

	const issues: CssIssue[] = [];
	let declarationCount = 0;
	let importantCount = 0;
	let emptyRuleCount = 0;
	let duplicateRuleCount = 0;
	let unresolvedColorCount = 0;
	const firstImportantLine: number | null = null;
	const unknownTokens: string[] = [];
	const unknownTokenIssues = new Map<string, CssIssue>();
	const unresolvedIssues: CssIssue[] = [];
	const duplicateGroups = new Map<string, ParsedRule[]>();
	const emptyRules: ParsedRule[] = [];

	for (const rule of rules) {
		if (rule.isGroup) continue;
		declarationCount += rule.declarations.length;
		if (rule.declarations.length === 0) {
			emptyRules.push(rule);
			emptyRuleCount++;
		}

		const signatureParts: string[] = [];
		for (const declaration of rule.declarations) {
			signatureParts.push(
				`${declaration.property}:${declaration.value.replace(/\s+/g, " ").trim()}`
			);
			const importantMatches = declaration.value.match(/!\s*important\b/gi);
			if (importantMatches) importantCount += importantMatches.length;

			for (const token of extractVarNames(declaration.value)) {
				if (knownTokens.has(token)) continue;
				if (!unknownTokens.includes(token)) unknownTokens.push(token);
				if (!unknownTokenIssues.has(token)) {
					const issue: CssIssue = {
						kind: "unknown-token",
						severity: "warning",
						message: `Bilinmeyen CSS token'ı kullanılıyor: ${token}. Yazım hatası olabilir ya da token bu temada tanımlı değil.`,
						line: declaration.line,
						property: declaration.property,
						token
					};
					unknownTokenIssues.set(token, issue);
					issues.push(issue);
				}
			}

			if (
				!declaration.property.startsWith("--") &&
				isColorProperty(declaration.property) &&
				isUnresolvedColorValue(declaration.value)
			) {
				unresolvedColorCount++;
				unresolvedIssues.push({
					kind: "unresolved-color",
					severity: "warning",
					message: `${rule.selector} içindeki ${declaration.property} değeri geçerli bir renk değil: ${declaration.value}`,
					line: declaration.line,
					selector: rule.selector,
					property: declaration.property,
					value: declaration.value
				});
			}
		}

		if (rule.declarations.length > 0) {
			const key = `${rule.context}\u0000${rule.selector}\u0000${signatureParts.join(";")}`;
			const list = duplicateGroups.get(key) ?? [];
			list.push(rule);
			duplicateGroups.set(key, list);
		}
	}

	// !important: eşik aşıldıysa tek toplu uyarı.
	let importantFallbackLine = 1;
	if (importantCount > 0) {
		// İlk !important bildiriminin satırını bul.
		outer: for (const rule of rules) {
			for (const declaration of rule.declarations) {
				if (/!\s*important\b/i.test(declaration.value)) {
					importantFallbackLine = declaration.line;
					break outer;
				}
			}
		}
	}
	if (importantCount > importantLimit) {
		issues.push({
			kind: "important",
			severity: "warning",
			message: `CSS'te ${importantCount} adet !important kullanılmış (izin verilen en fazla ${importantLimit}). Tema stillerini ezmek yerine token tercih edin.`,
			line: firstImportantLine ?? importantFallbackLine,
			count: importantCount
		});
	}

	for (const rule of emptyRules) {
		issues.push({
			kind: "empty-rule",
			severity: "warning",
			message: `Boş kural: ${rule.selector}. İçinde bildirim yok; temizlenebilir.`,
			line: rule.line,
			selector: rule.selector,
			count: 1
		});
	}

	for (const [, list] of duplicateGroups) {
		if (list.length < 2) continue;
		const extra = list.length - 1;
		duplicateRuleCount += extra;
		issues.push({
			kind: "duplicate-rule",
			severity: "warning",
			message: `${list[0].selector} kuralı aynı bağlamda ${list.length} kez tekrarlanıyor.`,
			line: list[1].line,
			selector: list[0].selector,
			count: list.length
		});
	}

	for (const issue of unresolvedIssues) issues.push(issue);

	// Bulguları satır sırasına göre sırala (tür içi kararlılık korunur).
	issues.sort((a, b) => a.line - b.line);

	const summary: CssAnalysisSummary = {
		ruleCount: rules.length,
		declarationCount,
		importantCount,
		emptyRuleCount,
		duplicateRuleCount,
		unknownTokens,
		unresolvedColorCount,
		issueCount: issues.length
	};
	return { summary, issues };
}

// --- Renk körlüğü simülasyonu ------------------------------------------------

interface ColorBlindnessSpec {
	first: number;
	second: number;
	// Üçüncü ağırlık 1 - first - second olarak hesaplanır ki satır toplamı
	// kayan nokta sınırında tam 1 olsun.
	secondRow: [number, number];
	thirdRow: [number, number];
}

const COLOR_BLINDNESS_SPECS: Record<ColorBlindnessType, ColorBlindnessSpec> = {
	protanopia: {
		first: 0.152286,
		second: 1.052583,
		secondRow: [0.114503, 0.786281],
		thirdRow: [-0.003882, -0.048116]
	},
	deuteranopia: {
		first: 0.367322,
		second: 0.860646,
		secondRow: [0.280085, 0.672501],
		thirdRow: [-0.01182, 0.04294]
	},
	tritanopia: {
		first: 1.255528,
		second: -0.076749,
		secondRow: [-0.078411, 0.930809],
		thirdRow: [0.004733, 0.691367]
	},
	achromatopsia: {
		first: 0.2126,
		second: 0.7152,
		secondRow: [0.2126, 0.7152],
		thirdRow: [0.2126, 0.7152]
	}
};

function makeMatrixRow(a: number, b: number): number[] {
	const c = 1 - a - b;
	return [a, b, c, 0, 0];
}

/** 4x5 `feColorMatrix` değeri; her çağrı bağımsız kopya döndürür. */
export function colorBlindnessMatrix(type: ColorBlindnessType): number[][] {
	const spec = COLOR_BLINDNESS_SPECS[type];
	if (!spec) throw new Error(`Bilinmeyen renk körlüğü türü: ${String(type)}`);
	return [
		makeMatrixRow(spec.first, spec.second),
		makeMatrixRow(spec.secondRow[0], spec.secondRow[1]),
		makeMatrixRow(spec.thirdRow[0], spec.thirdRow[1]),
		[0, 0, 0, 1, 0]
	];
}

/** Matrisi `feColorMatrix` `values` özniteliği için boşluklu metne çevirir. */
export function colorBlindnessMatrixValues(type: ColorBlindnessType): string {
	return colorBlindnessMatrix(type)
		.flat()
		.map((value) => {
			// -0 girintisini ve gereksiz ondalık gürültüsünü temizle.
			const normalized = Object.is(value, -0) ? 0 : value;
			return String(Number(normalized.toFixed(10)));
		})
		.join(" ");
}

/** Simülasyon filtresinin deterministik SVG id'si. */
export function colorBlindnessFilterId(type: ColorBlindnessType): string {
	if (!COLOR_BLINDNESS_SPECS[type]) {
		throw new Error(`Bilinmeyen renk körlüğü türü: ${String(type)}`);
	}
	return `oa-colorblind-${type}`;
}

/** Önizlemeye uygulanacak SVG `feColorMatrix` filtresi. */
export function colorBlindnessFilter(type: ColorBlindnessType): string {
	const id = colorBlindnessFilterId(type);
	const values = colorBlindnessMatrixValues(type);
	return `<filter id="${id}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${values}" /></filter>`;
}

// --- Erişilebilir renk önerisi ----------------------------------------------

function clampByte(value: number): number {
	return clamp(Math.round(value), 0, 255);
}

function rgbToHex(rgb: { r: number; g: number; b: number }): string {
	return `#${rgb.r.toString(16).padStart(2, "0")}${rgb.g.toString(16).padStart(2, "0")}${rgb.b
		.toString(16)
		.padStart(2, "0")}`;
}

function ratioAgainstBackground(rgb: { r: number; g: number; b: number }, bg: Rgba): number {
	const fgRgba: Rgba = { ...rgb, a: 1 };
	const effectiveBg = bg.a < 1 ? compositeOver(bg, { r: 255, g: 255, b: 255, a: 1 }) : bg;
	return ratioFromLuminance(luminanceOfRgba(fgRgba), luminanceOfRgba(effectiveBg));
}

interface SearchResult {
	found: boolean;
	hex: string;
	contrast: number;
	steps: number;
}

function searchTowardEndpoint(
	start: { r: number; g: number; b: number },
	endpoint: { r: number; g: number; b: number },
	bg: Rgba,
	target: number
): SearchResult {
	const STEPS = 1024;
	const at = (step: number) => {
		const t = step / STEPS;
		return {
			r: clampByte(start.r + (endpoint.r - start.r) * t),
			g: clampByte(start.g + (endpoint.g - start.g) * t),
			b: clampByte(start.b + (endpoint.b - start.b) * t)
		};
	};
	const endpointContrast = ratioAgainstBackground(endpoint, bg);
	if (endpointContrast < target) {
		return { found: false, hex: rgbToHex(endpoint), contrast: endpointContrast, steps: STEPS };
	}
	let lo = 0;
	let hi = STEPS;
	while (lo < hi) {
		const mid = Math.floor((lo + hi) / 2);
		if (ratioAgainstBackground(at(mid), bg) >= target) hi = mid;
		else lo = mid + 1;
	}
	// Yuvarlama nedeniyle sınırın hemen dışında kalınabildiği için birkaç adım ileri tara.
	let step = lo;
	let candidate = at(step);
	let contrast = ratioAgainstBackground(candidate, bg);
	while (contrast < target && step < STEPS) {
		step++;
		candidate = at(step);
		contrast = ratioAgainstBackground(candidate, bg);
	}
	return { found: contrast >= target, hex: rgbToHex(candidate), contrast, steps: step };
}

/**
 * Verilen ön plan rengini arka plan üzerinde hedef kontrast oranına taşıyan
 * en yakın opak hex rengi bulur. Zaten hedefi geçiyorsa rengin hex karşılığını
 * döndürür; hedef hiçbir yönde ulaşılamıyorsa daha yüksek kontrast veren ucu
 * (siyah ya da beyaz) döndürür. Geçersiz girdide null.
 */
export function suggestAccessibleColor(
	foreground: ColorInput,
	background: ColorInput,
	targetRatio = 4.5
): string | null {
	const fg = toRgba(foreground);
	const bg = toRgba(background);
	if (!fg || !bg) return null;
	const start = { r: fg.r, g: fg.g, b: fg.b };
	const current = contrastRatio(colorToHex(fg), background);
	if (current >= targetRatio) return colorToHex({ ...fg, a: 1 });

	const black = { r: 0, g: 0, b: 0 };
	const white = { r: 255, g: 255, b: 255 };
	const towardBlack = searchTowardEndpoint(start, black, bg, targetRatio);
	const towardWhite = searchTowardEndpoint(start, white, bg, targetRatio);

	if (towardBlack.found && towardWhite.found) {
		return towardBlack.steps <= towardWhite.steps ? towardBlack.hex : towardWhite.hex;
	}
	if (towardBlack.found) return towardBlack.hex;
	if (towardWhite.found) return towardWhite.hex;

	// Ulaşılamayan hedef: daha yüksek kontrastlı uç (ör. gri zemin üzerinde siyah).
	return ratioAgainstBackground(black, bg) >= ratioAgainstBackground(white, bg)
		? "#000000"
		: "#ffffff";
}
