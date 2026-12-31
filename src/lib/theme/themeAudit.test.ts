/**
 * `bun test src/lib/theme/themeAudit` ile çalışır.
 *
 * Tema editörünün erişilebilirlik (WCAG kontrast) ve CSS kalite denetimi
 * çekirdeğini sınar. Renk örnekleri gerçek openani.me / fluent-svelte-extra
 * token biçimlerinden seçildi: çıplak `"206, 100%, 42%"` accent üçlüsü,
 * `hsla(var(--fds-accent-light-2))` zincirleri ve yarı saydam `hsla(...)`
 * değerleri site CSS'inde birebir geçiyor.
 */

import { expect, test } from "bun:test";

import { FDS_TOKENS } from "$lib/theme/catalog.generated";
import {
	DEFAULT_CONTRAST_PAIRS,
	WCAG_THRESHOLDS,
	analyzeCss,
	auditColorPairs,
	auditTheme,
	colorBlindnessFilter,
	colorBlindnessFilterId,
	colorBlindnessMatrix,
	colorBlindnessMatrixValues,
	colorToHex,
	compositeOver,
	contrastRatio,
	meetsAA,
	meetsAAA,
	parseColor,
	relativeLuminance,
	requiredRatio,
	resolveCssValue,
	resolveTokenColor,
	resolveTokenValue,
	suggestAccessibleColor,
	wcagLevel,
	type ColorBlindnessType,
	type ContrastPair,
	type TokenMap
} from "$lib/theme/themeAudit";

/** Katalogdaki gerçek token'lardan seçili moda ait bir harita üretir. */
function catalogTokens(mode: "light" | "dark", overrides: TokenMap = {}): TokenMap {
	const tokens: TokenMap = {};
	for (const token of FDS_TOKENS) {
		const value = mode === "light" ? (token.light ?? token.root) : (token.dark ?? token.root);
		if (value !== undefined) tokens[token.name] = value;
	}
	return { ...tokens, ...overrides };
}

// --- Renk ayrıştırma --------------------------------------------------------

test("hex renkler kısa/uzun ve alfalı biçimleriyle ayrıştırılır", () => {
	expect(parseColor("#fff")).toEqual({ r: 255, g: 255, b: 255, a: 1 });
	expect(parseColor("  #ABC  ")).toEqual({ r: 170, g: 187, b: 204, a: 1 });
	expect(parseColor("#112233")).toEqual({ r: 17, g: 34, b: 51, a: 1 });

	const shortAlpha = parseColor("#f008");
	expect(shortAlpha).toEqual({ r: 255, g: 0, b: 0, a: 136 / 255 });

	const longAlpha = parseColor("#11223344");
	expect(longAlpha).toEqual({ r: 17, g: 34, b: 51, a: 68 / 255 });
});

test("rgb()/rgba() virgüllü ve boşluklu sözdizimini ayrıştırır", () => {
	expect(parseColor("rgb(255, 0, 128)")).toEqual({ r: 255, g: 0, b: 128, a: 1 });
	expect(parseColor("rgba(1, 2, 3, 0.25)")).toEqual({ r: 1, g: 2, b: 3, a: 0.25 });
	expect(parseColor("rgb(0 128 255)")).toEqual({ r: 0, g: 128, b: 255, a: 1 });
	expect(parseColor("rgb(0 128 255 / 50%)")).toEqual({ r: 0, g: 128, b: 255, a: 0.5 });
	expect(parseColor("rgb(100% 50% 0% / 25%)")).toEqual({ r: 255, g: 128, b: 0, a: 0.25 });
	// CSS değerleri aralık dışına taşarsa kırpılır, geçersiz sayılmaz.
	expect(parseColor("rgb(300, -5, 0)")).toEqual({ r: 255, g: 0, b: 0, a: 1 });
	expect(parseColor("rgba(0, 0, 0, 1.5)")).toEqual({ r: 0, g: 0, b: 0, a: 1 });
	expect(parseColor("rgba(0, 0, 0, -0.5)")).toEqual({ r: 0, g: 0, b: 0, a: 0 });
});

test("hsl()/hsla() derece, açı birimi, yüzde ve alfa biçimlerini ayrıştırır", () => {
	expect(parseColor("hsl(0, 100%, 50%)")).toEqual({ r: 255, g: 0, b: 0, a: 1 });
	expect(parseColor("hsl(120 100% 50%)")).toEqual({ r: 0, g: 255, b: 0, a: 1 });
	expect(parseColor("hsl(240deg, 100%, 50%)")).toEqual({ r: 0, g: 0, b: 255, a: 1 });
	expect(parseColor("hsl(-120, 100%, 50%)")).toEqual({ r: 0, g: 0, b: 255, a: 1 });
	expect(parseColor("hsl(0.5turn 100% 50%)")).toEqual({ r: 0, g: 255, b: 255, a: 1 });
	expect(parseColor("hsla(0, 0%, 100%, 20%)")).toEqual({ r: 255, g: 255, b: 255, a: 0.2 });
	expect(parseColor("hsl(120 100% 50% / 50%)")).toEqual({ r: 0, g: 255, b: 0, a: 0.5 });
	expect(parseColor("hsl(0, 0%, 0%)")).toEqual({ r: 0, g: 0, b: 0, a: 1 });
});

