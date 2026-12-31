/**
 * Tema paketi (`.oatheme.json`) ve paylaşım kodu çekirdeği.
 *
 * Neden ayrı bir paket formatı?
 *
 * Bugüne kadar dışa aktarma yalnızca `.css` dosyasıydı; o dosya temanın
 * kendisini değil, o an üretilmiş CSS metnini taşıyor. Görsel kontrollerin
 * durumu (`ui`), vurgu/kip gibi üst veriler ve kapak görseli kayboluyordu.
 * Kardeş proje OpenAnime-Desktops ise JSON tabanlı tema tanımları okuyacak;
 * bu yüzden alanları sürümlü, doğrulanabilir ve tek başına anlamlı bir paket
 * tanımlıyoruz:
 *
 *   {
 *     "format": "openanime-theme",
 *     "version": 1,
 *     "name": "Sakura Gece",
 *     "author": "…", "description": "…",
 *     "createdAt": 0, "updatedAt": 0,
 *     "cover": "data:image/…", "source": "https://…",
 *     "accent": [340, 82, 52], "mode": "dark",
 *     "doc": { … ThemeDoc … },
 *     "ui": { … EditorUiState … },
 *     "css": "…" // isteğe bağlı, üretilmiş CSS önbelleği
 *   }
 *
 * Tasarım kararları:
 *   - **Saf TypeScript**: DOM ya da Tauri çağrısı yoktur; `ThemeDoc` /
 *     `EditorUiState` yalnızca `import type` ile alınır. Aynı modül hem
 *     tarayıcıda (Svelte) hem Bun testlerinde hem de ileride masaüstü
 *     istemcisinde çalışır.
 *   - **Bilinmeyen alanlar temizlenir**: hem paket kökünde hem `doc` içinde
 *     yalnızca bu sürümün tanıdığı alanlar tutulur. İleride yeni alan
 *     eklenecekse `version` yükseltilir; eski sürümler bilinmeyen alanları
 *     sessizce taşımak yerine paket sürümünü reddeder (`unsupported-version`).
 *   - **`doc` zorunludur** ve `ThemeDoc`'un zorunlu alanları tek tek
 *     doğrulanır; tema belgesi olmayan bir paket açılamaz. `ui` isteğe
 *     bağlıdır: düz bir nesne olmalıdır ama şekli burada sabitlenmez
 *     (ilerideki `EditorUiState` sürümleri de taşınabilsin; editör tarafı
 *     zaten `isUiState` / `restoreUi` ile uyumluluğu denetler).
 *   - **Eski proje kaydı yükseltilir**: `format` alanı olmayan ama `doc`
 *     taşıyan nesneler eski `Project` kaydı sayılır. `cssText` → `css`,
 *     `coverImage` → `cover` eşlenir; `id`, `externalPath` gibi kayda özgü
 *     alanlar pakete girmez. `parseThemePackage` hem yeni paketi hem eski
 *     kaydı (JSON metni ya da nesne olarak) kabul eder.
 *   - **Boyut sınırları**: alan bazlı uzunluk sınırları ve paket başına
 *     2 MB toplam sınır vardır. Toplam sınır, normalize edilmiş paketin
 *     boşluksuz (compact) UTF-8 JSON boyutuna uygulanır; ham metin
 *     ayrıştırılmadan önce iki katıyla (4 MB) ön kontrol edilir ki okunaklı
 *     girinti payı yüzünden geçerli bir dosya reddedilmesin.
 *
 * Hata sözleşmesi (`ThemePackageError.code`):
 *   - `invalid-json`       : JSON metni çözümlenemedi (paket ya da paylaşım kodu içeriği).
 *   - `invalid-format`     : Girdi nesne değil, format alanı yanlış ya da paket/Proje değil.
 *   - `unsupported-version`: `version` sayı ama bu sürüm desteklenmiyor.
 *   - `invalid-fields`     : Zorunlu alan eksik/boş ya da bir alanın tipi/değeri geçersiz.
 *   - `too-large`          : Alan uzunluğu, paket boyutu ya da paylaşım kodu sınırı aşıldı.
 *   - `invalid-share-code` : Paylaşım kodu zarfı bozuk (önek, base64url, sıkıştırma, UTF-8).
 *
 * Tüm mesajlar kullanıcıya doğrudan gösterilebilecek Türkçe metinlerdir.
 */

import type { EditorUiState } from "$lib/services/projects";
import type { ImportedRule, ThemeDoc, ThemeMode } from "$lib/theme/theme";

// --- Genel sabitler ----------------------------------------------------------

/** Paketin `format` alanının sabit değeri. */
export const THEME_PACKAGE_FORMAT = "openanime-theme" as const;

/** Bu modülün ürettiği/okuduğu paket şeması sürümü. */
export const THEME_PACKAGE_VERSION = 1 as const;

/** Dışa aktarılan paket dosyalarının uzantısı. */
export const THEME_PACKAGE_EXTENSION = ".oatheme.json" as const;

/** Paketin boşluksuz UTF-8 JSON boyutu için üst sınır (2 MB). */
export const THEME_PACKAGE_MAX_BYTES = 2 * 1024 * 1024;

/** Paylaşım kodunun metin uzunluğu için üst sınır (64.000 karakter). */
export const SHARE_CODE_MAX_LENGTH = 64_000;

/**
 * Paylaşım kodu önekleri.
 *
 * `oa1.`  : UTF-8 JSON → base64url (sıkıştırmasız yedek)
 * `oa1z.` : UTF-8 JSON → deflate-raw → base64url (sıkıştırılmış)
 *
 * Önek sürümü (`1`) bir gün şema değişirse artırılır; böylece eski kodlar
 * yanlış yorumlanmak yerine açık bir hatayla reddedilir.
 */
export const SHARE_CODE_PREFIXES = {
	plain: "oa1.",
	compressed: "oa1z."
} as const;

/** Alan bazlı uzunluk sınırları (karakter). Ayrıca dosya adı tabanı da burada. */
export const THEME_PACKAGE_LIMITS = {
	name: 120,
	author: 120,
	description: 2_000,
	source: 2_048,
	/** Kapak görseli veri adresi (data URI) en fazla bu kadar karakter olabilir. */
	cover: 1_500_000,
	/** İsteğe bağlı CSS önbelleği. */
	css: 1_000_000,
	/** `themePackageFilename` içinde uzantı hariç dosya adı tabanı. */
	filenameBase: 80
} as const;

// --- Hata tipi ---------------------------------------------------------------

