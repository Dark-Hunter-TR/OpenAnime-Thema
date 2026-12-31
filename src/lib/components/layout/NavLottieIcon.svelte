<script lang="ts">
	/**
	 * openani.me sidebar Lottie ikonu (`ed` / `td` bileşeninin birebir karşılığı).
	 *
	 * Davranış sitesindekiyle aynı:
	 *   - `mousedown` (sol tuş): basılı tutma kilidi açılır, animasyon oynar;
	 *     `enterFrame` 8. kareye gelince kilit açıksa duraklar (basılı tutma
	 *     durumu: yalnızca dış çizgi görünür).
	 *   - `mouseup` (sol tuş): kilit kapanır, animasyon 19. kareye kadar oynar.
	 *   - `mouseout`: seçili değilse anında 1. kareye döner.
	 *   - Seçili değilken 19. kareye ulaşılırsa anında 1. kareye döner; seçiliyken
	 *     19. karede kalır. 1. karedeyken seçilirse `mousedown`+`mouseup`
	 *     simüle edilerek 1 → 19 oynatılır.
	 *
	 * Renkler: JSON kopyasındaki kırmızı (`#ff0000`) `--fds-accent-default`
	 * rengine, mavi (`#0000ff`) ise temaya göre beyaza/siyaha çevrilir. Renk
	 * verisi kopyaya gömüldüğü için tema sınıfı, yılbaşı özniteliği veya sistem
	 * renk şeması değişince animasyon korunarak yeniden kurulur.
	 */
	import { onMount } from "svelte";
	import type { AnimationItem, LottiePlayer } from "lottie-web";

	import {
		buildNavLottieData,
		NAV_LOTTIE_END_FRAME,
		NAV_LOTTIE_HOLD_FRAME,
		NAV_LOTTIE_RESET_FRAME,
		readNavLottieAccentRgb,
		resolveNavLottieThemeColor,
		type NavLottieThemeColor
	} from "$lib/components/layout/navLottie";

	export let selected = false;
	export let json: unknown;

	let container: HTMLDivElement;
	let animation: AnimationItem | null = null;
	/** Site `a`: `true` iken 8. karede basılı tutma kilidi devrede. */
	let holdLock = true;
	/** Site `f`: Lottie'nin son `enterFrame` karesi. */
	let frame = 0;

	let lottie: LottiePlayer | null = null;
	let destroyed = false;
	let colorSignature = "";

	function currentThemeColor(): NavLottieThemeColor {
		const html = typeof document === "undefined" ? null : document.documentElement;
		const prefersDark =
			typeof window !== "undefined" &&
			typeof window.matchMedia === "function" &&
			window.matchMedia("(prefers-color-scheme: dark)").matches;
		return resolveNavLottieThemeColor(html, prefersDark);
	}

	function currentColorSignature(): string {
		const accent = readNavLottieAccentRgb();
		return `${accent ? accent.join(",") : "fallback"}|${currentThemeColor()}`;
	}

	function handleEnterFrame(event: { currentTime: number }) {
		frame = event.currentTime;
		if (event.currentTime >= NAV_LOTTIE_HOLD_FRAME && holdLock) {
			animation?.pause();
		}
	}

	function handleMouseDown(event: MouseEvent) {
		if (event.button !== 0) return;
		holdLock = true;
		animation?.play();
	}

	function handleMouseUp(event: MouseEvent) {
		if (event.button !== 0) return;
		holdLock = false;
		animation?.play();
	}

	function handleMouseOut() {
		if (selected) return;
		animation?.goToAndStop(NAV_LOTTIE_RESET_FRAME, true);
		frame = NAV_LOTTIE_RESET_FRAME;
	}

	/** Site `Jm` sarmalayıcısındaki boş `blur` dinleyicisinin karşılığı. */
	function handleBlur() {}

	function mountAnimation(
		player: LottiePlayer,
		targetFrame: number,
		resumePlaying: boolean
	) {
		const accent = readNavLottieAccentRgb();
		const theme = currentThemeColor();
		colorSignature = `${accent ? accent.join(",") : "fallback"}|${theme}`;

		const anim = player.loadAnimation({
			container,
			renderer: "svg",
			loop: false,
			autoplay: false,
			animationData: buildNavLottieData(json, accent, theme),
			rendererSettings: {
				preserveAspectRatio: "xMidYMid meet",
				progressiveLoad: true,
				hideOnTransparent: true
			}
		});
		animation = anim;
		// Site sırası: seçiliyse 19. kareye atla, sonra enterFrame dinleyicisini ekle.
		anim.goToAndStop(targetFrame, true);
		frame = targetFrame;
		anim.addEventListener("enterFrame", handleEnterFrame);
		if (resumePlaying && targetFrame < NAV_LOTTIE_END_FRAME) anim.play();
	}

	function reloadAnimation() {
		if (!lottie || destroyed || !container) return;
		const previous = animation;
		const wasPlaying = previous ? !previous.isPaused : false;
		const previousFrame = Number.isFinite(frame) ? frame : 0;
		const previousHoldLock = holdLock;
		if (previous) {
			previous.removeEventListener("enterFrame", handleEnterFrame);
			previous.destroy();
		}
		animation = null;

		let targetFrame = selected ? NAV_LOTTIE_END_FRAME : previousFrame;
		if (!selected && targetFrame === NAV_LOTTIE_END_FRAME) {
			targetFrame = NAV_LOTTIE_RESET_FRAME;
		}
		targetFrame = Math.min(NAV_LOTTIE_END_FRAME, Math.max(0, targetFrame));
		holdLock = previousHoldLock;
		mountAnimation(lottie, targetFrame, wasPlaying);
	}

	function refreshColors() {
		if (!lottie || destroyed) return;
		if (currentColorSignature() === colorSignature) return;
		reloadAnimation();
	}

	onMount(() => {
		let cancelled = false;
		let observer: MutationObserver | null = null;
		let media: MediaQueryList | null = null;
		const onSchemeChange = () => refreshColors();

		(async () => {
			const module = await import("lottie-web/build/player/lottie_light.js");
			if (cancelled) return;
			lottie = module.default;
			mountAnimation(lottie, selected ? NAV_LOTTIE_END_FRAME : 0, false);

			observer = new MutationObserver(() => refreshColors());
			observer.observe(document.documentElement, {
				attributes: true,
				attributeFilter: ["class", "style", "data-new-year"]
			});
			if (typeof window.matchMedia === "function") {
				media = window.matchMedia("(prefers-color-scheme: dark)");
				media.addEventListener?.("change", onSchemeChange);
			}
		})();

		return () => {
			cancelled = true;
			observer?.disconnect();
			media?.removeEventListener?.("change", onSchemeChange);
			if (animation) {
				animation.removeEventListener("enterFrame", handleEnterFrame);
				animation.destroy();
				animation = null;
			}
			lottie = null;
			destroyed = true;
		};
	});

	/**
	 * Site `$$.update` mantığı:
	 *   - seçili değilken 19. karedeyse anında 1. kareye dön,
	 *   - seçiliyken başlangıç karesindeyse basma+bırakma simülasyonuyla
	 *     1 → 19 oynat.
	 *
	 * Site yalnızca `f === 1` durumunu kontrol ediyor; klavyeyle (Enter/Space)
	 * veya `.click()` ile seçilen ikon 0. karede kaldığı ve sıfırlama sonrası
	 * `f` 19'da bayat kaldığı için koşulu "animasyon duraklamış ve 8. kareden
	 * önce" olarak genişletiyoruz. Fareyle basılı tutup bırakma yolunda
	 * animasyon zaten oynadığından (`isPaused === false`) bu dal çalışmaz;
	 * mouse davranışı siteyle birebir aynı kalır.
	 */
	$: if (animation) {
		if (!selected && frame === NAV_LOTTIE_END_FRAME) {
			animation.goToAndStop(NAV_LOTTIE_RESET_FRAME, true);
			frame = NAV_LOTTIE_RESET_FRAME;
		}
		if (selected && frame < NAV_LOTTIE_HOLD_FRAME && animation.isPaused) {
			holdLock = true;
			animation.play();
			holdLock = false;
			animation.play();
		}
	}
</script>

<div
	bind:this={container}
	class="nav-lottie"
	aria-hidden="true"
	on:mousedown={handleMouseDown}
	on:mouseup={handleMouseUp}
	on:mouseout={handleMouseOut}
	on:blur={handleBlur}
></div>

<style>
	.nav-lottie {
		position: relative;
		width: 64px;
		height: 64px;
		flex: none;
		z-index: 0;
	}
</style>