test("transparent ve çıplak HSL üçlüsü ayrıştırılır", () => {
	expect(parseColor("transparent")).toEqual({ r: 0, g: 0, b: 0, a: 0 });
	expect(parseColor("  TRANSPARENT ")).toEqual({ r: 0, g: 0, b: 0, a: 0 });

	// openani.me accent rampası `--fds-accent-*` token'larını böyle tutuyor.
	expect(parseColor("206, 100%, 42%")).toEqual(parseColor("hsl(206, 100%, 42%)"));
	expect(parseColor("206, 100%, 42%")).not.toBeNull();
});

test("geçersiz renk metinleri null döner", () => {
	const invalid = [
		"",
		"   ",
		"#12",
		"#12345",
		"#gggggg",
		"123456",
		"rgb(1, 2)",
		"rgb(1 2 3 4)",
		"rgb(1, 2, 3,)",
		"rgb(1 2 3 /)",
		"rgba(a, b, c)",
		"rgb()",
		"hsl(0, 50, 50%)",
		"hsl(0, 100%)",
		"hsl(10px, 100%, 50%)",
		"hsl(0 100% 50% 0.5)",
		"206 100% 42%",
		"206, 100, 42",
		"var(--fds-accent-base)",
		"red",
		"linear-gradient(#000, #fff)"
	];
	for (const value of invalid) {
		expect(parseColor(value)).toBeNull();
	}
	expect(parseColor(null)).toBeNull();
	expect(parseColor(undefined)).toBeNull();
});

test("colorToHex ve compositeOver beklendiği gibi davranır", () => {
	expect(colorToHex({ r: 255, g: 0, b: 0, a: 1 })).toBe("#ff0000");
	expect(colorToHex({ r: 255, g: 0, b: 0, a: 0.5 })).toBe("#ff000080");
	expect(colorToHex(parseColor("#f008")!)).toBe("#ff000088");

	const whiteHalf = parseColor("rgba(255, 255, 255, 0.5)")!;
	const black = parseColor("#000")!;
	expect(compositeOver(whiteHalf, black)).toEqual({ r: 128, g: 128, b: 128, a: 1 });
	expect(compositeOver(parseColor("transparent")!, black)).toEqual(black);
	expect(compositeOver(parseColor("#ff0000")!, black)).toEqual({ r: 255, g: 0, b: 0, a: 1 });
	expect(compositeOver(black, parseColor("#fff")!)).toEqual(black);
});

// --- WCAG kontrast ----------------------------------------------------------

test("relativeLuminance bilinen değerleri verir", () => {
	expect(relativeLuminance("#000000")).toBe(0);
	expect(relativeLuminance("#ffffff")).toBe(1);
	expect(relativeLuminance("#808080")).toBeCloseTo(0.21586, 4);
	// Alfa relativeLuminance'ta yok sayılır; kompozit için contrastRatio kullanılır.
	expect(relativeLuminance("rgba(255, 255, 255, 0.1)")).toBe(1);
	expect(Number.isNaN(relativeLuminance("bilinmeyen"))).toBe(true);
});

test("contrastRatio siyah/beyaz, aynı renk ve bilinen eşiklerde doğru", () => {
	expect(contrastRatio("#000000", "#ffffff")).toBe(21);
	expect(contrastRatio("#ffffff", "#000000")).toBe(21);
	expect(contrastRatio("#123456", "#123456")).toBe(1);

	// Klasik WCAG sınır örnekleri.
	expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
	expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
	expect(contrastRatio("#0000ff", "#ffffff")).toBeCloseTo(8.59, 2);

	expect(Number.isNaN(contrastRatio("#12", "#fff"))).toBe(true);
	expect(Number.isNaN(contrastRatio("#fff", "yok"))).toBe(true);
});

test("yarı saydam ön plan ve zemin arka plan üzerine kompozitlenir", () => {
	// %50 siyah, beyaz üzerinde #808080 olur.
	const overWhite = contrastRatio("rgba(0, 0, 0, 0.5)", "#ffffff");
	expect(overWhite).toBeCloseTo(contrastRatio("#808080", "#ffffff"), 6);

	// %50 beyaz, siyah üzerinde #808080 olur.
	const overBlack = contrastRatio("rgba(255, 255, 255, 0.5)", "#000000");
	expect(overBlack).toBeCloseTo(contrastRatio("#808080", "#000000"), 6);

	// Tamamen saydam ön plan arka planı değiştirmez: oran 1.
	expect(contrastRatio("transparent", "#123456")).toBe(1);

	// Yarı saydam zemin, varsayılan beyaz zeminin üzerine bindirilir.
	expect(contrastRatio("#000000", "rgba(0, 0, 0, 0.5)")).toBeCloseTo(
		contrastRatio("#000000", "#808080"),
		6
	);
	// İstenirse zemin için taban rengi verilebilir.
	expect(contrastRatio("#000000", "rgba(255, 255, 255, 0.5)", "#000000")).toBeCloseTo(
		contrastRatio("#000000", "#808080"),
		6
	);
});