export type ThemePackageErrorCode =
	| "invalid-json"
	| "invalid-format"
	| "unsupported-version"
	| "invalid-fields"
	| "too-large"
	| "invalid-share-code";

export interface ThemePackageErrorOptions {
	/** Hatanın kaynağı olan alan yolu (ör. `name`, `doc.mode`, `shareCode`). */
	field?: string;
}

/**
 * Tema paketi işlemlerinin tek hata sınıfı.
 *
 * `message` kullanıcıya gösterilebilir Türkçe metindir; `code` çağıranın
 * dallanması (ör. "desteklenmeyen sürüm" için güncelleme önermek) içindir;
 * `field` hatalı alanı işaret eder (varsa).
 */
export class ThemePackageError extends Error {
	readonly code: ThemePackageErrorCode;
	readonly field?: string;

	constructor(
		code: ThemePackageErrorCode,
		message: string,
		options: ThemePackageErrorOptions = {}
	) {
		super(message);
		this.name = "ThemePackageError";
		this.code = code;
		if (options.field !== undefined) this.field = options.field;
		// Transpile edilmiş ortamlarda `instanceof ThemePackageError` doğru çalışsın.
		Object.setPrototypeOf(this, new.target.prototype);
	}
}

// --- Paket tipleri -----------------------------------------------------------

/** Editör arayüz durumu: tanınan `EditorUiState` ya da ilerideki sürümlerden düz nesne. */
export type ThemePackageUi = EditorUiState | Record<string, unknown>;

/**
 * Normalize edilmiş tema paketi.
 *
 * `accent` ve `mode` şemada isteğe bağlıdır; ancak normalize çıktıda her
 * zaman bulunur (girdide yoksa `doc` içinden türetilir). Böylece Launcher ve
 * OpenAnime-Desktops gibi tüketiciler belgeyi açmadan özet gösterebilir.
 */
export interface ThemePackage {
	format: typeof THEME_PACKAGE_FORMAT;
	version: typeof THEME_PACKAGE_VERSION;
	name: string;
	author?: string;
	description?: string;
	createdAt?: number;
	updatedAt?: number;
	/** Kapak görseli: `data:image/...` veri adresi ya da http(s) bağlantısı. */
	cover?: string;
	/** Temanın kaynağı (ör. GitHub bağlantısı). */
	source?: string;
	accent: [number, number, number];
	mode: ThemeMode;
	/** Temanın kendisi — zorunlu. */
	doc: ThemeDoc;
	/** Görsel kontrol durumu — isteğe bağlı, düz nesne. */
	ui?: ThemePackageUi;
	/** İsteğe bağlı, üretilmiş CSS önbelleği. */
	css?: string;
}

/**
 * `createThemePackage` / `encodeShareCode` girdisi: `format` ve `version`
 * alanları olmadan paket alanları. `null` değerler "alan yok" sayılır.
 */
export interface ThemePackageInput {
	name: string;
	author?: string | null;
	description?: string | null;
	createdAt?: number | null;
	updatedAt?: number | null;
	cover?: string | null;
	source?: string | null;
	accent?: readonly number[] | null;
	mode?: ThemeMode | null;
	doc: ThemeDoc;
	ui?: ThemePackageUi | null;
	css?: string | null;
}

/** Paylaşım koduna isteğe bağlı büyük alanları dahil etme seçenekleri. */
export interface ShareCodeOptions {
	/** Kapak görselini koda dahil et (varsayılan: `false`). */
	includeCover?: boolean;
	/** Editör arayüz durumunu koda dahil et (varsayılan: `false`). */
	includeUi?: boolean;
}

/** `packageSummary` çıktısı: liste/kart görünümleri için hafif özet. */
export interface ThemePackageSummary {
	name: string;
	author?: string;
	description?: string;
	createdAt?: number;
	updatedAt?: number;
	source?: string;
	accent: [number, number, number];
	mode: ThemeMode;
	hasCover: boolean;
	hasUi: boolean;
	cssLength: number;
}

// --- Küçük çalışma zamanı yardımcıları --------------------------------------

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8", { fatal: true });

function utf8ByteLength(text: string): number {
	return textEncoder.encode(text).byteLength;
}

function formatBytes(bytes: number): string {
	if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
	if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
	return `${bytes} bayt`;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOwn(record: Record<string, unknown>, key: string): boolean {
	return Object.prototype.hasOwnProperty.call(record, key);
}

/**
 * `__proto__` gibi özel adlı anahtarların prototipi değiştirmemesi için
 * güvenli özellik tanımı. (JSON'dan gelen bir token haritası doğrudan
 * `out[key] = value` ile kopyalanırsa `__proto__` anahtarı kaybolabilir.)
 */
function defineEntry<T>(target: Record<string, T>, key: string, value: T): void {
	Object.defineProperty(target, key, {
		value,
		enumerable: true,
		writable: true,
		configurable: true
	});
}

function assertMaxLength(value: string, field: string, limit: number, label: string): void {
	if (value.length > limit) {
		throw new ThemePackageError(
			"too-large",
			`${label} en fazla ${limit.toLocaleString("tr-TR")} karakter olabilir (şu an ${value.length}).`,
			{ field }
		);
	}
}

// --- Alan doğrulama yardımcıları --------------------------------------------

function readName(record: Record<string, unknown>): string {
	const raw = record.name;
	if (typeof raw !== "string") {
		throw new ThemePackageError(
			"invalid-fields",
			"Tema adı (`name`) zorunludur ve metin olmalıdır.",
			{ field: "name" }
		);
	}
	const name = raw.trim();
	if (!name) {
		throw new ThemePackageError("invalid-fields", "Tema adı (`name`) boş olamaz.", {
			field: "name"
		});
	}
	assertMaxLength(name, "name", THEME_PACKAGE_LIMITS.name, "Tema adı");
	return name;
}

/** İsteğe bağlı, kırpılan metin alanı. Boş kalan değer "yok" sayılır ve pakete yazılmaz. */
function readOptionalTrimmedString(
	record: Record<string, unknown>,
	key: string,
	label: string,
	limit: number
): string | undefined {
	const raw = record[key];
	if (raw === undefined || raw === null) return undefined;
	if (typeof raw !== "string") {
		throw new ThemePackageError("invalid-fields", `${label} metin olmalıdır.`, { field: key });
	}
	const value = raw.trim();
	if (!value) return undefined;
	assertMaxLength(value, key, limit, label);
	return value;
}

/** İsteğe bağlı ama içeriği kırpılmayan CSS metni (boşsa yok sayılır). */
function readOptionalCss(raw: unknown, field: string): string | undefined {
	if (raw === undefined || raw === null) return undefined;
	if (typeof raw !== "string") {
		throw new ThemePackageError("invalid-fields", "CSS içeriği (`css`) metin olmalıdır.", {
			field
		});
	}
	if (raw.length === 0) return undefined;
	assertMaxLength(raw, field, THEME_PACKAGE_LIMITS.css, "CSS içeriği");
	return raw;
}

function readOptionalTimestamp(
	record: Record<string, unknown>,
	key: string,
	label: string
): number | undefined {
	const raw = record[key];
	if (raw === undefined || raw === null) return undefined;
	if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0) {
		throw new ThemePackageError(
			"invalid-fields",
			`${label} sıfır ya da pozitif sonlu bir sayı (ms) olmalıdır.`,
			{ field: key }
		);
	}
	return raw;
}

