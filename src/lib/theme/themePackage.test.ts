/**
 * `bun test src/lib/theme/themePackage` ile çalışır.
 *
 * Tema paketi (`.oatheme.json`) ve paylaşım kodunun sözleşmesini sınar:
 *   - Sürümlü paket şeması, doğrulama ve okunaklı serileştirme
 *   - Eski `Project` kayıtlarının kayıpsız yükseltilmesi
 *   - Güvenli dosya adı üretimi (Windows/macOS tuzakları)
 *   - Paylaşım kodunun sıkıştırma, önek, boyut ve bozulma davranışı
 *
 * Buradaki modül DOM/Tauri'ye dokunmadığı için testler de yalnızca saf
 * veriyle çalışır; `theme.ts` yalnızca tip olarak içe alınır.
 */

import { describe, expect, test } from "bun:test";
import { deflateRawSync } from "node:zlib";

import type { ThemeDoc } from "$lib/theme/theme";
import {
	SHARE_CODE_MAX_LENGTH,
	THEME_PACKAGE_EXTENSION,
	THEME_PACKAGE_FORMAT,
	THEME_PACKAGE_LIMITS,
	THEME_PACKAGE_MAX_BYTES,
	THEME_PACKAGE_VERSION,
	ThemePackageError,
	createThemePackage,
	decodeShareCode,
	encodeShareCode,
	packageSummary,
	parseThemePackage,
	serializeThemePackage,
	stripCover,
	themePackageFilename,
	type ThemePackageErrorCode,
	type ThemePackageInput
} from "$lib/theme/themePackage";

// --- Test yardımcıları -------------------------------------------------------

/** Geçerli, küçük bir tema belgesi. Testler yalnızca ilgili alanı değiştirir. */
function makeDoc(overrides: Partial<ThemeDoc> = {}): ThemeDoc {
	return {
		accent: [206, 100, 42],
		mode: "system",
		controlCornerRadius: null,
		overlayCornerRadius: null,
		imports: [],
		tokenOverrides: { "--fds-accent-base": "hsl(340, 82%, 52%)" },
		ruleOverrides: {},
		rawCss: "body { color: #f5f5f5; }",
		...overrides
	};
}

function hasKey(value: object, key: string): boolean {
	return Object.prototype.hasOwnProperty.call(value, key);
}

/** Senkron çağrının `ThemePackageError` fırlattığını ve kodunu doğrular. */
function expectPackageError(fn: () => unknown, code: ThemePackageErrorCode): ThemePackageError {
	try {
		fn();
	} catch (error) {
		expect(error).toBeInstanceOf(ThemePackageError);
		const pkgError = error as ThemePackageError;
		expect(pkgError.code).toBe(code);
		expect(pkgError.message.length).toBeGreaterThan(0);
		return pkgError;
	}
	throw new Error(`ThemePackageError (${code}) fırlatılması bekleniyordu ama çağrı başarılı oldu.`);
}

/** Async çağrının `ThemePackageError` fırlattığını ve kodunu doğrular. */
async function expectPackageErrorAsync(
	promise: Promise<unknown>,
	code: ThemePackageErrorCode
): Promise<ThemePackageError> {
	try {
		await promise;
	} catch (error) {
		expect(error).toBeInstanceOf(ThemePackageError);
		const pkgError = error as ThemePackageError;
		expect(pkgError.code).toBe(code);
		expect(pkgError.message.length).toBeGreaterThan(0);
		return pkgError;
	}
	throw new Error(`ThemePackageError (${code}) fırlatılması bekleniyordu ama çağrı başarılı oldu.`);
}

const BASE64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/**
 * Sıkıştırmanın küçültemeyeceği, deterministik bir metin üretir.
 * Büyük `cover` ve kod uzunluğu sınırı testlerinde kullanılır.
 */
function pseudoRandomBase64(length: number): string {
	let state = 0x12345678;
	let out = "";
	for (let i = 0; i < length; i++) {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		out += BASE64URL_ALPHABET[state >>> 26];
	}
	return out;
}

/** Paylaşım kodu testlerinde ortak kullanılan, Türkçe + emoji içeren girdi. */
function baseInput(): ThemePackageInput {
	return {
		name: "Sakura 🌸 — Türkçe Tema",
		author: "Ayşe Çağlar",
		description: "Ğüşiöç karakterleri ve emoji 🎨 içeren açıklama.",
		doc: makeDoc({
			rawCss: "/* Türkçe yorum: Şeker 🌸 */ .kart { background: linear-gradient(90deg, #ff00aa, #00aaff); }",
			tokenOverrides: { "--fds-accent-base": "340, 82%, 52%" }
		}),
		css: ".kart { color: #fff; }"
	};
}

// --- Paket oluşturma ---------------------------------------------------------

