/**
 * `shortcuts.ts` — tema editörü klavye kısayollarının saf eşleme katmanı.
 *
 * Burada DOM veya Tauri yoktur: `matchEditorShortcut` yalnızca olay benzeri
 * nesneye bakar; input/textarea/CodeMirror içinde olup olmadığına karar vermek
 * çağıranın işidir. `isEditableShortcutTarget` bu kararı vermek isteyen çağıran
 * için yardımcı bir sezgidir.
 */
import { describe, expect, test } from "bun:test";

import {
	isEditableShortcutTarget,
	matchEditorShortcut,
	type EditorShortcut,
	type ShortcutEventLike
} from "$lib/history/shortcuts";

function ev(key: string, mods: Partial<Omit<ShortcutEventLike, "key">> = {}): ShortcutEventLike {
	return {
		key,
		ctrlKey: false,
		metaKey: false,
		shiftKey: false,
		altKey: false,
		...mods
	};
}

describe("matchEditorShortcut — temel eşleme", () => {
	test("Ctrl/Cmd+Z geri al, Ctrl/Cmd+Shift+Z yinele", () => {
		expect(matchEditorShortcut(ev("z", { ctrlKey: true }))).toBe("undo");
		expect(matchEditorShortcut(ev("z", { metaKey: true }))).toBe("undo");
		expect(matchEditorShortcut(ev("Z", { ctrlKey: true }))).toBe("undo");
		expect(matchEditorShortcut(ev("z", { ctrlKey: true, shiftKey: true }))).toBe("redo");
		expect(matchEditorShortcut(ev("Z", { metaKey: true, shiftKey: true }))).toBe("redo");
	});

	test("Ctrl/Cmd+Y yinele", () => {
		expect(matchEditorShortcut(ev("y", { ctrlKey: true }))).toBe("redo");
		expect(matchEditorShortcut(ev("Y", { ctrlKey: true }))).toBe("redo");
		expect(matchEditorShortcut(ev("y", { metaKey: true }))).toBe("redo");
		// Shift'li Ctrl+Y standart bir yinele kısayolu değildir.
		expect(matchEditorShortcut(ev("y", { ctrlKey: true, shiftKey: true }))).toBeNull();
	});

	test("Ctrl/Cmd+S kaydet, Ctrl/Cmd+Shift+S farklı kaydet", () => {
		expect(matchEditorShortcut(ev("s", { ctrlKey: true }))).toBe("save");
		expect(matchEditorShortcut(ev("s", { metaKey: true }))).toBe("save");
		expect(matchEditorShortcut(ev("S", { ctrlKey: true }))).toBe("save");
		expect(matchEditorShortcut(ev("s", { ctrlKey: true, shiftKey: true }))).toBe("saveAs");
		expect(matchEditorShortcut(ev("S", { metaKey: true, shiftKey: true }))).toBe("saveAs");
	});

	test("dönüş değerleri sözleşmedeki dört eylemden biri veya null olur", () => {
		const allowed: (EditorShortcut | null)[] = ["undo", "redo", "save", "saveAs", null];
		for (const key of ["z", "y", "s", "a", "p", "F5", "Enter", ""]) {
			for (const ctrlKey of [false, true]) {
				for (const shiftKey of [false, true]) {
					const result = matchEditorShortcut(ev(key, { ctrlKey, shiftKey }));
					expect(allowed).toContain(result);
				}
			}
		}
	});
});