function readOptionalCover(record: Record<string, unknown>, allowLegacyName: boolean): string | undefined {
	// Eski Project kaydında kapak `coverImage` adıyla durur.
	const raw = record.cover ?? (allowLegacyName ? record.coverImage : undefined);
	if (raw === undefined || raw === null) return undefined;
	if (typeof raw !== "string") {
		throw new ThemePackageError(
			"invalid-fields",
			"Kapak görseli (`cover`) bir veri adresi ya da bağlantı metni olmalıdır.",
			{ field: "cover" }
		);
	}
	const value = raw.trim();
	if (!value) return undefined;
	assertMaxLength(value, "cover", THEME_PACKAGE_LIMITS.cover, "Kapak görseli");
	// Yalnızca görsel veri adresleri ya da http(s) bağlantıları kabul edilir;
	// `javascript:` gibi şemalar arayüze kapak olarak sokulamaz.
	if (!/^data:image\/[a-z0-9.+-]+[,;]/i.test(value) && !/^https?:\/\//i.test(value)) {
		throw new ThemePackageError(
			"invalid-fields",
			"Kapak görseli `data:image/...` veri adresi ya da http(s) bağlantısı olmalıdır.",
			{ field: "cover" }
		);
	}
	return value;
}

function parseMode(value: unknown, field: string): ThemeMode {
	if (value === "system" || value === "light" || value === "dark") return value;
	throw new ThemePackageError(
		"invalid-fields",
		`${field} "system", "light" ya da "dark" olmalıdır.`,
		{ field }
	);
}

function parseAccent(value: unknown, field: string): [number, number, number] {
	if (
		!Array.isArray(value) ||
		value.length !== 3 ||
		!value.every((item) => typeof item === "number" && Number.isFinite(item))
	) {
		throw new ThemePackageError(
			"invalid-fields",
			`${field} üç sonlu sayıdan oluşan bir dizi olmalıdır ([H, S, L]).`,
			{ field }
		);
	}
	return [value[0] as number, value[1] as number, value[2] as number];
}

function parseNullableNumber(value: unknown, field: string): number | null {
	if (value === null) return null;
	if (typeof value === "number" && Number.isFinite(value)) return value;
	throw new ThemePackageError("invalid-fields", `${field} sonlu bir sayı ya da null olmalıdır.`, {
		field
	});
}

function parseRequiredString(value: unknown, field: string, label: string): string {
	if (typeof value !== "string") {
		throw new ThemePackageError("invalid-fields", `${label} (\`${field}\`) metin olmalıdır.`, {
			field
		});
	}
	return value;
}

function parseStringArray(value: unknown, field: string): string[] {
	if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
		throw new ThemePackageError("invalid-fields", `${field} metin dizisi olmalıdır.`, {
			field
		});
	}
	return [...value];
}

function parseStringMap(value: unknown, field: string): Record<string, string> {
	if (!isPlainRecord(value)) {
		throw new ThemePackageError(
			"invalid-fields",
			`${field} anahtar-değer (metin) nesnesi olmalıdır.`,
			{ field }
		);
	}
	const out: Record<string, string> = {};
	for (const [key, item] of Object.entries(value)) {
		if (typeof item !== "string") {
			throw new ThemePackageError(
				"invalid-fields",
				`${field}.${key} metin olmalıdır.`,
				{ field }
			);
		}
		defineEntry(out, key, item);
	}
	return out;
}

function parseImportedRules(value: unknown, field: string): ImportedRule[] {
	if (!Array.isArray(value)) {
		throw new ThemePackageError("invalid-fields", `${field} bir kural dizisi olmalıdır.`, {
			field
		});
	}
	return value.map((item, index) => {
		const path = `${field}[${index}]`;
		if (!isPlainRecord(item)) {
			throw new ThemePackageError("invalid-fields", `${path} bir nesne olmalıdır.`, {
				field: path
			});
		}
		if (typeof item.selector !== "string") {
			throw new ThemePackageError("invalid-fields", `${path}.selector metin olmalıdır.`, {
				field: `${path}.selector`
			});
		}
		if (typeof item.body !== "string") {
			throw new ThemePackageError("invalid-fields", `${path}.body metin olmalıdır.`, {
				field: `${path}.body`
			});
		}
		const rule: ImportedRule = { selector: item.selector, body: item.body };
		if (item.at !== undefined && item.at !== null) {
			rule.at = parseStringArray(item.at, `${path}.at`);
		}
		if (item.note !== undefined && item.note !== null) {
			if (typeof item.note !== "string") {
				throw new ThemePackageError("invalid-fields", `${path}.note metin olmalıdır.`, {
					field: `${path}.note`
				});
			}
			rule.note = item.note;
		}
		return rule;
	});
}

type AccentAlias = NonNullable<ThemeDoc["accentAliases"]>[number];
type RadiusAlias = NonNullable<ThemeDoc["radiusAliases"]>[number];
type TokenAlias = NonNullable<ThemeDoc["tokenAliases"]>[number];