describe("createThemePackage", () => {
	test("geçerli girdiden sürümlü paket üretir, adı kırpar ve accent/mode'u doc'tan türetir", () => {
		const pkg = createThemePackage({ name: "  Sakura Gece  ", doc: makeDoc() });

		expect(pkg.format).toBe(THEME_PACKAGE_FORMAT);
		expect(pkg.format).toBe("openanime-theme");
		expect(pkg.version).toBe(THEME_PACKAGE_VERSION);
		expect(pkg.version).toBe(1);
		expect(pkg.name).toBe("Sakura Gece");
		expect(pkg.accent).toEqual([206, 100, 42]);
		expect(pkg.mode).toBe("system");
		expect(pkg.doc).toEqual(makeDoc());
		expect(pkg.doc).not.toBe(makeDoc());

		// Verilmeyen opsiyonel alanlar nesnede hiç bulunmamalı (JSON'da da yok).
		expect(hasKey(pkg, "author")).toBe(false);
		expect(hasKey(pkg, "description")).toBe(false);
		expect(hasKey(pkg, "cover")).toBe(false);
		expect(hasKey(pkg, "source")).toBe(false);
		expect(hasKey(pkg, "ui")).toBe(false);
		expect(hasKey(pkg, "css")).toBe(false);
	});

	test("tüm isteğe bağlı alanları korur, bilinmeyen üst düzey alanları temizler", () => {
		const ui = { version: 1, editMode: "visual", seedMode: "dark", ozel: { a: 1 } };
		const input = {
			name: "Türkçe Tema",
			author: "  Ayşe  ",
			description: "  Açıklama  ",
			createdAt: 1000,
			updatedAt: 2000,
			cover: "data:image/png;base64,AAAA",
			source: "https://github.com/ornek/tema",
			accent: [340, 82, 52] as [number, number, number],
			mode: "dark" as const,
			doc: makeDoc({ mode: "light" }),
			ui,
			css: ".x { color: red; }",
			extra: "atılmalı"
		};

		const pkg = createThemePackage(input);

		expect(pkg.author).toBe("Ayşe");
		expect(pkg.description).toBe("Açıklama");
		expect(pkg.createdAt).toBe(1000);
		expect(pkg.updatedAt).toBe(2000);
		expect(pkg.cover).toBe("data:image/png;base64,AAAA");
		expect(pkg.source).toBe("https://github.com/ornek/tema");
		// Üst düzey accent/mode verilmişse doc'taki değeri ezmez.
		expect(pkg.accent).toEqual([340, 82, 52]);
		expect(pkg.mode).toBe("dark");
		expect(pkg.ui).toEqual(ui);
		expect(pkg.ui).not.toBe(ui); // dışarıdan gelen nesneyle paylaşılmaz
		expect(pkg.css).toBe(".x { color: red; }");
		expect(hasKey(pkg, "extra")).toBe(false);
	});

	test("boş bırakılan opsiyonel metin alanları pakete yazılmaz", () => {
		const pkg = createThemePackage({
			name: "Sade",
			author: "   ",
			description: "",
			source: " ",
			cover: "",
			css: "",
			doc: makeDoc()
		});
		expect(hasKey(pkg, "author")).toBe(false);
		expect(hasKey(pkg, "description")).toBe(false);
		expect(hasKey(pkg, "source")).toBe(false);
		expect(hasKey(pkg, "cover")).toBe(false);
		expect(hasKey(pkg, "css")).toBe(false);
	});

	test("doc içindeki isteğe bağlı alanları korur, bilinmeyen doc alanlarını temizler", () => {
		const doc = makeDoc({
			seedTokens: { "--fds-accent-base": "206, 100%, 42%" },
			importedRules: [
				{
					at: ["@media (max-width: 768px)"],
					selector: ".anime-card",
					body: "background: #111;",
					note: "kart"
				},
				{ selector: ".rozet", body: "color: #fff;" }
			],
			importedTokens: { "--fds-bg": "#111" },
			importedAccent: [206, 100, 42],
			siteAccent: [206, 100, 42],
			siteRamp: ["1, 1%, 1%", "2, 2%, 2%"],
			siteNewYear: true,
			importedCss: ".eski { color: red; }",
			accentAliases: [{ name: "--accent-primary", delta: [0, 0, 0], alpha: 80 }],
			radiusAliases: [{ name: "--radius-card", delta: 2 }],
			tokenAliases: [{ name: "--bg-page", source: "--fds-bg" }]
		});
		const dirtyDoc = { ...doc, bilinmeyen: "x" };

		const pkg = createThemePackage({ name: "Doc", doc: dirtyDoc as ThemeDoc });

		expect(pkg.doc).toEqual(doc);
		expect(hasKey(pkg.doc, "bilinmeyen")).toBe(false);
		expect(pkg.doc).not.toBe(dirtyDoc);
	});

	test("ad sınırındaysa kabul edilir, sınırı aşarsa too-large fırlatır", () => {
		const exact = "a".repeat(THEME_PACKAGE_LIMITS.name);
		expect(createThemePackage({ name: exact, doc: makeDoc() }).name.length).toBe(
			THEME_PACKAGE_LIMITS.name
		);

		const err = expectPackageError(
			() => createThemePackage({ name: "a".repeat(THEME_PACKAGE_LIMITS.name + 1), doc: makeDoc() }),
			"too-large"
		);
		expect(err.field).toBe("name");
		expect(err.message).toContain(String(THEME_PACKAGE_LIMITS.name));
	});

	test("eksik, boş ya da metin olmayan ad invalid-fields fırlatır", () => {
		expectPackageError(
			() => createThemePackage({ name: "", doc: makeDoc() }),
			"invalid-fields"
		);
		expectPackageError(
			() => createThemePackage({ name: "   ", doc: makeDoc() }),
			"invalid-fields"
		);
		expectPackageError(
			() => createThemePackage({ name: 42, doc: makeDoc() } as unknown as ThemePackageInput),
			"invalid-fields"
		);
		expectPackageError(
			() => createThemePackage({ doc: makeDoc() } as unknown as ThemePackageInput),
			"invalid-fields"
		);
	});

	test("doc zorunludur: eksik, null ya da nesne olmayan doc invalid-fields fırlatır", () => {
		for (const badDoc of [undefined, null, [], "doc", 7, true]) {
			const err = expectPackageError(
				() => createThemePackage({ name: "X", doc: badDoc } as unknown as ThemePackageInput),
				"invalid-fields"
			);
			expect(err.message).toContain("doc");
			expect(err.field).toBe("doc");
		}
	});

	test("doc içindeki geçersiz alanlar invalid-fields fırlatır ve alan adını bildirir", () => {
		const cases: { doc: unknown; field: string }[] = [
			{ doc: { ...makeDoc(), mode: "sepia" }, field: "doc.mode" },
			{ doc: { ...makeDoc(), accent: [1, 2] }, field: "doc.accent" },
			{ doc: { ...makeDoc(), accent: [1, 2, "3"] }, field: "doc.accent" },
			{ doc: { ...makeDoc(), controlCornerRadius: "8" }, field: "doc.controlCornerRadius" },
			{ doc: { ...makeDoc(), overlayCornerRadius: Number.NaN }, field: "doc.overlayCornerRadius" },
			{ doc: { ...makeDoc(), imports: "x" }, field: "doc.imports" },
			{ doc: { ...makeDoc(), imports: [1] }, field: "doc.imports" },
			{ doc: { ...makeDoc(), tokenOverrides: { "--x": 5 } }, field: "doc.tokenOverrides" },
			{ doc: { ...makeDoc(), ruleOverrides: [] }, field: "doc.ruleOverrides" },
			{ doc: { ...makeDoc(), rawCss: 12 }, field: "doc.rawCss" },
			{
				doc: { ...makeDoc(), importedRules: [{ selector: ".a" }] },
				field: "doc.importedRules[0].body"
			},
			{ doc: { ...makeDoc(), importedRules: "x" }, field: "doc.importedRules" },
			{ doc: { ...makeDoc(), importedRules: ["x"] }, field: "doc.importedRules[0]" },
			{
				doc: { ...makeDoc(), importedRules: [{ body: "color: red" }] },
				field: "doc.importedRules[0].selector"
			},
			{
				doc: { ...makeDoc(), importedRules: [{ selector: ".a", body: "x", note: 5 }] },
				field: "doc.importedRules[0].note"
			},
			{
				doc: {
					...makeDoc(),
					importedRules: [{ selector: ".a", body: "x", at: [5] }]
				},
				field: "doc.importedRules[0].at"
			},
			{ doc: { ...makeDoc(), seedTokens: { "--x": 1 } }, field: "doc.seedTokens" },
			{ doc: { ...makeDoc(), importedTokens: [] }, field: "doc.importedTokens" },
			{ doc: { ...makeDoc(), importedAccent: [1, 2] }, field: "doc.importedAccent" },
			{ doc: { ...makeDoc(), siteAccent: [1, 2] }, field: "doc.siteAccent" },
			{ doc: { ...makeDoc(), siteRamp: "x" }, field: "doc.siteRamp" },
			{ doc: { ...makeDoc(), siteNewYear: "evet" }, field: "doc.siteNewYear" },
			{ doc: { ...makeDoc(), importedCss: 5 }, field: "doc.importedCss" },
			{ doc: { ...makeDoc(), accentAliases: "x" }, field: "doc.accentAliases" },
			{ doc: { ...makeDoc(), accentAliases: ["x"] }, field: "doc.accentAliases[0]" },
			{
				doc: { ...makeDoc(), accentAliases: [{ delta: [0, 0, 0] }] },
				field: "doc.accentAliases[0].name"
			},
			{
				doc: { ...makeDoc(), accentAliases: [{ name: "--a", delta: [0, 0] }] },
				field: "doc.accentAliases[0].delta"
			},
			{
				doc: { ...makeDoc(), accentAliases: [{ name: "--a", delta: [0, 0, 0], alpha: "x" }] },
				field: "doc.accentAliases[0].alpha"
			},
			{ doc: { ...makeDoc(), radiusAliases: "x" }, field: "doc.radiusAliases" },
			{ doc: { ...makeDoc(), radiusAliases: [5] }, field: "doc.radiusAliases[0]" },
			{
				doc: { ...makeDoc(), radiusAliases: [{ delta: 2 }] },
				field: "doc.radiusAliases[0].name"
			},
			{
				doc: { ...makeDoc(), radiusAliases: [{ name: "--r", delta: "2" }] },
				field: "doc.radiusAliases[0].delta"
			},
			{ doc: { ...makeDoc(), tokenAliases: "x" }, field: "doc.tokenAliases" },
			{ doc: { ...makeDoc(), tokenAliases: [5] }, field: "doc.tokenAliases[0]" },
			{
				doc: { ...makeDoc(), tokenAliases: [{ name: "--bg" }] },
				field: "doc.tokenAliases[0]"
			}
		];

		for (const { doc, field } of cases) {
			const err = expectPackageError(
				() => createThemePackage({ name: "X", doc: doc as ThemeDoc }),
				"invalid-fields"
			);
			expect(err.field).toBe(field);
		}

		// Zorunlu alanı eksik doc da reddedilir.
		const { rawCss: _rawCss, ...withoutRawCss } = makeDoc();
		expectPackageError(
			() => createThemePackage({ name: "X", doc: withoutRawCss as ThemeDoc }),
			"invalid-fields"
		);
	});

	test("opsiyonel üst düzey alanların tipleri doğrulanır", () => {
		expectPackageError(
			() => createThemePackage({ name: "X", doc: makeDoc(), createdAt: -1 }),
			"invalid-fields"
		);
		expectPackageError(
			() => createThemePackage({ name: "X", doc: makeDoc(), updatedAt: Number.NaN }),
			"invalid-fields"
		);
		expectPackageError(
			() => createThemePackage({ name: "X", doc: makeDoc(), createdAt: "dün" as unknown as number }),
			"invalid-fields"
		);
		expectPackageError(
			() => createThemePackage({ name: "X", doc: makeDoc(), cover: "javascript:alert(1)" }),
			"invalid-fields"
		);
		expectPackageError(
			() => createThemePackage({ name: "X", doc: makeDoc(), cover: "dosya.png" }),
			"invalid-fields"
		);
		expectPackageError(
			() =>
				createThemePackage({
					name: "X",
					doc: makeDoc(),
					ui: [] as unknown as ThemePackageInput["ui"]
				}),
			"invalid-fields"
		);
		expectPackageError(
			() =>
				createThemePackage({
					name: "X",
					doc: makeDoc(),
					ui: "durum" as unknown as ThemePackageInput["ui"]
				}),
			"invalid-fields"
		);
		expectPackageError(
			() => createThemePackage({ name: "X", doc: makeDoc(), author: 42 as unknown as string }),
			"invalid-fields"
		);
		expectPackageError(
			() => createThemePackage({ name: "X", doc: makeDoc(), mode: "sepia" as never }),
			"invalid-fields"
		);
		expectPackageError(
			() => createThemePackage({ name: "X", doc: makeDoc(), css: 5 as unknown as string }),
			"invalid-fields"
		);
		expectPackageError(
			() => createThemePackage({ name: "X", doc: makeDoc(), cover: 5 as unknown as string }),
			"invalid-fields"
		);
	});

	test("nesne olmayan girdi ve döngüsel ui invalid-fields fırlatır", () => {
		const nonObjectErr = expectPackageError(
			() => createThemePackage(null as unknown as ThemePackageInput),
			"invalid-fields"
		);
		expect(nonObjectErr.field).toBe("package");

		const cyclicUi: Record<string, unknown> = { version: 1 };
		cyclicUi.self = cyclicUi;
		const uiErr = expectPackageError(
			() => createThemePackage({ name: "X", doc: makeDoc(), ui: cyclicUi }),
			"invalid-fields"
		);
		expect(uiErr.field).toBe("ui");
	});

	test("alan uzunluğu sınırları too-large fırlatır", () => {
		const cases: { field: string; input: ThemePackageInput }[] = [
			{
				field: "author",
				input: { name: "X", doc: makeDoc(), author: "a".repeat(THEME_PACKAGE_LIMITS.author + 1) }
			},
			{
				field: "description",
				input: {
					name: "X",
					doc: makeDoc(),
					description: "a".repeat(THEME_PACKAGE_LIMITS.description + 1)
				}
			},
			{
				field: "source",
				input: { name: "X", doc: makeDoc(), source: "a".repeat(THEME_PACKAGE_LIMITS.source + 1) }
			},
			{
				field: "cover",
				input: {
					name: "X",
					doc: makeDoc(),
					cover: "data:image/png;base64," + "A".repeat(THEME_PACKAGE_LIMITS.cover)
				}
			},
			{
				field: "css",
				input: { name: "X", doc: makeDoc(), css: "a".repeat(THEME_PACKAGE_LIMITS.css + 1) }
			}
		];

		for (const { field, input } of cases) {
			const err = expectPackageError(() => createThemePackage(input), "too-large");
			expect(err.field).toBe(field);
		}
	});

	test("toplam boyut 2 MB'ı aşarsa too-large fırlatır", () => {
		const err = expectPackageError(
			() =>
				createThemePackage({
					name: "Büyük",
					doc: makeDoc({ rawCss: "x".repeat(THEME_PACKAGE_MAX_BYTES + 1) })
				}),
			"too-large"
		);
		expect(err.message).toContain("2 MB");
	});

	test("sınırın altındaki büyük paket kabul edilir", () => {
		// 1 MB'lık tekrar eden CSS toplam sınırın altında kalmalı.
		const pkg = createThemePackage({
			name: "Sınır Altı",
			doc: makeDoc({ rawCss: "a".repeat(1024 * 1024) })
		});
		expect(pkg.doc.rawCss.length).toBe(1024 * 1024);
	});
});

