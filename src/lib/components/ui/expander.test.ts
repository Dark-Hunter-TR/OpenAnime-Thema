/**
 * `expander.ts` süre çözümlemesi: openani.me'nin normal süreleri korunur,
 * `prefers-reduced-motion` altında sıfırlanan (`0ms`) token'lar ise
 * animasyonu kapatmak yerine varsayılan süreye düşer.
 */
import { expect, test } from "bun:test";

import { isScrolledToBottom, parseCssDurationMs } from "$lib/components/ui/expander";

test("ms ve s birimleri milisaniyeye çevrilir", () => {
	expect(parseCssDurationMs("250ms", 250)).toBe(250);
	expect(parseCssDurationMs(".25s", 250)).toBe(250);
	expect(parseCssDurationMs("0.167s", 167)).toBeCloseTo(167, 5);
	expect(parseCssDurationMs("333ms", 333)).toBe(333);
});

test("sıfır, boş ya da geçersiz süreler varsayılana düşer", () => {
	expect(parseCssDurationMs("0ms", 250)).toBe(250);
	expect(parseCssDurationMs("0s", 167)).toBe(167);
	expect(parseCssDurationMs("", 250)).toBe(250);
	expect(parseCssDurationMs(null, 250)).toBe(250);
	expect(parseCssDurationMs("bozuk", 167)).toBe(167);
});

test("kaydırma kabı en altta mı denetimi 1px yuvarlama payı bırakır", () => {
	const box = (scrollTop: number) =>
		({ scrollHeight: 1000, clientHeight: 400, scrollTop }) as unknown as HTMLElement;
	expect(isScrolledToBottom(box(600))).toBe(true);
	expect(isScrolledToBottom(box(599))).toBe(true);
	expect(isScrolledToBottom(box(598))).toBe(false);
	expect(isScrolledToBottom(box(0))).toBe(false);
});
