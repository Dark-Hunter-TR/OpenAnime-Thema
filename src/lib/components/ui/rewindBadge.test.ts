import { expect, test } from "bun:test";

import {
	buildRewindBadgeSvg,
	rarityLabel,
	rarityShareText,
	rewindTooltip
} from "$lib/components/ui/rewindBadge";

test("Rewind nadirlik adları ve paylaşım metni siteyle aynı", () => {
	expect(rarityLabel("common")).toBe("Yaygın");
	expect(rarityLabel("rare")).toBe("Nadir");
	expect(rarityLabel("epic")).toBe("Destansı");
	expect(rarityLabel("legendary")).toBe("Efsanevi");
	expect(rarityShareText("rare", 0.084)).toBe("Nadir · kullanıcıların %8,4'ü");
});

test("Rewind ipucu yıl, ad, nadirlik ve izleme tarzını içerir", () => {
	const text = rewindTooltip({
		seed: 1,
		hue: 20,
		rarity: "epic",
		name: "Gece Kuşu",
		year: 2026,
		share: 0.084,
		behavior: "Gece izleyicisi"
	});
	expect(text).toContain("2026 Rewind");
	expect(text).toContain("Gece Kuşu");
	expect(text).toContain("Destansı");
	expect(text).toContain("İzleme tarzı: Gece izleyicisi");
});

test("Rewind SVG üretimi tüm nadirliklerde ve boyutlarda çalışır", () => {
	for (const size of [24, 96]) {
		for (const rarity of ["common", "rare", "epic", "legendary"]) {
			const svg = buildRewindBadgeSvg(
				{ seed: 42, hue: 210, rarity, name: "Kaşif", year: 2026 },
				{ size, label: "Kaşif" }
			);
			expect(svg).toContain("<svg viewBox=\"0 0 100 100\"");
			expect(svg).toContain(`width="${size}"`);
			expect(svg).toContain(`data-rarity="${rarity}"`);
			expect(svg).toContain("Kaşif");
		}
	}
});

test("aynı tohum ve ton aynı rozet geometrisini üretir", () => {
	const a = buildRewindBadgeSvg(
		{ seed: 42, hue: 210, rarity: "epic", name: "A" },
		{ size: 24 }
	).replace(/rwb-\d+/g, "rwb");
	const b = buildRewindBadgeSvg(
		{ seed: 42, hue: 210, rarity: "epic", name: "B" },
		{ size: 24 }
	).replace(/rwb-\d+/g, "rwb");
	// Ad yalnızca aria-label'a giriyor; çizim aynı olmalı.
	expect(a.replace(/aria-label="[^"]*"/, "")).toBe(b.replace(/aria-label="[^"]*"/, ""));
});
