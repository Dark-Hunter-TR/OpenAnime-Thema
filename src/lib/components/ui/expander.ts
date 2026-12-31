/**
 * openani.me'nin Ayarlar sayfasındaki katlanır satır (fluent-svelte-extra
 * `Expander`) açılış/kapanış animasyonunun birebir aynısı.
 *
 * Sitede bu animasyon fluent-svelte-extra'nın kendi `Expander` bileşeninden
 * geliyor:
 *
 *   - Gövde: `slide` (yükseklik + padding + margin + border) üzerine doğrusal
 *     opaklık; süre `--fds-control-normal-duration` × 2 = 500ms, easing
 *     `expoOut`.
 *   - Ok: 180° dönüş; süre `--fds-control-fast-duration` = 167ms, easing
 *     `--fds-control-fast-out-slow-in-easing` (`cubic-bezier(0,0,0,1)`).
 *
 * Neden kendi bileşenimiz var?
 *
 * fluent-svelte-extra süreyi `getCSSDuration()` ile `document.documentElement`
 * üzerindeki `--fds-control-*` değişkeninden okuyor. `theme.css` ise
 * `prefers-reduced-motion: reduce` altında bu süreleri `0ms`'e çekiyor —
 * Windows'ta "Animasyon efektleri" kapalıyken (SPI_GETCLIENTAREAANIMATION =
 * false) tarayıcı/WebView2 bu medya sorgusunu `reduce` olarak bildiriyor ve
 * Ayarlar'daki satırlar animasyonsuz, bir anda açılıyor.
 *
 * Burada token'ın gerçek (normal) değeri okunuyor; `0ms` ya da eksikse
 * sitenin varsayılan sürelerine (250ms / 167ms) düşülüyor. Böylece açılış
 * her koşulda openani.me'deki normal animasyonla aynı oluyor.
 */
import { expoOut } from "svelte/easing";
import { slide } from "svelte/transition";

import {
	FAST_DURATION_MS,
	NORMAL_DURATION_MS,
	readCssTokenDurationMs
} from "$lib/components/ui/motion";

export { parseCssDurationMs } from "$lib/components/ui/motion";

/** Gövde açılış/kapanış süresi: sitede `--fds-control-normal-duration` × 2. */
export function expanderSlideDurationMs(): number {
	return readCssTokenDurationMs("--fds-control-normal-duration", NORMAL_DURATION_MS) * 2;
}

/** Ok dönüş süresi: sitede `--fds-control-fast-duration`. */
export function expanderChevronDurationMs(): number {
	return readCssTokenDurationMs("--fds-control-fast-duration", FAST_DURATION_MS);
}

/**
 * fluent-svelte-extra `Expander`'ın `fadeSlide` geçişi: Svelte'in `slide`ı +
 * üzerine doğrusal opaklık. Sitedeki bileşenle aynı CSS'i üretir.
 */
export function fadeSlide(
	node: Element,
	options: { duration: number; easing?: (t: number) => number }
) {
	const easing = options.easing ?? expoOut;
	const slideTransition = slide(node, { duration: options.duration, easing });
	return {
		duration: options.duration,
		easing,
		css: (t: number, u: number) => `
			${slideTransition.css?.(t, u) ?? ""}
			opacity: ${t};
		`
	};
}

/* --------------------------------------------------------------------------
   Kaydırma takibi (scroll anchoring)
   --------------------------------------------------------------------------
   Sitede en alttaki katlanır satır açılırken sayfa kendiliğinden aşağı iner,
   kapanırken de kapanmış hâlin en altına geri döner. Bu, openani.me'nin
   kaydırma kabındaki tarayıcı scroll anchoring'inin sonucu: açılan içeriğin
   altında kalan içerik sabit tutulurken scrollTop aynı miktarda büyür.

   Uygulamada en alttaki satırın altında sabitlenecek başka bir içerik
   olmadığı için tarayıcı bunu kendiliğinden yapmıyor. Kullanıcı da sayfayı
   elle aşağı kaydırmak zorunda kalıyor; üstelik animasyon sırasında tekerlek
   o anki (henüz büyümemiş) azami kaydırmaya takıldığı için kaydırma kısa
   süreliğine kilitlenmiş gibi hissediliyor.

   Çözüm: satır açılır/kapanırken kullanıcı zaten sayfanın en altındaysa
   her karede scrollHeight farkını scrollTop'a ekleyerek alt kenarı sabit
   tutmak. Böylece:
     - açılışta içerik büyüdükçe sayfa aynı hızda aşağı iner (sitedeki
       anchoring ile aynı kare kare hareket),
     - kapanışta aynı şekilde kapanmış hâlin en altına döner,
     - kullanıcı animasyon sırasında yukarı kaydırırsa alt kenara olan
       mesafesi korunur; tekerlek girdisi yutulmaz.
   -------------------------------------------------------------------------- */

interface ScrollFollowState {
	raf: number;
	lastMax: number;
	stopAt: number;
	previousOverflowAnchor: string;
}

const scrollFollowers = new WeakMap<HTMLElement, ScrollFollowState>();

/** Öğeyi kırpmadan kaydıran en yakın kabı (ör. Ayarlar'daki `.page`) bulur. */
export function findScrollContainer(node: Element | null): HTMLElement | null {
	if (typeof window === "undefined") return null;
	let current = node?.parentElement ?? null;
	while (current) {
		const overflowY = window.getComputedStyle(current).overflowY;
		if (
			(overflowY === "auto" || overflowY === "scroll") &&
			current.scrollHeight > current.clientHeight
		) {
			return current;
		}
		current = current.parentElement;
	}
	return null;
}

/** Kap en altta mı? (1px yuvarlama payı) */
export function isScrolledToBottom(container: HTMLElement, tolerance = 1): boolean {
	return container.scrollHeight - container.clientHeight - container.scrollTop <= tolerance;
}

/**
 * Animasyon süresince kabın alt kenarını sabit tutar.
 *
 * `overflow-anchor` geçici olarak kapatılır: tarayıcı da aynı farkı
 * uygularsa (ör. satırın altında başka bölümler varken) kaydırma iki kez
 * artmasın.
 */
export function followScrollBottom(container: HTMLElement, durationMs: number): void {
	const stopAt = performance.now() + durationMs + 150;
	const existing = scrollFollowers.get(container);
	if (existing) {
		existing.stopAt = stopAt;
		return;
	}

	const state: ScrollFollowState = {
		raf: 0,
		lastMax: Math.max(0, container.scrollHeight - container.clientHeight),
		stopAt,
		previousOverflowAnchor: container.style.overflowAnchor
	};
	container.style.overflowAnchor = "none";

	const tick = () => {
		const max = Math.max(0, container.scrollHeight - container.clientHeight);
		const delta = max - state.lastMax;
		if (delta > 0) {
			container.scrollTop = Math.min(max, container.scrollTop + delta);
		} else if (container.scrollTop > max) {
			// Kapanışta tarayıcı zaten kırpar; yine de garantiye alalım.
			container.scrollTop = max;
		}
		state.lastMax = max;

		if (performance.now() < state.stopAt) {
			state.raf = requestAnimationFrame(tick);
		} else {
			container.style.overflowAnchor = state.previousOverflowAnchor;
			scrollFollowers.delete(container);
		}
	};

	scrollFollowers.set(container, state);
	state.raf = requestAnimationFrame(tick);
}
