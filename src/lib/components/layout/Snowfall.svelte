<script lang="ts">
	/**
	 * Yılbaşı kar yağışı.
	 *
	 * Taneciklerin düşüşü CSS transform animasyonu; JS yalnızca yoğunluk
	 * geçişini ve alttaki kar yığınını yumuşatıyor. Parçacıklar sabit bir
	 * tohumla üretiliyor ki bileşen her açılışta aynı kompozisyonu göstersin.
	 * Yoğunluk değişiminde yalnızca görünürlük ağırlıkları yumuşatılıyor;
	 * mevcut animasyonlar yeniden başlatılmıyor.
	 */
	import { onDestroy } from "svelte";
	import { newYearActive } from "$lib/services/newYear";
	import {
		SNOW_AMBIENT_FLAKES,
		SNOW_MAX_FLAKES,
		SNOW_PILE_EPSILON_PX,
		advanceSnowCoverage,
		advanceSnowPileHeight,
		advanceSnowPileLevel,
		clampSnowIntensity,
		snowCoverageForIntensity,
		snowFlakeWeight,
		snowPileHeightPx
	} from "$lib/services/weather";

	/** 0..1 canlı kar yoğunluğu; `ambient` açıkken yok sayılır. */
	export let intensity = 1;
	/** Konum seçilmediğinde eski 34 tanelik ortam kompozisyonu. */
	export let ambient = false;

	let seed = 20270101;
	function rnd(): number {
		seed = (seed * 1664525 + 1013904223) >>> 0;
		return seed / 4294967296;
	}

	// İlk 34 parçacık eski tohum dizisinin aynısı; kalanlar yoğunluk için.
	const baseFlakes = Array.from({ length: SNOW_MAX_FLAKES }, (_, index) => {
		const x = +(rnd() * 100).toFixed(2);
		const size = +(2 + rnd() * 4.5).toFixed(1);
		const duration = +(12 + rnd() * 15).toFixed(1);
		const delay = +(-rnd() * 26).toFixed(1);
		const drift = +((rnd() * 2 - 1) * 70).toFixed(0);
		const opacity = +(0.22 + rnd() * 0.48).toFixed(2);
		const blur = rnd() > 0.72 ? 1 : 0;
		return {
			index,
			x,
			size,
			duration,
			delay,
			drift,
			opacity,
			blur
		};
	});

	// İkinci geçiş taban değerleri bozmadan salınım, dönüş ve şekil çeşitliliği ekler.
	const flakes = baseFlakes.map((flake) => {
		const sway = +(Math.max(8, flake.size * 4.5) * (0.55 + rnd() * 0.75)).toFixed(1);
		const flutterDuration = +(2.8 + rnd() * 3.2).toFixed(2);
		const flutterDelay = +(-rnd() * 6).toFixed(2);
		const spin = +(12 + rnd() * 38).toFixed(0);
		const aspectX = +(0.86 + rnd() * 0.28).toFixed(2);
		const aspectY = +(0.86 + rnd() * 0.28).toFixed(2);
		return {
			...flake,
			sway,
			flutterDuration,
			flutterDelay,
			spin,
			aspectX,
			aspectY
		};
	});

	type DriftPoint = { x: number; weight: number; threshold: number };

	function makeDriftProfile(
		seedValue: number,
		count: number,
		minWeight: number,
		maxWeight: number,
		maxThreshold: number
	): DriftPoint[] {
		let state = seedValue >>> 0;
		const next = () => {
			state = (state * 1664525 + 1013904223) >>> 0;
			return state / 4294967296;
		};
		const points: DriftPoint[] = [];
		let smooth = minWeight + next() * (maxWeight - minWeight);
		for (let i = 0; i < count; i++) {
			const x = (i / (count - 1)) * 1200;
			const target = minWeight + next() * (maxWeight - minWeight);
			smooth = i === 0 ? target : smooth * 0.18 + target * 0.82;
			const edge = i === 0 || i === count - 1 ? 0.86 : 1;
			points.push({
				x,
				weight: Math.min(maxWeight, Math.max(minWeight, smooth * edge)),
				threshold: next() * maxThreshold
			});
		}
		return points;
	}

	function offsetProfile(
		profile: DriftPoint[],
		seedValue: number,
		weightScale: number,
		bias: number,
		maxThreshold: number
	): DriftPoint[] {
		let state = seedValue >>> 0;
		const next = () => {
			state = (state * 1664525 + 1013904223) >>> 0;
			return state / 4294967296;
		};
		return profile.map((point) => ({
			x: point.x,
			weight: Math.min(1, Math.max(0.35, point.weight * weightScale + bias + (next() - 0.5) * 0.08)),
			threshold: Math.min(maxThreshold, point.threshold * 0.7 + next() * maxThreshold * 0.3)
		}));
	}

	const frontProfile = makeDriftProfile(0x5eed03, 24, 0.34, 1, 0.65);
	const midProfile = offsetProfile(frontProfile, 0x5eed02, 1.07, 0.02, 0.55);
	const backProfile = offsetProfile(frontProfile, 0x5eed01, 1.14, 0.04, 0.4);

	function driftPoints(profile: DriftPoint[], level: number, maxHeight: number) {
		const l = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
		const heights = profile.map((point) => {
			const start = point.threshold * 0.6;
			const t = Math.min(1, Math.max(0, (l - start) / (1 - start)));
			const eased = t * t * (3 - 2 * t);
			return point.weight * (0.28 + 0.72 * eased);
		});
		const peak = Math.max(...heights, 0.001);
		return profile.map((point, index) => ({
			x: point.x,
			y: 120 - (heights[index] / peak) * maxHeight
		}));
	}

	function buildDriftRimPath(profile: DriftPoint[], level: number, maxHeight: number): string {
		const points = driftPoints(profile, level, maxHeight);
		let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
		for (let i = 1; i < points.length; i++) {
			const prev = points[i - 1];
			const cur = points[i];
			const dx = (cur.x - prev.x) * 0.5;
			d += ` C ${(prev.x + dx).toFixed(1)} ${prev.y.toFixed(1)} ${(cur.x - dx).toFixed(1)} ${cur.y.toFixed(1)} ${cur.x.toFixed(1)} ${cur.y.toFixed(1)}`;
		}
		return d;
	}

	function buildDriftPath(profile: DriftPoint[], level: number, maxHeight: number): string {
		return `${buildDriftRimPath(profile, level, maxHeight)} L 1200 120 L 0 120 Z`;
	}

	const glints = Array.from({ length: 9 }, (_, index) => ({
		index,
		x: +(6 + rnd() * 88).toFixed(1),
		y: +(12 + rnd() * 36).toFixed(1),
		size: +(1.4 + rnd() * 1.2).toFixed(1),
		duration: +(2.8 + rnd() * 3.4).toFixed(2),
		delay: +(-rnd() * 5).toFixed(2),
		opacity: +(0.25 + rnd() * 0.35).toFixed(2)
	}));

	function initialTarget(): number {
		return ambient ? SNOW_AMBIENT_FLAKES : snowCoverageForIntensity(intensity);
	}

	function initialPileIntensity(): number {
		return ambient
			? SNOW_AMBIENT_FLAKES / SNOW_MAX_FLAKES
			: clampSnowIntensity(intensity);
	}

	let active = false;
	let targetCoverage = initialTarget();
	let currentCoverage = targetCoverage;
	let pileIntensity = initialPileIntensity();
	let pileLevel = 0;
	let pileHeight = 0;
	let rafId = 0;
	let lastFrameMs = 0;
	let backPath = "";
	let midPath = "";
	let frontPath = "";
	let rimPath = "";

	$: nextTarget = ambient ? SNOW_AMBIENT_FLAKES : snowCoverageForIntensity(intensity);
	$: nextPileIntensity = ambient
		? SNOW_AMBIENT_FLAKES / SNOW_MAX_FLAKES
		: clampSnowIntensity(intensity);
	$: applyTarget(nextTarget, nextPileIntensity);
	$: applyActive($newYearActive);
	$: visibleFlakes = buildVisibleFlakes(currentCoverage);
	$: backPath = buildDriftPath(backProfile, pileLevel, 112);
	$: midPath = buildDriftPath(midProfile, pileLevel, 104);
	$: frontPath = buildDriftPath(frontProfile, pileLevel, 96);
	$: rimPath = buildDriftRimPath(frontProfile, pileLevel, 96);

	function buildVisibleFlakes(coverage: number) {
		const visible: Array<(typeof flakes)[number] & { shownOpacity: number }> = [];
		for (const flake of flakes) {
			const weight = snowFlakeWeight(flake.index, coverage);
			if (weight <= 0) continue;
			visible.push({ ...flake, shownOpacity: flake.opacity * weight });
		}
		return visible;
	}

	function pileTargetHeight(): number {
		return snowPileHeightPx(pileIntensity, pileLevel);
	}

	function pileSettled(): boolean {
		if (pileIntensity > 0 && pileLevel < 1) return false;
		if (pileIntensity <= 0 && pileLevel > 0) return false;
		return Math.abs(pileHeight - pileTargetHeight()) <= SNOW_PILE_EPSILON_PX;
	}

	function ensureLoop() {
		if (!active || rafId) return;
		if (currentCoverage === targetCoverage && pileSettled()) return;
		if (lastFrameMs === 0) lastFrameMs = performance.now();
		rafId = requestAnimationFrame(frame);
	}

	function frame(now: number) {
		rafId = 0;
		if (!active) return;
		const dt = Math.max(0, (now - lastFrameMs) / 1000);
		lastFrameMs = now;
		currentCoverage = advanceSnowCoverage(currentCoverage, targetCoverage, dt);
		pileLevel = advanceSnowPileLevel(pileLevel, pileIntensity, dt);
		pileHeight = advanceSnowPileHeight(pileHeight, pileTargetHeight(), dt);
		if (currentCoverage === targetCoverage && pileSettled()) {
			lastFrameMs = 0;
			return;
		}
		rafId = requestAnimationFrame(frame);
	}

	function applyTarget(next: number, nextPile: number) {
		targetCoverage = next;
		pileIntensity = nextPile;
		if (!active) {
			currentCoverage = next;
			return;
		}
		ensureLoop();
	}

	function applyActive(isActive: boolean) {
		if (isActive === active) return;
		active = isActive;
		if (!active) {
			if (rafId) cancelAnimationFrame(rafId);
			rafId = 0;
			lastFrameMs = 0;
			pileLevel = 0;
			pileHeight = 0;
			return;
		}
		currentCoverage = targetCoverage;
		ensureLoop();
	}

	onDestroy(() => {
		if (rafId) cancelAnimationFrame(rafId);
		rafId = 0;
	});