function parseAccentAliases(value: unknown, field: string): AccentAlias[] {
	if (!Array.isArray(value)) {
		throw new ThemePackageError("invalid-fields", `${field} bir dizi olmalıdır.`, { field });
	}
	return value.map((item, index) => {
		const path = `${field}[${index}]`;
		if (!isPlainRecord(item)) {
			throw new ThemePackageError("invalid-fields", `${path} bir nesne olmalıdır.`, {
				field: path
			});
		}
		if (typeof item.name !== "string") {
			throw new ThemePackageError("invalid-fields", `${path}.name metin olmalıdır.`, {
				field: `${path}.name`
			});
		}
		const alias: AccentAlias = {
			name: item.name,
			delta: parseAccent(item.delta, `${path}.delta`)
		};
		if (item.alpha !== undefined && item.alpha !== null) {
			if (typeof item.alpha !== "number" || !Number.isFinite(item.alpha)) {
				throw new ThemePackageError("invalid-fields", `${path}.alpha sonlu bir sayı olmalıdır.`, {
					field: `${path}.alpha`
				});
			}
			alias.alpha = item.alpha;
		}
		return alias;
	});
}

function parseRadiusAliases(value: unknown, field: string): RadiusAlias[] {
	if (!Array.isArray(value)) {
		throw new ThemePackageError("invalid-fields", `${field} bir dizi olmalıdır.`, { field });
	}
	return value.map((item, index) => {
		const path = `${field}[${index}]`;
		if (!isPlainRecord(item)) {
			throw new ThemePackageError("invalid-fields", `${path} bir nesne olmalıdır.`, {
				field: path
			});
		}
		if (typeof item.name !== "string") {
			throw new ThemePackageError("invalid-fields", `${path}.name metin olmalıdır.`, {
				field: `${path}.name`
			});
		}
		if (typeof item.delta !== "number" || !Number.isFinite(item.delta)) {
			throw new ThemePackageError("invalid-fields", `${path}.delta sonlu bir sayı olmalıdır.`, {
				field: `${path}.delta`
			});
		}
		return { name: item.name, delta: item.delta };
	});
}

function parseTokenAliases(value: unknown, field: string): TokenAlias[] {
	if (!Array.isArray(value)) {
		throw new ThemePackageError("invalid-fields", `${field} bir dizi olmalıdır.`, { field });
	}
	return value.map((item, index) => {
		const path = `${field}[${index}]`;
		if (!isPlainRecord(item)) {
			throw new ThemePackageError("invalid-fields", `${path} bir nesne olmalıdır.`, {
				field: path
			});
		}
		if (typeof item.name !== "string" || typeof item.source !== "string") {
			throw new ThemePackageError(
				"invalid-fields",
				`${path} içinde \`name\` ve \`source\` metin olmalıdır.`,
				{ field: path }
			);
		}
		return { name: item.name, source: item.source };
	});
}

// --- Tema belgesi (`doc`) ----------------------------------------------------

/**
 * `ThemeDoc`'u doğrular ve bilinen alanlarıyla temiz bir kopya üretir.
 *
 * Zorunlu alanlar (`accent`, `mode`, `controlCornerRadius`, `overlayCornerRadius`,
 * `imports`, `tokenOverrides`, `ruleOverrides`, `rawCss`) eksikse belge
 * reddedilir: eksik bir `doc` ile üretilen CSS sessizce yanlış görüneceğine
 * kullanıcıya açık bir hata göstermek daha doğrudur. İsteğe bağlı alanlar
 * yalnızca doluysa kopyalanır; bilinmeyen alanlar atılır.
 */
function normalizeDoc(value: unknown): ThemeDoc {
	if (!isPlainRecord(value)) {
		throw new ThemePackageError(
			"invalid-fields",
			"Tema belgesi (`doc`) zorunludur ve bir nesne olmalıdır.",
			{ field: "doc" }
		);
	}

	const doc: ThemeDoc = {
		accent: parseAccent(value.accent, "doc.accent"),
		mode: parseMode(value.mode, "doc.mode"),
		controlCornerRadius: parseNullableNumber(
			value.controlCornerRadius,
			"doc.controlCornerRadius"
		),
		overlayCornerRadius: parseNullableNumber(value.overlayCornerRadius, "doc.overlayCornerRadius"),
		imports: parseStringArray(value.imports, "doc.imports"),
		tokenOverrides: parseStringMap(value.tokenOverrides, "doc.tokenOverrides"),
		ruleOverrides: parseStringMap(value.ruleOverrides, "doc.ruleOverrides"),
		rawCss: parseRequiredString(value.rawCss, "doc.rawCss", "Ham CSS")
	};

	if (value.seedTokens !== undefined && value.seedTokens !== null) {
		doc.seedTokens = parseStringMap(value.seedTokens, "doc.seedTokens");
	}
	if (value.importedRules !== undefined && value.importedRules !== null) {
		doc.importedRules = parseImportedRules(value.importedRules, "doc.importedRules");
	}
	if (value.importedTokens !== undefined && value.importedTokens !== null) {
		doc.importedTokens = parseStringMap(value.importedTokens, "doc.importedTokens");
	}
	if (value.importedAccent !== undefined && value.importedAccent !== null) {
		doc.importedAccent = parseAccent(value.importedAccent, "doc.importedAccent");
	}
	if (value.siteAccent !== undefined && value.siteAccent !== null) {
		doc.siteAccent = parseAccent(value.siteAccent, "doc.siteAccent");
	}
	if (value.siteRamp !== undefined && value.siteRamp !== null) {
		doc.siteRamp = parseStringArray(value.siteRamp, "doc.siteRamp");
	}
	if (value.siteNewYear !== undefined && value.siteNewYear !== null) {
		if (typeof value.siteNewYear !== "boolean") {
			throw new ThemePackageError(
				"invalid-fields",
				"doc.siteNewYear true ya da false olmalıdır.",
				{ field: "doc.siteNewYear" }
			);
		}
		doc.siteNewYear = value.siteNewYear;
	}
	if (value.importedCss !== undefined && value.importedCss !== null) {
		doc.importedCss = parseRequiredString(value.importedCss, "doc.importedCss", "İçe aktarılmış CSS");
	}
	if (value.accentAliases !== undefined && value.accentAliases !== null) {
		doc.accentAliases = parseAccentAliases(value.accentAliases, "doc.accentAliases");
	}
	if (value.radiusAliases !== undefined && value.radiusAliases !== null) {
		doc.radiusAliases = parseRadiusAliases(value.radiusAliases, "doc.radiusAliases");
	}
	if (value.tokenAliases !== undefined && value.tokenAliases !== null) {
		doc.tokenAliases = parseTokenAliases(value.tokenAliases, "doc.tokenAliases");
	}

	return doc;
}

/**
 * `ui` alanını doğrular ve JSON üzerinden derin kopyasını döndürür.
 *
 * Şekil doğrulanmaz (yalnızca düz nesne olması yeterlidir); bilinmeyen
 * alanlar korunur ki farklı sürümlerin durumu kaybolmasın. Döngüsel ya da
 * JSON'a yazılamayan değerler invalid-fields ile reddedilir.
 */
