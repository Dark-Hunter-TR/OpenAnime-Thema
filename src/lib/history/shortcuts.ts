/**
 * Tema editörü klavye kısayollarının SAF eşleme katmanı.
 *
 * Buradaki fonksiyonlar DOM'a, Svelte'e, CodeMirror'a ya da Tauri'ye bakmaz;
 * yalnızca olay benzeri (event-like) düz bir nesneyi inceler. Amaç, kısayol
 * kararını test edilebilir ve platformdan bağımsız tutmaktır:
 *
 *   - Ctrl/Cmd+Z        → geri al
 *   - Ctrl/Cmd+Shift+Z  → yinele
 *   - Ctrl/Cmd+Y        → yinele (Windows alışkanlığı)
 *   - Ctrl/Cmd+S        → kaydet
 *   - Ctrl/Cmd+Shift+S  → farklı kaydet
 *
 * `Alt` (ve `Ctrl+Alt`) karışan kombinasyonlar ile IME kompozisyonu sırasındaki
 * tuşlar bilinçli olarak eşleşmez; bunlar tarayıcı/işletim sistemi kısayolları
 * ya da metin girişi olabilir.
 *
 * Editörün neresinde (normal panel, `<input>`, `<textarea>`, CodeMirror) bu
 * kısayolun işletileceğine ÇAĞIRAN karar verir. Örneğin CodeMirror kendi geri
 * al yığınını yönettiği için orada Ctrl+Z tarayıcıya/CodeMirror'a bırakılmalıdır;
 * bu kararı kolaylaştırmak için `isEditableShortcutTarget` yardımcısı ayrıca
 * sunulur.
 */

/** Editörün tanıdığı eylemler. */
export type EditorShortcut = "undo" | "redo" | "save" | "saveAs";

/**
 * `KeyboardEvent` ile yapısal olarak uyumlu asgari olay şekli.
 * Testlerde düz nesne üretmek yeterli olsun diye tüm modifier alanları isteğe bağlı.
 */
export interface ShortcutEventLike {
	key: string;
	ctrlKey?: boolean;
	metaKey?: boolean;
	shiftKey?: boolean;
	altKey?: boolean;
	/** IME kompozisyonu sürüyorsa `true` (tarayıcıda `event.isComposing`). */
	isComposing?: boolean;
	/** Tuş basılı tutulurken üretilen tekrar olayıysa `true`. */
	repeat?: boolean;
}

/**
 * Olay benzeri nesneyi editör eylemine çevirir; eşleşme yoksa `null`.
 *
 * Saf fonksiyondur: girdiyi değiştirmez, DOM'a erişmez. `event.key` büyük/küçük
 * harf duyarlı değildir (Shift veya Caps Lock "Z" üretse bile eşleşir); asıl
 * Shift bilgisi `shiftKey` alanından okunur.
 */
export function matchEditorShortcut(event: ShortcutEventLike): EditorShortcut | null {
	if (!event || typeof event.key !== "string") return null;
	// IME kompozisyonu sırasında kısayol çalıştırmak yazılan metni bozar.
	if (event.isComposing === true) return null;

	// Windows/Linux'ta Ctrl, macOS'ta Cmd (Meta) birincil modifier'dır.
	const primary = event.ctrlKey === true || event.metaKey === true;
	if (!primary) return null;
	// Alt / AltGr karışan kombinasyonlar (ör. Ctrl+Alt+Z) uygulama kısayolu değildir.
	if (event.altKey === true) return null;

	const shift = event.shiftKey === true;
	const key = event.key.toLowerCase();

	switch (key) {
		case "z":
			return shift ? "redo" : "undo";
		case "y":
			// Yalnızca sade Ctrl/Cmd+Y yinele; Shift eklenmiş hâli standart değil.
			return shift ? null : "redo";
		case "s":
			return shift ? "saveAs" : "save";
		default:
			return null;
	}
}

/**
 * Çağıranın hedefe bakarak karar verebilmesi için asgari DOM öğesi şekli.
 * Gerçek `EventTarget` / `HTMLElement` bu arayüzle yapısal olarak uyumludur.
 */
export interface ShortcutTargetLike {
	tagName?: string;
	type?: string;
	isContentEditable?: boolean;
	closest?: (selector: string) => unknown;
	getAttribute?: (name: string) => string | null;
}

/**
 * Metin girişi olmayan `<input>` türleri: kaydırıcı, onay kutusu, düğme vb.
 * Bunlar odaktayken Ctrl+Z tema geçmişini geri almalıdır; yerel bir metin geri
 * alma davranışları yoktur.
 */
const NON_TEXT_INPUT_TYPES = new Set([
	"button",
	"checkbox",
	"color",
	"file",
	"hidden",
	"image",
	"radio",
	"range",
	"reset",
	"submit"
]);

/**
 * Metin düzenlemesi yapan alanları (input/textarea/CodeMirror/contenteditable)
 * sezen saf yardımcı. `matchEditorShortcut`'ı etkilemez; çağıran isterse
 * undo/redo'yu bu hedeflerde yerel davranışa bırakır.
 *
 * Not: `range` gibi metin olmayan input'lar `false` döner — kaydırıcı
 * sürükledikten sonra odak orada kaldığında Ctrl+Z yine de temayı geri almalıdır.
 */
export function isEditableShortcutTarget(target: unknown): boolean {
	if (!target || typeof target !== "object") return false;
	const node = target as ShortcutTargetLike;

	if (node.isContentEditable === true) return true;

	const tag = typeof node.tagName === "string" ? node.tagName.toUpperCase() : "";
	if (tag === "TEXTAREA") return true;
	if (tag === "INPUT") {
		// `type` özelliği yoksa getAttribute("type") dene; o da yoksa HTML varsayılanı "text".
		let rawType = typeof node.type === "string" ? node.type : "";
		if (!rawType && typeof node.getAttribute === "function") {
			try {
				rawType = node.getAttribute("type") ?? "";
			} catch {
				rawType = "";
			}
		}
		return !NON_TEXT_INPUT_TYPES.has(rawType.toLowerCase());
	}

	// CodeMirror 6: düzenlenebilir .cm-content genellikle contenteditable'dır,
	// ama sarmalayıcıya odaklanan durumlar için .cm-editor da kontrol edilir.
	if (typeof node.closest === "function") {
		const selector = [
			".cm-editor",
			"textarea",
			"input:not([type=button]):not([type=checkbox]):not([type=color]):not([type=file]):not([type=hidden]):not([type=image]):not([type=radio]):not([type=range]):not([type=reset]):not([type=submit])",
			'[contenteditable=""]',
			'[contenteditable="true"]',
			'[contenteditable="plaintext-only"]'
		].join(", ");
		try {
			if (node.closest(selector)) return true;
		} catch {
			// Sentetik/soyulmuş hedeflerde closest hata fırlatabilir; güvenli tarafta kal.
			return false;
		}
	}

	return false;
}
