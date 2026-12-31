import { expect, test } from "bun:test";

import {
	buildAdvRules,
	buildAdvTokens,
	controlledRuleProps,
	defaultAdv,
	resetAdvSection
} from "$lib/theme/advancedBuild";
import {
	DEFAULT_LIQUID_GLASS,
	GLASS_TOKEN_NAMES,
	LIQUID_GLASS_TARGET_GROUPS,
	buildLiquidGlassRules,
	buildLiquidGlassScript,
	buildLiquidGlassTokens,
	liquidGlassPresetValues,
	liquidGlassSelector
} from "$lib/theme/liquidGlass";

test("Liquid Glass kapalıyken hiçbir token, kural veya etkin betik üretilmez", () => {
	const off = structuredClone(DEFAULT_LIQUID_GLASS);
	expect(buildLiquidGlassTokens(off)).toEqual({});
	expect(buildLiquidGlassRules(off)).toEqual({});
	expect(buildAdvTokens({ ...defaultAdv(), glass: off })).toEqual(buildAdvTokens(defaultAdv()));

	const script = buildLiquidGlassScript(off);
	expect(script).toContain('"enabled": false');
	expect(() => new Function(script)).not.toThrow();
});

test("varsayılan hedefler cam yüzeyleri ve medya-üstü kart başlığını kapsar", () => {
	const state = structuredClone(DEFAULT_LIQUID_GLASS);
	expect(state.lens).toBe(true);
	expect(state.targets).toEqual({
		chrome: true,
		sidebar: true,
		overlays: true,
		player: true,
		controls: true,
		cards: true,
		switches: true,
		selections: true
	});
	const selector = liquidGlassSelector(state);
	expect(selector).toContain(".topbar");
	expect(selector).toContain(".sidebar");
	expect(selector).toContain(".content-dialog");
	expect(selector).toContain(".bottom-controls");
	expect(selector).toContain(".button.style-standard");
	expect(selector).toContain(".anime-card #content");
	// Switch/seçimler generic backdrop motoruna değil, kendi canlı katmanına girer.
	expect(selector).not.toContain(".toggle-switch");
	expect(selector).not.toContain(".checkbox");
});

test("Liquid Glass açıkken CSS geri dönüşü ve kırılma parametreleri üretilir", () => {
	const on = {
		...structuredClone(DEFAULT_LIQUID_GLASS),
		on: true,
		tint: { hex: "#6ea8ff", alpha: 24 },
		dim: 20
	};
	const tokens = buildLiquidGlassTokens(on);
	expect(tokens["--oa-liquid-glass-enabled"]).toBe("1");
	expect(tokens["--oa-liquid-glass-solid"]).toBe("0");
	expect(tokens["--oa-liquid-glass-lens"]).toBe("1");
	expect(tokens["--oa-liquid-glass-tint"]).toBe("rgba(110, 168, 255, 0.24)");
	expect(tokens["--oa-liquid-glass-tint-regular"]).toBe("rgba(110, 168, 255, 0.36)");
	expect(tokens["--oa-liquid-glass-dim"]).toBe("rgba(0, 0, 0, 0.2)");
	expect(tokens["--oa-liquid-glass-blur"]).toBe("8px");
	expect(tokens["--oa-liquid-glass-saturate"]).toBe("175%");
	expect(tokens["--oa-liquid-glass-refract-scale"]).toBe("58");
	expect(tokens["--oa-liquid-glass-bezel"]).toBe("22px");
	expect(tokens["--oa-liquid-glass-solid-bg"]).toContain("--fds-solid-background-base");
	expect(tokens["--oa-liquid-glass-sheen"]).toBe("rgba(255, 255, 255, 0.35)");
	for (const token of GLASS_TOKEN_NAMES) expect(tokens[token]).toBeDefined();

	const rules = buildLiquidGlassRules(on);
	const selectors = Object.keys(rules);
	expect(selectors).toHaveLength(LIQUID_GLASS_TARGET_GROUPS.length);
	expect(selectors.some((selector) => selector.includes(".sidebar"))).toBe(true);
	expect(selectors.some((selector) => selector.includes(".content-dialog"))).toBe(true);
	expect(selectors.some((selector) => selector.includes(".bottom-controls"))).toBe(true);
	expect(selectors.some((selector) => selector.includes(".button.style-standard"))).toBe(true);
	expect(selectors.some((selector) => selector.includes(".anime-card #content"))).toBe(true);
	expect(selectors.some((selector) => selector.includes('data-oa-lg="1"'))).toBe(true);

	const chromeBody = rules[LIQUID_GLASS_TARGET_GROUPS.find((t) => t.id === "chrome")!.selector];
	const sidebarBody = rules[LIQUID_GLASS_TARGET_GROUPS.find((t) => t.id === "sidebar")!.selector];
	const cardBody =
		rules[LIQUID_GLASS_TARGET_GROUPS.find((t) => t.id === "cards")!.cssSelector!];
	const switchBody = rules[LIQUID_GLASS_TARGET_GROUPS.find((t) => t.id === "switches")!.selector];
	const selectionBody =
		rules[LIQUID_GLASS_TARGET_GROUPS.find((t) => t.id === "selections")!.selector];
	// Anahtar/seçim kuralları site checked/accent renklerini ezmez.
	expect(switchBody).toContain("backdrop-filter: blur(");
	expect(switchBody).not.toContain("background-color:");
	expect(switchBody).not.toContain("background-image:");
	expect(selectionBody).toContain("backdrop-filter: blur(");
	expect(selectionBody).not.toContain("background-color:");
	expect(chromeBody).toContain("background-color: var(--oa-liquid-glass-tint-regular)");
	expect(sidebarBody).toContain("background-color: var(--oa-liquid-glass-tint-regular)");
	expect(sidebarBody).toContain("var(--oa-liquid-glass-shadow-regular)");
	expect(chromeBody).toContain("radial-gradient(");
	expect(chromeBody).toContain("linear-gradient(118deg");
	expect(chromeBody).toContain("backdrop-filter: blur(var(--oa-liquid-glass-blur)) saturate(var(--oa-liquid-glass-saturate))");
	expect(chromeBody).toContain("box-shadow:");
	expect(chromeBody).not.toContain("url(#");
	expect(cardBody).toContain("border-radius: 0 0");

	const adv = { ...defaultAdv(), glass: on };
	expect(buildAdvTokens(adv)["--oa-liquid-glass-enabled"]).toBe("1");
	const advRuleKeys = Object.keys(buildAdvRules(adv));
	for (const selector of selectors) expect(advRuleKeys).toContain(selector);

	// Bölüm kapatılınca kendi token/kurallarını bırakmaz.
	const closed = resetAdvSection(adv, "glass", defaultAdv());
	expect(buildAdvTokens(closed)["--oa-liquid-glass-enabled"]).toBeUndefined();
	for (const selector of selectors) expect(buildAdvRules(closed)[selector]).toBeUndefined();
});