test("WCAG eşik yardımcıları normal ve büyük metni ayırır", () => {
	expect(WCAG_THRESHOLDS).toEqual({
		AA_NORMAL: 4.5,
		AA_LARGE: 3,
		AAA_NORMAL: 7,
		AAA_LARGE: 4.5
	});
	expect(requiredRatio("AA", false)).toBe(4.5);
	expect(requiredRatio("AA", true)).toBe(3);
	expect(requiredRatio("AAA", false)).toBe(7);
	expect(requiredRatio("AAA", true)).toBe(4.5);

	expect(meetsAA(4.5)).toBe(true);
	expect(meetsAA(4.49)).toBe(false);
	expect(meetsAA(3, true)).toBe(true);
	expect(meetsAA(2.99, true)).toBe(false);
	expect(meetsAAA(7)).toBe(true);
	expect(meetsAAA(6.99)).toBe(false);
	expect(meetsAAA(4.5, true)).toBe(true);
	expect(meetsAAA(4.49, true)).toBe(false);

	expect(wcagLevel(7)).toBe("AAA");
	expect(wcagLevel(4.5)).toBe("AA");
	expect(wcagLevel(4.49)).toBe("fail");
	expect(wcagLevel(4.5, true)).toBe("AAA");
	expect(wcagLevel(3, true)).toBe("AA");
	expect(wcagLevel(2.99, true)).toBe("fail");
	expect(wcagLevel(Number.NaN)).toBe("fail");
});

// --- Token çözümleme --------------------------------------------------------

test("var() zincirleri, geri dönüşler ve çıplak üçlüler çözülür", () => {
	const tokens: TokenMap = {
		"--fds-accent-dark-1": "209, 100%, 36%",
		"--fds-accent-default": "hsl(var(--fds-accent-dark-1))",
		"--fds-accent-secondary": "hsla(var(--fds-accent-dark-1), 90%)",
		"--a": "var(--b)",
		"--b": "var(--c, #123456)",
		"--c": "#abcdef",
		"--damgalı": "#ff0000 !important;"
	};

	expect(resolveCssValue("var(--a)", tokens)).toBe("#abcdef");
	expect(resolveCssValue("var(--yok, #fff)", tokens)).toBe("#fff");
	expect(resolveCssValue("var(--yok, var(--c))", tokens)).toBe("#abcdef");
	expect(resolveCssValue("var(--fds-accent-default)", tokens)).toBe("hsl(209, 100%, 36%)");
	expect(resolveCssValue("var(--yok)", tokens)).toBeNull();
	expect(resolveTokenValue(tokens, "--fds-accent-secondary")).toBe(
		"hsla(209, 100%, 36%, 90%)"
	);
	expect(resolveTokenValue(tokens, "--yok")).toBeNull();

	expect(resolveTokenColor(tokens, "--fds-accent-default")).toEqual(
		parseColor("hsl(209, 100%, 36%)")
	);
	const secondary = resolveTokenColor(tokens, "--fds-accent-secondary");
	expect(secondary).toEqual(parseColor("hsla(209, 100%, 36%, 90%)"));
	expect(secondary?.a).toBeCloseTo(0.9, 6);

	// Doğrudan çıplak HSL üçlüsü taşıyan token.
	expect(resolveTokenColor({ "--fds-accent-base": "206, 100%, 42%" }, "--fds-accent-base")).toEqual(
		parseColor("hsl(206, 100%, 42%)")
	);
	// Değer sonundaki `!important` renk ayrıştırmayı bozmaz.
	expect(resolveTokenColor(tokens, "--damgalı")).toEqual({ r: 255, g: 0, b: 0, a: 1 });
});

test("döngüsel veya kendine referanslı var() zincirleri sonsuza gitmeden null döner", () => {
	const cycle: TokenMap = {
		"--x": "var(--y)",
		"--y": "var(--x)",
		"--z": "var(--z)"
	};
	expect(resolveCssValue("var(--x)", cycle)).toBeNull();
	expect(resolveCssValue("var(--z)", cycle)).toBeNull();
	expect(resolveTokenColor(cycle, "--x")).toBeNull();

	// Döngüdeki bir halka fallback taşıyorsa fallback kurtarır.
	const withFallback: TokenMap = {
		"--x": "var(--y, #00ff00)",
		"--y": "var(--x, #ff0000)"
	};
	expect(resolveTokenColor(withFallback, "--x")).toEqual({ r: 0, g: 255, b: 0, a: 1 });
});

// --- Tema denetimi ----------------------------------------------------------