// --- Serileştirme ve ayrıştırma ---------------------------------------------

describe("serializeThemePackage / parseThemePackage", () => {
	test("serialize okunaklı JSON üretir, parse aynı paketi geri verir", () => {
		const pkg = createThemePackage({
			...baseInput(),
			createdAt: 111,
			updatedAt: 222,
			source: "https://github.com/ornek/tema",
			cover: "data:image/png;base64,AAAA",
			ui: { version: 1, editMode: "code", adv: { kart: true } }
		});

		const text = serializeThemePackage(pkg);

		expect(text).toContain('\n  "format": "openanime-theme"');
		expect(text.endsWith("\n")).toBe(true);
		expect(JSON.parse(text)).toEqual(pkg);
		expect(parseThemePackage(text)).toEqual(pkg);
	});

	test("serializeThemePackage ham girdiyi de normalize ederek yazar", () => {
		const text = serializeThemePackage({ name: "  Ham  ", doc: makeDoc() });
		const parsed = JSON.parse(text) as Record<string, unknown>;
		expect(parsed.format).toBe("openanime-theme");
		expect(parsed.name).toBe("Ham");
	});

	test("parse doğrudan nesne girdisini kabul eder ve bilinmeyen alanları temizler", () => {
		const pkg = createThemePackage({ name: "Nesne", doc: makeDoc() });
		const dirty = {
			...pkg,
			extra: "atılmalı",
			doc: { ...pkg.doc, docExtra: 1 }
		};

		const parsed = parseThemePackage(dirty);

		expect(parsed).toEqual(pkg);
		expect(hasKey(parsed, "extra")).toBe(false);
		expect(hasKey(parsed.doc, "docExtra")).toBe(false);
	});

	test("eksik accent/mode doc'tan türetilir; null opsiyonel alanlar atılır", () => {
		const raw = {
			format: "openanime-theme",
			version: 1,
			name: "Türet",
			author: null,
			description: null,
			source: null,
			cover: null,
			ui: null,
			css: null,
			doc: makeDoc({ accent: [10, 20, 30], mode: "light" })
		};

		const pkg = parseThemePackage(raw);

		expect(pkg.accent).toEqual([10, 20, 30]);
		expect(pkg.mode).toBe("light");
		for (const key of ["author", "description", "source", "cover", "ui", "css"]) {
			expect(hasKey(pkg, key)).toBe(false);
		}
	});

	test("parse metindeki BOM'u tolere eder", () => {
		const pkg = createThemePackage({ name: "BOM", doc: makeDoc() });
		const text = "\uFEFF" + serializeThemePackage(pkg);
		expect(parseThemePackage(text)).toEqual(pkg);
	});
});

