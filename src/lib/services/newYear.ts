/**
 * Yılbaşı (New Year) mevsimsel teması.
 *
 * openani.me, yılbaşı döneminde `<html data-new-year>` özniteliğini ekleyip
 * kendi CSS'inde bu özniteliğe bağlı kurallar çalıştırıyor (canlı bundle:
 * `openanime-BD9tRnJg.css` ve `+layout` boot script'i). Pencere birebir aynı:
 *
 *   25 Aralık 21.00 (UTC+3) – 2 Ocak 00.00 (UTC+3)
 *
 * Sitede olduğu gibi pencere otomatik açılır/kapanır; ek olarak kullanıcı
 * Ayarlar'dan "Açık / Kapalı / Otomatik" seçebilir. Tema uygulamanın KENDİ
 * arayüzünü etkiler — önizlemedeki site kendi yılbaşı kodunu zaten çalıştırır.
 */
import { writable } from "svelte/store";

export type NewYearThemeMode = "auto" | "on" | "off";

/** Yılbaşı görsellerinin mevsimsel ikilileri: [normal, yılbaşı]. */
export const NEW_YEAR_IMAGES = {
	aboutBanner: ["/about-banner-base.png", "/xmas/about-banner.webp"],
	loginBanner: ["/login-banner.jpg", "/xmas/login-banner.webp"],
	chibiCrying: ["/setsuki/chibi/crying.png", "/xmas/crying.webp"],
	chibiPen: ["/setsuki/chibi/pen.png", "/xmas/pen.webp"],
	recommendationsDesktop: [
		"/setsuki/recommendations/desktop.png",
		"/xmas/recommendations-desktop.webp"
	],
	recommendationsMobile: [
		"/setsuki/recommendations/mobile.png",
		"/xmas/recommendations-mobile.webp"
	]
} as const;

export type SeasonalImage = keyof typeof NEW_YEAR_IMAGES;

/** Bir görselin mevsimsel yolunu döndürür. */
export function seasonalImage(name: SeasonalImage, newYear: boolean): string {
	const [normal, seasonal] = NEW_YEAR_IMAGES[name];
	return newYear ? seasonal : normal;
}

/**
 * Tarih openani.me'nin yılbaşı penceresinde mi?
 *
 * Sınırlar UTC+3 (Türkiye) sabit dilimine göre hesaplanıyor:
 *   başlangıç: 25 Aralık 21:00 +03  = 25 Aralık 18:00 UTC
 *   bitiş:      2 Ocak 00:00 +03   =  1 Ocak 21:00 UTC
 * (`Date.parse("2026-12-25T21:00:00+03:00")` ile aynı an.)
 */
export function isNewYearWindow(date: Date = new Date()): boolean {
	const t = date.getTime();
	const y = date.getUTCFullYear();

	const startsThisYear = Date.UTC(y, 11, 25, 18, 0, 0);
	const endsNextYear = Date.UTC(y + 1, 0, 1, 21, 0, 0);
	if (t >= startsThisYear && t < endsNextYear) return true;

	// Ocak başında pencere bir önceki yılın 25 Aralık'ında başlamıştı.
	const startsPrevYear = Date.UTC(y - 1, 11, 25, 18, 0, 0);
	const endsThisYear = Date.UTC(y, 0, 1, 21, 0, 0);
	return t >= startsPrevYear && t < endsThisYear;
}

/** Ayar + tarihten yılbaşı temasının etkin olup olmadığını çözer. */
export function resolveNewYear(mode: NewYearThemeMode, date: Date = new Date()): boolean {
	if (mode === "on") return true;
	if (mode === "off") return false;
	return isNewYearWindow(date);
}

/**
 * Başlık/afişlerde gösterilecek hedef yıl (ör. Aralık 2026 → 2027).
 * Pencere dışında zorla açıldığında da bir sonraki yılbaşını gösterir.
 */
export function newYearTargetYear(date: Date = new Date()): number {
	const t = date.getTime();
	const y = date.getUTCFullYear();

	const startsThisYear = Date.UTC(y, 11, 25, 18, 0, 0);
	const endsNextYear = Date.UTC(y + 1, 0, 1, 21, 0, 0);
	if (t >= startsThisYear && t < endsNextYear) return y + 1;

	const startsPrevYear = Date.UTC(y - 1, 11, 25, 18, 0, 0);
	const endsThisYear = Date.UTC(y, 0, 1, 21, 0, 0);
	if (t >= startsPrevYear && t < endsThisYear) return y;

	return y + 1;
}

/**
 * Bileşenlerin mevcut yılbaşı durumunu izlediği store.
 * `applyNewYearTheme` tarafından güncellenir; ayar değişince anında tepki verir.
 */
export const newYearActive = writable(false);

/**
 * Yılbaşı temasını DOM'a uygular ve store'u günceller.
 *
 * Sitenin kullandığı öznitelik adıyla birebir aynı: `data-new-year`.
 * Dönüş değeri, temanın etkin olup olmadığıdır.
 */
export function applyNewYearTheme(
	mode: NewYearThemeMode,
	now: Date = new Date()
): boolean {
	const active = resolveNewYear(mode, now);
	if (typeof document !== "undefined") {
		const root = document.documentElement;
		if (active) root.dataset.newYear = "";
		else delete root.dataset.newYear;
	}
	newYearActive.set(active);
	return active;
}