test("varsayılan çiftler gerçek OpenAnime token adlarını kullanır", () => {
	expect(DEFAULT_CONTRAST_PAIRS.length).toBeGreaterThanOrEqual(12);
	const ids = DEFAULT_CONTRAST_PAIRS.map((pair) => pair.id);
	expect(new Set(ids).size).toBe(ids.length);
	for (const pair of DEFAULT_CONTRAST_PAIRS) {
		expect(pair.foreground.startsWith("--fds-")).toBe(true);
		expect(pair.background.startsWith("--fds-")).toBe(true);
	}
	const foregrounds = new Set(DEFAULT_CONTRAST_PAIRS.map((pair) => pair.foreground));
	expect(foregrounds.has("--fds-text-primary")).toBe(true);
	expect(foregrounds.has("--fds-text-secondary")).toBe(true);
	expect(foregrounds.has("--fds-text-tertiary")).toBe(true);
	expect(foregrounds.has("--fds-text-on-accent-primary")).toBe(true);
});

test("gerçek katalog token'larıyla koyu tema metin çiftleri geçer", () => {
	const result = auditTheme(catalogTokens("dark"));
	const primary = result.findings.find((f) => f.id === "text-primary-on-base")!;
	expect(primary.severity).not.toBe("error");
	expect(primary.passesAA).toBe(true);
	expect(primary.passesAAA).toBe(true);
	expect(primary.level).toBe("AAA");
	expect(primary.ratio).not.toBeNull();
	expect(primary.ratio!).toBeGreaterThan(7);
	expect(primary.requiredRatio).toBe(4.5);
	expect(result.summary.checked).toBe(DEFAULT_CONTRAST_PAIRS.length);
	expect(result.summary.failedAA).toBe(0);
	expect(result.findings.some((f) => f.severity === "error")).toBe(false);
});

test("gerçek katalog token'larıyla açık temada üçüncül metin AA'yı kalamaz", () => {
	const light = auditTheme(catalogTokens("light"));
	const tertiary = light.findings.find((f) => f.id === "text-tertiary-on-base")!;
	expect(tertiary.foreground).toBe("--fds-text-tertiary");
	expect(tertiary.background).toBe("--fds-solid-background-base");
	expect(tertiary.passesAA).toBe(false);
	expect(tertiary.severity).toBe("error");
	expect(tertiary.requiredRatio).toBe(4.5);
	expect(tertiary.ratio!).toBeLessThan(4.5);
	expect(tertiary.message).toContain("4.5");

	const primary = light.findings.find((f) => f.id === "text-primary-on-base")!;
	expect(primary.passesAA).toBe(true);
	expect(light.summary.failedAA).toBeGreaterThan(0);
	expect(light.summary.passedAA + light.summary.failedAA).toBe(light.summary.checked);
});

test("token ezmesi kalan senaryoyu error bulgusuyla raporlar", () => {
	const tokens = catalogTokens("dark", { "--fds-text-primary": "#333333" });
	const result = auditTheme(tokens, {
		pairs: [
			{
				id: "ozel-metin",
				label: "Özel metin",
				foreground: "--fds-text-primary",
				background: "--fds-solid-background-base"
			}
		]
	});

	expect(result.findings).toHaveLength(1);
	const finding = result.findings[0];
	expect(finding.severity).toBe("error");
	expect(finding.passesAA).toBe(false);
	expect(finding.passesAAA).toBe(false);
	expect(finding.level).toBe("fail");
	expect(finding.requiredRatio).toBe(4.5);
	expect(finding.foregroundValue).toBe("#333333");
	expect(finding.backgroundValue).toBe("hsl(0, 0%, 13%)");
	expect(finding.ratio).toBeCloseTo(
		contrastRatio("#333333", resolveTokenColor(tokens, "--fds-solid-background-base")!),
		6
	);
	expect(finding.ratio!).toBeLessThan(4.5);
	expect(finding.message).toContain("AA");
	expect(result.summary).toMatchObject({
		total: 1,
		checked: 1,
		passedAA: 0,
		failedAA: 1,
		errors: 1,
		warnings: 0,
		infos: 0,
		unresolved: 0
	});
	expect(result.summary.worst).toBe(finding);
});

test("duz renk çiftleri geçen, uyarı ve kalan bulgularını ayırır", () => {
	const pairs: ContrastPair[] = [
		{ id: "aaa", foreground: "#000000", background: "#ffffff" },
		{ id: "aa-kenar", foreground: "#767676", background: "#ffffff" },
		{ id: "kalan", foreground: "#777777", background: "#ffffff" }
	];
	const result = auditColorPairs(pairs);

	const aaa = result.findings.find((f) => f.id === "aaa")!;
	expect(aaa.severity).toBe("info");
	expect(aaa.passesAA).toBe(true);
	expect(aaa.passesAAA).toBe(true);
	expect(aaa.level).toBe("AAA");
	expect(aaa.ratio).toBeCloseTo(21, 6);
	expect(aaa.message).toContain("AAA");

	const warning = result.findings.find((f) => f.id === "aa-kenar")!;
	expect(warning.severity).toBe("warning");
	expect(warning.passesAA).toBe(true);
	expect(warning.passesAAA).toBe(false);
	expect(warning.level).toBe("AA");
	expect(warning.ratio).toBeCloseTo(4.54, 2);

	const failed = result.findings.find((f) => f.id === "kalan")!;
	expect(failed.severity).toBe("error");
	expect(failed.passesAA).toBe(false);
	expect(failed.passesAAA).toBe(false);
	expect(failed.level).toBe("fail");
	expect(failed.ratio).toBeCloseTo(4.48, 2);

	expect(result.summary).toMatchObject({
		total: 3,
		checked: 3,
		passedAA: 2,
		failedAA: 1,
		errors: 1,
		warnings: 1,
		infos: 1,
		unresolved: 0
	});
	expect(result.summary.worst?.id).toBe("kalan");
});