test("katı paneller modu blur/kırılmayı kapatır ve betiği devre dışı bırakır", () => {
	const solidState = {
		...structuredClone(DEFAULT_LIQUID_GLASS),
		on: true,
		solid: true
	};
	const tokens = buildLiquidGlassTokens(solidState);
	expect(tokens["--oa-liquid-glass-solid"]).toBe("1");
	const rules = buildLiquidGlassRules(solidState);
	const body = Object.values(rules)[0];
	expect(body).toContain("background-color: var(--oa-liquid-glass-solid-bg)");
	expect(body).toContain("backdrop-filter: none");
	expect(body).not.toContain("var(--oa-liquid-glass-blur)");

	const script = buildLiquidGlassScript(solidState);
	expect(script).toContain('"enabled": false');
});

test("imleç lensi anahtarı token ve betik yapılandırmasını değiştirir", () => {
	const off = { ...structuredClone(DEFAULT_LIQUID_GLASS), on: true, lens: false };
	expect(buildLiquidGlassTokens(off)["--oa-liquid-glass-lens"]).toBe("0");
	expect(buildLiquidGlassScript(off)).toContain('"lens": false');
	const on = { ...off, lens: true };
	expect(buildLiquidGlassTokens(on)["--oa-liquid-glass-lens"]).toBe("1");
	expect(buildLiquidGlassScript(on)).toContain('"lens": true');
});

test("Kenar çubuğu ve oynatıcı bölümleriyle aynı seçiciye yazarken cam kuralları kaybolmaz", () => {
	const base = defaultAdv();
	const glassOn = {
		...structuredClone(DEFAULT_LIQUID_GLASS),
		on: true
	};
	const adv = {
		...base,
		glass: glassOn,
		cards: { ...base.cards, on: true },
		sidebar: { ...base.sidebar, on: true },
		player: { ...base.player, on: true }
	};
	const rules = buildAdvRules(adv);
	// Kartların kendi kuralı ile kart başlığı camı ayrı seçicilerdir; kart
	// başlığı yalnızca JS'in işaretlediği öğelerde (data-oa-lg) eşleşir.
	const cardGlassSelector = '.anime-card #content[data-oa-lg="1"]';
	expect(rules[".anime-card, .slider-card, .grid-view-item"]).toContain("border-radius:");
	expect(rules[cardGlassSelector]).toContain("backdrop-filter: blur(var(--oa-liquid-glass-blur))");
	expect(rules[cardGlassSelector]).toContain("box-shadow:");
	expect(rules[".anime-card #content"]).toBeUndefined();
	// Kenar çubuğu genişliği ile cam kuralı aynı anahtarda birleşmeli.
	expect(rules[".sidebar"]).toContain("min-width:");
	expect(rules[".sidebar"]).toContain("backdrop-filter: blur(var(--oa-liquid-glass-blur))");
	// Oynatıcı çubuğu kuralı ve cam kuralı da bir arada.
	expect(rules[".bottom-controls"]).toContain("backdrop-filter: blur(var(--oa-liquid-glass-blur))");

	// Sahiplik kümesi her iki bölümün özelliklerini birlikte görmeli; aksi
	// hâlde cam kapatıldığında eski backdrop-filter/box-shadow takılı kalır.
	const owned = controlledRuleProps();
	expect(owned[".anime-card, .slider-card, .grid-view-item"]?.has("border-radius")).toBe(true);
	expect(owned[cardGlassSelector]?.has("backdrop-filter")).toBe(true);
	expect(owned[".sidebar"]?.has("min-width")).toBe(true);
	expect(owned[".sidebar"]?.has("backdrop-filter")).toBe(true);
	expect(owned[".sidebar"]?.has("box-shadow")).toBe(true);
	expect(owned[".bottom-controls"]?.has("backdrop-filter")).toBe(true);
});