function normalizeUi(value: unknown): ThemePackageUi | undefined {
	if (value === undefined || value === null) return undefined;
	if (!isPlainRecord(value)) {
		throw new ThemePackageError("invalid-fields", "Arayüz durumu (`ui`) bir nesne olmalıdır.", {
			field: "ui"
		});
	}
	let cloned: unknown;
	try {
		cloned = JSON.parse(JSON.stringify(value));
	} catch {
		throw new ThemePackageError(
			"invalid-fields",
			"Arayüz durumu (`ui`) JSON olarak saklanabilir olmalıdır (döngüsel değer olamaz).",
			{ field: "ui" }
		);
	}
	if (!isPlainRecord(cloned)) {
		throw new ThemePackageError("invalid-fields", "Arayüz durumu (`ui`) bir nesne olmalıdır.", {
			field: "ui"
		});
	}
	return cloned;
}

// --- Paket normalizasyonu ----------------------------------------------------

/**
 * Ham bir kaydı (yeni paket ya da eski Project) normalize edilmiş pakete çevirir.
 *
 * `legacy` true iken eski proje alan adları da okunur: `cssText` → `css`,
 * `coverImage` → `cover`. Böylece `format` alanı olmayan hem eski `Project`
 * kayıtları hem de `ThemePackageInput` nesneleri aynı yoldan geçer.
 */
function normalizeThemePackage(record: Record<string, unknown>, legacy: boolean): ThemePackage {
	const name = readName(record);
	const doc = normalizeDoc(record.doc);

	const author = readOptionalTrimmedString(
		record,
		"author",
		"Yazar",
		THEME_PACKAGE_LIMITS.author
	);
	const description = readOptionalTrimmedString(
		record,
		"description",
		"Açıklama",
		THEME_PACKAGE_LIMITS.description
	);
	const createdAt = readOptionalTimestamp(record, "createdAt", "Oluşturulma tarihi");
	const updatedAt = readOptionalTimestamp(record, "updatedAt", "Güncellenme tarihi");
	const cover = readOptionalCover(record, legacy);
	const source = readOptionalTrimmedString(record, "source", "Kaynak", THEME_PACKAGE_LIMITS.source);

	const modeRaw = record.mode;
	const mode = modeRaw === undefined || modeRaw === null ? doc.mode : parseMode(modeRaw, "mode");
	const accentRaw = record.accent;
	const accent =
		accentRaw === undefined || accentRaw === null
			? ([...doc.accent] as [number, number, number])
			: parseAccent(accentRaw, "accent");

	const ui = normalizeUi(record.ui);

	// Eski kayıtta CSS `cssText`, yeni girdide/pakette `css` adıyla gelir.
	const cssRaw = record.css ?? (legacy ? record.cssText : undefined);
	const css = readOptionalCss(cssRaw, "css");

	const pkg: ThemePackage = {
		format: THEME_PACKAGE_FORMAT,
		version: THEME_PACKAGE_VERSION,
		name,
		accent,
		mode,
		doc
	};
	if (author !== undefined) pkg.author = author;
	if (description !== undefined) pkg.description = description;
	if (createdAt !== undefined) pkg.createdAt = createdAt;
	if (updatedAt !== undefined) pkg.updatedAt = updatedAt;
	if (cover !== undefined) pkg.cover = cover;
	if (source !== undefined) pkg.source = source;
	if (ui !== undefined) pkg.ui = ui;
	if (css !== undefined) pkg.css = css;
	return pkg;
}

/** Normalize paketin boşluksuz UTF-8 JSON boyutunu denetler (2 MB). */
function assertPackageSize(pkg: ThemePackage): void {
	const bytes = utf8ByteLength(JSON.stringify(pkg));
	if (bytes > THEME_PACKAGE_MAX_BYTES) {
		throw new ThemePackageError(
			"too-large",
			`Tema paketi çok büyük (${formatBytes(bytes)}); en fazla 2 MB olabilir.`,
			{ field: "package" }
		);
	}
}

// --- Oluşturma / doğrulama / serileştirme ------------------------------------

/**
 * Geçerli bir tema paketi üretir.
 *
 * Girdi doğrulanır, metinler kırpılır, `accent`/`mode` verilmemişse `doc`tan
 * türetilir, bilinmeyen alanlar atılır ve toplam boyut sınırı uygulanır.
 * Hatalarda kullanıcıya gösterilebilir mesajlı `ThemePackageError` fırlatır.
 */
export function createThemePackage(input: ThemePackageInput): ThemePackage {
	if (!isPlainRecord(input)) {
		throw new ThemePackageError("invalid-fields", "Tema paketi girdisi bir nesne olmalıdır.", {
			field: "package"
		});
	}
	const pkg = normalizeThemePackage(input, false);
	assertPackageSize(pkg);
	return pkg;
}

/**
 * Paketi okunaklı (2 boşluk girintili, sonu satır sonuyla biten) JSON'a çevirir.
 *
 * Girdi `ThemePackage` ya da `ThemePackageInput` olabilir; her durumda
 * doğrulanır ve normalize edilir. Eski bir `Project` nesnesi verilmesi de
 * desteklenir (yükseltilerek yazılır).
 */
export function serializeThemePackage(pkg: ThemePackage | ThemePackageInput): string {
	const normalized = parseThemePackage(pkg);
	return `${JSON.stringify(normalized, null, 2)}\n`;
}

/**
 * JSON metnini, hazır bir nesneyi ya da eski bir `Project` kaydını pakete çevirir.
 *
 * - `format: "openanime-theme"` ve `version: 1` ise yeni paket doğrulanır.
 * - `format` yok ama `doc` varsa eski `Project` kaydı (ya da biçimsiz paket
 *   girdisi) olarak yükseltilir; `cssText`/`coverImage` eşlenir.
 * - `format` yanlışsa `invalid-format`, sürüm desteklenmiyorsa
 *   `unsupported-version` fırlatılır.
 *
 * Metin girdisinde 2 MB sınırı normalize pakete uygulanır; ham metin
 * ayrıştırılmadan önce iki katıyla (4 MB) ön kontrol edilir.
 */