test("büyük metin ve özel requiredRatio eşiği kullanılır", () => {
	const result = auditColorPairs([
		{ id: "buyuk", foreground: "#888888", background: "#ffffff", large: true },
		{ id: "ozel-esik", foreground: "#777777", background: "#ffffff", requiredRatio: 4 }
	]);
	const large = result.findings.find((f) => f.id === "buyuk")!;
	expect(large.requiredRatio).toBe(3);
	expect(large.passesAA).toBe(true);
	expect(large.passesAAA).toBe(false); // AAA büyük metin eşiği 4.5, oran ~3.54
	expect(large.level).toBe("AA");
	expect(large.severity).toBe("warning");
	expect(large.ratio!).toBeGreaterThan(3);
	expect(large.ratio!).toBeLessThan(4.5);

	const custom = result.findings.find((f) => f.id === "ozel-esik")!;
	expect(custom.requiredRatio).toBe(4);
	expect(custom.passesAA).toBe(true);
	expect(custom.severity).toBe("warning");
});

test("token var() zinciri ve çıplak HSL üçlüsü denetimde çözülür", () => {
	const tokens: TokenMap = {
		"--fds-text-on-accent-primary": "#ffffff",
		"--fds-accent-default": "hsl(var(--fds-accent-dark-1))",
		"--fds-accent-dark-1": "206, 100%, 42%",
		"--fds-solid-background-base": "#000000"
	};
	const result = auditTheme(tokens, {
		pairs: [
			{
				id: "accent-buton",
				foreground: "--fds-text-on-accent-primary",
				background: "--fds-accent-default"
			}
		]
	});
	const finding = result.findings[0];
	expect(finding.foregroundValue).toBe("#ffffff");
	expect(finding.backgroundValue).toBe("hsl(206, 100%, 42%)");
	expect(finding.ratio).toBeCloseTo(contrastRatio("#ffffff", "hsl(206, 100%, 42%)"), 6);
	expect(finding.ratio!).toBeGreaterThan(4);
});

test("yarı saydam zemin token'ı taban token üzerine kompozitlenir", () => {
	const tokens: TokenMap = {
		"--fds-text-primary": "#ffffff",
		"--fds-card-background-default": "hsla(0, 0%, 100%, 50%)",
		"--fds-solid-background-base": "#000000"
	};
	const pair: ContrastPair = {
		id: "kart-metni",
		foreground: "--fds-text-primary",
		background: "--fds-card-background-default"
	};
	const result = auditTheme(tokens, { pairs: [pair] });
	const cardBg = compositeOver(
		parseColor("hsla(0, 0%, 100%, 50%)")!,
		parseColor("#000000")!
	);
	expect(result.findings[0].ratio).toBeCloseTo(contrastRatio("#ffffff", cardBg), 6);

	// Taban token'ı yoksa options.backdrop ile beyaz taban seçilebilir.
	const withoutBase: TokenMap = {
		"--fds-text-primary": "#ffffff",
		"--fds-card-background-default": "hsla(0, 0%, 100%, 50%)"
	};
	const overWhite = auditTheme(withoutBase, { pairs: [pair], backdrop: "#ffffff" });
	expect(overWhite.findings[0].ratio).toBeCloseTo(contrastRatio("#ffffff", "#ffffff"), 6);
});

