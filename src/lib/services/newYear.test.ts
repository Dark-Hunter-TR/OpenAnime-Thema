import { expect, test } from "bun:test";

import {
	isNewYearWindow,
	newYearTargetYear,
	resolveNewYear,
	seasonalImage
} from "$lib/services/newYear";

test("yılbaşı penceresi openani.me ile aynı sınırlarda açılır", () => {
	// 25 Aralık 20.59.59 (UTC+3) → kapalı
	expect(isNewYearWindow(new Date("2026-12-25T20:59:59+03:00"))).toBe(false);
	// 25 Aralık 21.00.00 (UTC+3) → açık
	expect(isNewYearWindow(new Date("2026-12-25T21:00:00+03:00"))).toBe(true);
	// Aralık sonu ve yılbaşı gecesi → açık
	expect(isNewYearWindow(new Date("2026-12-31T23:59:59+03:00"))).toBe(true);
	expect(isNewYearWindow(new Date("2027-01-01T12:00:00+03:00"))).toBe(true);
	// 2 Ocak 00.00 (UTC+3) → kapanır
	expect(isNewYearWindow(new Date("2027-01-02T00:00:00+03:00"))).toBe(false);
	// Yıl ortası → kapalı
	expect(isNewYearWindow(new Date("2027-06-15T12:00:00+03:00"))).toBe(false);
});

test("ayar modu pencereyi geçersiz kılar", () => {
	const summer = new Date("2027-06-15T12:00:00+03:00");
	expect(resolveNewYear("auto", summer)).toBe(false);
	expect(resolveNewYear("on", summer)).toBe(true);
	expect(resolveNewYear("off", new Date("2026-12-27T12:00:00+03:00"))).toBe(false);
});

test("hedef yıl pencere içinde ve dışında doğru hesaplanır", () => {
	expect(newYearTargetYear(new Date("2026-12-27T12:00:00+03:00"))).toBe(2027);
	expect(newYearTargetYear(new Date("2027-01-01T12:00:00+03:00"))).toBe(2027);
	expect(newYearTargetYear(new Date("2027-06-15T12:00:00+03:00"))).toBe(2028);
});

test("mevsimsel görsel yolu yılbaşı durumuna göre değişir", () => {
	expect(seasonalImage("aboutBanner", false)).toBe("/about-banner-base.png");
	expect(seasonalImage("aboutBanner", true)).toBe("/xmas/about-banner.webp");
	expect(seasonalImage("chibiPen", false)).toBe("/setsuki/chibi/pen.png");
	expect(seasonalImage("chibiPen", true)).toBe("/xmas/pen.webp");
	expect(seasonalImage("recommendationsDesktop", true)).toBe(
		"/xmas/recommendations-desktop.webp"
	);
});
