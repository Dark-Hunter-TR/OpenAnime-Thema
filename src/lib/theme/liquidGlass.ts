/**
 * Liquid Glass (Apple'ın iOS 26 / macOS 26 cam materyali) — üç kademeli
 * CSS geri dönüşü ve canlı JS kırılma/animasyon motoru.
 *
 * Referanslar:
 *   - https://liquidglassdesign.com/blog/liquid-glass-css-svg
 *   - https://liquidglassdesign.com/blog/liquid-glass-web-performance-fallbacks
 *   - https://developer.apple.com/design/human-interface-guidelines/materials
 *
 * Katmanlar:
 *
 *   0. **Katı panel** — JS/backdrop-filter yoksa, azaltılmış saydamlık/yüksek
 *      kontrast/forced-colors istendiğinde veya kullanıcı katı panelleri
 *      seçtiğinde.
 *   1. **CSS cam geri dönüşü** — her tarayıcıda çalışır: tint, blur + saturate,
 *      prizmatik ışık katmanı, parlak rim, hairline ve yumuşak gölge.
 *   2. **Canlı JS motoru** (Chromium / WebView2 / OpenAnime Desktops):
 *      - SVG feImage + feDisplacementMap ile gerçek kenar kırılması,
 *      - imleci yumuşak yay ile takip eden prizmatik cam lens,
 *      - cam yüzeylerde imlece göre hareket eden ışık ve prizma akışı,
 *      - buton/arama kontrollerinde hover lift + basma yayı (spring),
 *      - Reduced Motion / Transparency / Contrast / forced-colors desteği.
 *
 * Editör önizlemesi (WebView2) ve script çalıştırabilen kullanıcının kendi
 * OpenAnime Desktops uygulaması tier 2'yi görür; openani.me web sitesi ve
 * resmi OpenAnime Desktop uygulaması CSS fallback'ini görür.
 */

import { toCssColor } from "$lib/theme/customization";
import type { ColorState } from "$lib/theme/defaults";

export type LiquidGlassTargetId =
	| "chrome"
	| "sidebar"
	| "overlays"
	| "player"
	| "controls"
	| "cards"
	| "switches"
	| "selections";

export interface LiquidGlassState {
	on: boolean;
	/** Kullanıcı saydamlıktan bağımsız olarak katı panelleri zorlar. */
	solid: boolean;
	/** İmleci takip eden etkileşimli cam lens (JS). */
	lens: boolean;
	tint: ColorState;
	/** Parlak zeminde okunabilirlik için koyu karartma (0–35). */
	dim: number;
	/** CSS `blur()` değeri (px). */
	blur: number;
	/** CSS `saturate()` değeri (%). */
	saturate: number;
	/** `feDisplacementMap` scale değeri (px). */
	refract: number;
	/** Kenardan içeri doğru kırılma bölgesinin genişliği (px). */
	bezel: number;
	/** Kenar / ışık parlaması yoğunluğu (0–100). */
	specular: number;
	targets: Record<LiquidGlassTargetId, boolean>;
}

export interface LiquidGlassPreset {
	id: "regular" | "clear" | "tinted";
	name: string;
	hint: string;
	values: Pick<
		LiquidGlassState,
		"tint" | "dim" | "blur" | "saturate" | "refract" | "bezel" | "specular"
	>;
}

export interface LiquidGlassTargetGroup {
	id: LiquidGlassTargetId;
	label: string;
	hint: string;
	selector: string;
	/** Büyük/Regular yüzey mi? Daha opak tint ve daha derin gölge alır. */
	regular: boolean;
	/** Basınca/hover'da yaylanan etkileşimli kontrol mü? */
	pressable?: boolean;
	/** Kart başlığı gibi alta ekstra köşe yarıçapı gereken yüzey mi? */
	insetBottom?: boolean;
	/**
	 * Yüzey türü: normal cam paneller `surface`; anahtar/onay/radyo/seçim
	 * kontrolleri ayrı güvenli kurallar ve canlı JS etkileşimi alır.
	 */
	kind?: "surface" | "switch" | "selection";
	/**
	 * CSS geri dönüşünde kullanılacak seçici. Canlı JS'in işaretlediği
	 * (`data-oa-lg="1"`) öğelerle sınırlamak için kullanılır; ör. 160+ kartın
	 * tamamına backdrop-filter uygulanmasını engeller.
	 */
	cssSelector?: string;
}

export const LIQUID_GLASS_TARGET_GROUPS: LiquidGlassTargetGroup[] = [
	{
		id: "chrome",
		label: "Üst çubuk",
		hint: "Topbar ve mobil topbar — geniş yüzey, Regular/daha opak cam",
		selector: ".topbar, .mobile-topbar",
		regular: true
	},
	{
		id: "sidebar",
		label: "Kenar çubuğu",
		hint: "Sol gezinme çubuğu — büyük yüzey, Regular/daha opak cam",
		selector: ".sidebar",
		regular: true
	},
	{
		id: "overlays",
		label: "Diyaloglar, menüler & flyout",
		hint: "Diyalog, menü, flyout ve playlist panelleri — form alanlarına dokunmaz",
		selector: ".content-dialog, .menu-flyout, .flyout, .playlist-flyout",
		regular: true
	},
	{
		id: "player",
		label: "Oynatıcı kontrolleri",
		hint: "Video üzerinde yüzen oynatma kontrol çubuğu — performans için dikkatli kullanın",
		selector: ".bottom-controls",
		regular: true
	},
	{
		id: "controls",
		label: "Butonlar & arama kutusu",
		hint: "Standart butonlar ve arama kutusu — imleçle parlar, basınca yaylanır",
		selector: ".button.style-standard, .text-box-container",
		cssSelector:
			'.button.style-standard[data-oa-lg="1"], .text-box-container[data-oa-lg="1"]',
		regular: false,
		pressable: true
	},
	{
		id: "cards",
		label: "Kart başlık camı",
		hint: "Kartın altındaki başlık panelini posterin üzerinde cam yapar; canlı JS görünür ilk 8 kartı seçer",
		selector: ".anime-card #content",
		cssSelector: '.anime-card #content[data-oa-lg="1"]',
		regular: false,
		insetBottom: true
	},
	{
		id: "switches",
		label: "Anahtarlar (switch)",
		hint: "Açma/kapama anahtarları — cam ray ve cam topuz; basılı tutup sürükleyerek veya tıklayarak değiştirin",
		selector: ".toggle-switch",
		regular: false,
		kind: "switch"
	},
	{
		id: "selections",
		label: "Seçimler (onay, radyo, sekme)",
		hint: "Onay kutuları, radyo düğmeleri, segment kontrolleri ve seçili menü öğeleri",
		selector:
			".checkbox, .radio-button, .segmented-control-button.selected, .list-item.selected, .combo-box-item.selected, .menu-flyout-item.selected, .calendar-view-item.selected",
		regular: false,
		kind: "selection"
	}
];

export const LIQUID_GLASS_PRESETS: LiquidGlassPreset[] = [
	{
		id: "regular",
		name: "Regular",
		hint: "Önerilen. Koyu zeminlerde ve parlak görsellerde beyaz metinle okunur dengeli dumanlı cam.",
		values: {
			tint: { hex: "#0b1220", alpha: 48 },
			dim: 0,
			blur: 8,
			saturate: 175,
			refract: 58,
			bezel: 22,
			specular: 88
		}
	},
	{
		id: "clear",
		name: "Clear",
		hint: "Daha berrak ve güçlü kırılmalı; parlak zeminde karartmayı artırın.",
		values: {
			tint: { hex: "#0b1220", alpha: 32 },
			dim: 0,
			blur: 2,
			saturate: 185,
			refract: 78,
			bezel: 26,
			specular: 96
		}
	},
	{
		id: "tinted",
		name: "Tinted",
		hint: "Vurgulu, renkli cam. Yalnızca birincil eylem veya durum göstergesi için.",
		values: {
			tint: { hex: "#173b6b", alpha: 50 },
			dim: 0,
			blur: 12,
			saturate: 190,
			refract: 52,
			bezel: 22,
			specular: 86
		}
	}
];

export const DEFAULT_LIQUID_GLASS: LiquidGlassState = {
	on: false,
	solid: false,
	lens: true,
	tint: { hex: "#0b1220", alpha: 48 },
	dim: 0,
	blur: 8,
	saturate: 175,
	refract: 58,
	bezel: 22,
	specular: 88,
	targets: {
		chrome: true,
		sidebar: true,
		overlays: true,
		player: true,
		controls: true,
		cards: true,
		switches: true,
		selections: true
	}
};

/** CSS (token + fallback) ve Rust emit'in paylaştığı özel değişken adları. */
export const GLASS_TOKEN_NAMES = [
	"--oa-liquid-glass-enabled",
	"--oa-liquid-glass-solid",
	"--oa-liquid-glass-lens",
	"--oa-liquid-glass-tint",
	"--oa-liquid-glass-tint-regular",
	"--oa-liquid-glass-dim",
	"--oa-liquid-glass-blur",
	"--oa-liquid-glass-saturate",
	"--oa-liquid-glass-edge",
	"--oa-liquid-glass-specular",
	"--oa-liquid-glass-sheen",
	"--oa-liquid-glass-hairline",
	"--oa-liquid-glass-shadow",
	"--oa-liquid-glass-shadow-regular",
	"--oa-liquid-glass-solid-bg",
	"--oa-liquid-glass-refract-scale",
	"--oa-liquid-glass-bezel"
] as const;

