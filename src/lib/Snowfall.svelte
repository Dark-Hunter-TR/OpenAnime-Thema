<script lang="ts">
	/**
	 * Yılbaşı kar yağışı.
	 *
	 * Tümü CSS transform animasyonu — her karede JS çalışmıyor, düzen
	 * tetiklenmiyor. Parçacıklar sabit bir tohumla üretiliyor ki bileşen her
	 * açılışta aynı sakin kompozisyonu göstersin. `prefers-reduced-motion`
	 * açıkken tamamen gizleniyor.
	 */
	import { newYearActive } from "$lib/newYear";

	export let count = 34;

	let seed = 20270101;
	function rnd(): number {
		seed = (seed * 1664525 + 1013904223) >>> 0;
		return seed / 4294967296;
	}

	const flakes = Array.from({ length: count }, () => ({
		x: +(rnd() * 100).toFixed(2),
		size: +(2 + rnd() * 4.5).toFixed(1),
		duration: +(12 + rnd() * 15).toFixed(1),
		delay: +(-rnd() * 26).toFixed(1),
		drift: +((rnd() * 2 - 1) * 70).toFixed(0),
		opacity: +(0.22 + rnd() * 0.48).toFixed(2),
		blur: rnd() > 0.72 ? 1 : 0
	}));
</script>

{#if $newYearActive}
	<div class="snowfall" aria-hidden="true">
		{#each flakes as f}
			<span
				class="flake"
				style="left:{f.x}%; width:{f.size}px; height:{f.size}px; opacity:{f.opacity}; animation-duration:{f.duration}s; animation-delay:{f.delay}s; --drift:{f.drift}px; filter:blur({f.blur}px)"
			></span>
		{/each}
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
		border-radius: 50%;
		background: radial-gradient(
			circle at 35% 35%,
			#ffffff 0%,
			rgba(255, 255, 255, 0.85) 45%,
			rgba(214, 236, 255, 0) 72%
		);
		box-shadow: 0 0 6px rgba(214, 235, 255, 0.45);
		animation-name: snow-fall;
		animation-timing-function: linear;
		animation-iteration-count: infinite;
		will-change: transform;
	}

	@keyframes snow-fall {
		0% {
			transform: translate3d(0, -10vh, 0) rotate(0deg);
		}
		100% {
			transform: translate3d(var(--drift, 0px), 112vh, 0) rotate(220deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.snowfall {
			display: none;
		}
	}
</style>