export function parseThemePackage(input: string | unknown): ThemePackage {
	let value: unknown;

	if (typeof input === "string") {
		if (utf8ByteLength(input) > THEME_PACKAGE_MAX_BYTES * 2) {
			throw new ThemePackageError(
				"too-large",
				"Tema paketi çok büyük; en fazla 2 MB olabilir.",
				{ field: "package" }
			);
		}
		const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
		try {
			value = JSON.parse(text);
		} catch {
			throw new ThemePackageError(
				"invalid-json",
				"Tema paketi geçerli bir JSON değil. Dosya bozuk ya da eksik olabilir.",
				{ field: "package" }
			);
		}
	} else {
		value = input;
		// Nesne girdisinin boyutu ve JSON'a yazılabilirliği baştan denetlenir:
		// döngüsel yapılar ya da BigInt gibi değerler burada yakalanır.
		let serialized: string | undefined;
		try {
			serialized = JSON.stringify(value);
		} catch {
			throw new ThemePackageError(
				"invalid-fields",
				"Tema paketi JSON olarak serileştirilemiyor (döngüsel ya da desteklenmeyen bir değer içeriyor).",
				{ field: "package" }
			);
		}
		if (serialized === undefined) {
			throw new ThemePackageError("invalid-format", "Tema paketi bir nesne olmalıdır.", {
				field: "package"
			});
		}
		const bytes = utf8ByteLength(serialized);
		if (bytes > THEME_PACKAGE_MAX_BYTES) {
			throw new ThemePackageError(
				"too-large",
				`Tema paketi çok büyük (${formatBytes(bytes)}); en fazla 2 MB olabilir.`,
				{ field: "package" }
			);
		}
	}

	if (!isPlainRecord(value)) {
		throw new ThemePackageError("invalid-format", "Tema paketi bir JSON nesnesi olmalıdır.", {
			field: "package"
		});
	}

	if (value.format === undefined) {
		// Format alanı olmayan nesne: yalnızca `doc` taşıyorsa eski Project/geçiş girdisi sayılır.
		if (!hasOwn(value, "doc")) {
			throw new ThemePackageError(
				"invalid-format",
				`Tema paketi değil: \`format\` alanı eksik (beklenen "${THEME_PACKAGE_FORMAT}").`,
				{ field: "format" }
			);
		}
		const upgraded = normalizeThemePackage(value, true);
		assertPackageSize(upgraded);
		return upgraded;
	}

	if (value.format !== THEME_PACKAGE_FORMAT) {
		throw new ThemePackageError(
			"invalid-format",
			`Tema paketi formatı tanınmadı: "${String(value.format)}" (beklenen "${THEME_PACKAGE_FORMAT}").`,
			{ field: "format" }
		);
	}

	if (typeof value.version !== "number" || !Number.isFinite(value.version)) {
		throw new ThemePackageError(
			"invalid-fields",
			"Paket sürümü (`version`) eksik ya da sayı değil.",
			{ field: "version" }
		);
	}
	if (value.version !== THEME_PACKAGE_VERSION) {
		throw new ThemePackageError(
			"unsupported-version",
			`Desteklenmeyen tema paketi sürümü: ${value.version}. Bu uygulama yalnızca ${THEME_PACKAGE_VERSION}. sürümü açabilir.`,
			{ field: "version" }
		);
	}

	const pkg = normalizeThemePackage(value, false);
	assertPackageSize(pkg);
	return pkg;
}

// --- Dosya adı ---------------------------------------------------------------

/** Baştaki/sondaki boşluk, nokta ve tireleri atar. */
function trimEdgeSeparators(value: string): string {
	return value.replace(/^[\s.-]+|[\s.-]+$/g, "");
}

/**
 * Metni UTF-16 birim sınırına göre kısaltır; kesim bir emoji/surrogate
 * çiftinin ortasına denk gelirse yarım kalan yüksek surrogate'i atar.
 */
function truncateSafely(value: string, maxUnits: number): string {
	if (value.length <= maxUnits) return value;
	let cut = value.slice(0, maxUnits);
	const last = cut.charCodeAt(cut.length - 1);
	if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
	return cut;
}

/**
 * Tema adından güvenli bir dışa aktarma dosya adı üretir (`<ad>.oatheme.json`).
 *
 * Kurallar:
 *   - Windows/macOS yasak karakterleri (`\ / : * ? " < > |`) ve kontrol
 *     karakterleri tireye dönüşür; ardışık tireler tek tireye iner.
 *   - Baştaki/sondaki boşluk, nokta ve tireler atılır (Windows sondaki
 *     nokta/boşluğa izin vermez; gizli dosya oluşmaz).
 *   - Uzantı zaten yazılmışsa (`.oatheme.json`, büyük/küçük harf fark etmez;
 *     sade `.json` da kabul edilir) çift eklenmez, kanonik uzantı yazılır.
 *   - Boş kalan adda yedek ad `tema` kullanılır.
 *   - Ad tabanı en fazla 80 UTF-16 birimine kısaltılır; emoji ortadan bölünmez.
 */