// --- Hata yolları ------------------------------------------------------------

describe("parseThemePackage hataları", () => {
	test("geçersiz JSON invalid-json fırlatır", () => {
		const err = expectPackageError(() => parseThemePackage("{ bozuk json"), "invalid-json");
		expect(err.message).toContain("JSON");
	});

	test("nesne olmayan girdiler (null, dizi, sayı, metin) invalid-format fırlatır", () => {
		for (const text of ["null", "[]", "42", '"metin"', "true"]) {
			expectPackageError(() => parseThemePackage(text), "invalid-format");
		}
		for (const value of [null, undefined, [], 42, true, false]) {
			expectPackageError(() => parseThemePackage(value), "invalid-format");
		}
	});

	test("yanlış format invalid-format fırlatır ve bulunan değeri mesajda anar", () => {
		const bad = { format: "baska-format", version: 1, name: "X", doc: makeDoc() };
		const err = expectPackageError(() => parseThemePackage(JSON.stringify(bad)), "invalid-format");
		expect(err.message).toContain("baska-format");
	});

	test("format alanı hiç olmayan rastgele nesne invalid-format fırlatır", () => {
		expectPackageError(() => parseThemePackage({ name: "Belirsiz" }), "invalid-format");
		expectPackageError(() => parseThemePackage({ format: undefined, name: "X" }), "invalid-format");
		expectPackageError(
			() => parseThemePackage({ format: null, version: 1, name: "X", doc: makeDoc() }),
			"invalid-format"
		);
	});

	test("desteklenmeyen sürüm unsupported-version fırlatır", () => {
		const future = { format: "openanime-theme", version: 2, name: "X", doc: makeDoc() };
		const err = expectPackageError(() => parseThemePackage(future), "unsupported-version");
		expect(err.message).toContain("2");

		expectPackageError(
			() => parseThemePackage({ ...future, version: 99 }),
			"unsupported-version"
		);
	});

	test("eksik ya da sayı olmayan sürüm invalid-fields fırlatır", () => {
		const base = { format: "openanime-theme", name: "X", doc: makeDoc() };
		expectPackageError(() => parseThemePackage(base), "invalid-fields");
		expectPackageError(() => parseThemePackage({ ...base, version: "1" }), "invalid-fields");
		expectPackageError(() => parseThemePackage({ ...base, version: null }), "invalid-fields");
	});

	test("eksik doc invalid-fields fırlatır", () => {
		const noDoc = { format: "openanime-theme", version: 1, name: "X" };
		const err = expectPackageError(() => parseThemePackage(noDoc), "invalid-fields");
		expect(err.message).toContain("doc");
	});

	test("eksik ya da boş ad invalid-fields fırlatır", () => {
		expectPackageError(
			() => parseThemePackage({ format: "openanime-theme", version: 1, doc: makeDoc() }),
			"invalid-fields"
		);
		expectPackageError(
			() => parseThemePackage({ format: "openanime-theme", version: 1, name: "   ", doc: makeDoc() }),
			"invalid-fields"
		);
	});

	test("aşırı büyük JSON metni ve aşırı büyük içerik too-large fırlatır", () => {
		// Ham metin ön kontrolü: 2 MB'ın iki katından uzun metin ayrıştırılmadan reddedilir.
		expectPackageError(
			() => parseThemePackage(" ".repeat(THEME_PACKAGE_MAX_BYTES * 2 + 10)),
			"too-large"
		);

		const hugePkg = {
			format: "openanime-theme",
			version: 1,
			name: "Büyük",
			doc: makeDoc({ rawCss: "a".repeat(THEME_PACKAGE_MAX_BYTES) })
		};
		expectPackageError(() => parseThemePackage(hugePkg), "too-large");
		expectPackageError(() => parseThemePackage(JSON.stringify(hugePkg)), "too-large");
	});

	test("döngüsel ya da JSON'a çevrilemeyen nesne invalid-fields fırlatır", () => {
		const cyclic: Record<string, unknown> = {
			format: "openanime-theme",
			version: 1,
			name: "Döngü",
			doc: makeDoc()
		};
		cyclic.self = cyclic;
		expectPackageError(() => parseThemePackage(cyclic), "invalid-fields");

		expectPackageError(
			() => parseThemePackage({ format: "openanime-theme", version: 1, name: "BigInt", doc: 10n }),
			"invalid-fields"
		);
	});
});

