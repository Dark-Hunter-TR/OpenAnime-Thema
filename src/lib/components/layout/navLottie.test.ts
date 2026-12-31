/**
 * Sidebar Lottie yardımcıları: renk ayrıştırma, site renk eşlemesi ve tema
 * rengi seçimi. openani.me'nin `replaceColor` + `#ff0000` / `#0000ff`
 * davranışıyla birebir eşleşmeyi doğrular.
 */
import { expect, test } from "bun:test";

import homeAnimation from "$lib/assets/lottie/home.json";
import settingsAnimation from "$lib/assets/lottie/settings.json";
import {
	buildNavLottieData,
	channelToLottie,
	cssColorToLottieRgb,
	NAV_LOTTIE_ACCENT_SOURCE,
	NAV_LOTTIE_END_FRAME,
	NAV_LOTTIE_HOLD_FRAME,
	NAV_LOTTIE_RESET_FRAME,
	NAV_LOTTIE_THEME_SOURCE,
	navLottieThemeRgb,
	navMotionDurations,
	parseCssColorToRgb255,
	prepareNavLottieData,
	resolveNavLottieThemeColor
} from "$lib/components/layout/navLottie";

test("site kare sabitleri: 8. karede basılı tutma, 19. son kare, 1. sıfırlama", () => {
	expect(NAV_LOTTIE_HOLD_FRAME).toBe(8);
	expect(NAV_LOTTIE_END_FRAME).toBe(19);
	expect(NAV_LOTTIE_RESET_FRAME).toBe(1);
});

test("CSS renkleri 8-bit RGB'ye çevrilir (hex, rgb, rgba, hsl, hsla, adlı)", () => {
	expect(parseCssColorToRgb255("#f00")).toEqual([255, 0, 0]);
	expect(parseCssColorToRgb255("#ff0000")).toEqual([255, 0, 0]);
	expect(parseCssColorToRgb255("#00ff00ff")).toEqual([0, 255, 0]);
	expect(parseCssColorToRgb255("rgb(255, 0, 0)")).toEqual([255, 0, 0]);
	expect(parseCssColorToRgb255("rgba(255, 0, 0, 0.5)")).toEqual([255, 0, 0]);
	expect(parseCssColorToRgb255("rgb(255 0 0 / 50%)")).toEqual([255, 0, 0]);
	expect(parseCssColorToRgb255("hsl(0, 100%, 50%)")).toEqual([255, 0, 0]);
	expect(parseCssColorToRgb255("hsla(120, 100%, 50%, 0.9)")).toEqual([0, 255, 0]);
	expect(parseCssColorToRgb255("hsl(240, 100%, 50%)")).toEqual([0, 0, 255]);
	expect(parseCssColorToRgb255("hsla(199, 0%, 100%)")).toEqual([255, 255, 255]);
	expect(parseCssColorToRgb255("white")).toEqual([255, 255, 255]);
	expect(parseCssColorToRgb255("black")).toEqual([0, 0, 0]);
	expect(parseCssColorToRgb255("")).toBeNull();
	expect(parseCssColorToRgb255("bozuk-renk")).toBeNull();
});

test("Lottie normalize kanal değeri 3 ondalığa yuvarlanır", () => {
	expect(channelToLottie(0)).toBe(0);
	expect(channelToLottie(255)).toBe(1);
	expect(channelToLottie(128)).toBe(0.502);
	expect(channelToLottie(999)).toBe(1);
	expect(channelToLottie(-5)).toBe(0);
	expect(cssColorToLottieRgb("hsl(0, 100%, 50%)")).toEqual([1, 0, 0]);
});

