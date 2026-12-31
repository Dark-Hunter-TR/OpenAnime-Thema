import { expect, test } from "bun:test";

import { defaultAdv } from "$lib/theme/advancedBuild";
import { seedColor } from "$lib/theme/defaults";
import {
	formatAccentTriplet,
	isDocAccentSiteDefault,
	normalizeAccentRamp,
	normalizeLiveThemeSnapshot,
	parseAccentTriplet,
	reconcileDocWithLive,
	type LiveThemeData,
	type RawLiveThemeSnapshot
} from "$lib/theme/liveTheme";
import { DEFAULT_ACCENT, defaultDoc } from "$lib/theme/theme";

const XMAS_RAMP = [
	"191, 0%, 100%",
	"199, 0%, 100%",
	"205, 0%, 49%",
	"206, 0%, 100%",
	"209, 0%, 36%",
	"215, 0%, 29%",
	"226, 0%, 20%"
];

function xmasRaw(): RawLiveThemeSnapshot {
	return {
		ready: true,
		url: "https://openani.me/",
		mode: "dark",
		newYear: true,
		ramp: XMAS_RAMP,
		tokens: {
			"--fds-accent-light-3": "191, 0%, 100%",
			"--fds-accent-light-2": "199, 0%, 100%",
			"--fds-accent-light-1": "205, 0%, 49%",
			"--fds-accent-base": "206, 0%, 100%",
			"--fds-accent-dark-1": "209, 0%, 36%",
			"--fds-accent-dark-2": "215, 0%, 29%",
			"--fds-accent-dark-3": "226, 0%, 20%",
			"--fds-system-attention": "var(--fds-accent-default)",
			"--fds-accent-default": "hsla(var(--fds-accent-light-2))",
			"--fds-text-primary": "hsla(0, 0%, 100%, 100%)"
		}
	};
}

function xmasLive(): LiveThemeData {
	return normalizeLiveThemeSnapshot(xmasRaw(), 1);
}

test("accent üçlüsü ve eksik rampa doğru normalize edilir", () => {
	expect(parseAccentTriplet("205, 100%, 49%")).toEqual([205, 100, 49]);
	expect(formatAccentTriplet([205, 100, 49])).toBe("205, 100%, 49%");
	expect(parseAccentTriplet("hsla(0, 0%, 100%, 100%)")).toBeNull();

	expect(normalizeAccentRamp(XMAS_RAMP)).toEqual(XMAS_RAMP);
	// Tek basamak eksikse yarım rampa ile tohumlamak yerine yedeğe düşülür.
	expect(normalizeAccentRamp(XMAS_RAMP.slice(0, 5))).toEqual([]);
	expect(normalizeAccentRamp(["bozuk", ...XMAS_RAMP.slice(1)])).toEqual([]);
});

test("canlı anlık görüntüde var() bağları ve xmas accent'i çözülür", () => {
	const live = xmasLive();

	expect(live.mode).toBe("dark");
	expect(live.newYear).toBe(true);
	expect(live.ramp).toEqual(XMAS_RAMP);
	expect(live.accent).toEqual([206, 0, 100]);
	expect(live.tokens["--fds-system-attention"]).toBe("hsla(199, 0%, 100%)");
});

test("renk varsayılanı canlı token'dan okunur, accent şablonu rampayı izler", () => {
	const live = xmasLive();

	// --fds-system-attention yılbaşında accent-default'a bağlanıyor; canlı
	// değer beyaz olmalı, katalogdaki mavi değil.
	expect(seedColor("--fds-system-attention", "dark", live.ramp, 100, live.tokens)).toEqual({
		hex: "#ffffff",
		alpha: 100
	});

	// --fds-accent-default accent'e bağlı bir şablon: canlı siteden donmuş
	// değer değil, o anki rampa (xmas) üzerinden çözülür.
	expect(seedColor("--fds-accent-default", "dark", live.ramp, 100, live.tokens).hex).toBe(
		"#ffffff"
	);

	// Accent'e bağlı olmayan token canlı değeriyle gelir.
	const liveText = seedColor("--fds-text-primary", "dark", live.ramp, 100, {
		...live.tokens,
		"--fds-text-primary": "hsl(0, 0%, 8%)"
	});
	expect(liveText.hex).toBe("#141414");
});