// --- Eski proje kaydından geçiş ----------------------------------------------

describe("eski Project kaydından yükseltme", () => {
	const legacyProject = {
		id: "proj-1",
		name: "Eski Proje",
		createdAt: 111,
		updatedAt: 222,
		doc: makeDoc(),
		ui: { version: 1, editMode: "visual", adv: { kart: true } },
		cssText: "/* eski css */ .kart { color: red; }",
		externalPath: "C:\\temalar\\eski.css",
		source: "https://github.com/ornek/eski-tema",
		coverImage: "data:image/png;base64,BBBB"
	};

	test("JSON metninden yükseltilir: doc, name, ui, css, source, cover taşınır", () => {
		const pkg = parseThemePackage(JSON.stringify(legacyProject));

		expect(pkg.format).toBe("openanime-theme");
		expect(pkg.version).toBe(1);
		expect(pkg.name).toBe("Eski Proje");
		expect(pkg.createdAt).toBe(111);
		expect(pkg.updatedAt).toBe(222);
		expect(pkg.doc).toEqual(makeDoc());
		expect(pkg.ui).toEqual(legacyProject.ui);
		expect(pkg.css).toBe(legacyProject.cssText);
		expect(pkg.source).toBe(legacyProject.source);
		expect(pkg.cover).toBe(legacyProject.coverImage);
		expect(pkg.accent).toEqual([206, 100, 42]);
		expect(pkg.mode).toBe("system");

		// Eski kayda özgü alanlar pakete sızmaz.
		expect(hasKey(pkg, "id")).toBe(false);
		expect(hasKey(pkg, "externalPath")).toBe(false);
		expect(hasKey(pkg, "cssText")).toBe(false);
		expect(hasKey(pkg, "coverImage")).toBe(false);
	});

	test("nesne olarak verilen eski proje de yükseltilir; null cover/source ve boş css atılır", () => {
		const legacy = {
			...legacyProject,
			coverImage: null,
			source: null,
			cssText: ""
		};

		const pkg = parseThemePackage(legacy);

		expect(pkg.name).toBe("Eski Proje");
		expect(pkg.ui).toEqual(legacyProject.ui);
		expect(pkg.doc).toEqual(makeDoc());
		expect(hasKey(pkg, "cover")).toBe(false);
		expect(hasKey(pkg, "source")).toBe(false);
		expect(hasKey(pkg, "css")).toBe(false);
	});

	test("eski projede bozuk doc reddedilir", () => {
		const broken = { ...legacyProject, doc: { ...makeDoc(), mode: "bozuk" } };
		const err = expectPackageError(() => parseThemePackage(broken), "invalid-fields");
		expect(err.field).toBe("doc.mode");
	});

	test("eski projede ad boşsa invalid-fields fırlatır", () => {
		expectPackageError(
			() => parseThemePackage({ ...legacyProject, name: "   " }),
			"invalid-fields"
		);
	});
});

