/**
 * OpenAnime Rewind rozeti üreticisi.
 *
 * Sitenin canlı `openanime-x0Nw4ept.js` modülündeki deterministik SVG
 * üreticisinin birebir portu: aynı tohum (seed), ton (hue) ve nadirlik
 * (rarity) aynı rozet görselini üretir. Site bu rozeti istemcide çiziyor,
 * statik bir dosya olarak sunmuyor.
 */

export type RewindRarity = "common" | "rare" | "epic" | "legendary" | string;

export interface RewindBadgeInfo {
	seed: number;
	hue: number;
	rarity?: RewindRarity;
	name?: string;
	year?: number | string;
	share?: number;
	behavior?: string;
	href?: string;
}

export const REWIND_RARITY_LABELS: Record<string, string> = {
	common: "Yaygın",
	rare: "Nadir",
	epic: "Destansı",
	legendary: "Efsanevi"
};

export function rarityLabel(rarity: string | undefined): string {
	return REWIND_RARITY_LABELS[rarity ?? "common"] ?? "Yaygın";
}

export function rarityColor(rarity: string | undefined, alpha = 1): string {
	switch (rarity) {
		case "legendary":
			return `hsla(44, 96%, 60%, ${alpha})`;
		case "epic":
			return `hsla(282, 78%, 70%, ${alpha})`;
		case "rare":
			return `hsla(204, 88%, 66%, ${alpha})`;
		default:
			return `hsla(220, 12%, 78%, ${alpha})`;
	}
}

/** Site `Tt` / `Zt` / `de` yardımcılarının portu: "%12,5'i" gibi metin. */
function formatPercent(share: number): string {
	const t = Math.max(0, share) * 100;
	return `%${(t < 10 ? Math.round(t * 10) / 10 : Math.round(t)).toLocaleString("tr-TR", {
		maximumFractionDigits: 1
	})}`;
}

function percentSuffix(share: number): string {
	const suffix: Record<string, string> = {
		"0": "ı",
		"1": "i",
		"2": "si",
		"3": "ü",
		"4": "ü",
		"5": "i",
		"6": "sı",
		"7": "si",
		"8": "i",
		"9": "u"
	};
	const suffixByTwo: Record<string, string> = {
		"10": "u",
		"20": "si",
		"30": "u",
		"40": "ı",
		"50": "si",
		"60": "ı",
		"70": "i",
		"80": "i",
		"90": "ı",
		"00": "ü"
	};
	const t = Math.max(0, share) * 100;
	const e = t < 10 ? Math.round(t * 10) / 10 : Math.round(t);
	const n = e.toLocaleString("tr-TR", { maximumFractionDigits: 1 });
	const last = n.replace(/\D/g, "").slice(-1);
	const lastTwo = n.replace(/\D/g, "").slice(-2);
	if (n.includes(",")) return suffix[last] ?? "si";
	if (lastTwo === "00" || (e >= 10 && last === "0")) return suffixByTwo[lastTwo] ?? "u";
	return suffix[last] ?? "si";
}

export function rarityShareText(rarity: string | undefined, share: number | undefined): string {
	if (typeof share !== "number" || !Number.isFinite(share)) return rarityLabel(rarity);
	return `${rarityLabel(rarity)} · kullanıcıların ${formatPercent(share)}'${percentSuffix(share)}`;
}

/** Rewind rozeti için ipucu metni (site popover'ındaki bilgilerin özeti). */
export function rewindTooltip(badge: RewindBadgeInfo): string {
	const year = badge.year != null ? `${badge.year} Rewind` : "Rewind";
	const name = badge.name ? `: ${badge.name}` : "";
	const behavior = badge.behavior ? ` · İzleme tarzı: ${badge.behavior}` : "";
	return `${year} rozeti${name} · ${rarityShareText(badge.rarity, badge.share)}${behavior}`;
}

// ---------------------------------------------------------------------------
// Geometri / SVG yardımcıları (site modülündeki kısa adların açılmış hâli)
// ---------------------------------------------------------------------------

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const PAPER = "hsl(38, 30%, 93%)";
const INK = "hsl(0, 0%, 8%)";
const RAY_FILL = "hsl(205, 100%, 47%)";

const fmt = (n: number): string => (Math.round(n * 100) / 100 || 0).toString();

type Point = [number, number];