export function themePackageFilename(name: string | null | undefined): string {
	let base = typeof name === "string" ? name.normalize("NFC").trim() : "";
	// Sondaki nokta/boşluklar uzantı kontrolünden önce atılır: "Tema.oatheme.json." → "Tema".
	base = base.replace(/[\s.]+$/g, "");
	// Uzantı zaten varsa tabanı ayır; kanonik uzantı en sonda bir kez eklenir.
	base = base.replace(/\.(?:oatheme\.)?json$/i, "");
	// Yasak karakterler ve kontrol karakterleri tireye dönüşür.
	base = base.replace(/[\\/:*?"<>|\u0000-\u001f\u007f-\u009f]/g, "-");
	// Boşluk ve tire dizileri tek karaktere iner.
	base = base.replace(/\s+/g, " ").replace(/-+/g, "-");
	base = trimEdgeSeparators(base);
	base = trimEdgeSeparators(truncateSafely(base, THEME_PACKAGE_LIMITS.filenameBase));
	if (!base) base = "tema";
	return `${base}${THEME_PACKAGE_EXTENSION}`;
}

// --- Küçük yardımcılar -------------------------------------------------------

/**
 * Paketin kopyasını kapak görseli olmadan döndürür (girdi değiştirilmez).
 * Paylaşım kodu ve hafif liste kayıtları için kullanılır.
 */
export function stripCover(pkg: ThemePackage): ThemePackage {
	if (pkg.cover === undefined) return { ...pkg };
	const { cover: _cover, ...rest } = pkg;
	return rest;
}

/**
 * Launcher/liste kartları için hafif özet üretir. Belgeleri kopyalamaz;
 * yalnızca küçük meta alanlarını ve varlık bayraklarını döndürür.
 */
export function packageSummary(pkg: ThemePackage): ThemePackageSummary {
	const summary: ThemePackageSummary = {
		name: pkg.name,
		accent: [...pkg.accent] as [number, number, number],
		mode: pkg.mode,
		hasCover: Boolean(pkg.cover),
		hasUi: pkg.ui !== undefined,
		cssLength: pkg.css?.length ?? 0
	};
	if (pkg.author !== undefined) summary.author = pkg.author;
	if (pkg.description !== undefined) summary.description = pkg.description;
	if (pkg.createdAt !== undefined) summary.createdAt = pkg.createdAt;
	if (pkg.updatedAt !== undefined) summary.updatedAt = pkg.updatedAt;
	if (pkg.source !== undefined) summary.source = pkg.source;
	return summary;
}

// --- Paylaşım kodu: base64url ------------------------------------------------

const BASE64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

const BASE64URL_LOOKUP: Int16Array = (() => {
	const table = new Int16Array(128).fill(-1);
	for (let i = 0; i < BASE64URL_ALPHABET.length; i++) {
		table[BASE64URL_ALPHABET.charCodeAt(i)] = i;
	}
	return table;
})();

/** Bayt dizisini URL güvenli, dolgusuz (`=`) base64 metnine çevirir. */
function base64UrlEncode(bytes: Uint8Array): string {
	let out = "";
	let i = 0;
	for (; i + 2 < bytes.length; i += 3) {
		const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
		out +=
			BASE64URL_ALPHABET[(n >> 18) & 63] +
			BASE64URL_ALPHABET[(n >> 12) & 63] +
			BASE64URL_ALPHABET[(n >> 6) & 63] +
			BASE64URL_ALPHABET[n & 63];
	}
	const remaining = bytes.length - i;
	if (remaining === 1) {
		const n = bytes[i] << 16;
		out += BASE64URL_ALPHABET[(n >> 18) & 63] + BASE64URL_ALPHABET[(n >> 12) & 63];
	} else if (remaining === 2) {
		const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
		out +=
			BASE64URL_ALPHABET[(n >> 18) & 63] +
			BASE64URL_ALPHABET[(n >> 12) & 63] +
			BASE64URL_ALPHABET[(n >> 6) & 63];
	}
	return out;
}

/**
 * Dolgusuz base64url metnini bayt dizisine çevirir.
 *
 * Alfabe dışı karakterleri, `length % 4 === 1` uzunluğunu ve kanonik olmayan
 * (sıfır olması gereken dolgu bitleri set edilmiş) kodlamaları reddeder.
 */
function base64UrlDecode(payload: string): Uint8Array {
	if (payload.length === 0) {
		throw new ThemePackageError("invalid-share-code", "Paylaşım kodu gövdesi boş.", {
			field: "shareCode"
		});
	}
	if (payload.length % 4 === 1) {
		throw new ThemePackageError(
			"invalid-share-code",
			"Paylaşım kodu geçersiz base64url uzunluğunda (kod kesik olabilir).",
			{ field: "shareCode" }
		);
	}

	const out = new Uint8Array(Math.floor((payload.length * 3) / 4));
	let buffer = 0;
	let bits = 0;
	let offset = 0;

	for (let i = 0; i < payload.length; i++) {
		const code = payload.charCodeAt(i);
		const value = code < 128 ? BASE64URL_LOOKUP[code] : -1;
		if (value < 0) {
			throw new ThemePackageError(
				"invalid-share-code",
				"Paylaşım kodu geçersiz base64url karakteri içeriyor.",
				{ field: "shareCode" }
			);
		}
		buffer = ((buffer << 6) | value) & 0x3fff;
		bits += 6;
		if (bits >= 8) {
			bits -= 8;
			out[offset++] = (buffer >> bits) & 0xff;
		}
	}

	if (bits > 0 && (buffer & ((1 << bits) - 1)) !== 0) {
		throw new ThemePackageError(
			"invalid-share-code",
			"Paylaşım kodu bozuk: base64url dolgu bitleri sıfır değil.",
			{ field: "shareCode" }
		);
	}
	return out.subarray(0, offset);
}

// --- Paylaşım kodu: sıkıştırma ----------------------------------------------

/**
 * Baytları `deflate-raw` ile sıkıştırır.
 *
 * `CompressionStream` yoksa ya da sıkıştırma başarısız olursa `null` döner;
 * çağıran sıkıştırmasız `oa1.` öneğine düşer. Bu bilinçli bir yedek yoldur,
 * kullanıcıya hata olarak yansıtılmaz (kod yine de geçerli ve çözülebilirdir).
 */
async function compressRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
	if (typeof CompressionStream === "undefined") return null;
	try {
		const stream = new Blob([bytes])
			.stream()
			.pipeThrough(new CompressionStream("deflate-raw"));
		const buffer = await new Response(stream).arrayBuffer();
		return new Uint8Array(buffer);
	} catch {
		return null;
	}
}

/**
 * `deflate-raw` akışını açar; çıktı `maxBytes`'ı aşarsa akışı erken bırakır.
 *
 * Şişirme (zip bomb) saldırısına karşı tüm çıktıyı belleğe almadan sınır
 * uygulanır: parçalar toplamı sınırı geçtiği anda okuyucu iptal edilir ve
 * `too-large` fırlatılır.
 */
async function decompressRawBounded(bytes: Uint8Array, maxBytes: number): Promise<Uint8Array> {
	if (typeof DecompressionStream === "undefined") {
		throw new ThemePackageError(
			"invalid-share-code",
			"Bu ortam sıkıştırılmış paylaşım kodlarını açamıyor (DecompressionStream yok).",
			{ field: "shareCode" }
		);
	}

	let reader: ReadableStreamDefaultReader<Uint8Array>;
	try {
		const stream = new Blob([bytes])
			.stream()
			.pipeThrough(new DecompressionStream("deflate-raw"));
		reader = stream.getReader();
	} catch {
		throw new ThemePackageError(
			"invalid-share-code",
			"Paylaşım kodu bozuk: sıkıştırılmış veri açılamadı.",
			{ field: "shareCode" }
		);
	}

	const chunks: Uint8Array[] = [];
	let total = 0;

	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
			total += chunk.byteLength;
			if (total > maxBytes) {
				// Kalan akışı okumadan bırak; bellek şişmesi burada durur.
				await reader.cancel().catch(() => undefined);
				throw new ThemePackageError(
					"too-large",
					`Paylaşım kodu açıldığında çok büyük (${formatBytes(total)}+); en fazla 2 MB olabilir.`,
					{ field: "shareCode" }
				);
			}
			chunks.push(chunk);
		}
	} catch (error) {
		if (error instanceof ThemePackageError) throw error;
		throw new ThemePackageError(
			"invalid-share-code",
			"Paylaşım kodu bozuk: sıkıştırılmış veri açılamadı (kod kesik ya da bozulmuş olabilir).",
			{ field: "shareCode" }
		);
	}

	const result = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		result.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return result;
}