// --- Dosya adı ---------------------------------------------------------------

describe("themePackageFilename", () => {
	test("normal adı .oatheme.json uzantısıyla döndürür ve Türkçe/emojiyi korur", () => {
		expect(themePackageFilename("Sakura Gece")).toBe("Sakura Gece.oatheme.json");
		expect(themePackageFilename("  Şeker 🌸 Teması  ")).toBe("Şeker 🌸 Teması.oatheme.json");
		expect(themePackageFilename("Sakura Gece")).toContain(THEME_PACKAGE_EXTENSION);
	});

	test("Windows/macOS yasak karakterlerini tireye çevirir", () => {
		expect(themePackageFilename('a\\b/c:d*e?f"g<h>i|j')).toBe(
			"a-b-c-d-e-f-g-h-i-j.oatheme.json"
		);
		// Ardışık yasak karakterler tek tireye iner.
		expect(themePackageFilename("A//B::C")).toBe("A-B-C.oatheme.json");
	});

	test("kontrol karakterlerini temizler", () => {
		expect(themePackageFilename("Tema\u0000\u0001\u001f\u007f\u0085Adı")).toBe(
			"Tema-Adı.oatheme.json"
		);
	});

	test("baştaki/sondaki boşluk, nokta ve tireleri atar", () => {
		expect(themePackageFilename("  ..Tema..  ")).toBe("Tema.oatheme.json");
		expect(themePackageFilename("Tema... ")).toBe("Tema.oatheme.json");
		expect(themePackageFilename(".gizli")).toBe("gizli.oatheme.json");
		expect(themePackageFilename("-Tema-")).toBe("Tema.oatheme.json");
	});

	test("boş ya da yalnızca geçersiz karakterlerden oluşan adlarda yedek ad kullanır", () => {
		for (const bad of ["", "   ", "...", "///", "\\:*?", "\u0000\u0001", null, undefined]) {
			expect(themePackageFilename(bad)).toBe("tema.oatheme.json");
		}
	});

	test("yol geçişi denemeleri dosya adına yol bırakmaz", () => {
		const filename = themePackageFilename("../../etc/passwd");
		expect(filename).toBe("etc-passwd.oatheme.json");
		expect(filename).not.toContain("/");
		expect(filename).not.toContain("\\");
		expect(filename).not.toContain("..");
	});

	test("aşırı uzun adı kısaltır ve surrogate çiftini ortadan bölmez", () => {
		const short = themePackageFilename("a".repeat(200));
		expect(short).toBe("a".repeat(THEME_PACKAGE_LIMITS.filenameBase) + ".oatheme.json");

		// 79 'a' + 2 birimlik emoji = 81 birim; kırpma emojinin ortasına denk gelir.
		const withEmoji = "a".repeat(THEME_PACKAGE_LIMITS.filenameBase - 1) + "🌸";
		const cut = themePackageFilename(withEmoji);
		expect(cut).toBe("a".repeat(THEME_PACKAGE_LIMITS.filenameBase - 1) + ".oatheme.json");
		// Tek başına kalmış surrogate (bozuk karakter) olmamalı.
		expect(/[\uD800-\uDFFF]/.test(cut)).toBe(false);
	});

	test("uzantı zaten varsa çift eklemez", () => {
		expect(themePackageFilename("Sakura.oatheme.json")).toBe("Sakura.oatheme.json");
		expect(themePackageFilename("Sakura.OATHEME.JSON")).toBe("Sakura.oatheme.json");
		expect(themePackageFilename("Sakura.json")).toBe("Sakura.oatheme.json");
		expect(themePackageFilename(".oatheme.json")).toBe("tema.oatheme.json");
		expect(themePackageFilename("Sakura.oatheme.json.")).toBe("Sakura.oatheme.json");
	});
});

// --- Paylaşım kodu -----------------------------------------------------------