/** Canlı motorun basınca/hover'da yaylanacak cam kontrolleri. */
export const LIQUID_GLASS_PRESSABLE_SELECTOR =
	".button, .text-box-container, .icon-button, .list-item";

export function liquidGlassRuleSelector(target: LiquidGlassTargetGroup): string {
	return target.cssSelector ?? target.selector;
}

function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
}

function alphaPercentToWhite(percent: number): string {
	const a = clamp(percent, 0, 100) / 100;
	return `rgba(255, 255, 255, ${Number(a.toFixed(2))})`;
}

export function liquidGlassSelector(state: LiquidGlassState): string {
	return LIQUID_GLASS_TARGET_GROUPS.filter((target) => {
		if (!state.targets[target.id]) return false;
		// Switch ve seçim kontrolleri generic backdrop-filter motoruna girmez;
		// canlı JS'te kendi güvenli stilleri ve sürükleme davranışlarıyla ele alınır.
		return target.kind !== "switch" && target.kind !== "selection";
	})
		.map((target) => target.selector)
		.join(", ");
}

export function liquidGlassPresetValues(
	preset: LiquidGlassPreset["id"]
): LiquidGlassPreset["values"] {
	const found = LIQUID_GLASS_PRESETS.find((item) => item.id === preset) ?? LIQUID_GLASS_PRESETS[0];
	return structuredClone(found.values);
}

/**
 * Cam efektinin CSS katmanı ve katı fallback için token değerleri.
 * Bölüm kapalıyken boş nesne döner; `ADV_TOKEN_KEYS` sayesinde kapatılınca
 * eski token'lar `doc.tokenOverrides`'tan temizlenir.
 */
export function buildLiquidGlassTokens(state: LiquidGlassState): Record<string, string> {
	if (!state.on) return {};
	const tint = toCssColor(state.tint.hex, state.tint.alpha) ?? "rgba(11, 18, 32, 0.48)";
	const tintRegular =
		toCssColor(state.tint.hex, clamp(state.tint.alpha + 12, 0, 80)) ??
		"rgba(11, 18, 32, 0.60)";
	const dimAlpha = clamp(state.dim, 0, 35) / 100;
	const specular = clamp(state.specular, 0, 100);
	const edge = specular * 0.6;

	return {
		"--oa-liquid-glass-enabled": "1",
		"--oa-liquid-glass-solid": state.solid ? "1" : "0",
		"--oa-liquid-glass-lens": state.lens ? "1" : "0",
		"--oa-liquid-glass-tint": tint,
		"--oa-liquid-glass-tint-regular": tintRegular,
		"--oa-liquid-glass-dim": `rgba(0, 0, 0, ${Number(dimAlpha.toFixed(2))})`,
		"--oa-liquid-glass-blur": `${clamp(state.blur, 0, 24)}px`,
		"--oa-liquid-glass-saturate": `${clamp(state.saturate, 100, 200)}%`,
		"--oa-liquid-glass-edge": alphaPercentToWhite(edge),
		"--oa-liquid-glass-specular": alphaPercentToWhite(specular),
		"--oa-liquid-glass-sheen": alphaPercentToWhite(specular * 0.4),
		"--oa-liquid-glass-hairline": "rgba(0, 0, 0, 0.2)",
		"--oa-liquid-glass-shadow": "0 10px 30px rgba(0, 0, 0, 0.24)",
		"--oa-liquid-glass-shadow-regular": "0 16px 44px rgba(0, 0, 0, 0.32)",
		"--oa-liquid-glass-solid-bg": "var(--fds-solid-background-base, #202020)",
		"--oa-liquid-glass-refract-scale": String(clamp(state.refract, 0, 120)),
		"--oa-liquid-glass-bezel": `${clamp(state.bezel, 0, 48)}px`
	};
}

/**
 * CSS-only ortamlarda görünen cam geri dönüşü. JS motoru çalıştığında canlı
 * stil bu katmanın üzerine imleç ışığı + prizma animasyonu ekler.
 */
export function buildLiquidGlassRules(state: LiquidGlassState): Record<string, string> {
	if (!state.on) return {};
	const rules: Record<string, string> = {};

	for (const target of LIQUID_GLASS_TARGET_GROUPS) {
		if (!state.targets[target.id]) continue;
		const selector = liquidGlassRuleSelector(target);
		const kind = target.kind ?? "surface";

		// Anahtar ve seçim kontrolleri: site state renklerini (checked accent,
		// seçili satır zemini) ASLA ezme; sadece cam yüzey/kenar/parlama ekle.
		if (kind === "switch" || kind === "selection") {
			if (state.solid) {
				rules[selector] =
					"background-image: none !important; " +
					"-webkit-backdrop-filter: none !important; " +
					"backdrop-filter: none !important; " +
					"border-color: var(--oa-liquid-glass-edge) !important; " +
					"box-shadow: none !important;";
				continue;
			}
			if (kind === "switch") {
				rules[selector] = [
					"-webkit-backdrop-filter: blur(var(--oa-liquid-glass-blur)) saturate(var(--oa-liquid-glass-saturate)) !important;",
					"backdrop-filter: blur(var(--oa-liquid-glass-blur)) saturate(var(--oa-liquid-glass-saturate)) !important;",
					"border-color: var(--oa-liquid-glass-edge) !important;",
					"box-shadow: inset 0 1px 0 var(--oa-liquid-glass-specular), inset 0 -1px 0 var(--oa-liquid-glass-edge), inset 0 0 0 1px var(--oa-liquid-glass-edge), 0 2px 10px rgba(0, 0, 0, 0.28) !important;"
				].join(" ");
				continue;
			}
			rules[selector] = [
				"background-image: radial-gradient(120% 160% at 25% 0%, var(--oa-liquid-glass-sheen), transparent 55%), linear-gradient(118deg, rgba(120, 220, 255, 0.12) 0%, transparent 30%, rgba(255, 120, 220, 0.10) 55%, transparent 78%, rgba(130, 255, 220, 0.12) 100%) !important;",
				"-webkit-backdrop-filter: blur(var(--oa-liquid-glass-blur)) saturate(var(--oa-liquid-glass-saturate)) !important;",
				"backdrop-filter: blur(var(--oa-liquid-glass-blur)) saturate(var(--oa-liquid-glass-saturate)) !important;",
				"border-color: var(--oa-liquid-glass-edge) !important;",
				"box-shadow: inset 0 1px 0 var(--oa-liquid-glass-specular), inset 0 -1px 0 var(--oa-liquid-glass-edge), inset 0 0 0 1px var(--oa-liquid-glass-edge), 0 2px 12px rgba(0, 0, 0, 0.24) !important;"
			].join(" ");
			continue;
		}

		const tint = state.solid
			? "var(--oa-liquid-glass-solid-bg)"
			: target.regular
				? "var(--oa-liquid-glass-tint-regular)"
				: "var(--oa-liquid-glass-tint)";
		const shadow = target.regular
			? "var(--oa-liquid-glass-shadow-regular)"
			: "var(--oa-liquid-glass-shadow)";

		const parts: string[] = [`background-color: ${tint} !important;`];

		if (state.solid) {
			parts.push(
				"background-image: none !important;",
				"-webkit-backdrop-filter: none !important;",
				"backdrop-filter: none !important;"
			);
		} else {
			parts.push(
				"background-image: " +
					"radial-gradient(130% 170% at 25% 0%, var(--oa-liquid-glass-sheen), transparent 55%), " +
					"linear-gradient(118deg, rgba(120, 220, 255, 0.08) 0%, transparent 24%, rgba(255, 255, 255, 0.06) 36%, rgba(255, 120, 220, 0.08) 52%, transparent 70%, rgba(130, 255, 220, 0.08) 100%), " +
					"linear-gradient(var(--oa-liquid-glass-dim), var(--oa-liquid-glass-dim)) !important;",
				"-webkit-backdrop-filter: blur(var(--oa-liquid-glass-blur)) saturate(var(--oa-liquid-glass-saturate)) !important;",
				"backdrop-filter: blur(var(--oa-liquid-glass-blur)) saturate(var(--oa-liquid-glass-saturate)) !important;"
			);
		}

		parts.push(
			"border-color: var(--oa-liquid-glass-edge) !important;",
			"box-shadow: " +
				"inset 0 1px 0 var(--oa-liquid-glass-specular), " +
				"inset 0 -1px 0 var(--oa-liquid-glass-edge), " +
				"inset 1.5px 1px 0 rgba(150, 225, 255, 0.28), " +
				"inset -1.5px -1px 0 rgba(255, 160, 235, 0.22), " +
				"inset 0 0 0 1px var(--oa-liquid-glass-edge), " +
				"0 0 0 1px var(--oa-liquid-glass-hairline), " +
				`${shadow} !important;`
		);

		if (target.insetBottom) {
			parts.push(
				"border-radius: 0 0 var(--fds-overlay-corner-radius, 8px) var(--fds-overlay-corner-radius, 8px) !important;"
			);
		}

		rules[selector] = parts.join(" ");
	}

	return rules;
}