test("çözülemeyen token'lar info olarak raporlanır veya atlanır", () => {
	const tokens: TokenMap = {
		"--fds-text-primary": "var(--eksik)",
		"--fds-solid-background-base": "#000000",
		"--fds-text-secondary": "#ffffff",
		"--fds-card-background-default": "var(--dongu)",
		"--dongu": "var(--dongu)"
	};
	const pairs: ContrastPair[] = [
		{
			id: "cozulmeyen-on",
			foreground: "--fds-text-primary",
			background: "--fds-solid-background-base"
		},
		{
			id: "cozulmeyen-arka",
			foreground: "--fds-text-secondary",
			background: "--fds-card-background-default"
		},
		{
			id: "bilinmeyen-token",
			foreground: "--fds-yok",
			background: "--fds-solid-background-base"
		},
		{
			id: "gecen",
			foreground: "--fds-text-secondary",
			background: "--fds-solid-background-base"
		}
	];

	const result = auditTheme(tokens, { pairs });
	expect(result.findings).toHaveLength(4);
	const unresolved = result.findings.filter((f) => f.ratio === null);
	expect(unresolved).toHaveLength(3);
	for (const finding of unresolved) {
		expect(finding.severity).toBe("info");
		expect(finding.passesAA).toBe(false);
		expect(finding.passesAAA).toBe(false);
		expect(finding.level).toBeNull();
		expect(finding.message).toContain("çözülemedi");
	}
	expect(result.findings.find((f) => f.id === "cozulmeyen-on")?.unresolved).toBe("foreground");
	expect(result.findings.find((f) => f.id === "cozulmeyen-arka")?.unresolved).toBe("background");
	expect(result.findings.find((f) => f.id === "bilinmeyen-token")?.unresolved).toBe("foreground");
	expect(result.findings.find((f) => f.id === "cozulmeyen-on")?.foregroundValue).toBeNull();
	expect(result.findings.find((f) => f.id === "cozulmeyen-on")?.backgroundValue).toBe("#000000");

	const gecen = result.findings.find((f) => f.id === "gecen")!;
	expect(gecen.passesAA).toBe(true);
	expect(gecen.ratio).toBeCloseTo(21, 6);

	expect(result.summary.total).toBe(4);
	expect(result.summary.checked).toBe(1);
	expect(result.summary.unresolved).toBe(3);
	expect(result.summary.infos).toBe(4); // 3 çözülemeyen + AAA geçen
	expect(result.summary.worst?.id).toBe("gecen");

	// Raporlama kapatılınca yalnızca hesaplanabilen çift kalır.
	const onlyChecked = auditTheme(tokens, { pairs, reportUnresolved: false });
	expect(onlyChecked.findings.map((f) => f.id)).toEqual(["gecen"]);
	expect(onlyChecked.summary.total).toBe(1);
	expect(onlyChecked.summary.unresolved).toBe(0);
});

test("extraPairs varsayılanlara eklenir; bilinmeyen arka plan token'ı için backdropToken kullanılır", () => {
	const tokens = catalogTokens("dark", {
		"--fds-yerel-yuzey": "var(--fds-solid-background-base)"
	});
	const result = auditTheme(tokens, {
		extraPairs: [
			{
				id: "yerel-yuzey-metni",
				foreground: "--fds-text-primary",
				background: "--fds-yerel-yuzey"
			}
		]
	});
	expect(result.findings).toHaveLength(DEFAULT_CONTRAST_PAIRS.length + 1);
	const extra = result.findings.find((f) => f.id === "yerel-yuzey-metni")!;
	expect(extra.backgroundValue).toBe("var(--fds-solid-background-base)");
	expect(extra.passesAA).toBe(true);
	expect(extra.ratio).toBeCloseTo(
		contrastRatio(
			resolveTokenColor(tokens, "--fds-text-primary")!,
			resolveTokenColor(tokens, "--fds-yerel-yuzey")!
		),
		6
	);
});

// --- CSS metin taraması -----------------------------------------------------

test("CSS taraması !important, boş/tekrarlanan kural, bilinmeyen token ve bozuk rengi bulur", () => {
	const css = `
:root { --fds-yerel: #ffffff; }
.kart {
  color: var(--fds-text-primary);
  background-color: var(--fds-solid-background-base) !important;
}
.kart {
  color: var(--fds-text-primary);
  background-color: var(--fds-solid-background-base) !important;
}
.bos { /* color: #fff !important; */ }
.gizli {
  color: #12;
  border-color: rgb(1, 2);
}
.ozel {
  color: var(--fds-yerel);
  background-color: var(--fds-hayali);
  --kendi-rengim: var(--fds-degil);
}
@media (max-width: 600px) {
  .kart { color: #000000 !important; }
}
`;
	const result = analyzeCss(css);

	expect(result.summary.ruleCount).toBe(7);
	expect(result.summary.emptyRuleCount).toBe(1);
	expect(result.summary.duplicateRuleCount).toBe(1);
	expect(result.summary.importantCount).toBe(3);
	expect(result.summary.unresolvedColorCount).toBe(2);
	expect(result.summary.unknownTokens).toEqual(["--fds-hayali", "--fds-degil"]);

	const important = result.issues.find((issue) => issue.kind === "important")!;
	expect(important.count).toBe(3);
	expect(important.severity).toBe("warning");
	expect(important.message).toContain("3");

	const empty = result.issues.find((issue) => issue.kind === "empty-rule")!;
	expect(empty.selector).toBe(".bos");

	const duplicate = result.issues.find((issue) => issue.kind === "duplicate-rule")!;
	expect(duplicate.selector).toBe(".kart");
	expect(duplicate.count).toBe(2);

	const unknown = result.issues.filter((issue) => issue.kind === "unknown-token");
	expect(unknown.map((issue) => issue.token).sort()).toEqual(["--fds-degil", "--fds-hayali"]);
	for (const issue of unknown) {
		expect(issue.severity).toBe("warning");
		expect(issue.message).toContain(issue.token!);
	}

	const badColors = result.issues.filter((issue) => issue.kind === "unresolved-color");
	expect(badColors.map((issue) => issue.property).sort()).toEqual(["border-color", "color"]);
	expect(badColors.every((issue) => issue.severity === "warning")).toBe(true);

	expect(result.summary.issueCount).toBe(result.issues.length);
	expect(result.issues.every((issue) => typeof issue.line === "number" && issue.line >= 1)).toBe(
		true
	);
});