// --- Paylaşım kodu: genel API ------------------------------------------------

/**
 * Tema paketini kısa bir paylaşım koduna çevirir.
 *
 * Akış: doğrula/normalize et → büyük `cover` ve (varsayılan olarak) `ui`
 * çıkar → UTF-8 JSON → `deflate-raw` (varsa ve küçültüyorsa) → dolgusuz
 * base64url → `oa1.` / `oa1z.` öneki.
 *
 * `cover` varsayılan olarak koda GİRMEZ (veri adresi kolayca 64.000 karakter
 * sınırını aşar); `includeCover: true` ile eklenebilir. `ui` de varsayılan
 * olarak girmez; `includeUi: true` ile eklenebilir. Girdi paket mutasyona
 * uğratılmaz.
 *
 * Kod 64.000 karakteri aşarsa kullanıcıya gösterilebilir `too-large` hatası
 * fırlatılır.
 */
export async function encodeShareCode(
	pkgOrPayload: ThemePackage | ThemePackageInput,
	options: ShareCodeOptions = {}
): Promise<string> {
	const base = parseThemePackage(pkgOrPayload);

	let payload: ThemePackage = base;
	if (!options.includeCover && payload.cover !== undefined) {
		payload = stripCover(payload);
	}
	if (!options.includeUi && payload.ui !== undefined) {
		const { ui: _ui, ...withoutUi } = payload;
		payload = withoutUi;
	}

	const rawBytes = textEncoder.encode(JSON.stringify(payload));
	if (rawBytes.byteLength > THEME_PACKAGE_MAX_BYTES) {
		throw new ThemePackageError(
			"too-large",
			"Paylaşım kodu içeriği çok büyük; en fazla 2 MB olabilir.",
			{ field: "shareCode" }
		);
	}

	const compressed = await compressRaw(rawBytes);
	const code =
		compressed !== null && compressed.byteLength < rawBytes.byteLength
			? SHARE_CODE_PREFIXES.compressed + base64UrlEncode(compressed)
			: SHARE_CODE_PREFIXES.plain + base64UrlEncode(rawBytes);

	if (code.length > SHARE_CODE_MAX_LENGTH) {
		throw new ThemePackageError(
			"too-large",
			`Paylaşım kodu çok uzun (${code.length} karakter); en fazla 64.000 karakter olabilir. Kapak görselini kaldırmayı ya da CSS önbelleğini paylaşmamayı deneyin.`,
			{ field: "shareCode" }
		);
	}

	return code;
}

/**
 * Paylaşım kodunu çözüp doğrulanmış tema paketine çevirir.
 *
 * Önek (`oa1.` sıkıştırmasız, `oa1z.` deflate-raw), base64url, sıkıştırma,
 * UTF-8 ve JSON doğrulanır; ardından `parseThemePackage` ile şema denetlenir.
 * Kod içindeki boşluk/satır sonları (yapıştırma kırılmaları) tolere edilir.
 *
 * Boyut sınırları:
 *   - Kod metni en fazla 64.000 karakter olabilir.
 *   - Sıkıştırılmış içerik açılırken en fazla 2 MB üretime izin verilir
 *     (şişirme saldırısına karşı akış sınırı aşınca erken kesilir).
 */
export async function decodeShareCode(code: string): Promise<ThemePackage> {
	if (typeof code !== "string") {
		throw new ThemePackageError("invalid-share-code", "Paylaşım kodu metin olmalıdır.", {
			field: "shareCode"
		});
	}

	const normalized = code.replace(/\s+/g, "");
	if (!normalized) {
		throw new ThemePackageError("invalid-share-code", "Paylaşım kodu boş.", {
			field: "shareCode"
		});
	}
	if (normalized.length > SHARE_CODE_MAX_LENGTH) {
		throw new ThemePackageError(
			"too-large",
			`Paylaşım kodu çok uzun (${normalized.length} karakter); en fazla 64.000 karakter olabilir.`,
			{ field: "shareCode" }
		);
	}

	let compressed: boolean;
	let body: string;
	if (normalized.startsWith(SHARE_CODE_PREFIXES.compressed)) {
		compressed = true;
		body = normalized.slice(SHARE_CODE_PREFIXES.compressed.length);
	} else if (normalized.startsWith(SHARE_CODE_PREFIXES.plain)) {
		compressed = false;
		body = normalized.slice(SHARE_CODE_PREFIXES.plain.length);
	} else {
		throw new ThemePackageError(
			"invalid-share-code",
			`Paylaşım kodu tanınmadı: "${SHARE_CODE_PREFIXES.plain}" ya da "${SHARE_CODE_PREFIXES.compressed}" ile başlamalı.`,
			{ field: "shareCode" }
		);
	}

	const encodedBytes = base64UrlDecode(body);

	let jsonBytes: Uint8Array;
	if (compressed) {
		jsonBytes = await decompressRawBounded(encodedBytes, THEME_PACKAGE_MAX_BYTES);
	} else {
		if (encodedBytes.byteLength > THEME_PACKAGE_MAX_BYTES) {
			throw new ThemePackageError(
				"too-large",
				"Paylaşım kodu içeriği çok büyük; en fazla 2 MB olabilir.",
				{ field: "shareCode" }
			);
		}
		jsonBytes = encodedBytes;
	}

	let text: string;
	try {
		text = textDecoder.decode(jsonBytes);
	} catch {
		throw new ThemePackageError(
			"invalid-share-code",
			"Paylaşım kodu geçersiz UTF-8 verisi içeriyor.",
			{ field: "shareCode" }
		);
	}

	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		throw new ThemePackageError(
			"invalid-json",
			"Paylaşım kodunun içeriği geçerli JSON değil. Kod bozuk ya da kesik olabilir.",
			{ field: "shareCode" }
		);
	}

	return parseThemePackage(parsed);
}