test("tema rengi site kuralını izler: sınıf varsa o kazanır, yoksa sistem şeması", () => {
	const dark = { classList: { contains: (token: string) => token === "fds-theme-dark" } };
	const light = { classList: { contains: (token: string) => token === "fds-theme-light" } };
	const system = { classList: { contains: () => false } };

	expect(resolveNavLottieThemeColor(dark, false)).toBe("white");
	expect(resolveNavLottieThemeColor(light, true)).toBe("black");
	expect(resolveNavLottieThemeColor(system, true)).toBe("white");
	expect(resolveNavLottieThemeColor(system, false)).toBe("black");
	expect(resolveNavLottieThemeColor(null, true)).toBe("white");
	expect(navLottieThemeRgb("white")).toEqual([1, 1, 1]);
	expect(navLottieThemeRgb("black")).toEqual([0, 0, 0]);
});

test("renk değişimi kırmızıyı accent, maviyi tema rengine çevirir; kaynak JSON korunur", () => {
	const keyframes = [
		{ t: 9, s: [0, 0, 1, 1] },
		{ t: 10, s: [1, 0, 0, 1] }
	];
	const solidAccent = { a: 0, k: [1, 0, 0, 1] };
	const solidOther = { a: 0, k: [0.2, 0.3, 0.4, 1] };
	const position = { a: 1, k: [{ t: 0, s: [250, 196, 0] }] };
	const source = {
		layers: [
			{
				shapes: [
					{ c: { a: 1, k: keyframes } },
					{ c: solidAccent },
					{ c: solidOther },
					{ p: position }
				]
			}
		]
	};

	const result = prepareNavLottieData(source, [
		{ from: NAV_LOTTIE_ACCENT_SOURCE, to: [0, 1, 0] },
		{ from: NAV_LOTTIE_THEME_SOURCE, to: [1, 1, 1] }
	]) as typeof source;

	expect(result.layers[0].shapes[0]).toEqual({
		c: {
			a: 1,
			k: [
				{ t: 9, s: [1, 1, 1, 1] },
				{ t: 10, s: [0, 1, 0, 1] }
			]
		}
	});
	expect(result.layers[0].shapes[1]).toEqual({ c: { a: 0, k: [0, 1, 0] } });
	expect(result.layers[0].shapes[2]).toEqual({ c: { a: 0, k: [0.2, 0.3, 0.4, 1] } });
	expect(result.layers[0].shapes[3]).toEqual({ p: { a: 1, k: [{ t: 0, s: [250, 196, 0] }] } });

	// Kaynak veri değişmemeli (aynı JSON nesnesi birden çok ikonda kullanılıyor).
	expect(keyframes[0]?.s).toEqual([0, 0, 1, 1]);
	expect(keyframes[1]?.s).toEqual([1, 0, 0, 1]);
	expect(solidAccent.k).toEqual([1, 0, 0, 1]);
	expect(solidOther.k).toEqual([0.2, 0.3, 0.4, 1]);
});

test("uygulamadaki home ve settings Lottie verileri accent/tema renkleriyle renklendirilir", () => {
	for (const animation of [homeAnimation, settingsAnimation]) {
		const accent: [number, number, number] = [0, 0.5, 1];
		const prepared = buildNavLottieData(animation, accent, "white");
		const text = JSON.stringify(prepared);
		// Kaynak kırmızı/mavi renkleri kalmamalı.
		expect(text.includes("[1,0,0,1]")).toBe(false);
		expect(text.includes("[0,0,1,1]")).toBe(false);
		expect(text.includes(JSON.stringify([0, 0.5, 1]))).toBe(true);
		expect(text.includes(JSON.stringify([1, 1, 1, 1]))).toBe(true);
	}

	const dark = buildNavLottieData(settingsAnimation, [0, 0.5, 1], "black");
	expect(JSON.stringify(dark).includes("[0,0,0,1]")).toBe(true);
	expect(JSON.stringify(settingsAnimation).includes("[1,0,0,1]")).toBe(true);
});

test("sidebar hareket süreleri 0ms token yerine normal değerlere düşer", () => {
	expect(
		navMotionDurations((_property, fallback) => fallback)
	).toEqual({ fastMs: 167, fasterMs: 83 });
	expect(
		navMotionDurations((property) =>
			property === "--fds-control-fast-duration" ? 200 : 100
		)
	).toEqual({ fastMs: 200, fasterMs: 100 });
});