function rng(seed: number): () => number {
	let state = seed | 0;
	return () => {
		state = (state + 1831565813) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const polar = (r: number, angle: number, cx = 0, cy = 0): Point => [
	cx + r * Math.cos(angle),
	cy + r * Math.sin(angle)
];

function pathFromPoints(points: Point[], close = true): string {
	return (
		points.map(([x, y], i) => `${i ? "L" : "M"}${fmt(x)} ${fmt(y)}`).join("") +
		(close ? "Z" : "")
	);
}

function transformPath(d: string, fn: (p: Point) => Point): string {
	let out = "";
	let first: number | null = null;
	for (const token of d.match(/[MLCQZ]|-?\d*\.?\d+/g) ?? []) {
		if (/[MLCQZ]/.test(token)) out += token;
		else if (first === null) first = parseFloat(token);
		else {
			const [x, y] = fn([first, parseFloat(token)]);
			out += `${fmt(x)} ${fmt(y)} `;
			first = null;
		}
	}
	return out.replace(/ ([MLCQZ])/g, "$1").trim();
}

/** Deterministik yumuşak bozulma (site `Xt`). */
function wobble(amount: number, seed: number): (p: Point, random: () => number) => Point {
	const r = rng(seed);
	const [n, l, o, i] = [r() * TAU, r() * TAU, r() * TAU, r() * TAU];
	const [s, u] = [0.16 + r() * 0.1, 0.3 + r() * 0.12];
	return ([x, y], random) => [
		x +
			(amount * (Math.sin(s * y + n) + 0.6 * Math.sin(u * x + 0.5 * s * y + l))) / 1.6 +
			(random() * 2 - 1) * amount * 0.2,
		y +
			(amount * (Math.sin(s * x + o) + 0.6 * Math.sin(u * y - 0.5 * s * x + i))) / 1.6 +
			(random() * 2 - 1) * amount * 0.2
	];
}

const rotatePath = (d: string, angle: number): string =>
	transformPath(d, ([x, y]) => [
		x * Math.cos(angle) - y * Math.sin(angle),
		x * Math.sin(angle) + y * Math.cos(angle)
	]);

function roundedCircle(cx: number, cy: number, r: number): string {
	const k = 0.5523 * r;
	const p = (...v: number[]) => v.map(fmt).join(" ");
	return (
		`M${p(cx + r, cy)}` +
		`C${p(cx + r, cy + k, cx + k, cy + r, cx, cy + r)}` +
		`C${p(cx - k, cy + r, cx - r, cy + k, cx - r, cy)}` +
		`C${p(cx - r, cy - k, cx - k, cy - r, cx, cy - r)}` +
		`C${p(cx + k, cy - r, cx + r, cy - k, cx + r, cy)}Z`
	);
}

function starPoints(
	count: number,
	radius: number,
	innerRatio: number,
	start = 0,
	cx = 0,
	cy = 0
): Point[] {
	return Array.from({ length: count * 2 }, (_, i) =>
		polar(i % 2 ? radius * innerRatio : radius, start + i * Math.PI / count, cx, cy)
	);
}

function waveRng(r: () => number): (v: number) => number {
	const waves = [2, 3, 5].map((f) => ({ f, a: 0.4 + r() * 0.6, p: r() * TAU }));
	const total = waves.reduce((sum, w) => sum + w.a, 0);
	return (v) => waves.reduce((sum, w) => sum + w.a * Math.sin(w.f * v + w.p), 0) / total;
}

interface Mark {
	d: string;
	paint: "ink" | "paper";
	tier: number;
	halo?: boolean;
	w?: number;
	minPx?: number;
}

interface Emblem {
	marks: Mark[];
	spin?: number;
	flip?: boolean;
	skew?: number;
}

// --- Amblem şablonları (site `Jt`, `Vt`, `$t`, `xt`, `te`, `ee`, `ne`, `re`, `oe`, `ie`) ---

function emblemSpokes(r: () => number): Emblem {
	const n = [5, 5, 4, 6, 8, 5][Math.floor(r() * 6)];
	const ratio = n === 4 ? 0.36 : n === 5 ? 0.43 + r() * 0.06 : 0.5;
	const radius = n === 4 ? 21.5 : 21;
	const start = -Math.PI / 2;
	const offset = n % 2 ? (radius - radius * Math.cos(Math.PI / n)) / 2 : 0;
	const marks: Mark[] = [
		{ d: pathFromPoints(starPoints(n, radius, ratio, start, 0, offset)), paint: "ink", tier: 0, halo: true }
	];
	for (let i = 0; i < n; i++) {
		const angle = start + i * TAU / n;
		marks.push({
			d: pathFromPoints([polar(radius * ratio * 0.5, angle, 0, offset), polar(radius * 0.7, angle, 0, offset)], false),
			paint: "paper",
			tier: 1,
			w: 1.5,
			minPx: 0.8
		});
	}
	const spin = n === 5 ? (r() - 0.5) * 16 : n === 4 ? (r() < 0.5 ? 0 : 45) : r() * (180 / n);
	return { marks, spin };
}

function emblemCrescent(r: () => number): Emblem {
	const n = 9 + r() * 2;
	const angle = (-35 - r() * 40) * DEG;
	const dir = [Math.cos(angle), Math.sin(angle)];
	const i = (n * n + 20.5 * 20.5 - 17 * 17) / (2 * n);
	const s = Math.sqrt(Math.max(0, 20.5 * 20.5 - i * i));
	const u: Point = [dir[0] * (20.5 - i) / 2, dir[1] * (20.5 - i) / 2];
	const f = Math.atan2(s, i);
	const p = Math.atan2(s, i - n);
	const m: Point = [u[0] + dir[0] * n, u[1] + dir[1] * n];
	const sections = 44;
	const outer: Point[] = [];
	for (let d = 0; d <= sections; d++) outer.push(polar(20.5, angle + f + d / sections * (TAU - 2 * f), ...u));
	for (let d = 1; d < sections; d++) outer.push(polar(17, angle - p - d / sections * (TAU - 2 * p), ...m));
	const inner: Point[] = [];
	for (let d = 0; d <= 12; d++) inner.push(polar(20.5 - 3.8, angle + Math.PI - 0.95 + d / 12 * 1.9, ...u));
	const pointAt = (d: number, v: number): Point => polar(20.5 - d, angle + Math.PI + v, ...u);
	const [y, E] = pointAt(8.2, 0.42);
	const [g, S] = pointAt(9.6, -0.28);
	return {
		marks: [
			{ d: pathFromPoints(outer), paint: "ink", tier: 0, halo: true },
			{ d: pathFromPoints(inner, false), paint: "paper", tier: 1, w: 1.6, minPx: 0.8 },
			{ d: roundedCircle(y, E, 2.1), paint: "paper", tier: 1, w: 1.2, minPx: 0.7 },
			{ d: roundedCircle(g, S, 1.3), paint: "paper", tier: 2 }
		],
		flip: r() < 0.5
	};
}

function emblemFlame(r: () => number): Emblem {
	return {
		marks: [
			{
				d: "M0 22C-9 22 -15 15 -15 7C-15 1 -13 -5 -11 -12C-9 -8 -7 -6 -5 -5C-5 -11 -3 -17 1 -22C3 -15 7 -11 9 -8C10 -10 11 -13 11 -16C14 -11 16 -4 15 5C15 15 9 22 0 22Z",
				paint: "ink",
				tier: 0,
				halo: true
			},
			{
				d: "M0 17C-4.5 17 -7 14 -6.5 10C-6 6 -2 4 -0.5 -2C1.5 3 6 6 6.5 10.5C7 14.5 4.5 17 0 17Z",
				paint: "paper",
				tier: 0
			},
			{ d: "M-10.5 8C-11.5 2 -9.5 -2 -8 -5.5", paint: "paper", tier: 1, w: 1.4, minPx: 0.8 }
		],
		skew: (r() - 0.5) * 14,
		flip: r() < 0.5
	};
}

function emblemLightning(r: () => number): Emblem {
	return {
		marks: [
			{
				d: pathFromPoints([[0.5, -22], [11, -22], [3, -5], [11, -5], [-8.5, 22], [-3, 3], [-11, 3]]),
				paint: "ink",
				tier: 0,
				halo: true
			},
			{ d: pathFromPoints([[-7.6, 0.6], [1.4, -19]], false), paint: "paper", tier: 1, w: 1.4, minPx: 0.8 },
			{ d: pathFromPoints([[-0.6, 5.5], [-4.4, 14.5]], false), paint: "paper", tier: 1, w: 1.4, minPx: 0.8 }
		],
		spin: (r() - 0.5) * 16,
		flip: r() < 0.5
	};
}

function emblemOrbit(r: () => number): Emblem {
	const t = (r() - 0.5) * 6;
	const ray = (x1: number, y1: number, x2: number, y2: number): Mark => ({
		d: `M${x1} ${y1}L${x2} ${y2}`,
		paint: "ink",
		tier: 1,
		w: 2.2,
		minPx: 0.9
	});
	return {
		marks: [
			{
				d: "M-21.5 0C-14 -13 14 -13 21.5 0C14 13 -14 13 -21.5 0Z",
				paint: "ink",
				tier: 0,
				halo: true
			},
			ray(-10.3, -7.6, -12.4, -13),
			ray(0, -9.4, 0, -15),
			ray(10.3, -7.6, 12.4, -13),
			{ d: "M-15 -2.6C-9 -8.6 9 -8.6 15 -2.6", paint: "paper", tier: 1, w: 1.3 },
			{ d: roundedCircle(t, 0, 7.6), paint: "paper", tier: 0 },
			{ d: roundedCircle(t, 0.4, 4.2), paint: "ink", tier: 0 },
			{ d: roundedCircle(t - 2.2, -2.3, 1.6), paint: "paper", tier: 1 }
		],
		spin: (r() - 0.5) * 14
	};
}

function emblemFlower(r: () => number): Emblem {
	const petal =
		"M0 -2.4C4.4 -4.6 8.2 -9.4 7.9 -14.6C7.6 -18.4 4.8 -20.8 2.2 -20.2L0 -17L-2.2 -20.2C-4.8 -20.8 -7.6 -18.4 -7.9 -14.6C-8.2 -9.4 -4.4 -4.6 0 -2.4Z";
	const marks: Mark[] = [];
	for (let n = 0; n < 5; n++) marks.push({ d: rotatePath(petal, n * TAU / 5), paint: "ink", tier: 0, halo: true });
	marks.push({ d: roundedCircle(0, 0, 3.8), paint: "paper", tier: 0 });
	for (let n = 0; n < 5; n++) {
		const l = n * TAU / 5 - Math.PI / 2;
		marks.push({ d: pathFromPoints([polar(6, l), polar(11, l)], false), paint: "paper", tier: 1, w: 1.3, minPx: 0.8 });
		const [o, i] = polar(12.6, l);
		marks.push({ d: roundedCircle(o, i, 1.3), paint: "paper", tier: 2 });
	}
	return { marks, spin: r() * 72 };
}

function emblemCrown(r: () => number): Emblem {
	const t = 19 + r() * 2;
	const e = 9.5 + r() * 2.5;
	const n = -17;
	const l = -7 + (r() - 0.5) * 2;
	const o = 18;
	const line = (pts: Point[], tier = 1): Mark => ({
		d: pathFromPoints(pts, false),
		paint: "paper",
		tier,
		w: 1.3,
		minPx: 0.8
	});
	return {
		marks: [
			{ d: pathFromPoints([[-e, n], [e, n], [t, l], [0, o], [-t, l]]), paint: "ink", tier: 0, halo: true },
			line([[-t + 2.6, l], [t - 2.6, l]]),
			line([[-e + 1.2, n + 1.6], [-e / 2, l], [0, n + 1.4], [e / 2, l], [e - 1.2, n + 1.6]]),
			line([[-e / 2, l], [0, o - 6], [e / 2, l]])
		],
		spin: (r() - 0.5) * 12
	};
}

function flamePath(
	angle: number,
	direction: number,
	radius0: number,
	radius1: number,
	width: number,
	curve: number,
	isOpen = false
) {
	const spine: Point[] = [];
	const widths: number[] = [];
	for (let i = 0; i <= 28; i++) {
		const t = i / 28;
		spine.push(
			polar(radius0 + (radius1 - radius0) * Math.pow(t, 0.9), angle + direction * t * curve)
		);
		widths.push(width * Math.pow(1 - t, 0.85));
	}
	const left: Point[] = [];
	const right: Point[] = [];
	for (let i = 0; i <= 28; i++) {
		const prev = spine[Math.max(0, i - 1)];
		const next = spine[Math.min(28, i + 1)];
		const len = Math.hypot(next[0] - prev[0], next[1] - prev[1]) || 1;
		const tx = (next[0] - prev[0]) / len;
		const ty = (next[1] - prev[1]) / len;
		left.push([spine[i][0] - ty * widths[i], spine[i][1] + tx * widths[i]]);
		right.push([spine[i][0] + ty * widths[i], spine[i][1] - tx * widths[i]]);
	}
	const headAngle = Math.atan2(spine[1][1] - spine[0][1], spine[1][0] - spine[0][0]) + Math.PI;
	const rightAngle = Math.atan2(right[0][1] - spine[0][1], right[0][0] - spine[0][0]);
	const sign = Math.cos(rightAngle + Math.PI / 2 - headAngle) > 0 ? 1 : -1;
	const cap: Point[] = [];
	for (let i = 1; i < 16; i++) cap.push(polar(width, rightAngle + sign * (i / 16) * Math.PI, ...spine[0]));
	return { pts: [...left, ...right.reverse(), ...cap], head: spine[0] } as { pts: Point[]; head: Point };
}

function emblemClaws(r: () => number): Emblem {
	const count = [3, 3, 2, 1][Math.floor(r() * 4)];
	const dir = r() < 0.5 ? 1 : -1;
	const base = r() * TAU;
	const cfg = {
		3: { r0: 8.5, r1: 19.5, a: 6.6, span: 2.25 },
		2: { r0: 7.5, r1: 19.5, a: 8.2, span: 2.9 },
		1: { r0: 5.5, r1: 18.5, a: 10.5, span: 3.3 }
	} as const;
	const c = cfg[count as 1 | 2 | 3];
	const marks: Mark[] = [];
	for (let i = 0; i < count; i++) {
		const { pts, head } = flamePath(base + i * TAU / count, dir, c.r0, c.r1, c.a, c.span);
		const shift: Point = count === 1 ? [-head[0] * 0.45, -head[1] * 0.45] : [0, 0];
		marks.push({
			d: pathFromPoints(pts.map(([x, y]) => [x + shift[0], y + shift[1]] as Point)),
			paint: "ink",
			tier: 0,
			halo: true
		});
		if (count === 1) {
			marks.push({
				d: roundedCircle(head[0] + shift[0], head[1] + shift[1], 3.2),
				paint: "paper",
				tier: 0
			});
		}
	}
	return { marks };
}

function emblemHeart(r: () => number): Emblem {
	return {
		marks: [
			{
				d: "M0 19C-9 12.5 -21 4.5 -21 -5.5C-21 -13.5 -15.5 -18.5 -9.5 -18.5C-5.5 -18.5 -2 -16.5 0 -12.5C2 -16.5 5.5 -18.5 9.5 -18.5C15.5 -18.5 21 -13.5 21 -5.5C21 4.5 9 12.5 0 19Z",
				paint: "ink",
				tier: 0,
				halo: true
			},
			{ d: "M-15.6 -6.5C-16 -10.8 -13.6 -13.8 -10 -14.4", paint: "paper", tier: 1, w: 1.8, minPx: 0.9 },
			{ d: roundedCircle(-15.4, -2.6, 1.2), paint: "paper", tier: 2 }
		],
		spin: (r() - 0.5) * 24
	};
}

function emblemSparkle(r: () => number): Emblem {
	const diamond = (cx: number, cy: number, d: number): Point[] => [
		[cx + d, cy],
		[cx, cy + d],
		[cx - d, cy],
		[cx, cy - d]
	];
	const marks: Mark[] = [];
	const corners: Point[] = [[10.6, 0], [0, 10.6], [-10.6, 0], [0, -10.6]];
	for (const [i, s] of corners) marks.push({ d: pathFromPoints(diamond(i, s, 9.2)), paint: "ink", tier: 0, halo: true });
	for (const [i, s] of corners)
		marks.push({ d: pathFromPoints(diamond(i, s, 9.2 - 3.6)), paint: "paper", tier: 2, w: 1.1 });
	return { marks, spin: (r() - 0.5) * 8 };
}

const EMBLEMS = [
	emblemSpokes,
	emblemCrescent,
	emblemFlame,
	emblemLightning,
	emblemOrbit,
	emblemFlower,
	emblemCrown,
	emblemClaws,
	emblemHeart,
	emblemSparkle
];

// --- Çerçeve üreticileri (site `et`, `it`, `ae`, `se`) ---

function ribbonBand(
	center: number,
	thickness: number,
	seed: number,
	wobbleAmt: number,
	open: boolean
): string {
	const r = rng(seed);
	const waveA = waveRng(r);
	const waveB = waveRng(r);
	const phase = r() * TAU;
	const gap = open ? 0.5 : 0;
	const steps = 96;
	const max = open ? Math.round(steps * (1 + gap / TAU)) : steps - 1;
	const left: Point[] = [];
	const right: Point[] = [];
	for (let i = 0; i <= max; i++) {
		const t = i / steps * TAU;
		const angle = phase + t;
		let half = thickness * (1 + (wobbleAmt ? 0.16 : 0) * waveB(angle));
		let mid = center + wobbleAmt * waveA(angle);
		if (open) {
			mid -= (t / TAU) * thickness * 0.4;
			if (t < 0.25) half *= 0.5 + 0.5 * (t / 0.25);
			if (t > TAU) half *= Math.pow(Math.max(0, (TAU + gap - t) / gap), 0.7);
		}
		left.push(polar(mid + half / 2, angle, 50, 50));
		right.push(polar(mid - half / 2, angle, 50, 50));
	}
	return open
		? pathFromPoints([...left, ...right.reverse()])
		: pathFromPoints(left) + pathFromPoints(right.reverse());
}

function scallop(radiusFn: (angle: number) => number, steps = 144): string {
	return pathFromPoints(
		Array.from({ length: steps }, (_, i) => polar(radiusFn(i / steps * TAU), i / steps * TAU, 50, 50))
	);
}

function dottedTexture(radius: number, spacing: number): string {
	const vec: Point = [-0.6, -0.8];
	const n = Math.ceil(radius / spacing) + 1;
	let out = "";
	for (let o = -n; o <= n; o++)
		for (let i = -n; i <= n; i++)
			for (const s of [0, 0.5]) {
				const u = (i + s) * spacing;
				const f = (o + s) * spacing;
				if (u * u + f * f > (radius + spacing) ** 2) continue;
				const p = Math.min(1, Math.max(0, (1 - (u * vec[0] + f * vec[1]) / radius) / 2));
				const m = 0.1 + 0.62 * p * p * (3 - 2 * p);
				const rr = spacing * Math.sqrt(m / TAU);
				if (rr < spacing * 0.1) continue;
				out +=
					`M${fmt(50 + u - rr)} ${fmt(50 + f)}` +
					`a${fmt(rr)} ${fmt(rr)} 0 1 0 ${fmt(2 * rr)} 0` +
					`a${fmt(rr)} ${fmt(rr)} 0 1 0 ${fmt(-2 * rr)} 0`;
			}
	return out;
}

interface FramePath {
	d: string;
	fill?: string;
	stroke?: string;
	w?: number;
}

interface Frame {
	cut: string;
	under: FramePath[];
	rays: string[];
	raysClip: string;
	toneR: number;
	over: FramePath[];
	innerR: number;
}

function buildFrame(
	rarity: string,
	size: number,
	detail: number,
	seed: number,
	rayCount: number
): Frame {
	const k = 100 / size;
	const sized = (px: number, minPx: number) => Math.max(px, minPx * k);
	const wob = detail === 2 ? 0.45 : detail === 1 ? 0.3 : 0;
	const rnd = rng(seed ^ 1540483477);
	const frame: Frame = {
		cut: "",
		under: [],
		rays: [],
		raysClip: "",
		toneR: 0,
		over: [],
		innerR: 0
	};

	if (rarity === "legendary") {
		const count = detail ? 16 : 12;
		const m = sized(2, 0.9);
		const thick = detail ? 1.6 : 1.25;
		const c = 49 - m * thick;
		const r = detail ? c - 4.5 : c - sized(2, 1.1);
		const m9 = sized(9.5, detail ? 2.6 : 2);
		const y = c - m9;
		const e = sized(3.6, 1.3);
		const g = y - (detail ? sized(1.6, 0.7) : sized(1, 0.35));
		const spikes = Array.from({ length: count }, (_, i) =>
			(i % 2 ? r : c) + (detail ? (rnd() - 0.5) * 1.2 : 0)
		);
		const d = (offset: number, thick2: number) =>
			pathFromPoints(
				Array.from({ length: count * 2 }, (_, i) =>
					polar(i % 2 ? y + thick2 : spikes[i / 2] + offset, -Math.PI / 2 + i * Math.PI / count, 50, 50)
				)
			);
		frame.cut = d(m * thick, m);
		frame.raysClip = d(0, 0);
		frame.under.push({ d: frame.raysClip, fill: RAY_FILL, stroke: INK, w: sized(1.5, 0.8) });
		if (detail) {
			const rayTotal = detail === 2 ? 44 : 24;
			const rays: { a: number; hw: number; reach: number }[] = [];
			let angle = rnd() * TAU;
			for (let i = 0; i < rayTotal; i++) {
				angle +=
					(TAU / rayTotal) * (rnd() < 0.2 ? 1.8 + rnd() * 0.8 : 0.6 + rnd() * 0.5);
				rays.push({
					a: angle,
					hw: sized(detail === 2 ? 0.35 + rnd() * 0.9 : 0.6 + rnd() * 0.7, 0.45),
					reach: 0.45 + Math.pow(rnd(), 0.7) * 0.6
				});
			}
			for (let j = 0; j < rayCount; j++) {
				const rr = rng(seed * 31 + j * 977);
				let path = "";
				for (const ray of rays) {
					const a = ray.a + (j ? (rr() - 0.5) * 0.02 : 0);
					const hw = ray.hw * (j ? 0.8 + rr() * 0.4 : 1);
					const inner = g - 0.5;
					const outer = inner + (c - inner) * ray.reach * (j ? 0.92 + rr() * 0.16 : 1);
					path += pathFromPoints([
						polar(inner, a - hw / inner, 50, 50),
						polar(outer, a, 50, 50),
						polar(inner, a + hw / inner, 50, 50)
					]);
				}
				frame.rays.push(path);
			}
		}
		frame.toneR = g - e / 2;
		frame.over.push({ d: ribbonBand(frame.toneR, e, seed + 3, wob, detail === 2), fill: INK });
		frame.innerR = g - e;
	} else if (rarity === "epic") {
		const count = detail ? 18 : 12;
		const m = sized(2.2, 0.9);
		const w = sized(3.2, 1.1);
		const r = 49 - m - w;
		const len = Array.from({ length: count }, () => (detail ? 0.92 + rnd() * 0.16 : 1));
		const wave = (angle: number, pow: number) => {
			const idx = (((angle + Math.PI / 2) / TAU) * count + count) % count;
			return len[Math.floor(idx) % count] * Math.pow(Math.abs(Math.sin(Math.PI * idx)), pow);
		};
		frame.cut = scallop((d) => r + m + w * wave(d, 0.3), count * 10);
		frame.under.push({ d: scallop((d) => r + w * wave(d, 0.6), count * 10), fill: INK });
		const e = r - (detail ? sized(1.8, 0.9) : sized(1.2, 0.6));
		const g = sized(4.2, detail ? 1.4 : 1.2);
		const s = sized(1.7, 0.8);
		frame.under.push({ d: ribbonBand(e - g / 2, g, seed + 5, wob * 0.5, false), fill: RAY_FILL });
		if (detail === 2) {
			let d = "";
			for (let i = 0; i < 26; i++) {
				const [x, y] = polar(e - g * (0.15 + rnd() * 0.7), rnd() * TAU, 50, 50);
				d += roundedCircle(x, y, 0.2 + rnd() * rnd() * 0.6);
			}
			frame.under.push({ d, fill: PAPER });
		}
		frame.toneR = e - g - s / 2;
		frame.over.push({ d: ribbonBand(frame.toneR, s, seed + 7, wob * 0.6, false), fill: INK });
		frame.innerR = e - g - s;
	} else if (rarity === "rare") {
		const p = sized(2.4, 1);
		const m = sized(4.2, 1.4);
		const w = sized(2.6, 1);
		const c = sized(2, 0.9);
		const r = 49 - p - m / 2;
		const center = r - m / 2 - w - c / 2;
		frame.cut = scallop(() => 49, 96);
		frame.over.push({ d: ribbonBand(r, m, seed + 11, wob, detail === 2), fill: INK });
		frame.over.push({ d: ribbonBand(center, c, seed + 13, wob * 0.6, false), fill: INK });
		if (detail === 2) {
			const e = r - m / 2 - w / 2;
			let g = "";
			for (let i = 0; i < 36; i++) {
				const [x, y] = polar(e, i / 36 * TAU + Math.PI / 36, 50, 50);
				g += roundedCircle(x, y, w * 0.2);
			}
			frame.over.push({ d: g, fill: INK });
		}
		frame.toneR = center;
		frame.innerR = center - c / 2;
	} else {
		const p = sized(2.6, 1);
		const m = sized(5.2, 1.6);
		const r = 49 - p - m / 2;
		frame.cut = scallop(() => 49, 96);
		frame.over.push({ d: ribbonBand(r, m, seed + 17, wob, detail === 2), fill: INK });
		frame.toneR = r;
		frame.innerR = r - m / 2;
	}
	return frame;
}

// ---------------------------------------------------------------------------
// Dışa açık SVG üreticisi
// ---------------------------------------------------------------------------

let badgeCounter = 0;

export interface BuildRewindBadgeOptions {
	size?: number;
	label?: string;
	animated?: boolean;
}

/**
 * Verilen rewind rozeti nesnesinden sitedeki görselin aynısını üreten SVG
 * işaretlemesini döndürür. `size` 24 gibi küçük değerlerde site de ayrıntı
 * seviyesini otomatik düşürür (aynı eşikler: <40, <88, ≥88).
 */
export function buildRewindBadgeSvg(
	badge: RewindBadgeInfo,
	options: BuildRewindBadgeOptions = {}
): string {
	const size = Math.max(8, Number(options.size) || 96);
	const detail = size < 40 ? 0 : size < 88 ? 1 : 2;
	const seed = Math.floor(Number(badge.seed) || 0);
	const hue = ((Math.round(Number(badge.hue) || 0) % 360) + 360) % 360;
	const rarity = badge.rarity ?? "common";
	const animated = options.animated ?? true;
	const colorful = animated && rarity !== "common";
	const shine = colorful && (rarity === "epic" || rarity === "legendary");
	const frame = buildFrame(rarity, size, detail, seed, colorful && rarity === "legendary" ? 3 : 1);
	const badgeRng = rng(Math.imul(seed, 2654435761));
	const emblem = EMBLEMS[Math.floor(badgeRng() * EMBLEMS.length)](badgeRng);
	const n = (frame.innerR * (detail ? 0.64 : 0.78)) / 21;
	const k = 100 / size / n;
	const wobbleAmt = detail === 2 ? 0.7 : detail === 1 ? 0.45 : 0;
	const wobbleFn = wobble(wobbleAmt, seed * 7 + 1);
	const marks = emblem.marks
		.filter((mark) => mark.tier <= detail)
		.map((mark, index) => {
			const r = rng(seed * 13 + index);
			return {
				...mark,
				d: wobbleAmt ? transformPath(mark.d, (p) => wobbleFn(p, r)) : mark.d,
				w: mark.w ? Math.max(mark.w, (mark.minPx ?? 0.7) * k) : 0
			};
		});
	const transform =
		`translate(50 50) scale(${fmt(n)}) rotate(${fmt(emblem.spin ?? 0)})` +
		(emblem.flip ? " scale(-1 1)" : "") +
		(emblem.skew ? ` skewX(${fmt(emblem.skew)})` : "");
	const halo = Math.max(2.6, 1.1 * k * n) / n;
	const grain = detail ? dottedTexture(frame.toneR, (3.3 + size * 0.012) * (100 / size)) : "";
	const toneDark = `hsl(${hue}, 72%, 44%)`;
	const toneLight = `hsl(${hue}, 62%, 68%)`;
	const innerR = frame.innerR;
	const twinkles =
		rarity === "legendary"
			? [
					{ x: 50 + innerR * 0.62, y: 50 - innerR * 0.62, r: innerR * 0.36 },
					{ x: 50 - innerR * 0.68, y: 50 + innerR * 0.5, r: innerR * 0.26 }
				]
			: [{ x: 50 + innerR * 0.62, y: 50 - innerR * 0.62, r: innerR * 0.36 }];

	const id = `rwb-${++badgeCounter}`;
	const parts: string[] = [];
	parts.push(
		`<span class="rewind-badge" data-rarity="${escapeAttr(rarity)}" role="img" aria-label="${escapeAttr(
			options.label ? `${options.label} · ${rarityLabel(rarity)} rozet` : `${rarityLabel(rarity)} rozet`
		)}" style="--rwb-size:${size}px;--rwb-sweep:${fmt(innerR * 1.6)}">`
	);
	parts.push(
		`<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true" focusable="false">`
	);
	parts.push(`<defs><clipPath id="${id}-tone"><circle cx="50" cy="50" r="${fmt(frame.toneR)}"/></clipPath>`);
	if (frame.rays.length)
		parts.push(`<clipPath id="${id}-rays"><path d="${frame.raysClip}"/></clipPath>`);
	parts.push(`</defs>`);
	parts.push(`<path d="${frame.cut}" fill="${PAPER}"/>`);
	for (const p of frame.under) {
		const stroke = p.stroke
			? ` stroke="${p.stroke}" stroke-width="${fmt(p.w ?? 1)}" stroke-linejoin="round"`
			: "";
		parts.push(`<path d="${p.d}" fill="${p.fill ?? "none"}"${stroke}/>`);
	}
	if (frame.rays.length) {
		parts.push(
			`<g clip-path="url(#${id}-rays)">${frame.rays
				.map((ray) => `<path d="${ray}" fill="${INK}"/>`)
				.join("")}</g>`
		);
	}
	if (detail >= 1) {
		parts.push(`<circle cx="50" cy="50" r="${fmt(frame.toneR)}" fill="${PAPER}"/>`);
		parts.push(
			`<path d="${grain}" fill="${toneDark}" clip-path="url(#${id}-tone)"/>`
		);
	} else {
		parts.push(`<circle cx="50" cy="50" r="${fmt(frame.toneR)}" fill="${toneLight}"/>`);
	}
	for (const p of frame.over) {
		const stroke = p.stroke
			? ` stroke="${p.stroke}" stroke-width="${fmt(p.w ?? 1)}" stroke-linejoin="round"`
			: "";
		parts.push(`<path d="${p.d}" fill="${p.fill ?? "none"}"${stroke}/>`);
	}
	parts.push(`<g transform="${transform}">`);
	for (const mark of marks) {
		if (!mark.halo) continue;
		parts.push(
			`<path d="${mark.d}" fill="${PAPER}" stroke="${PAPER}" stroke-width="${fmt(halo)}" stroke-linejoin="round"/>`
		);
	}
	for (const mark of marks) {
		const color = mark.paint === "ink" ? INK : PAPER;
		if (mark.w) {
			parts.push(
				`<path d="${mark.d}" fill="none" stroke="${color}" stroke-width="${fmt(mark.w)}" stroke-linecap="round" stroke-linejoin="round"/>`
			);
		} else {
			parts.push(`<path d="${mark.d}" fill="${color}"/>`);
		}
	}
	parts.push(`</g>`);
	if (shine) {
		const sweep = innerR;
		parts.push(
			`<g clip-path="url(#${id}-tone)"><g transform="rotate(45 50 50)">` +
				`<rect x="${fmt(50 - sweep * 0.22)}" y="-20" width="${fmt(sweep * 0.22)}" height="140" fill="${PAPER}"/>` +
				`<rect x="${fmt(50 + sweep * 0.08)}" y="-20" width="${fmt(sweep * 0.08)}" height="140" fill="${PAPER}"/>` +
				`</g></g>`
		);
	}
	if (colorful) {
		for (const t of twinkles) {
			parts.push(
				`<path d="${pathFromPoints(starPoints(4, t.r, 0.28, -Math.PI / 2, t.x, t.y))}" fill="${PAPER}" stroke="${INK}" stroke-width="${fmt(Math.max(0.9, 0.7 * (100 / size)))}" stroke-linejoin="round"/>`
			);
		}
	}
	parts.push(`</svg></span>`);
	return parts.join("");
}

function escapeAttr(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/"/g, "&quot;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}