test("hedef yüzey seçimleri üretilen seçiciyi ve betiği değiştirir", () => {
	const state = {
		...structuredClone(DEFAULT_LIQUID_GLASS),
		on: true,
		targets: {
			chrome: false,
			sidebar: false,
			overlays: false,
			player: false,
			controls: false,
			cards: true,
			switches: false,
			selections: false
		}
	};
	expect(liquidGlassSelector(state)).toBe(
		LIQUID_GLASS_TARGET_GROUPS.find((target) => target.id === "cards")!.selector
	);
	const script = buildLiquidGlassScript(state);
	expect(script).toContain('"selector": ".anime-card #content"');
	expect(script).not.toContain('"selector": ".anime-card #content, .sidebar"');
});

test("canlı kırılma betiği lens, animasyon ve erişilebilirlik içeren geçerli bir motordur", () => {
	const state = {
		...structuredClone(DEFAULT_LIQUID_GLASS),
		on: true,
		refract: 52,
		bezel: 20,
		specular: 60
	};
	const script = buildLiquidGlassScript(state);
	expect(() => new Function(script)).not.toThrow();
	expect(script).toContain('"scale": 52');
	expect(script).toContain('"bezel": 20');
	expect(script).toContain("effectiveScale");
	expect(script).toContain("feDisplacementMap");
	expect(script).toContain("color-interpolation-filters");
	expect(script).toContain('"sRGB"');
	expect(script).toContain("__OA_LIQUID_GLASS__");
	// Uyarı metninin dayandığı ortam kontrolü: Chromium dışında kırılma yok.
	expect(script).toContain("navigator.userAgentData");
	// Canlı animasyon / etkileşim katmanı.
	expect(script).toContain("oa-lg-live-style");
	expect(script).toContain("oa-lg-prism-sweep");
	expect(script).toContain("oa-lg-lens");
	expect(script).toContain("pointermove");
	expect(script).toContain("requestAnimationFrame");
	expect(script).toContain("data-oa-lg");
	// Switch sürükleme + tıklama ve seçim camları.
	expect(script).toContain('"switches": true');
	expect(script).toContain('"selections": true');
	expect(script).toContain("oa-lg-switch");
	expect(script).toContain("setPointerCapture");
	expect(script).toContain('dispatchEvent(new Event("change"');
	expect(script).toContain("oa-lg-selections-on");
	expect(script).toContain("oa-lg-select-pop");
	// Erişilebilirlik tercihleri çalışma zamanında da dinlenir.
	expect(script).toContain("prefers-reduced-transparency: reduce");
	expect(script).toContain("prefers-contrast: more");
	expect(script).toContain("forced-colors: active");
	expect(script).toContain("prefers-reduced-motion: reduce");
	expect(script).toContain("addEventListener");
});

test("yalnızca switch/seçim hedefleri açıkken de betik etkin kalır", () => {
	const state = {
		...structuredClone(DEFAULT_LIQUID_GLASS),
		on: true,
		targets: {
			chrome: false,
			sidebar: false,
			overlays: false,
			player: false,
			controls: false,
			cards: false,
			switches: true,
			selections: false
		}
	};
	expect(liquidGlassSelector(state)).toBe("");
	const script = buildLiquidGlassScript(state);
	expect(script).toContain('"enabled": true');
	expect(script).toContain('"selector": ""');
	expect(script).toContain('"switches": true');
	expect(script).toContain('"selections": false');
	expect(Object.keys(buildLiquidGlassRules(state))).toContain(".toggle-switch");
});

test("hazır Liquid Glass ayarları Apple varyantlarına ve birbirinden farklı değerlere sahiptir", () => {
	const regular = liquidGlassPresetValues("regular");
	const clear = liquidGlassPresetValues("clear");
	const tinted = liquidGlassPresetValues("tinted");
	expect(clear.refract).toBeGreaterThan(regular.refract);
	expect(regular.blur).toBeGreaterThan(clear.blur);
	expect(regular.tint.alpha).toBeGreaterThan(clear.tint.alpha);
	expect(clear.dim).toBe(0);
	expect(tinted.tint.hex).not.toBe(clear.tint.hex);
	expect(tinted.dim).toBe(0);
});