/**
 * JS motorunun enjekte ettiği canlı stil. İmleç takip eden ışık, sürekli
 * prizma akışı, hover/basma yayları ve cam lens burada tanımlı.
 */
const LIVE_STYLE_CSS = `
html body [data-oa-lg="1"] {
  background-image:
    radial-gradient(130% 180% at var(--oa-lg-px, 28%) var(--oa-lg-py, 0%), rgba(255, 255, 255, var(--oa-lg-glow, 0.18)) 0%, rgba(255, 255, 255, 0) 46%),
    linear-gradient(118deg, rgba(140, 220, 255, 0.08) 0%, rgba(255, 255, 255, 0.015) 20%, rgba(255, 255, 255, 0.06) 38%, rgba(255, 150, 225, 0.07) 55%, rgba(255, 255, 255, 0.015) 70%, rgba(150, 255, 230, 0.08) 100%),
    linear-gradient(var(--oa-liquid-glass-dim, transparent), var(--oa-liquid-glass-dim, transparent)) !important;
  background-size: 100% 100%, 240% 240%, 100% 100% !important;
  background-position: 0 0, var(--oa-lg-prism, 0% 50%), 0 0 !important;
  background-repeat: no-repeat !important;
  border-color: rgba(255, 255, 255, 0.42) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.85),
    inset 0 -1px 0 rgba(255, 255, 255, 0.18),
    inset 1.5px 1px 0 rgba(150, 225, 255, 0.32),
    inset -1.5px -1px 0 rgba(255, 160, 235, 0.24),
    inset 0 0 0 1px rgba(255, 255, 255, 0.18),
    inset 0 0 28px rgba(255, 255, 255, 0.09),
    0 0 0 1px rgba(0, 0, 0, 0.32),
    0 0 28px rgba(130, 200, 255, 0.14),
    var(--oa-liquid-glass-shadow, 0 12px 32px rgba(0, 0, 0, 0.32)) !important;
}
html body [data-oa-lg="1"].oa-lg-fx {
  transition: box-shadow 0.4s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.35s ease, border-color 0.35s ease !important;
}
html body [data-oa-lg="1"].oa-lg-ambient {
  animation: oa-lg-prism-sweep 8s ease-in-out infinite !important;
}
@keyframes oa-lg-prism-sweep {
  0%, 100% { background-position: 0 0, 0% 50%, 0 0; }
  50% { background-position: 0 0, 100% 50%, 0 0; }
}
html body [data-oa-lg="1"].oa-lg-hover {
  border-color: rgba(255, 255, 255, 0.68) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 1),
    inset 0 -1px 0 rgba(180, 235, 255, 0.32),
    inset 2px 1px 0 rgba(150, 225, 255, 0.45),
    inset -2px -1px 0 rgba(255, 160, 235, 0.36),
    inset 0 0 0 1px rgba(255, 255, 255, 0.28),
    inset 0 0 34px rgba(255, 255, 255, 0.16),
    0 0 0 1px rgba(0, 0, 0, 0.3),
    0 0 34px rgba(135, 205, 255, 0.28),
    var(--oa-liquid-glass-shadow, 0 16px 42px rgba(0, 0, 0, 0.36)) !important;
}
html body [data-oa-lg="1"].oa-lg-pressable {
  will-change: transform;
  transition: box-shadow 0.4s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.35s ease, border-color 0.35s ease, transform 0.45s cubic-bezier(0.22, 1.4, 0.36, 1) !important;
}
html body [data-oa-lg="1"].oa-lg-pressable.oa-lg-hover {
  transform: translateY(-1px) scale(1.01) !important;
}
html body [data-oa-lg="1"].oa-lg-pressable.oa-lg-pressed {
  transform: scale(0.97) !important;
  box-shadow:
    inset 0 2px 6px rgba(255, 255, 255, 0.5),
    inset 0 0 0 1px rgba(255, 255, 255, 0.28),
    inset 0 0 30px rgba(255, 255, 255, 0.2),
    0 0 22px rgba(140, 210, 255, 0.32),
    var(--oa-liquid-glass-shadow, 0 6px 18px rgba(0, 0, 0, 0.32)) !important;
}
html[data-oa-lg-theme="light"] body [data-oa-lg="1"] {
  background-color: rgba(255, 255, 255, 0.24) !important;
  border-color: rgba(255, 255, 255, 0.62) !important;
}
#oa-lg-lens {
  position: fixed !important;
  left: 0 !important;
  top: 0 !important;
  width: 88px !important;
  height: 88px !important;
  margin: 0 !important;
  padding: 0 !important;
  border-radius: 50% !important;
  pointer-events: none !important;
  z-index: 2147483000 !important;
  opacity: 0;
  will-change: transform, opacity;
  transition: opacity 0.25s ease;
  background-image:
    radial-gradient(circle at 30% 24%, rgba(255, 255, 255, 0.56) 0%, rgba(255, 255, 255, 0) 24%),
    radial-gradient(circle at 72% 78%, rgba(255, 130, 220, 0.18) 0%, rgba(255, 255, 255, 0) 42%),
    radial-gradient(circle at 28% 78%, rgba(130, 225, 255, 0.18) 0%, rgba(255, 255, 255, 0) 44%),
    radial-gradient(circle at 50% 50%, rgba(8, 13, 24, 0.08) 0%, rgba(8, 13, 24, 0.22) 100%) !important;
  box-shadow:
    inset 0 1.5px 1.5px rgba(255, 255, 255, 0.88),
    inset 0 -1.5px 3px rgba(160, 225, 255, 0.38),
    inset 1.5px 0 2px rgba(255, 170, 235, 0.28),
    inset -1.5px 0 2px rgba(150, 255, 225, 0.28),
    inset 0 0 18px rgba(255, 255, 255, 0.12),
    0 0 0 1px rgba(255, 255, 255, 0.32),
    0 8px 26px rgba(0, 0, 0, 0.38),
    0 0 22px rgba(135, 205, 255, 0.22) !important;
}
#oa-lg-lens.oa-lg-lens-visible { opacity: 1; }
#oa-lg-lens.oa-lg-lens-pressed {
  box-shadow:
    inset 0 3px 8px rgba(255, 255, 255, 0.6),
    inset 0 0 34px rgba(255, 255, 255, 0.22),
    0 0 0 1px rgba(255, 255, 255, 0.5),
    0 8px 24px rgba(0, 0, 0, 0.38),
    0 0 42px rgba(140, 210, 255, 0.34) !important;
}

/* --- Liquid Glass anahtarlar (switch): cam ray + cam topuz + sürükleme --- */
html body input.oa-lg-switch {
  --oa-lg-sw-pos: 0;
  box-sizing: border-box !important;
  inline-size: 46px !important;
  block-size: 26px !important;
  width: 46px !important;
  height: 26px !important;
  border-radius: 999px !important;
  border: 1px solid rgba(255, 255, 255, 0.42) !important;
  background-color: rgba(11, 18, 32, 0.52) !important;
  background-image:
    radial-gradient(120% 140% at 24% 0%, rgba(255, 255, 255, 0.48), rgba(255, 255, 255, 0) 55%),
    linear-gradient(118deg, rgba(120, 220, 255, 0.26), rgba(255, 255, 255, 0) 30%, rgba(255, 120, 220, 0.22) 55%, rgba(255, 255, 255, 0) 78%, rgba(130, 255, 220, 0.26)) !important;
  -webkit-backdrop-filter: blur(6px) saturate(175%) !important;
  backdrop-filter: blur(6px) saturate(175%) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.85),
    inset 0 -1px 0 rgba(255, 255, 255, 0.2),
    inset 0 0 0 1px rgba(255, 255, 255, 0.18),
    0 2px 10px rgba(0, 0, 0, 0.35) !important;
  transition: background-color 0.3s ease, box-shadow 0.3s ease, border-color 0.3s ease !important;
  cursor: pointer !important;
  touch-action: none !important;
  position: relative !important;
}
html body input.oa-lg-switch:checked {
  --oa-lg-sw-pos: 1;
  background-color: #12233a !important;
  background-image:
    radial-gradient(120% 140% at 24% 0%, rgba(255, 255, 255, 0.48), rgba(255, 255, 255, 0) 55%),
    linear-gradient(118deg, color-mix(in srgb, var(--fds-accent-default, #3b82f6) 52%, transparent) 0%, rgba(255, 255, 255, 0) 38%, rgba(255, 120, 220, 0.16) 64%, rgba(255, 255, 255, 0) 84%, color-mix(in srgb, var(--fds-accent-default, #3b82f6) 52%, transparent) 100%) !important;
  border-color: rgba(255, 255, 255, 0.62) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.95),
    inset 0 -1px 0 rgba(255, 255, 255, 0.25),
    inset 0 0 0 1px rgba(255, 255, 255, 0.25),
    0 0 10px color-mix(in srgb, var(--fds-accent-default, #3b82f6) 32%, transparent),
    0 2px 10px rgba(0, 0, 0, 0.36) !important;
}
html body input.oa-lg-switch::before {
  box-sizing: border-box !important;
  content: "" !important;
  position: absolute !important;
  top: 50% !important;
  inset-inline-start: 2px !important;
  inline-size: 20px !important;
  block-size: 20px !important;
  width: 20px !important;
  height: 20px !important;
  margin: 0 !important;
  border-radius: 50% !important;
  background-color: rgba(235, 245, 255, 0.82) !important;
  background-image:
    radial-gradient(circle at 32% 26%, rgba(255, 255, 255, 0.95) 0%, rgba(255, 255, 255, 0.25) 32%, rgba(180, 205, 235, 0.35) 100%) !important;
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.95),
    inset 0 -1px 2px rgba(50, 80, 120, 0.5),
    inset 1px 0 2px rgba(255, 170, 235, 0.4),
    inset -1px 0 2px rgba(150, 255, 225, 0.4),
    0 2px 6px rgba(0, 0, 0, 0.45),
    0 0 0 1.5px rgba(8, 12, 22, 0.55) !important;
  transform: translateY(-50%) translateX(calc(var(--oa-lg-sw-pos, 0) * 22px)) !important;
  transition: transform 0.38s cubic-bezier(0.22, 1.6, 0.36, 1) !important;
}
html body input.oa-lg-switch.oa-lg-switch-pressed::before {
  inline-size: 22px !important;
  block-size: 22px !important;
  width: 22px !important;
  height: 22px !important;
  transition: transform 0.12s ease, width 0.15s ease, height 0.15s ease !important;
}
html body input.oa-lg-switch.oa-lg-switch-dragging::before {
  transition: none !important;
}
html body input.oa-lg-switch.oa-lg-switch-dragging {
  transition: none !important;
}

/* --- Liquid Glass seçimler: onay, radyo, segment, seçili menü/öğe --- */
html.oa-lg-selections-on body .checkbox,
html.oa-lg-selections-on body .radio-button {
  border-color: rgba(255, 255, 255, 0.5) !important;
  background-image:
    radial-gradient(circle at 30% 25%, rgba(255, 255, 255, 0.55), rgba(255, 255, 255, 0) 48%),
    linear-gradient(118deg, rgba(120, 220, 255, 0.25), rgba(255, 255, 255, 0) 35%, rgba(255, 120, 220, 0.22) 60%, rgba(255, 255, 255, 0) 82%, rgba(130, 255, 220, 0.25)) !important;
  -webkit-backdrop-filter: blur(4px) saturate(170%) !important;
  backdrop-filter: blur(4px) saturate(170%) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.9),
    inset 1px 1px 0 rgba(150, 225, 255, 0.35),
    inset -1px -1px 0 rgba(255, 160, 235, 0.28),
    0 0 0 1px rgba(255, 255, 255, 0.15),
    0 2px 8px rgba(0, 0, 0, 0.3) !important;
  transition: transform 0.28s cubic-bezier(0.22, 1.5, 0.36, 1), box-shadow 0.35s ease, background-color 0.3s ease !important;
}
html.oa-lg-selections-on body .checkbox:active,
html.oa-lg-selections-on body .radio-button:active {
  transform: scale(0.86) !important;
}
html.oa-lg-selections-on body .checkbox:checked,
html.oa-lg-selections-on body .radio-button:checked {
  background-color: var(--fds-accent-default, #3b82f6) !important;
  background-color: color-mix(in srgb, var(--fds-accent-default, #3b82f6) 68%, #0b1220 32%) !important;
  border-color: rgba(255, 255, 255, 0.65) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 1),
    inset 1px 1px 0 rgba(150, 225, 255, 0.45),
    inset -1px -1px 0 rgba(255, 160, 235, 0.35),
    0 0 0 1px rgba(255, 255, 255, 0.22),
    0 0 12px color-mix(in srgb, var(--fds-accent-default, #3b82f6) 50%, transparent),
    0 2px 10px rgba(0, 0, 0, 0.35) !important;
}
html.oa-lg-selections-on body .segmented-control-button {
  transition: transform 0.28s cubic-bezier(0.22, 1.5, 0.36, 1), background-color 0.3s ease, box-shadow 0.35s ease, color 0.25s ease !important;
}
html.oa-lg-selections-on body .segmented-control-button:active,
html.oa-lg-selections-on body .combo-box-item.selected:active,
html.oa-lg-selections-on body .menu-flyout-item.selected:active,
html.oa-lg-selections-on body .calendar-view-item.selected:active {
  transform: scale(0.96) !important;
}
html.oa-lg-selections-on body .segmented-control-button.selected,
html.oa-lg-selections-on body .list-item.selected,
html.oa-lg-selections-on body .combo-box-item.selected,
html.oa-lg-selections-on body .menu-flyout-item.selected,
html.oa-lg-selections-on body .calendar-view-item.selected {
  background-image:
    radial-gradient(130% 170% at 25% 0%, rgba(255, 255, 255, 0.34), rgba(255, 255, 255, 0) 55%),
    linear-gradient(118deg, rgba(120, 220, 255, 0.22), rgba(255, 255, 255, 0) 30%, rgba(255, 120, 220, 0.2) 55%, rgba(255, 255, 255, 0) 80%, rgba(130, 255, 220, 0.22)) !important;
  background-size: 100% 100%, 240% 240% !important;
  background-position: 0 0, 0% 50% !important;
  background-repeat: no-repeat !important;
  border-color: rgba(255, 255, 255, 0.45) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.85),
    inset 0 -1px 0 rgba(255, 255, 255, 0.18),
    inset 1px 1px 0 rgba(150, 225, 255, 0.3),
    inset -1px -1px 0 rgba(255, 160, 235, 0.25),
    inset 0 0 0 1px rgba(255, 255, 255, 0.16),
    0 2px 12px rgba(0, 0, 0, 0.24) !important;
  -webkit-backdrop-filter: blur(6px) saturate(175%) !important;
  backdrop-filter: blur(6px) saturate(175%) !important;
  transition: transform 0.3s cubic-bezier(0.22, 1.5, 0.36, 1), box-shadow 0.35s ease, background-color 0.3s ease !important;
}
@keyframes oa-lg-select-pop {
  0% { transform: scale(0.88); }
  55% { transform: scale(1.08); }
  100% { transform: scale(1); }
}
html.oa-lg-selections-on body .oa-lg-select-pop {
  animation: oa-lg-select-pop 0.34s cubic-bezier(0.22, 1.4, 0.36, 1) !important;
}
@media (prefers-reduced-motion: reduce) {
  html body [data-oa-lg="1"],
  html body [data-oa-lg="1"].oa-lg-fx,
  html body [data-oa-lg="1"].oa-lg-ambient,
  html body [data-oa-lg="1"].oa-lg-pressable {
    animation: none !important;
    transition: none !important;
  }
  #oa-lg-lens { display: none !important; }
}
`;