test("CSS taraması yorum, tırnak, @media ve @keyframes içini doğru ayırır", () => {
	const css = `
/* .yorum { color: #12 !important; } */
.a::before { content: "}"; color: white; }
@keyframes belir {
  from { opacity: 0; }
  to { opacity: 1; }
}
@media (min-width: 900px) {
  .a { color: var(--fds-text-primary); }
}
`;
	const result = analyzeCss(css);
	expect(result.summary.importantCount).toBe(0);
	expect(result.summary.ruleCount).toBe(5); // .a::before, from, to, içteki .a (+ @media yaprak değil)
	expect(result.summary.declarationCount).toBe(5);
	expect(result.summary.emptyRuleCount).toBe(0);
	expect(result.summary.duplicateRuleCount).toBe(0);
	expect(result.summary.unknownTokens).toEqual([]);
	expect(result.issues).toEqual([]);
});

test("aynı kural farklı bağlamlarda tekrar sayılmaz; aynı seçici farklı gövde de tekrar değildir", () => {
	const css = `
.kart { color: #ffffff; }
.kart { color: #000000; }
@media (max-width: 600px) {
  .kart { color: #ffffff; }
}
`;
	const result = analyzeCss(css);
	expect(result.summary.ruleCount).toBe(3);
	expect(result.summary.duplicateRuleCount).toBe(0);
	expect(result.issues.some((issue) => issue.kind === "duplicate-rule")).toBe(false);
});

test("CSS taraması bilinen token listesi parametresini ve importantLimit'i dikkate alır", () => {
	const css = `
.a {
  color: var(--fds-yerel-token);
  background-color: var(--fds-text-primary);
  border-color: #ffffff !important;
}
`;
	const custom = analyzeCss(css, {
		knownTokens: ["--fds-yerel-token"],
		importantLimit: 1
	});
	expect(custom.summary.unknownTokens).toEqual(["--fds-text-primary"]);
	expect(custom.summary.importantCount).toBe(1);
	expect(custom.issues.some((issue) => issue.kind === "important")).toBe(false);
	expect(custom.issues.filter((issue) => issue.kind === "unknown-token")).toHaveLength(1);

	// Varsayılan katalog listesi verilmezse FDS_TOKENS kullanılır.
	const catalog = analyzeCss(".a { color: var(--fds-text-primary); }");
	expect(catalog.summary.unknownTokens).toEqual([]);
	expect(catalog.issues).toEqual([]);
});

test("CSS taramasında geçerli modern renkler ve kısayol bildirimleri yanlış pozitif üretmez", () => {
	const css = `
.a {
  color: inherit;
  background-color: color-mix(in srgb, #fff, #000);
  border-color: currentColor;
  outline-color: transparent;
  fill: none;
  stroke: rebeccapurple;
  accent-color: auto;
  background: linear-gradient(90deg, #000, #fff);
  border: 1px solid #000;
  --ozel-renk: bu-bir-renk-degil;
}
`;
	const result = analyzeCss(css);
	expect(result.summary.unresolvedColorCount).toBe(0);
	expect(result.issues).toEqual([]);
});

test("CSS taraması kök dışı tanımlı özel token'ları bilinmeyen saymaz, boş girdide sıfır döner", () => {
	const empty = analyzeCss("");
	expect(empty.summary).toEqual({
		ruleCount: 0,
		declarationCount: 0,
		importantCount: 0,
		emptyRuleCount: 0,
		duplicateRuleCount: 0,
		unknownTokens: [],
		unresolvedColorCount: 0,
		issueCount: 0
	});
	expect(empty.issues).toEqual([]);

	const css = `
.a { --fds-custom: #fff; color: var(--fds-custom); }
.b { background-color: var(--fds-custom); }
`;
	const result = analyzeCss(css);
	expect(result.summary.unknownTokens).toEqual([]);
	expect(result.issues).toEqual([]);
});

// --- Renk körlüğü simülasyonu -----------------------------------------------