</script>

{#if $newYearActive}
	<div class="snowfall" aria-hidden="true">
		{#each visibleFlakes as f (f.index)}
			<span
				class="flake"
				style="left:{f.x}%; width:{f.size}px; height:{f.size}px; opacity:{f.shownOpacity}; animation-duration:{f.duration}s; animation-delay:{f.delay}s; --drift:{f.drift}px; filter:blur({f.blur}px); --sway:{f.sway}px; --sway-neg:{f.sway * -1}px; --flutter-duration:{f.flutterDuration}s; --flutter-delay:{f.flutterDelay}s; --spin:{f.spin}deg; --spin-neg:{f.spin * -1}deg; --aspect-x:{f.aspectX}; --aspect-y:{f.aspectY}"
			>
				<span class="flake-core"></span>
			</span>
		{/each}
		<div class="snow-pile" style="height:{pileHeight.toFixed(2)}px">
			<svg viewBox="0 0 1200 120" preserveAspectRatio="none" focusable="false">
				<defs>
					<linearGradient id="snow-pile-back-fill" x1="0" y1="0" x2="0" y2="1">
						<stop offset="0" stop-color="#f1f9ff" stop-opacity="0.78" />
						<stop offset="1" stop-color="#cfe4f8" stop-opacity="0.66" />
					</linearGradient>
					<linearGradient id="snow-pile-mid-fill" x1="0" y1="0" x2="0" y2="1">
						<stop offset="0" stop-color="#f7fbff" stop-opacity="0.92" />
						<stop offset="0.55" stop-color="#e4f2ff" stop-opacity="0.86" />
						<stop offset="1" stop-color="#c9e0f5" stop-opacity="0.82" />
					</linearGradient>
					<linearGradient id="snow-pile-front-fill" x1="0" y1="0" x2="0" y2="1">
						<stop offset="0" stop-color="#ffffff" />
						<stop offset="0.5" stop-color="#f6fbff" />
						<stop offset="1" stop-color="#d4e6f7" />
					</linearGradient>
				</defs>
				<path class="drift drift-back" d={backPath} fill="url(#snow-pile-back-fill)" />
				<path class="drift drift-mid" d={midPath} fill="url(#snow-pile-mid-fill)" />
				<path class="drift drift-front" d={frontPath} fill="url(#snow-pile-front-fill)" />
				<path class="drift-rim" d={rimPath} />
			</svg>
			{#if pileLevel > 0.08}
				{#each glints as g (g.index)}
					<span
						class="snow-glint"
						style="left:{g.x}%; bottom:{g.y}%; width:{g.size}px; height:{g.size}px; --glint-duration:{g.duration}s; --glint-delay:{g.delay}s; --glint-opacity:{g.opacity}"
					></span>
				{/each}
			{/if}
		</div>
	</div>
{/if}

<style>
	.snowfall {
		position: fixed;
		inset: 0;
		z-index: 40;
		overflow: hidden;
		pointer-events: none;
		contain: strict;
	}

	.flake {
		position: absolute;
		top: -8vh;
		display: block;
		animation-name: snow-fall;
		animation-timing-function: linear;
		animation-iteration-count: infinite;
		will-change: transform;
		pointer-events: none;
	}

	.flake-core {
		display: block;
		width: 100%;
		height: 100%;
		border-radius: 48% 52% 55% 45% / 50% 46% 54% 50%;
		background: radial-gradient(
			circle at 36% 32%,
			#ffffff 0%,
			rgba(255, 255, 255, 0.95) 34%,
			rgba(228, 242, 255, 0.58) 64%,
			rgba(214, 236, 255, 0) 100%
		);
		box-shadow: 0 0 5px rgba(214, 235, 255, 0.42);
		animation-name: snow-flutter;
		animation-duration: var(--flutter-duration, 4s);
		animation-delay: var(--flutter-delay, 0s);
		animation-timing-function: ease-in-out;
		animation-iteration-count: infinite;
		will-change: transform;
		transform: scale(var(--aspect-x, 1), var(--aspect-y, 1));
	}

	.snow-pile {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		max-height: 9vh;
		pointer-events: none;
		filter: drop-shadow(0 -4px 10px rgba(170, 206, 240, 0.3));
	}

	.snow-pile svg {
		display: block;
		width: 100%;
		height: 100%;
	}

	.drift-back {
		filter: blur(1.8px);
	}

	.drift-mid {
		filter: blur(0.4px);
	}

	.drift-rim {
		fill: none;
		stroke: rgba(255, 255, 255, 0.72);
		stroke-width: 1.4;
		vector-effect: non-scaling-stroke;
		filter: blur(0.35px);
	}

	.snow-glint {
		position: absolute;
		border-radius: 50%;
		background: #ffffff;
		box-shadow: 0 0 5px rgba(255, 255, 255, 0.9);
		opacity: 0;
		pointer-events: none;
		animation-name: snow-glint;
		animation-duration: var(--glint-duration, 4s);
		animation-delay: var(--glint-delay, 0s);
		animation-timing-function: ease-in-out;
		animation-iteration-count: infinite;
	}

	@keyframes snow-fall {
		0% {
			transform: translate3d(0, -12vh, 0);
		}
		100% {
			transform: translate3d(var(--drift, 0px), 112vh, 0);
		}
	}

	@keyframes snow-flutter {
		0%,
		100% {
			transform: translate3d(var(--sway-neg, 0px), 0, 0)
				rotate(var(--spin-neg, 0deg)) scale(var(--aspect-x, 1), var(--aspect-y, 1));
		}
		50% {
			transform: translate3d(var(--sway, 0px), 0, 0) rotate(var(--spin, 0deg))
				scale(var(--aspect-x, 1), var(--aspect-y, 1));
		}
	}

	@keyframes snow-glint {
		0%,
		100% {
			opacity: 0;
			transform: scale(0.6);
		}
		50% {
			opacity: var(--glint-opacity, 0.4);
			transform: scale(1);
		}
	}
</style>