test("defaultAdv accent'ten türeyen renkleri canlı rampa ile kurar", () => {
	const live = xmasLive();
	const adv = defaultAdv("dark", live.ramp, live.tokens);

	// accent-light-1 xmas'ta 205, 0%, 49% -> #7d7d7d (mavi değil).
	expect(adv.badges.badgeFrom).toBe("#7d7d7d");
	expect(adv.badges.badgeTo).toBe("#ffffff");
	expect(adv.badges.releasedTo).toBe("#ffffffcc");
	expect(adv.sidebar.indicatorColor).toBe("#ffffff");
	expect(adv.player.trackColor).toBe("#ffffff");
	expect(adv.text.colors[0].hex).toBe("#ffffff");
});

test("yeni tema açılışta canlı xmas accent'ine geçer", () => {
	const live = xmasLive();
	const doc = defaultDoc();
	expect(doc.accent).toEqual(DEFAULT_ACCENT);

	const result = reconcileDocWithLive(doc, live);
	expect(result.wasSiteDefault).toBe(true);
	expect(result.accentChanged).toBe(true);
	expect(result.doc.accent).toEqual([206, 0, 100]);
	expect(result.doc.siteAccent).toEqual([206, 0, 100]);
	expect(result.doc.siteRamp).toEqual(XMAS_RAMP);
	expect(result.doc.siteNewYear).toBe(true);
	expect(isDocAccentSiteDefault(result.doc)).toBe(true);
});

test("kullanıcının özel vurgusu canlı mevsim değişiminde korunur", () => {
	const live = xmasLive();
	const doc = { ...defaultDoc(), accent: [280, 80, 50] as [number, number, number] };

	const result = reconcileDocWithLive(doc, live);
	expect(result.wasSiteDefault).toBe(false);
	expect(result.accentChanged).toBe(false);
	expect(result.doc.accent).toEqual([280, 80, 50]);
	// Taban yine güncellenir: sıfırlama canlı siteye dönebilmeli.
	expect(result.doc.siteAccent).toEqual([206, 0, 100]);
	expect(result.doc.siteRamp).toEqual(XMAS_RAMP);
});

test("mevsim bitince varsayılan vurgu normal site accent'ine döner", () => {
	const wasXmas = reconcileDocWithLive(defaultDoc(), xmasLive()).doc;
	const normalRamp = [
		"191, 98%, 80%",
		"199, 99%, 69%",
		"205, 100%, 49%",
		"206, 100%, 42%",
		"209, 100%, 36%",
		"215, 100%, 29%",
		"226, 100%, 20%"
	];
	const normal = normalizeLiveThemeSnapshot({
		ready: true,
		url: "https://openani.me/",
		mode: "dark",
		newYear: false,
		ramp: normalRamp,
		tokens: {
			"--fds-accent-base": "206, 100%, 42%",
			"--fds-accent-light-3": normalRamp[0],
			"--fds-accent-light-2": normalRamp[1],
			"--fds-accent-light-1": normalRamp[2],
			"--fds-accent-dark-1": normalRamp[4],
			"--fds-accent-dark-2": normalRamp[5],
			"--fds-accent-dark-3": normalRamp[6]
		}
	});

	const result = reconcileDocWithLive(wasXmas, normal);
	expect(result.wasSiteDefault).toBe(true);
	expect(result.accentChanged).toBe(true);
	expect(result.doc.accent).toEqual(DEFAULT_ACCENT);
	expect(result.doc.siteNewYear).toBeUndefined();
});

test("içe aktarılan temanın kendi vurgusu canlı tabana bağlanmaz", () => {
	const live = xmasLive();
	const doc = {
		...defaultDoc(),
		accent: [206, 0, 100] as [number, number, number],
		importedAccent: [206, 0, 100] as [number, number, number]
	};

	expect(isDocAccentSiteDefault(doc)).toBe(false);
	const result = reconcileDocWithLive(doc, live);
	expect(result.wasSiteDefault).toBe(false);
	expect(result.doc.accent).toEqual([206, 0, 100]);
});