describe("paylaşım kodu", () => {
	test("Türkçe karakter ve emoji içeren paket gidiş-dönüşte aynen korunur", async () => {
		const pkg = createThemePackage(baseInput());

		const code = await encodeShareCode(pkg);
		expect(typeof code).toBe("string");
		expect(/^oa1z?\./.test(code)).toBe(true);

		const decoded = await decodeShareCode(code);
		expect(decoded).toEqual(pkg);
		expect(decoded.name).toBe("Sakura 🌸 — Türkçe Tema");
		expect(decoded.doc.rawCss).toContain("Şeker 🌸");
	});

	test("kod yalnızca URL güvenli karakterler içerir ve dolgu (=) taşımaz", async () => {
		const code = await encodeShareCode(createThemePackage(baseInput()));
		expect(/^oa1z?\.[A-Za-z0-9_-]+$/.test(code)).toBe(true);
		expect(code).not.toContain("=");
	});

	test("satır sonu/boşluk içeren yapıştırılmış kod da çözülür", async () => {
		const pkg = createThemePackage(baseInput());
		const code = await encodeShareCode(pkg);
		const wrapped = `  ${code.slice(0, 24)}\n  ${code.slice(24)}  \r\n`;
		expect(await decodeShareCode(wrapped)).toEqual(pkg);
	});

	test("tekrarlı CSS'te sıkıştırma devreye girer ve kodu belirgin kısaltır", async () => {
		const tekrar =
			".anime-card { background: #101018; color: #f5f5f5; border-radius: 12px; }\n".repeat(400);
		const pkg = createThemePackage({
			name: "Tekrar",
			doc: makeDoc({ rawCss: tekrar }),
			css: tekrar
		});

		const code = await encodeShareCode(pkg);

		expect(code.startsWith("oa1z.")).toBe(true);
		// Deflate + base64url, ham JSON'un belirgin biçimde altında kalmalı.
		expect(code.length).toBeLessThan(JSON.stringify(pkg).length / 4);
		expect(await decodeShareCode(code)).toEqual(pkg);
	});

	test("CompressionStream yoksa sıkıştırmasız `oa1.` önekine düşer ve yine çözülür", async () => {
		const pkg = createThemePackage(baseInput());
		const scope = globalThis as unknown as Record<string, unknown>;
		const original = globalThis.CompressionStream;
		try {
			scope.CompressionStream = undefined;
			const plain = await encodeShareCode(pkg);

			expect(plain.startsWith("oa1.")).toBe(true);
			expect(plain).not.toContain("oa1z.");
			expect(await decodeShareCode(plain)).toEqual(pkg);
		} finally {
			scope.CompressionStream = original;
		}
	});

	test("CompressionStream hata verirse de sıkıştırmasız `oa1.` öneğine düşülür", async () => {
		const pkg = createThemePackage(baseInput());
		const scope = globalThis as unknown as Record<string, unknown>;
		const original = globalThis.CompressionStream;
		try {
			scope.CompressionStream = class {
				constructor() {
					throw new Error("desteklenmiyor");
				}
			};
			const plain = await encodeShareCode(pkg);

			expect(plain.startsWith("oa1.")).toBe(true);
			expect(await decodeShareCode(plain)).toEqual(pkg);
		} finally {
			scope.CompressionStream = original;
		}
	});

	test("elle üretilmiş sıkıştırmasız `oa1.` kodu da çözülür", async () => {
		const pkg = createThemePackage(baseInput());
		const plain = "oa1." + Buffer.from(JSON.stringify(pkg), "utf8").toString("base64url");
		expect(await decodeShareCode(plain)).toEqual(pkg);
	});

	test("cover ve ui varsayılan olarak koda girmez; girdi paket değiştirilmez", async () => {
		const pkg = createThemePackage({
			...baseInput(),
			cover: "data:image/png;base64,AAAA",
			ui: { version: 1, editMode: "visual", adv: { ozel: true } }
		});

		const decoded = await decodeShareCode(await encodeShareCode(pkg));

		expect(hasKey(decoded, "cover")).toBe(false);
		expect(hasKey(decoded, "ui")).toBe(false);
		expect(decoded.name).toBe(pkg.name);
		expect(decoded.doc).toEqual(pkg.doc);
		expect(decoded.css).toBe(pkg.css);

		// Girdi paket mutasyona uğramamış olmalı.
		expect(pkg.cover).toBe("data:image/png;base64,AAAA");
		expect(pkg.ui).toEqual({ version: 1, editMode: "visual", adv: { ozel: true } });
	});

	test("includeCover ve includeUi seçenekleriyle cover/ui koda dahil edilir", async () => {
		const pkg = createThemePackage({
			...baseInput(),
			cover: "data:image/png;base64,AAAA",
			ui: { version: 1, editMode: "visual", adv: { ozel: true } }
		});

		const withCover = await decodeShareCode(await encodeShareCode(pkg, { includeCover: true }));
		expect(withCover.cover).toBe(pkg.cover);
		expect(hasKey(withCover, "ui")).toBe(false);

		const withUi = await decodeShareCode(await encodeShareCode(pkg, { includeUi: true }));
		expect(withUi.ui).toEqual(pkg.ui);
		expect(hasKey(withUi, "cover")).toBe(false);

		const both = await decodeShareCode(
			await encodeShareCode(pkg, { includeCover: true, includeUi: true })
		);
		expect(both).toEqual(pkg);
	});

	test("büyük cover varsayılan kodda yer kaplamaz; dahil edilince uzunluk sınırına takılır", async () => {
		const cover = "data:image/png;base64," + pseudoRandomBase64(120_000);
		const pkg = createThemePackage({ ...baseInput(), cover });

		const code = await encodeShareCode(pkg);
		expect(code.length).toBeLessThan(10_000);
		expect((await decodeShareCode(code)).cover).toBeUndefined();

		const err = await expectPackageErrorAsync(
			encodeShareCode(pkg, { includeCover: true }),
			"too-large"
		);
		expect(err.message).toContain("64.000");
	});

	test("kod uzunluğu sınırı encode sırasında anlaşılır too-large hatası verir", async () => {
		const pkg = createThemePackage({
			name: "Uzun",
			doc: makeDoc({ rawCss: pseudoRandomBase64(120_000) }),
			css: pseudoRandomBase64(120_000)
		});

		const err = await expectPackageErrorAsync(encodeShareCode(pkg), "too-large");
		expect(err.message).toContain("64.000");
	});
});