/**
 * Gerçek kırılma + canlı etkileşim motorunu kuran, kendi kendine yeten JS.
 *
 * Aynı betik editörün canlı önizlemesine enjekte edilir ve OpenAnime Desktops
 * için kopyalanır/indirilir. Birden fazla kez çalıştırılabilir: başta
 * `window.__OA_LIQUID_GLASS__.destroy()` ile önceki motoru temizler.
 */
export function buildLiquidGlassScript(state: LiquidGlassState): string {
	const selector = liquidGlassSelector(state);
	const hasControlTargets = Boolean(state.targets.switches || state.targets.selections);
	const config = {
		enabled: Boolean(state.on && !state.solid && (selector || hasControlTargets)),
		selector,
		switches: Boolean(state.on && !state.solid && state.targets.switches),
		selections: Boolean(state.on && !state.solid && state.targets.selections),
		lens: Boolean(state.lens),
		pressableSelector: LIQUID_GLASS_PRESSABLE_SELECTOR,
		lensAllowSelector:
			'.toggle-switch, .checkbox, .radio-button, .segmented-control-button, .list-item.selected, .combo-box-item.selected, .menu-flyout-item.selected, .calendar-view-item.selected',
		lensHideSelector:
			'.topbar, .mobile-topbar, .sidebar, .content-dialog, .menu-flyout, .flyout, .playlist-flyout, .bottom-controls, .button, .text-box-container, textarea, select, input:not([type="checkbox"]):not([type="radio"])',
		// Ağır yüzeyler: kart başlıklarından yalnızca görünürdeki ilk 8'i,
		// kontrollerden görünürdeki ilk 14'ü canlı kırılma alır.
		limits: [
			{ id: "cards", selector: ".anime-card #content", max: 8 },
			{
				id: "controls",
				selector: ".button.style-standard, .text-box-container, .list-item.selected",
				max: 16
			}
		],
		blur: clamp(state.blur, 0, 24),
		saturate: clamp(state.saturate, 100, 200),
		scale: clamp(state.refract, 0, 120),
		bezel: clamp(state.bezel, 0, 48)
	};

	return String.raw`(function () {
  "use strict";

  var CONFIG = ${JSON.stringify(config, null, 2)};
  var LIVE_CSS = ${JSON.stringify(LIVE_STYLE_CSS)};
  var SVG_NS = "http://www.w3.org/2000/svg";
  var previous = window.__OA_LIQUID_GLASS__;
  if (previous && typeof previous.destroy === "function") {
    try { previous.destroy(); } catch (e) {}
  }

  if (!CONFIG.enabled) {
    window.__OA_LIQUID_GLASS__ = {
      enabled: false,
      active: false,
      reason: "disabled",
      refresh: function () {},
      destroy: function () { window.__OA_LIQUID_GLASS__ = null; }
    };
    return;
  }

  var chromium = false;
  try {
    var brands = navigator.userAgentData && navigator.userAgentData.brands;
    if (brands && brands.length) {
      chromium = brands.some(function (b) {
        return /Chromium|Google Chrome|Microsoft Edge/i.test(String(b.brand || ""));
      });
    }
    if (!chromium) chromium = /Chrome\/|Chromium\/|Edg\//.test(navigator.userAgent || "");
  } catch (e) {}

  if (!chromium) {
    window.__OA_LIQUID_GLASS__ = {
      enabled: false,
      active: false,
      reason: "unsupported",
      refresh: function () {},
      destroy: function () { window.__OA_LIQUID_GLASS__ = null; }
    };
    return;
  }

  function makeQuery(query) {
    try {
      if (window.matchMedia) return window.matchMedia(query);
    } catch (e) {}
    return null;
  }
  var mqReduced = makeQuery("(prefers-reduced-transparency: reduce)");
  var mqContrast = makeQuery("(prefers-contrast: more)");
  var mqForced = makeQuery("(forced-colors: active)");
  var mqMotion = makeQuery("(prefers-reduced-motion: reduce)");

  function wantsSolid() {
    return Boolean(
      (mqReduced && mqReduced.matches) ||
      (mqContrast && mqContrast.matches) ||
      (mqForced && mqForced.matches)
    );
  }

  function reducedMotion() {
    return Boolean(mqMotion && mqMotion.matches);
  }

  // Sayfanın metin rengi açık mı? (Koyu tema + beyaz metin → cam arkasını
  // hafifçe karartıp beyaz metnin okunurluğunu korur.)
  function textIsLight() {
    try {
      var color = getComputedStyle(document.body).color || "";
      var match = color.match(/rgba?\(([^)]+)\)/);
      if (!match) return true;
      var parts = match[1].split(",");
      var r = parseFloat(parts[0]) || 0;
      var g = parseFloat(parts[1]) || 0;
      var b = parseFloat(parts[2]) || 0;
      return 0.2126 * r + 0.7152 * g + 0.0722 * b > 145;
    } catch (e) {
      return true;
    }
  }
  var lightText = true;

  var svg = null;
  var liveStyle = null;
  var filters = new Map();
  var entries = new Map();
  var switches = new Map();
  var filterSeq = 0;
  var resizeObserver = null;
  var mutationObserver = null;
  var scanFrame = 0;
  var resizeTimer = 0;
  var entryRaf = 0;
  var destroyed = false;
  var suspended = false;
  var api = null;

  // --- Cam lens -------------------------------------------------------------
  var lens = null;
  var lensFilterId = "";
  var lensX = 0;
  var lensY = 0;
  var lensTargetX = 0;
  var lensTargetY = 0;
  var lensVx = 0;
  var lensVy = 0;
  var lensScale = 1;
  var lensTargetScale = 1;
  var lensBaseScale = 1;
  var lensPressed = false;
  var lensVisible = false;
  var lensRaf = 0;

  function makeDisplacementMap(w, h, r, bezel) {
    var canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext("2d");
    if (!ctx) return "";
    var img = ctx.createImageData(w, h);
    var data = img.data;

    var sdf = function (x, y) {
      var qx = Math.abs(x - w / 2) - (w / 2 - r);
      var qy = Math.abs(y - h / 2) - (h / 2 - r);
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
    };

    function put(x, y, dx, dy) {
      var i = (y * w + x) * 4;
      data[i] = Math.round(128 + dx * 127);
      data[i + 1] = Math.round(128 + dy * 127);
      data[i + 2] = 128;
      data[i + 3] = 255;
    }

    // Rounded-rect displacement dört kat simetriktir: sol üst çeyreği hesapla,
    // aynala (x aynası dx'i, y aynası dy'i ters çevirir).
    var halfW = Math.ceil(w / 2);
    var halfH = Math.ceil(h / 2);
    for (var y = 0; y < halfH; y++) {
      for (var x = 0; x < halfW; x++) {
        var px = x + 0.5;
        var py = y + 0.5;
        var inset = -sdf(px, py);
        var dx = 0;
        var dy = 0;
        if (bezel > 0 && inset > 0 && inset < bezel) {
          var nx = sdf(px + 0.5, py) - sdf(px - 0.5, py);
          var ny = sdf(px, py + 0.5) - sdf(px, py - 0.5);
          var len = Math.hypot(nx, ny) || 1;
          var t = 1 - inset / bezel;
          var strength = t * t;
          dx = (-nx / len) * strength;
          dy = (-ny / len) * strength;
        }
        var mx = w - 1 - x;
        var my = h - 1 - y;
        put(x, y, dx, dy);
        put(mx, y, -dx, dy);
        put(x, my, dx, -dy);
        put(mx, my, -dx, -dy);
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL();
  }

  function getFilter(w, h, radius, bezel, scale) {
    var factor = Math.min(1, 512 / Math.max(w, h, 1));
    var mw = Math.max(2, Math.round(w * factor));
    var mh = Math.max(2, Math.round(h * factor));
    var mr = Math.max(0, Math.min(Math.min(mw, mh) / 2, radius * factor));
    var mb = Math.max(0, bezel * factor);
    var key =
      mw + "x" + mh + "x" + Math.round(mr * 10) + "x" + Math.round(mb * 10) +
      "x" + Math.round(scale * 10);
    if (filters.has(key)) return filters.get(key);

    var id = "oa-lg-filter-" + (++filterSeq);
    var filter = document.createElementNS(SVG_NS, "filter");
    filter.setAttribute("id", id);
    filter.setAttribute("x", "0");
    filter.setAttribute("y", "0");
    filter.setAttribute("width", "100%");
    filter.setAttribute("height", "100%");
    filter.setAttribute("color-interpolation-filters", "sRGB");

    var feImage = document.createElementNS(SVG_NS, "feImage");
    feImage.setAttribute("x", "0");
    feImage.setAttribute("y", "0");
    feImage.setAttribute("width", "100%");
    feImage.setAttribute("height", "100%");
    feImage.setAttribute("preserveAspectRatio", "none");
    feImage.setAttribute("result", "map");
    var href = makeDisplacementMap(mw, mh, mr, mb);
    feImage.setAttribute("href", href);
    feImage.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", href);

    var feDisp = document.createElementNS(SVG_NS, "feDisplacementMap");
    feDisp.setAttribute("in", "SourceGraphic");
    feDisp.setAttribute("in2", "map");
    feDisp.setAttribute("scale", String(scale));
    feDisp.setAttribute("xChannelSelector", "R");
    feDisp.setAttribute("yChannelSelector", "G");

    filter.appendChild(feImage);
    filter.appendChild(feDisp);
    svg.appendChild(filter);

    var entry = { id: id, key: key, element: filter, width: mw, height: mh };
    filters.set(key, entry);
    return entry;
  }

  function elementRadius(el, w, h) {
    var raw = "";
    try { raw = getComputedStyle(el).borderTopLeftRadius || "0px"; } catch (e) {}
    var radius = parseFloat(raw) || 0;
    if (raw.indexOf("%") !== -1) radius = (Math.min(w, h) * radius) / 100;
    return Math.max(0, Math.min(radius, Math.min(w, h) / 2));
  }

  // --- Yüzeylerde imleç ışığı + yay animasyonu ------------------------------
  function kickEntries() {
    if (destroyed || suspended || entryRaf) return;
    var raf = window.requestAnimationFrame || function (cb) { return setTimeout(cb, 16); };
    entryRaf = raf(tickEntries);
  }

  function tickEntries() {
    entryRaf = 0;
    if (destroyed || suspended) return;
    var busy = false;
    entries.forEach(function (entry, el) {
      var dx = entry.tx - entry.px;
      var dy = entry.ty - entry.py;
      var dg = entry.tGlow - entry.glow;
      if (Math.abs(dx) > 0.06 || Math.abs(dy) > 0.06 || Math.abs(dg) > 0.004) {
        entry.px += dx * 0.22;
        entry.py += dy * 0.22;
        entry.glow += dg * 0.16;
        el.style.setProperty("--oa-lg-px", entry.px.toFixed(2) + "%");
        el.style.setProperty("--oa-lg-py", entry.py.toFixed(2) + "%");
        el.style.setProperty("--oa-lg-glow", entry.glow.toFixed(3));
        busy = true;
      }
    });
    if (busy) kickEntries();
  }

  function setEntryPoint(entry, el, ev) {
    if (typeof ev.clientX !== "number") return;
    var r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var x = ((ev.clientX - r.left) / r.width) * 100;
    var y = ((ev.clientY - r.top) / r.height) * 100;
    entry.tx = Math.max(0, Math.min(100, x));
    entry.ty = Math.max(0, Math.min(100, y));
  }

  function attachEntryHandlers(el, entry) {
    var onEnter = function (ev) {
      if (destroyed || suspended) return;
      entry.hover = true;
      entry.tGlow = 0.64;
      setEntryPoint(entry, el, ev);
      el.classList.add("oa-lg-hover");
      kickEntries();
    };
    var onMove = function (ev) {
      if (destroyed || suspended) return;
      if (ev.pointerType === "touch") return;
      setEntryPoint(entry, el, ev);
      entry.tGlow = entry.pressed ? 1 : 0.64;
      if (!entry.hover) {
        entry.hover = true;
        el.classList.add("oa-lg-hover");
      }
      kickEntries();
    };
    var onLeave = function () {
      entry.hover = false;
      entry.pressed = false;
      entry.tGlow = 0.18;
      el.classList.remove("oa-lg-hover", "oa-lg-pressed");
      kickEntries();
    };
    var onDown = function (ev) {
      if (destroyed || suspended) return;
      entry.pressed = true;
      entry.hover = true;
      setEntryPoint(entry, el, ev);
      entry.tGlow = 1;
      el.classList.add("oa-lg-hover", "oa-lg-pressed");
      kickEntries();
    };
    var onUp = function () {
      if (!entry.pressed) return;
      entry.pressed = false;
      entry.tGlow = entry.hover ? 0.64 : 0.18;
      el.classList.remove("oa-lg-pressed");
      kickEntries();
    };
    var handlers = [
      ["pointerenter", onEnter],
      ["pointermove", onMove],
      ["pointerleave", onLeave],
      ["pointerdown", onDown],
      ["pointerup", onUp],
      ["pointercancel", onUp]
    ];
    for (var i = 0; i < handlers.length; i++) {
      el.addEventListener(handlers[i][0], handlers[i][1], { passive: true });
    }
    entry.handlers = handlers;
  }

  function applyElement(el) {
    if (!el || !el.isConnected) return;
    if (typeof el.getBoundingClientRect !== "function") return;
    var rect = el.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return;
    var minSide = Math.min(rect.width, rect.height);
    var radius = elementRadius(el, rect.width, rect.height);
    // Küçük öğelerde (topbar, buton, kart başlığı) aşırı bükülmeyi engelle:
    // kenar bölgesi kısa kenarın %30'unu, kaydırma da bezel'in 1.8 katını aşmasın.
    var bezel = Math.min(CONFIG.bezel, minSide * 0.3);
    var effectiveScale = Math.max(1, Math.min(CONFIG.scale, minSide * 0.32, bezel * 1.8));
    var filter = getFilter(
      Math.round(rect.width),
      Math.round(rect.height),
      radius,
      bezel,
      effectiveScale
    );
    var liveBlur = Math.min(CONFIG.blur, 2);
    var tone = lightText
      ? " brightness(0.78) contrast(1.08)"
      : " brightness(1.03) contrast(1.02)";
    var value =
      "url(#" + filter.id + ") blur(" + liveBlur + "px) saturate(" +
      CONFIG.saturate + "%)" + tone;

    var entry = entries.get(el);
    if (!entry) {
      entry = {
        backdrop: el.style.getPropertyValue("backdrop-filter"),
        backdropPriority: el.style.getPropertyPriority("backdrop-filter"),
        webkit: el.style.getPropertyValue("-webkit-backdrop-filter"),
        webkitPriority: el.style.getPropertyPriority("-webkit-backdrop-filter"),
        filterId: "",
        tone: "",
        px: 28,
        py: 0,
        glow: 0.18,
        tx: 28,
        ty: 0,
        tGlow: 0.18,
        hover: false,
        pressed: false,
        handlers: null
      };
      entries.set(el, entry);
      if (resizeObserver) resizeObserver.observe(el);
      el.setAttribute("data-oa-lg", "1");
      el.style.setProperty("--oa-lg-px", "28%");
      el.style.setProperty("--oa-lg-py", "0%");
      el.style.setProperty("--oa-lg-glow", "0.18");
      var pressable = false;
      try { pressable = el.matches(CONFIG.pressableSelector); } catch (e) {}
      var overlayLike = false;
      try {
        overlayLike = el.matches(
          ".content-dialog, .menu-flyout, .flyout, .playlist-flyout, .bottom-controls, .input-wrapper"
        );
      } catch (e) {}
      if (pressable) el.classList.add("oa-lg-pressable");
      if (!overlayLike) el.classList.add("oa-lg-fx");
      if (!overlayLike && !pressable) el.classList.add("oa-lg-ambient");
      attachEntryHandlers(el, entry);
    }
    if (entry.filterId !== filter.id || entry.tone !== tone) {
      entry.filterId = filter.id;
      entry.tone = tone;
      el.style.setProperty("-webkit-backdrop-filter", value, "important");
      el.style.setProperty("backdrop-filter", value, "important");
    }
  }

  function removeEntry(el) {
    var entry = entries.get(el);
    if (!entry) return;
    if (entry.handlers) {
      for (var i = 0; i < entry.handlers.length; i++) {
        try { el.removeEventListener(entry.handlers[i][0], entry.handlers[i][1]); } catch (e) {}
      }
    }
    if (resizeObserver) {
      try { resizeObserver.unobserve(el); } catch (e) {}
    }
    try {
      if (entry.backdrop) el.style.setProperty("backdrop-filter", entry.backdrop, entry.backdropPriority || "");
      else el.style.removeProperty("backdrop-filter");
      if (entry.webkit) el.style.setProperty("-webkit-backdrop-filter", entry.webkit, entry.webkitPriority || "");
      else el.style.removeProperty("-webkit-backdrop-filter");
      el.style.removeProperty("--oa-lg-px");
      el.style.removeProperty("--oa-lg-py");
      el.style.removeProperty("--oa-lg-glow");
    } catch (e) {}
    try {
      el.removeAttribute("data-oa-lg");
      el.classList.remove(
        "oa-lg-hover",
        "oa-lg-pressed",
        "oa-lg-pressable",
        "oa-lg-fx",
        "oa-lg-ambient"
      );
    } catch (e) {}
    entries.delete(el);
  }

  function clearEntries() {
    Array.from(entries.keys()).forEach(removeEntry);
    entries.clear();
  }

  // --- Anahtarlar (switch): tıklama + basılı tutup sürükleme ----------------
  function clamp01(value) {
    return Math.max(0, Math.min(1, value));
  }

  function unbindSwitch(el) {
    var handlers = switches.get(el);
    if (handlers) {
      for (var i = 0; i < handlers.length; i++) {
        try { el.removeEventListener(handlers[i][0], handlers[i][1]); } catch (e) {}
      }
    }
    try {
      el.classList.remove("oa-lg-switch", "oa-lg-switch-pressed", "oa-lg-switch-dragging");
      el.style.removeProperty("--oa-lg-sw-pos");
    } catch (e) {}
    switches.delete(el);
  }

  function cleanupSwitches() {
    Array.from(switches.keys()).forEach(unbindSwitch);
    switches.clear();
  }

  function bindSwitch(el) {
    var state = {
      active: false,
      dragging: false,
      pointerId: null,
      startX: 0,
      startProgress: 0,
      travel: 22,
      suppressClick: null
    };

    function onDown(ev) {
      if (destroyed || suspended || el.disabled) return;
      if (typeof ev.button === "number" && ev.button !== 0) return;
      state.active = true;
      state.dragging = false;
      state.pointerId = ev.pointerId;
      state.startX = ev.clientX;
      state.startProgress = el.checked ? 1 : 0;
      var rect = el.getBoundingClientRect();
      state.travel = Math.max(10, rect.width - 24);
      try { el.setPointerCapture && el.setPointerCapture(ev.pointerId); } catch (e) {}
      el.classList.add("oa-lg-switch-pressed");
    }

    function onMove(ev) {
      if (!state.active || ev.pointerId !== state.pointerId) return;
      var dx = ev.clientX - state.startX;
      if (!state.dragging && Math.abs(dx) > 3) {
        state.dragging = true;
        el.classList.add("oa-lg-switch-dragging");
        el.classList.remove("oa-lg-switch-pressed");
      }
      if (state.dragging) {
        var p = clamp01(state.startProgress + dx / state.travel);
        el.style.setProperty("--oa-lg-sw-pos", String(p));
        try { ev.preventDefault(); } catch (e) {}
      }
    }

    function finishDrag(ev, cancelled) {
      if (!state.active || (ev && ev.pointerId !== state.pointerId)) return;
      state.active = false;
      try { el.releasePointerCapture && el.releasePointerCapture(state.pointerId); } catch (e) {}
      el.classList.remove("oa-lg-switch-pressed", "oa-lg-switch-dragging");
      var wasDragging = state.dragging;
      state.dragging = false;
      if (wasDragging) {
        var current = parseFloat(el.style.getPropertyValue("--oa-lg-sw-pos"));
        if (!isFinite(current)) current = state.startProgress;
        var target = cancelled ? state.startProgress >= 0.5 : current >= 0.5;
        if (!cancelled) {
          // pointerup sonrası gelen doğal click'i bastır; durumu biz uygularız.
          var suppress = function (clickEv) {
            try { clickEv.preventDefault(); clickEv.stopPropagation(); } catch (e) {}
          };
          state.suppressClick = suppress;
          el.addEventListener("click", suppress, { capture: true });
          setTimeout(function () {
            try { el.removeEventListener("click", suppress, { capture: true }); } catch (e) {}
            if (state.suppressClick === suppress) state.suppressClick = null;
          }, 140);
        }
        el.style.removeProperty("--oa-lg-sw-pos");
        if (!cancelled && el.checked !== target) {
          el.checked = target;
          try {
            el.dispatchEvent(new Event("input", { bubbles: true }));
            el.dispatchEvent(new Event("change", { bubbles: true }));
          } catch (e) {}
        }
        try { if (ev) ev.preventDefault(); } catch (e) {}
      } else {
        el.style.removeProperty("--oa-lg-sw-pos");
      }
    }

    function onUp(ev) {
      finishDrag(ev, false);
    }
    function onCancel(ev) {
      finishDrag(ev, true);
    }
    function onLostCapture(ev) {
      if (state.active) finishDrag(ev, true);
    }

    state.handlers = [
      ["pointerdown", onDown],
      ["pointermove", onMove],
      ["pointerup", onUp],
      ["pointercancel", onCancel],
      ["lostpointercapture", onLostCapture]
    ];
    switches.set(el, state.handlers);
    for (var i = 0; i < state.handlers.length; i++) {
      el.addEventListener(state.handlers[i][0], state.handlers[i][1], { passive: false });
    }
    el.classList.add("oa-lg-switch");
    el.style.removeProperty("--oa-lg-sw-pos");
  }

  function setupSwitches() {
    if (destroyed || suspended || !CONFIG.switches) {
      cleanupSwitches();
      return;
    }
    var found;
    try { found = document.querySelectorAll(".toggle-switch"); } catch (e) { return; }
    for (var i = 0; i < found.length; i++) {
      if (!switches.has(found[i])) bindSwitch(found[i]);
    }
    switches.forEach(function (_, el) {
      if (!el.isConnected) unbindSwitch(el);
    });
  }

  function applySelectionScope() {
    try {
      if (CONFIG.selections && !suspended && !destroyed) {
        document.documentElement.classList.add("oa-lg-selections-on");
      } else {
        document.documentElement.classList.remove("oa-lg-selections-on");
      }
    } catch (e) {}
  }

  function onSelectionClick(ev) {
    if (destroyed || suspended || !CONFIG.selections) return;
    var target = ev.target;
    if (!target || !target.closest) return;
    var control = null;
    try {
      control = target.closest(".checkbox, .radio-button, .segmented-control-button");
    } catch (e) {}
    if (!control) return;
    control.classList.remove("oa-lg-select-pop");
    // Animasyonu yeniden başlat.
    void control.offsetWidth;
    control.classList.add("oa-lg-select-pop");
    setTimeout(function () {
      try { control.classList.remove("oa-lg-select-pop"); } catch (e) {}
    }, 380);
  }

  function applyLiveControls() {
    applySelectionScope();
    setupSwitches();
  }

  function pruneFilters() {
    var used = new Set();
    entries.forEach(function (entry) { used.add(entry.filterId); });
    if (lensFilterId) used.add(lensFilterId);
    filters.forEach(function (filter, key) {
      if (!used.has(filter.id)) {
        if (filter.element && filter.element.parentNode) filter.element.parentNode.removeChild(filter.element);
        filters.delete(key);
      }
    });
  }

  function isNearViewport(el) {
    var rect = el.getBoundingClientRect();
    var vw = window.innerWidth || 0;
    var vh = window.innerHeight || 0;
    return rect.bottom >= -160 && rect.top <= vh + 160 && rect.right >= -80 && rect.left <= vw + 80;
  }

  function scan() {
    if (destroyed || suspended) return;
    applyLiveControls();
    lightText = textIsLight();
    try {
      document.documentElement.setAttribute("data-oa-lg-theme", lightText ? "dark" : "light");
    } catch (e) {}
    if (!CONFIG.selector) {
      clearEntries();
      pruneFilters();
      return;
    }
    var found;
    try { found = document.querySelectorAll(CONFIG.selector); } catch (e) { return; }
    var limits = CONFIG.limits || [];
    var counts = {};
    var keep = new Set();
    for (var i = 0; i < found.length; i++) {
      var el = found[i];
      // Cam içinde cam (ör. topbar içindeki arama kutusu) kompozit katmanlarda
      // dikdörtgen artefakt/parlaklık farkı yaratabiliyor; iç içe kontrol
      // yüzeylerini generic motora almıyoruz.
      if (
        el.matches &&
        el.matches(".text-box-container, .button.style-standard") &&
        el.parentElement &&
        el.parentElement.closest &&
        el.parentElement.closest(CONFIG.selector)
      ) {
        continue;
      }
      var limit = null;
      for (var k = 0; k < limits.length; k++) {
        try {
          if (el.matches(limits[k].selector)) { limit = limits[k]; break; }
        } catch (e) {}
      }
      if (limit) {
        if (!isNearViewport(el)) continue;
        counts[limit.id] = (counts[limit.id] || 0) + 1;
        if (counts[limit.id] > limit.max) continue;
      }
      applyElement(el);
      if (entries.has(el)) keep.add(el);
    }
    entries.forEach(function (entry, el) {
      if (!keep.has(el) || !el.isConnected || (el.matches && !el.matches(CONFIG.selector))) removeEntry(el);
    });
    pruneFilters();
  }

  function requestScan() {
    if (destroyed || suspended || scanFrame) return;
    var raf = window.requestAnimationFrame || function (cb) { return setTimeout(cb, 16); };
    scanFrame = raf(function () {
      scanFrame = 0;
      scan();
    });
  }

  function scheduleResizeScan() {
    if (destroyed || suspended) return;
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(requestScan, 100);
  }

  function onDomReady() {
    requestScan();
  }

  function onPreferenceChange() {
    if (destroyed) return;
    var solid = wantsSolid();
    if (solid === suspended) {
      if (!solid && reducedMotion()) hideLens();
      return;
    }
    suspended = solid;
    if (api) api.active = !suspended;
    if (suspended) {
      if (resizeTimer) clearTimeout(resizeTimer);
      clearEntries();
      cleanupSwitches();
      applySelectionScope();
      hideLens();
      pruneFilters();
    } else {
      requestScan();
    }
  }

  function listenQuery(query, handler) {
    if (!query) return;
    try {
      if (typeof query.addEventListener === "function") query.addEventListener("change", handler);
      else if (typeof query.addListener === "function") query.addListener(handler);
    } catch (e) {}
  }

  function unlistenQuery(query, handler) {
    if (!query) return;
    try {
      if (typeof query.removeEventListener === "function") query.removeEventListener("change", handler);
      else if (typeof query.removeListener === "function") query.removeListener(handler);
    } catch (e) {}
  }

  // --- İmleci takip eden cam lens -------------------------------------------
  function kickLens() {
    if (destroyed || suspended || lensRaf || !lens) return;
    var raf = window.requestAnimationFrame || function (cb) { return setTimeout(cb, 16); };
    lensRaf = raf(tickLens);
  }

  // 88px lens: merkez (lensX, lensY); üst-sol köşe için 44px öteleme.
  function tickLens() {
    lensRaf = 0;
    if (destroyed || suspended || !lens) return;
    if (!lensVisible) return;
    var ax = (lensTargetX - lensX) * 0.22;
    var ay = (lensTargetY - lensY) * 0.22;
    lensVx = (lensVx + ax) * 0.72;
    lensVy = (lensVy + ay) * 0.72;
    lensX += lensVx;
    lensY += lensVy;
    lensScale += (lensTargetScale - lensScale) * 0.18;

    var speed = Math.hypot(lensVx, lensVy);
    var stretch = Math.min(speed / 150, 0.16);
    var angle = speed > 0.01 ? Math.atan2(lensVy, lensVx) : 0;
    var sx = lensScale * (1 + stretch);
    var sy = lensScale * (1 - stretch * 0.55);
    lens.style.transform =
      "translate3d(" + (lensX - 44).toFixed(2) + "px," + (lensY - 44).toFixed(2) + "px,0) " +
      "rotate(" + angle.toFixed(4) + "rad) scale(" + sx.toFixed(4) + "," + sy.toFixed(4) + ") " +
      "rotate(" + (-angle).toFixed(4) + "rad)";

    var settled =
      Math.abs(lensTargetX - lensX) < 0.12 &&
      Math.abs(lensTargetY - lensY) < 0.12 &&
      Math.abs(lensVx) < 0.12 &&
      Math.abs(lensVy) < 0.12 &&
      Math.abs(lensTargetScale - lensScale) < 0.004;
    if (!settled) kickLens();
  }

  function showLensAt(x, y) {
    if (!lens || destroyed || suspended || reducedMotion()) return;
    lensTargetX = x;
    lensTargetY = y;
    lensTargetScale = lensBaseScale * (lensPressed ? 0.82 : 1);
    if (!lensVisible) {
      lensVisible = true;
      lensX = x;
      lensY = y;
      lensVx = 0;
      lensVy = 0;
      lensScale = 0.55 * lensBaseScale;
      lens.classList.add("oa-lg-lens-visible");
    }
    kickLens();
  }

  function hideLens() {
    lensVisible = false;
    lensPressed = false;
    lensBaseScale = 1;
    if (lensRaf) {
      try { (window.cancelAnimationFrame || clearTimeout)(lensRaf); } catch (e) {}
      lensRaf = 0;
    }
    if (lens) {
      lens.classList.remove("oa-lg-lens-visible", "oa-lg-lens-pressed");
    }
  }

  function onLensMove(ev) {
    if (destroyed || suspended) return;
    if (ev.pointerType === "touch") return;
    var target = ev.target;
    if (!target || !target.closest) {
      lensBaseScale = 1;
      showLensAt(ev.clientX, ev.clientY);
      return;
    }
    // Switch, onay/radyo, segment ve seçili öğelerin üzerinde lens görünür
    // kalır; küçük kontrollerde daha kompakt bir orbla onların üstüne gelir.
    try {
      var allowed = target.closest(CONFIG.lensAllowSelector);
      if (allowed) {
        lensBaseScale = allowed.matches(".checkbox, .radio-button")
          ? 0.45
          : allowed.matches(".toggle-switch")
            ? 0.58
            : allowed.matches(".segmented-control-button")
              ? 0.72
              : 0.82;
        showLensAt(ev.clientX, ev.clientY);
        return;
      }
      if (target.closest(CONFIG.lensHideSelector)) {
        hideLens();
        return;
      }
    } catch (e) {}
    lensBaseScale = 1;
    showLensAt(ev.clientX, ev.clientY);
  }

  function onLensDown(ev) {
    if (destroyed || suspended || !lens || !lensVisible) return;
    if (ev.pointerType === "touch") return;
    lensPressed = true;
    lensTargetScale = lensBaseScale * 0.82;
    lens.classList.add("oa-lg-lens-pressed");
    kickLens();
  }

  function onLensUp() {
    if (!lens) return;
    lensPressed = false;
    lensTargetScale = lensBaseScale;
    lens.classList.remove("oa-lg-lens-pressed");
    kickLens();
  }

  function onMotionChange() {
    if (reducedMotion()) hideLens();
  }

  function setupLens() {
    if (!CONFIG.lens || !svg || typeof document.body === "undefined") return;
    try {
      var filter = getFilter(88, 88, 44, 30, 34);
      lensFilterId = filter.id;
      lens = document.createElement("div");
      lens.id = "oa-lg-lens";
      lens.setAttribute("aria-hidden", "true");
      var lensBf =
        "url(#" + filter.id + ") blur(0.5px) brightness(0.88) contrast(1.1) saturate(190%)";
      lens.style.setProperty("-webkit-backdrop-filter", lensBf, "important");
      lens.style.setProperty("backdrop-filter", lensBf, "important");
      lens.style.transform = "translate3d(-999px,-999px,0) scale(0.55)";
      document.body.appendChild(lens);
      document.addEventListener("pointermove", onLensMove, { passive: true, capture: true });
      document.addEventListener("pointerdown", onLensDown, { passive: true, capture: true });
      document.addEventListener("pointerup", onLensUp, { passive: true, capture: true });
      document.addEventListener("pointercancel", onLensUp, { passive: true, capture: true });
      document.documentElement.addEventListener("mouseleave", hideLens, { passive: true });
      window.addEventListener("blur", hideLens);
    } catch (e) {
      lens = null;
    }
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (scanFrame) {
      try { (window.cancelAnimationFrame || clearTimeout)(scanFrame); } catch (e) {}
      scanFrame = 0;
    }
    if (entryRaf) {
      try { (window.cancelAnimationFrame || clearTimeout)(entryRaf); } catch (e) {}
      entryRaf = 0;
    }
    if (lensRaf) {
      try { (window.cancelAnimationFrame || clearTimeout)(lensRaf); } catch (e) {}
      lensRaf = 0;
    }
    if (resizeTimer) clearTimeout(resizeTimer);
    clearEntries();
    cleanupSwitches();
    applySelectionScope();
    hideLens();
    try {
      document.removeEventListener("pointermove", onLensMove, { capture: true });
      document.removeEventListener("pointerdown", onLensDown, { capture: true });
      document.removeEventListener("pointerup", onLensUp, { capture: true });
      document.removeEventListener("pointercancel", onLensUp, { capture: true });
      document.removeEventListener("click", onSelectionClick, { capture: true });
      document.documentElement.removeEventListener("mouseleave", hideLens);
      window.removeEventListener("blur", hideLens);
    } catch (e) {}
    if (lens && lens.parentNode) lens.parentNode.removeChild(lens);
    lens = null;
    lensFilterId = "";
    if (liveStyle && liveStyle.parentNode) liveStyle.parentNode.removeChild(liveStyle);
    liveStyle = null;
    unlistenQuery(mqReduced, onPreferenceChange);
    unlistenQuery(mqContrast, onPreferenceChange);
    unlistenQuery(mqForced, onPreferenceChange);
    unlistenQuery(mqMotion, onMotionChange);
    if (resizeObserver) {
      try { resizeObserver.disconnect(); } catch (e) {}
      resizeObserver = null;
    }
    if (mutationObserver) {
      try { mutationObserver.disconnect(); } catch (e) {}
      mutationObserver = null;
    }
    window.removeEventListener("resize", scheduleResizeScan);
    window.removeEventListener("scroll", scheduleResizeScan, { capture: true });
    document.removeEventListener("DOMContentLoaded", onDomReady);
    try {
      document.documentElement.removeAttribute("data-oa-lg-theme");
      document.documentElement.classList.remove("oa-lg-selections-on");
    } catch (e) {}
    if (svg && svg.parentNode) svg.parentNode.removeChild(svg);
    svg = null;
    filters.clear();
    if (window.__OA_LIQUID_GLASS__ && window.__OA_LIQUID_GLASS__.destroy === destroy) {
      window.__OA_LIQUID_GLASS__ = null;
    }
  }

  suspended = wantsSolid();

  try {
    liveStyle = document.createElement("style");
    liveStyle.id = "oa-lg-live-style";
    liveStyle.textContent = LIVE_CSS;
    (document.head || document.documentElement).appendChild(liveStyle);

    svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("id", "oa-lg-svg");
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    svg.setAttribute("aria-hidden", "true");
    svg.style.position = "absolute";
    svg.style.width = "0";
    svg.style.height = "0";
    svg.style.overflow = "hidden";
    svg.style.pointerEvents = "none";
    (document.documentElement || document.body).appendChild(svg);

    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(function () { scheduleResizeScan(); });
    }
    if (typeof MutationObserver !== "undefined") {
      mutationObserver = new MutationObserver(function (records) {
        if (destroyed || suspended) return;
        for (var i = 0; i < records.length; i++) {
          var added = records[i].addedNodes || [];
          for (var j = 0; j < added.length; j++) {
            var node = added[j];
            if (
              node &&
              node.nodeType === 1 &&
              node !== svg &&
              !(svg && svg.contains && svg.contains(node)) &&
              node !== lens &&
              node.id !== "oa-lg-live-style"
            ) {
              // SPA'lar DOM'a sürekli düğüm ekleyebiliyor; her eklemede tam
              // tarama yapmak yerine 100ms'lik pencereye birleştiriyoruz.
              scheduleResizeScan();
              return;
            }
          }
        }
      });
      mutationObserver.observe(document.documentElement || document.body, {
        childList: true,
        subtree: true
      });
    }
    window.addEventListener("resize", scheduleResizeScan, { passive: true });
    window.addEventListener("scroll", scheduleResizeScan, { passive: true, capture: true });
    document.addEventListener("click", onSelectionClick, { passive: true, capture: true });
    listenQuery(mqReduced, onPreferenceChange);
    listenQuery(mqContrast, onPreferenceChange);
    listenQuery(mqForced, onPreferenceChange);
    listenQuery(mqMotion, onMotionChange);
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", onDomReady, { once: true });
    }
    setupLens();
    if (!suspended) requestScan();
  } catch (e) {
    destroy();
    return;
  }

  api = {
    enabled: true,
    active: !suspended,
    config: CONFIG,
    refresh: requestScan,
    destroy: destroy,
    lens: function () { return lens; }
  };
  window.__OA_LIQUID_GLASS__ = api;
})();`;
}
