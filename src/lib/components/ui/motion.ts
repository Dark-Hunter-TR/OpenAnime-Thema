/**
 * openani.me'nin `--fds-control-*` hareket süreleri için ortak yardımcılar.
 *
 * `theme.css`, `prefers-reduced-motion: reduce` altında süre token'larını
 * `0ms`'e çekiyor. Windows'ta "Animasyon efektleri" kapalıyken (WebView2 bu
 * medya sorgusunu `reduce` olarak bildiriyor) bu, sitenin normalde oynayan
 * animasyonlarının uygulamada bir anda zıplamasına yol açıyor. Buradaki
 * çözümleyici token gerçekten sıfır/eksikse sitenin normal (hareket azaltma
 * kapalıyken) süresine düşüyor; böylece animasyonlar her koşulda açık
 * kalıyor.
 */

/** openani.me'nin normal (hareket azaltma kapalıyken) token süreleri. */
export const NORMAL_DURATION_MS = 250;
export const FAST_DURATION_MS = 167;
export const FASTER_DURATION_MS = 83;

/**
 * CSS süre metnini milisaniyeye çevirir.
 *
 * `0ms` / geçersiz / boş değerlerde `fallbackMs` döner; böylece
 * `prefers-reduced-motion` altında sıfırlanan token'lar animasyonu
 * kapatmaz.
 */
export function parseCssDurationMs(raw: string | null | undefined, fallbackMs: number): number {
	const text = (raw ?? "").trim().toLowerCase();
	const value = parseFloat(text);
	if (!Number.isFinite(value) || value <= 0) return fallbackMs;
	if (text.endsWith("ms")) return value;
	if (text.endsWith("s")) return value * 1000;
	return value;
}

/** `document.documentElement` üzerindeki bir süre token'ını okur. */
export function readCssTokenDurationMs(property: string, fallbackMs: number): number {
	if (typeof window === "undefined" || typeof document === "undefined") return fallbackMs;
	const raw = window.getComputedStyle(document.documentElement).getPropertyValue(property);
	return parseCssDurationMs(raw, fallbackMs);
}