describe("decodeShareCode hataları", () => {
	const brokenJsonEnvelope = (payload: string) =>
		"oa1." + Buffer.from(payload, "utf8").toString("base64url");

	test("boş, yanlış önekli, boş gövdeli ve geçersiz base64 kodlar invalid-share-code fırlatır", async () => {
		const cases = [
			"",
			"   ",
			"merhaba",
			"oa2.AAAA",
			"oa1", // önek ayırıcısı yok
			"oa1.", // gövde boş
			"oa1z.", // gövde boş
			"oa1.!!!!", // alfabe dışı karakter
			"oa1.A", // uzunluk mod 4 === 1
			"oa1.ab", // son sextet dolgusu sıfır değil (kanonik değil)
			"oa1z.abcde" // sıkıştırılmış gövdede geçersiz uzunluk
		];
		for (const bad of cases) {
			await expectPackageErrorAsync(decodeShareCode(bad), "invalid-share-code");
		}
	});

	test("kesik (truncated) sıkıştırılmış kod invalid-share-code fırlatır", async () => {
		const pkg = createThemePackage({
			name: "Kesik",
			doc: makeDoc({ rawCss: ".kart { color: #fff; }\n".repeat(50) })
		});
		const code = await encodeShareCode(pkg);
		expect(code.startsWith("oa1z.")).toBe(true);

		for (const cut of [4, 8, 12]) {
			await expectPackageErrorAsync(decodeShareCode(code.slice(0, -cut)), "invalid-share-code");
		}
	});

	test("sıkıştırılmış gövde bozuk deflate verisi içeriyorsa invalid-share-code fırlatır", async () => {
		const bogus = "oa1z." + Buffer.from("bu bir deflate akışı değil").toString("base64url");
		await expectPackageErrorAsync(decodeShareCode(bogus), "invalid-share-code");
	});

	test("gövdesi bozuk JSON olan sıkıştırmasız kod invalid-json fırlatır", async () => {
		await expectPackageErrorAsync(decodeShareCode(brokenJsonEnvelope("{ bozuk json")), "invalid-json");
	});

	test("metin olmayan kod girdisi invalid-share-code fırlatır", async () => {
		await expectPackageErrorAsync(decodeShareCode(42 as unknown as string), "invalid-share-code");
	});

	test("DecompressionStream yoksa sıkıştırılmış kod invalid-share-code ile reddedilir", async () => {
		const pkg = createThemePackage(baseInput());
		const code = await encodeShareCode(pkg);
		expect(code.startsWith("oa1z.")).toBe(true);

		const scope = globalThis as unknown as Record<string, unknown>;
		const original = globalThis.DecompressionStream;
		try {
			scope.DecompressionStream = undefined;
			const err = await expectPackageErrorAsync(decodeShareCode(code), "invalid-share-code");
			expect(err.message).toContain("DecompressionStream");
		} finally {
			scope.DecompressionStream = original;
		}
	});

	test("geçersiz UTF-8 baytları invalid-share-code fırlatır", async () => {
		const invalidUtf8 = "oa1." + Buffer.from([0xff, 0xfe, 0xfd]).toString("base64url");
		await expectPackageErrorAsync(decodeShareCode(invalidUtf8), "invalid-share-code");
	});

	test("zarf sağlam ama içerik geçersiz paketse paket doğrulama hataları korunur", async () => {
		const wrongFormat = brokenJsonEnvelope(
			JSON.stringify({ format: "baska-format", version: 1, name: "X", doc: makeDoc() })
		);
		await expectPackageErrorAsync(decodeShareCode(wrongFormat), "invalid-format");

		const futureVersion = brokenJsonEnvelope(
			JSON.stringify({ format: "openanime-theme", version: 2, name: "X", doc: makeDoc() })
		);
		const versionErr = await expectPackageErrorAsync(
			decodeShareCode(futureVersion),
			"unsupported-version"
		);
		expect(versionErr.message).toContain("2");

		const missingDoc = brokenJsonEnvelope(
			JSON.stringify({ format: "openanime-theme", version: 1, name: "X" })
		);
		await expectPackageErrorAsync(decodeShareCode(missingDoc), "invalid-fields");
	});

	test("şişirme saldırısına karşı çözülmüş boyut sınırı uygulanır", async () => {
		// Sıkıştırılmış hâli küçük, açılmış hâli 2 MB'ı aşan bir JSON metni.
		const bigJson = '"' + "a".repeat(THEME_PACKAGE_MAX_BYTES + 1024) + '"';
		const compressed = deflateRawSync(Buffer.from(bigJson, "utf8"));
		const bomb = "oa1z." + Buffer.from(compressed).toString("base64url");

		expect(bomb.length).toBeLessThan(SHARE_CODE_MAX_LENGTH);

		const err = await expectPackageErrorAsync(decodeShareCode(bomb), "too-large");
		expect(err.message).toContain("2 MB");
	});

	test("64.000 karakteri aşan kod ayrıştırılmadan too-large fırlatır", async () => {
		const tooLong = "oa1." + "A".repeat(SHARE_CODE_MAX_LENGTH);
		const err = await expectPackageErrorAsync(decodeShareCode(tooLong), "too-large");
		expect(err.message).toContain("64.000");
	});
});

// --- Yardımcılar -------------------------------------------------------------

describe("yardımcılar", () => {
	test("stripCover cover'ı kaldırır ama orijinal paketi değiştirmez", () => {
		const pkg = createThemePackage({
			...baseInput(),
			cover: "data:image/png;base64,AAAA"
		});

		const stripped = stripCover(pkg);

		expect(hasKey(stripped, "cover")).toBe(false);
		expect(stripped.name).toBe(pkg.name);
		expect(stripped.doc).toEqual(pkg.doc);
		expect(stripped.format).toBe(pkg.format);
		expect(stripped.version).toBe(pkg.version);
		// Orijinal paket dokunulmadan kalır.
		expect(pkg.cover).toBe("data:image/png;base64,AAAA");
	});

	test("cover'ı olmayan pakette de yeni bir kopya döndürür", () => {
		const pkg = createThemePackage({ name: "Kapaksız", doc: makeDoc() });
		const stripped = stripCover(pkg);
		expect(stripped).toEqual(pkg);
		expect(stripped).not.toBe(pkg);
	});

	test("packageSummary hafif özeti ve varlık bayraklarını üretir", () => {
		const pkg = createThemePackage({
			name: "Özet",
			author: "Ayşe",
			description: "Açıklama",
			createdAt: 10,
			updatedAt: 20,
			source: "https://github.com/a/b",
			cover: "data:image/png;base64,AAAA",
			ui: { version: 1 },
			doc: makeDoc({ accent: [10, 20, 30], mode: "dark" }),
			css: "abc"
		});

		expect(packageSummary(pkg)).toEqual({
			name: "Özet",
			author: "Ayşe",
			description: "Açıklama",
			createdAt: 10,
			updatedAt: 20,
			source: "https://github.com/a/b",
			accent: [10, 20, 30],
			mode: "dark",
			hasCover: true,
			hasUi: true,
			cssLength: 3
		});

		const minimal = createThemePackage({ name: "Sade", doc: makeDoc() });
		expect(packageSummary(minimal)).toEqual({
			name: "Sade",
			accent: [206, 100, 42],
			mode: "system",
			hasCover: false,
			hasUi: false,
			cssLength: 0
		});
	});

	test("ThemePackageError Error'dan türer, adını ve alan bilgisini taşır", () => {
		const err = new ThemePackageError("invalid-fields", "Hatalı alan", { field: "name" });
		expect(err).toBeInstanceOf(Error);
		expect(err).toBeInstanceOf(ThemePackageError);
		expect(err.name).toBe("ThemePackageError");
		expect(err.code).toBe("invalid-fields");
		expect(err.field).toBe("name");
		expect(err.message).toBe("Hatalı alan");
	});
});