test("renk körlüğü matrisleri 4x5 SVG feColorMatrix biçiminde ve geçerlidir", () => {
	const types: ColorBlindnessType[] = [
		"protanopia",
		"deuteranopia",
		"tritanopia",
		"achromatopsia"
	];
	for (const type of types) {
		const matrix = colorBlindnessMatrix(type);
		expect(matrix).toHaveLength(4);
		for (const row of matrix) {
			expect(row).toHaveLength(5);
			expect(row.every((value) => Number.isFinite(value))).toBe(true);
		}
		// İlk üç satır renk kanallarını ağırlıklı ortalar: toplamları 1 olmalı.
		for (let i = 0; i < 3; i++) {
			const sum = matrix[i][0] + matrix[i][1] + matrix[i][2];
			expect(sum).toBeCloseTo(1, 9);
			// Saydamlık satırına karışmazlar.
			expect(matrix[i][3]).toBe(0);
			expect(matrix[i][4]).toBe(0);
		}
		// Alfa satırı kimliktir.
		expect(matrix[3]).toEqual([0, 0, 0, 1, 0]);

		const values = colorBlindnessMatrixValues(type);
		expect(values.split(/\s+/)).toHaveLength(20);
		const filter = colorBlindnessFilter(type);
		expect(filter).toContain("<filter");
		expect(filter).toContain(`id="${colorBlindnessFilterId(type)}"`);
		expect(filter).toContain('type="matrix"');
		expect(filter).toContain(`values="${values}"`);
	}

	// Tam renk körlüğünde üç kanal aynı ağırlıkları kullanır.
	const achromatopsia = colorBlindnessMatrix("achromatopsia");
	expect(achromatopsia[0]).toEqual(achromatopsia[1]);
	expect(achromatopsia[1]).toEqual(achromatopsia[2]);

	// Farklı türler farklı matrisler üretir.
	expect(colorBlindnessMatrix("protanopia")).not.toEqual(colorBlindnessMatrix("deuteranopia"));
	expect(colorBlindnessMatrix("deuteranopia")).not.toEqual(colorBlindnessMatrix("tritanopia"));
});

test("renk körlüğü matrisi her çağrıda bağımsız kopya döner", () => {
	const first = colorBlindnessMatrix("protanopia");
	first[0][0] = 999;
	expect(colorBlindnessMatrix("protanopia")[0][0]).not.toBe(999);
	expect(() => colorBlindnessMatrix("bozuk" as ColorBlindnessType)).toThrow();
	expect(() => colorBlindnessFilter("bozuk" as ColorBlindnessType)).toThrow();
});

// --- Erişilebilir renk önerisi ----------------------------------------------

test("suggestAccessibleColor hedefi zaten geçen renge dokunmaz", () => {
	expect(suggestAccessibleColor("#123456", "#ffffff")).toBe("#123456");
	expect(suggestAccessibleColor("#FFF", "#000000")).toBe("#ffffff");
	expect(suggestAccessibleColor("#000000", "#ffffff")).toBe("#000000");
	expect(suggestAccessibleColor("#777777", "#777777", 1)).toBe("#777777");
	expect(suggestAccessibleColor("yok", "#ffffff")).toBeNull();
	expect(suggestAccessibleColor("#ffffff", "yok")).toBeNull();
});

test("suggestAccessibleColor hedef oranı gerçekten karşılayan hex döndürür", () => {
	const cases: [string, string, number][] = [
		["#777777", "#ffffff", 4.5],
		["#000000", "#000000", 4.5],
		["#ffffff", "#ffffff", 4.5],
		["#ff0000", "#ffffff", 4.5],
		["#00ff00", "#ffffff", 4.5],
		["#00aaff", "#ffffff", 4.5],
		["#333333", "#222222", 4.5],
		["#ff6b6b", "#fff7e6", 7],
		["#1e90ff", "#111827", 4.5],
		["rgba(255, 0, 0, 0.5)", "#ffffff", 4.5]
	];
	for (const [fg, bg, target] of cases) {
		const suggestion = suggestAccessibleColor(fg, bg, target);
		expect(suggestion).not.toBeNull();
		expect(suggestion!).toMatch(/^#[0-9a-f]{6}$/);
		expect(contrastRatio(suggestion!, bg)).toBeGreaterThanOrEqual(target);
	}
});

test("suggestAccessibleColor geçen ama AAA altındaki rengi koyulaştırarak hedefe taşır", () => {
	const suggestion = suggestAccessibleColor("#767676", "#ffffff", 7);
	expect(suggestion).not.toBeNull();
	expect(suggestion).not.toBe("#767676");
	expect(contrastRatio(suggestion!, "#ffffff")).toBeGreaterThanOrEqual(7);
	// Açık zeminde çözüm koyulaşma yönünde olmalı.
	expect(relativeLuminance(suggestion!)).toBeLessThan(relativeLuminance("#767676"));
});

test("suggestAccessibleColor ulaşılamayan hedefte en yüksek kontrastlı ucu döndürür", () => {
	const suggestion = suggestAccessibleColor("#808080", "#808080", 21);
	expect(suggestion).toBe("#000000");
	// #808080 zemininde siyah, beyazdan daha yüksek kontrast verir; hedef 21'e ulaşılamaz.
	expect(contrastRatio(suggestion!, "#808080")).toBeCloseTo(
		contrastRatio("#000000", "#808080"),
		6
	);
	expect(contrastRatio("#ffffff", "#808080")).toBeLessThan(
		contrastRatio(suggestion!, "#808080")
	);
	expect(contrastRatio(suggestion!, "#808080")).toBeLessThan(21);
});