describe("matchEditorShortcut — modifier ve kenar durumları", () => {
	test("birincil modifier yoksa eşleşmez", () => {
		expect(matchEditorShortcut(ev("z"))).toBeNull();
		expect(matchEditorShortcut(ev("z", { shiftKey: true }))).toBeNull();
		expect(matchEditorShortcut(ev("s"))).toBeNull();
		expect(matchEditorShortcut(ev("y"))).toBeNull();
		expect(matchEditorShortcut(ev("z", { altKey: true }))).toBeNull();
		expect(matchEditorShortcut(ev("s", { altKey: true, shiftKey: true }))).toBeNull();
	});

	test("Alt (ve Ctrl+Alt) karışan kombinasyonlar yok sayılır", () => {
		expect(matchEditorShortcut(ev("z", { ctrlKey: true, altKey: true }))).toBeNull();
		expect(matchEditorShortcut(ev("z", { ctrlKey: true, altKey: true, shiftKey: true }))).toBeNull();
		expect(matchEditorShortcut(ev("y", { ctrlKey: true, altKey: true }))).toBeNull();
		expect(matchEditorShortcut(ev("s", { ctrlKey: true, altKey: true }))).toBeNull();
		expect(matchEditorShortcut(ev("s", { metaKey: true, altKey: true, shiftKey: true }))).toBeNull();
	});

	test("bilinmeyen tuşlar ve boş tuş null döner", () => {
		expect(matchEditorShortcut(ev("x", { ctrlKey: true }))).toBeNull();
		expect(matchEditorShortcut(ev("p", { ctrlKey: true, shiftKey: true }))).toBeNull();
		expect(matchEditorShortcut(ev("", { ctrlKey: true }))).toBeNull();
		expect(matchEditorShortcut(ev("zz", { ctrlKey: true }))).toBeNull();
		expect(
			matchEditorShortcut({ ctrlKey: true } as unknown as ShortcutEventLike)
		).toBeNull();
	});

	test("IME kompozisyonu sırasında kısayollar tetiklenmez", () => {
		expect(matchEditorShortcut(ev("z", { ctrlKey: true, isComposing: true }))).toBeNull();
		expect(matchEditorShortcut(ev("s", { ctrlKey: true, isComposing: true }))).toBeNull();
		expect(matchEditorShortcut(ev("s", { ctrlKey: true, isComposing: false }))).toBe("save");
	});

	test("basılı tutma (repeat) geri al/yinele için engellenmez", () => {
		expect(matchEditorShortcut(ev("z", { ctrlKey: true, repeat: true }))).toBe("undo");
		expect(matchEditorShortcut(ev("z", { ctrlKey: true, shiftKey: true, repeat: true }))).toBe(
			"redo"
		);
	});

	test("eksik modifier alanları false kabul edilir; iki birincil modifier birlikte de çalışır", () => {
		expect(matchEditorShortcut({ key: "z", ctrlKey: true })).toBe("undo");
		expect(matchEditorShortcut({ key: "S", metaKey: true, shiftKey: true })).toBe("saveAs");
		expect(matchEditorShortcut(ev("z", { ctrlKey: true, metaKey: true }))).toBe("undo");
	});

	test("saf fonksiyondur: girdi nesnesini değiştirmez", () => {
		const event = ev("z", { ctrlKey: true, shiftKey: true });
		const snapshot = { ...event };
		expect(matchEditorShortcut(event)).toBe("redo");
		expect(event).toEqual(snapshot);
	});

	test("input/textarea içinde de saf eşleme aynı sonucu verir (karar çağıranın)", () => {
		// Fonksiyon hedefe bakmaz; çağıran `isEditableShortcutTarget` ile karar verir.
		const event = { ...ev("z", { ctrlKey: true }), target: { tagName: "TEXTAREA" } };
		expect(matchEditorShortcut(event)).toBe("undo");
		expect(isEditableShortcutTarget(event.target)).toBe(true);
	});
});

describe("isEditableShortcutTarget — metin girişi / CodeMirror sezgisi", () => {
	test("metin input'ları ve textarea düzenlenebilir hedef sayılır", () => {
		expect(isEditableShortcutTarget({ tagName: "INPUT" })).toBe(true);
		expect(isEditableShortcutTarget({ tagName: "input", type: "text" })).toBe(true);
		expect(isEditableShortcutTarget({ tagName: "INPUT", type: "search" })).toBe(true);
		expect(isEditableShortcutTarget({ tagName: "INPUT", type: "number" })).toBe(true);
		expect(isEditableShortcutTarget({ tagName: "TEXTAREA" })).toBe(true);
		expect(isEditableShortcutTarget({ tagName: "textarea" })).toBe(true);
	});

	test("kaydırıcı, onay kutusu ve düğme input'ları düzenlenebilir sayılmaz", () => {
		for (const type of [
			"range",
			"checkbox",
			"radio",
			"button",
			"submit",
			"reset",
			"color",
			"file",
			"image",
			"hidden"
		]) {
			expect(isEditableShortcutTarget({ tagName: "INPUT", type })).toBe(false);
		}
	});

	test("input türü özellik yerine getAttribute'tan okunabilir; hata durumunda metin varsayılır", () => {
		expect(
			isEditableShortcutTarget({
				tagName: "INPUT",
				getAttribute: (name: string) => (name === "type" ? "range" : null)
			})
		).toBe(false);
		expect(
			isEditableShortcutTarget({
				tagName: "INPUT",
				getAttribute: (name: string) => (name === "type" ? "EMAIL" : null)
			})
		).toBe(true);
		expect(
			isEditableShortcutTarget({
				tagName: "INPUT",
				getAttribute: () => null
			})
		).toBe(true);
		expect(
			isEditableShortcutTarget({
				tagName: "INPUT",
				getAttribute: () => {
					throw new Error("öznitelik yok");
				}
			})
		).toBe(true);
	});

	test("contenteditable ve CodeMirror (.cm-editor) hedefleri düzenlenebilir sayılır", () => {
		expect(isEditableShortcutTarget({ isContentEditable: true })).toBe(true);
		expect(
			isEditableShortcutTarget({
				tagName: "DIV",
				closest: (selector: string) => (selector.includes(".cm-editor") ? {} : null)
			})
		).toBe(true);
		expect(
			isEditableShortcutTarget({
				tagName: "DIV",
				closest: (selector: string) => (selector.includes("contenteditable") ? {} : null)
			})
		).toBe(true);
	});

	test("sıradan öğeler, boş hedefler ve hata fırlatan closest güvenli biçimde false döner", () => {
		expect(isEditableShortcutTarget(null)).toBe(false);
		expect(isEditableShortcutTarget(undefined)).toBe(false);
		expect(isEditableShortcutTarget("metin")).toBe(false);
		expect(isEditableShortcutTarget(42)).toBe(false);
		expect(isEditableShortcutTarget({ tagName: "DIV" })).toBe(false);
		expect(isEditableShortcutTarget({ tagName: "BUTTON" })).toBe(false);
		expect(
			isEditableShortcutTarget({
				tagName: "DIV",
				closest: () => {
					throw new Error("DOM yok");
				}
			})
		).toBe(false);
	});
});
