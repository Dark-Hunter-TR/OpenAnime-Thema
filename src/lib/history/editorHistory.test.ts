/**
 * `editorHistory.ts` — tema editörünün DOM/Tauri'den bağımsız geri al / yinele
 * çekirdeği. Burada yalnızca çekirdeğin sözleşmesi doğrulanır:
 *
 *   - A -> B -> C akışında undo/redo ve etiketler
 *   - aynı durumun yığını kirletmemesi (varsayılan derin karşılaştırma + özel `equals`)
 *   - slider sürüklemesi gibi ardışık değişikliklerin `coalesceKey` + zaman
 *     penceresiyle tek geri alınabilir adımda birleşmesi
 *   - `maxEntries` kırpması ve kayıtlı noktanın (`savedIndex`) kayması / düşmesi
 *   - `markSaved()` + `isDirty` (kaydet, değiştir, geri al)
 *   - redo dalının yeni push ile temizlenmesi, boş yığın güvenliği, `jumpTo`
 *   - `reset` / `clear` ve hata yolları (geçersiz `maxEntries`)
 *
 * Zaman penceresi testlerinde gerçek `setTimeout` beklenmez; `now` enjekte edilir.
 */
import { describe, expect, test } from "bun:test";

import {
	DEFAULT_COALESCE_WINDOW_MS,
	DEFAULT_HISTORY_LIMIT,
	HistoryManager,
	deepEqual,
	type HistoryManagerOptions,
	type HistoryPushOptions
} from "$lib/history/editorHistory";

/** Testlerde durum olarak kullanılan düz JSON benzeri belge. */
interface TestState {
	accent: [number, number, number];
	tokens: Record<string, string>;
}

function state(accent: [number, number, number], tokens: Record<string, string> = {}): TestState {
	return { accent, tokens };
}

/** Elle ilerletilen saat: gerçek zamanlayıcı beklemeden pencere sınırlarını sınarız. */
function manualClock(start = 1_000) {
	let current = start;
	return {
		now: () => current,
		set(ms: number) {
			current = ms;
		},
		advance(ms: number) {
			current += ms;
		}
	};
}

const A = state([10, 20, 30], { "--fds-accent": "#111111" });
const B = state([40, 50, 60], { "--fds-accent": "#222222" });
const C = state([70, 80, 90], { "--fds-accent": "#333333" });
const D = state([100, 110, 120], { "--fds-accent": "#444444" });
const E = state([130, 140, 150], { "--fds-accent": "#555555" });
const F = state([160, 170, 180], { "--fds-accent": "#666666" });

describe("deepEqual (varsayılan karşılaştırma)", () => {
	test("ilkel değerler, NaN ve aynı referans doğru karşılaştırılır", () => {
		expect(deepEqual(1, 1)).toBe(true);
		expect(deepEqual(1, 2)).toBe(false);
		expect(deepEqual("a", "a")).toBe(true);
		expect(deepEqual(NaN, NaN)).toBe(true);
		expect(deepEqual(null, null)).toBe(true);
		expect(deepEqual(null, undefined)).toBe(false);
		expect(deepEqual(0, -0)).toBe(false);
		expect(deepEqual(null, {})).toBe(false);
		expect(deepEqual([], {})).toBe(false);
	});

	test("iç içe nesne ve dizilerde anahtar sırasından bağımsız karşılaştırma yapar", () => {
		const left = { a: 1, b: { c: [1, 2, { d: "x" }], e: null }, f: true };
		const right = { f: true, b: { e: null, c: [1, 2, { d: "x" }] }, a: 1 };
		expect(deepEqual(left, right)).toBe(true);
		expect(deepEqual(left, { ...right, a: 2 })).toBe(false);
		expect(deepEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false);
		expect(deepEqual([1, 2], [2, 1])).toBe(false);
		expect(deepEqual([1, 2], [1, 2, 3])).toBe(false);
	});

	test("Date ve döngüsel referanslar sonsuz döngüye girmeden karşılaştırılır", () => {
		expect(deepEqual(new Date(5), new Date(5))).toBe(true);
		expect(deepEqual(new Date(5), new Date(6))).toBe(false);
		expect(deepEqual(new Date(5), {})).toBe(false);
		expect(deepEqual(/abc/gi, /abc/gi)).toBe(true);
		expect(deepEqual(/abc/g, /abc/i)).toBe(false);
		expect(deepEqual(/abc/, /abd/)).toBe(false);
		expect(deepEqual(/abc/, {})).toBe(false);

		const left: Record<string, unknown> = { name: "döngü" };
		left.self = left;
		const right: Record<string, unknown> = { name: "döngü" };
		right.self = right;
		expect(deepEqual(left, right)).toBe(true);

		const different: Record<string, unknown> = { name: "başka" };
		different.self = different;
		expect(deepEqual(left, different)).toBe(false);
	});
});

describe("HistoryManager — temel akış ve inceleme yardımcıları", () => {
	test("başlangıç durumu tek kayıttır, temizdir ve geri alınacak bir şey yoktur", () => {
		const history = new HistoryManager(A);

		expect(history.present).toBe(A);
		expect(history.current).toBe(A);
		expect(history.size).toBe(1);
		expect(history.position).toBe(0);
		expect(history.canUndo).toBe(false);
		expect(history.canRedo).toBe(false);
		expect(history.undoLabel).toBeNull();
		expect(history.redoLabel).toBeNull();
		expect(history.isDirty).toBe(false);
		expect(history.savedIndex).toBe(0);
		expect(history.labels).toEqual([null]);
		expect(history.inspect()).toEqual({
			size: 1,
			position: 0,
			savedIndex: 0,
			canUndo: false,
			canRedo: false,
			undoLabel: null,
			redoLabel: null,
			isDirty: false
		});
	});

	test("push → undo → redo zinciri durumları ve etiketleri doğru döndürür", () => {
		const history = new HistoryManager(A, { initialLabel: "Başlangıç" });

		expect(history.push(B, { label: "Vurgu rengi" })).toBe(true);
		expect(history.push(C, { label: "Köşe yarıçapı" })).toBe(true);
		expect(history.present).toBe(C);
		expect(history.size).toBe(3);
		expect(history.position).toBe(2);
		expect(history.labels).toEqual(["Başlangıç", "Vurgu rengi", "Köşe yarıçapı"]);
		expect(history.undoLabel).toBe("Köşe yarıçapı");
		expect(history.redoLabel).toBeNull();

		expect(history.undo()).toBe(B);
		expect(history.present).toBe(B);
		expect(history.position).toBe(1);
		expect(history.canUndo).toBe(true);
		expect(history.canRedo).toBe(true);
		expect(history.undoLabel).toBe("Vurgu rengi");
		expect(history.redoLabel).toBe("Köşe yarıçapı");

		expect(history.undo()).toBe(A);
		expect(history.canUndo).toBe(false);
		expect(history.undoLabel).toBeNull();
		expect(history.redoLabel).toBe("Vurgu rengi");

		expect(history.redo()).toBe(B);
		expect(history.redo()).toBe(C);
		expect(history.canRedo).toBe(false);
		expect(history.redoLabel).toBeNull();
	});

	test("update, push ile aynı sözleşmeyi uygular", () => {
		const history = new HistoryManager(A);
		expect(history.update(B, { label: "Güncelle" })).toBe(true);
		expect(history.present).toBe(B);
		expect(history.undoLabel).toBe("Güncelle");
		expect(history.update(B)).toBe(false);
		expect(history.size).toBe(2);
	});

	test("aynı durum tekrar push edilirse yığın büyümez", () => {
		const history = new HistoryManager(A);
		history.push(B, { label: "B" });

		// Farklı referans ama derin olarak eşit: yeni kayıt açılmamalı.
		expect(history.push(state([40, 50, 60], { "--fds-accent": "#222222" }))).toBe(false);
		expect(history.size).toBe(2);
		expect(history.labels).toEqual([null, "B"]);

		// Mevcut durumla aynı push, mevcut etiketi de değiştirmemeli.
		expect(history.push(B, { label: "Yanlışlıkla" })).toBe(false);
		expect(history.labels).toEqual([null, "B"]);
	});

	test("geri alındıktan sonra mevcut durumla aynı push redo dalını silmez", () => {
		const history = new HistoryManager(A);
		history.push(B);
		history.push(C);
		expect(history.undo()).toBe(B);

		// B'yi tekrar eklemek no-op olmalı; C hâlâ yinelenebilir kalmalı.
		expect(history.push(B)).toBe(false);
		expect(history.canRedo).toBe(true);
		expect(history.redoLabel).toBeNull();
		expect(history.redo()).toBe(C);
		expect(history.size).toBe(3);
	});

	test("enjekte edilebilir equals karşılaştırması kullanılır", () => {
		interface Draft {
			id: string;
			text: string;
		}
		// Yalnızca `id` karşılaştırılır: aynı kimlikli yeni metin yeni adım açmaz.
		const history = new HistoryManager<Draft>(
			{ id: "a", text: "ilk" },
			{ equals: (left, right) => left.id === right.id }
		);
		expect(history.push({ id: "a", text: "değişti" })).toBe(false);
		expect(history.size).toBe(1);
		expect(history.push({ id: "b", text: "ikinci" })).toBe(true);
		expect(history.size).toBe(2);
		expect(history.undo()).toEqual({ id: "a", text: "ilk" });
	});

	test("yığın boyutu ve etiket listesi inceleme için kopya döner", () => {
		const history = new HistoryManager(A);
		history.push(B, { label: "B" });
		history.push(C, { label: "C" });

		const labels = history.labels as (string | null)[];
		labels.push("dışarıdan");
		expect(history.labels).toEqual([null, "B", "C"]);
		expect(history.size).toBe(3);

		const info = history.inspect();
		expect(info).toEqual({
			size: 3,
			position: 2,
			savedIndex: 0,
			canUndo: true,
			canRedo: false,
			undoLabel: "C",
			redoLabel: null,
			isDirty: true
		});
		// inspect sonucu sonradan değiştirilse bile çekirdek etkilenmez.
		info.size = 999;
		expect(history.size).toBe(3);
	});

	test("boş yığın kenarında undo/redo güvenlidir ve durumu değiştirmez", () => {
		const history = new HistoryManager(A);
		expect(history.undo()).toBeUndefined();
		expect(history.undo()).toBeUndefined();
		expect(history.redo()).toBeUndefined();
		expect(history.present).toBe(A);
		expect(history.size).toBe(1);
		expect(history.position).toBe(0);

		history.push(B);
		expect(history.redo()).toBeUndefined();
		expect(history.undo()).toBe(A);
		expect(history.undo()).toBeUndefined();
		expect(history.present).toBe(A);
		expect(history.redo()).toBe(B);
		expect(history.redo()).toBeUndefined();
		expect(history.present).toBe(B);
	});
});

describe("HistoryManager — coalesce (ardışık değişiklikleri tek adımda toplama)", () => {
	test("aynı anahtar pencere içinde üstteki kaydı değiştirir ve tek adım olur", () => {
		const clock = manualClock(1_000);
		const history = new HistoryManager(A, { now: clock.now });

		history.push(B, { label: "Vurgu", coalesceKey: "accent", coalesceWindowMs: 500 });
		clock.set(1_200);
		expect(
			history.push(C, { label: "Vurgu", coalesceKey: "accent", coalesceWindowMs: 500 })
		).toBe(true);

		expect(history.size).toBe(2);
		expect(history.present).toBe(C);
		expect(history.undoLabel).toBe("Vurgu");

		// Sürüklemenin tamamı tek geri al adımı: doğrudan başlangıca döner.
		expect(history.undo()).toBe(A);
		expect(history.canUndo).toBe(false);
		expect(history.redo()).toBe(C);
		expect(history.size).toBe(2);
	});

	test("pencere son değişiklikten itibaren kayar (her coalesce süreyi tazeler)", () => {
		const clock = manualClock(1_000);
		const history = new HistoryManager(A, { now: clock.now });

		history.push(B, { coalesceKey: "accent", coalesceWindowMs: 500 });
		clock.set(1_400);
		history.push(C, { coalesceKey: "accent", coalesceWindowMs: 500 });
		clock.set(1_800);
		expect(history.push(D, { coalesceKey: "accent", coalesceWindowMs: 500 })).toBe(true);

		// Başlangıçtan 800ms geçti ama son kayıttan yalnızca 400ms geçti.
		expect(history.size).toBe(2);
		expect(history.present).toBe(D);
		expect(history.undo()).toBe(A);
	});

	test("pencere sınırı dahildir; bir milisaniye aşınca yeni adım açılır", () => {
		const clock = manualClock(1_000);
		const history = new HistoryManager(A, { now: clock.now });

		history.push(B, { coalesceKey: "radius", coalesceWindowMs: 500 });
		clock.set(1_500);
		expect(history.push(C, { coalesceKey: "radius", coalesceWindowMs: 500 })).toBe(true);
		expect(history.size).toBe(2);

		clock.set(2_001);
		expect(history.push(D, { coalesceKey: "radius", coalesceWindowMs: 500 })).toBe(true);
		expect(history.size).toBe(3);
		expect(history.undo()).toBe(C);
		expect(history.undo()).toBe(A);
	});

	test("pencere dışındaki aynı anahtar yeni kayıt açar", () => {
		const clock = manualClock(1_000);
		const history = new HistoryManager(A, { now: clock.now });

		history.push(B, { coalesceKey: "accent", coalesceWindowMs: 300 });
		clock.set(1_301);
		history.push(C, { coalesceKey: "accent", coalesceWindowMs: 300 });

		expect(history.size).toBe(3);
		expect(history.undo()).toBe(B);
		expect(history.undo()).toBe(A);
	});

	test("farklı anahtar yeni adım açar; eski anahtara dönmek de yeni adımdır", () => {
		const clock = manualClock(1_000);
		const history = new HistoryManager(A, { now: clock.now });

		history.push(B, { coalesceKey: "accent", coalesceWindowMs: 2_000 });
		clock.set(1_100);
		history.push(C, { coalesceKey: "radius", coalesceWindowMs: 2_000 });
		clock.set(1_200);
		history.push(D, { coalesceKey: "accent", coalesceWindowMs: 2_000 });

		expect(history.size).toBe(4);
		expect(history.undo()).toBe(C);
		expect(history.undo()).toBe(B);
		expect(history.undo()).toBe(A);
	});

	test("anahtar verilmezse aynı etiket ve pencere içinde bile yeni adım açılır", () => {
		const clock = manualClock(1_000);
		const history = new HistoryManager(A, { now: clock.now });

		history.push(B, { label: "Aynı", coalesceWindowMs: 5_000 });
		clock.set(1_100);
		history.push(C, { label: "Aynı", coalesceWindowMs: 5_000 });

		expect(history.size).toBe(3);
	});

	test("varsayılan pencere sabiti kullanılır ve çağrı başına pencere geçersiz kılınabilir", () => {
		const clock = manualClock(0);
		const history = new HistoryManager(A, { now: clock.now });

		history.push(B, { coalesceKey: "k" });
		clock.set(DEFAULT_COALESCE_WINDOW_MS);
		history.push(C, { coalesceKey: "k" });
		expect(history.size).toBe(2);

		// Varsayılan pencerenin dışına çıkınca yeni kayıt:
		clock.set(DEFAULT_COALESCE_WINDOW_MS * 2 + 1);
		history.push(D, { coalesceKey: "k" });
		expect(history.size).toBe(3);

		// Bu çağrı için çok daha geniş pencere verilirse üstteki kayıtla birleşir.
		clock.advance(10_000);
		history.push(E, { coalesceKey: "k", coalesceWindowMs: 60_000 });
		expect(history.size).toBe(3);
		expect(history.present).toBe(E);
	});

	test("sıfır pencerede yalnızca aynı zaman damgası birleşir", () => {
		const clock = manualClock(500);
		const history = new HistoryManager(A, { now: clock.now });

		history.push(B, { coalesceKey: "k", coalesceWindowMs: 0 });
		history.push(C, { coalesceKey: "k", coalesceWindowMs: 0 });
		expect(history.size).toBe(2);

		clock.advance(1);
		history.push(D, { coalesceKey: "k", coalesceWindowMs: 0 });
		expect(history.size).toBe(3);
	});

	test("geri al / yinele veya jumpTo sonrası yeni push coalesce edilmez", () => {
		const clock = manualClock(1_000);
		const history = new HistoryManager(A, { now: clock.now });

		history.push(B, { coalesceKey: "k", coalesceWindowMs: 5_000 });
		clock.set(1_100);
		history.push(C, { coalesceKey: "k", coalesceWindowMs: 5_000 });
		expect(history.size).toBe(2);

		// A'ya dönüp aynı anahtarla yeni değer üretmek redo dalını atmalı,
		// C'nin kaydını değiştirmemeli; yeni bir adım olmalı.
		clock.set(1_150);
		expect(history.undo()).toBe(A);
		expect(history.push(D, { coalesceKey: "k", coalesceWindowMs: 5_000 })).toBe(true);
		expect(history.size).toBe(2);
		expect(history.present).toBe(D);
		expect(history.canRedo).toBe(false);
		expect(history.undo()).toBe(A);

		// jumpTo ile en uca dönmek de coalesce zincirini koparır.
		history.redo();
		clock.set(1_200);
		history.jumpTo(0);
		clock.set(1_250);
		history.jumpTo(1);
		clock.set(1_300);
		history.push(E, { coalesceKey: "k", coalesceWindowMs: 5_000 });
		expect(history.size).toBe(3);
		expect(history.present).toBe(E);
	});

	test("geçersiz pencere değerleri güvenli biçimde ele alınır (NaN varsayılan, negatif sıfır)", () => {
		const clock = manualClock(0);
		const history = new HistoryManager(A, { now: clock.now });

		// NaN pencere varsayılana düşer: varsayılan pencerenin içi birleşir.
		history.push(B, { coalesceKey: "nan", coalesceWindowMs: Number.NaN });
		clock.set(DEFAULT_COALESCE_WINDOW_MS);
		history.push(C, { coalesceKey: "nan", coalesceWindowMs: Number.NaN });
		expect(history.size).toBe(2);

		// Negatif pencere 0 gibi davranır: aynı anda birleşir, 1ms sonra ayrılır.
		history.push(D, { coalesceKey: "neg", coalesceWindowMs: -50 });
		history.push(E, { coalesceKey: "neg", coalesceWindowMs: -50 });
		expect(history.size).toBe(3);
		expect(history.present).toBe(E);
		clock.advance(1);
		history.push(F, { coalesceKey: "neg", coalesceWindowMs: -50 });
		expect(history.size).toBe(4);
	});

	test("sealCoalesce açık zinciri kapatır: sonraki aynı anahtarlı push yeni adım açar", () => {
		const clock = manualClock(1_000);
		const history = new HistoryManager(A, { now: clock.now });

		history.push(B, { label: "Accent", coalesceKey: "accent", coalesceWindowMs: 5_000 });
		clock.set(1_100);
		history.push(C, { label: "Accent", coalesceKey: "accent", coalesceWindowMs: 5_000 });
		expect(history.size).toBe(2);

		// Sürükleme bitti (change olayı): zincir kapanır.
		history.sealCoalesce();
		clock.set(1_150);
		history.push(D, { label: "Accent", coalesceKey: "accent", coalesceWindowMs: 5_000 });
		expect(history.size).toBe(3);
		expect(history.present).toBe(D);
		expect(history.undo()).toBe(C);
		expect(history.undo()).toBe(A);

		// Birden fazla seal çağrısı ve boş yığında seal güvenlidir.
		history.sealCoalesce();
		history.sealCoalesce();
		expect(history.position).toBe(0);
	});

	test("geri giden saat (negatif geçen süre) coalesce etmez", () => {
		const clock = manualClock(1_000);
		const history = new HistoryManager(A, { now: clock.now });

		history.push(B, { coalesceKey: "k", coalesceWindowMs: 500 });
		clock.set(900);
		history.push(C, { coalesceKey: "k", coalesceWindowMs: 500 });

		expect(history.size).toBe(3);
	});
});

describe("HistoryManager — kaydedildi işareti ve isDirty", () => {
	test("kaydet → temiz, değiştir → kirli, geri al → temiz, yinele → kirli", () => {
		const history = new HistoryManager(A);
		expect(history.isDirty).toBe(false);

		history.push(B, { label: "Renk" });
		expect(history.isDirty).toBe(true);

		history.markSaved();
		expect(history.isDirty).toBe(false);
		expect(history.savedIndex).toBe(1);

		history.push(C, { label: "Yarıçap" });
		expect(history.isDirty).toBe(true);

		expect(history.undo()).toBe(B);
		expect(history.isDirty).toBe(false);

		expect(history.undo()).toBe(A);
		expect(history.isDirty).toBe(true);

		expect(history.redo()).toBe(B);
		expect(history.isDirty).toBe(false);

		expect(history.redo()).toBe(C);
		expect(history.isDirty).toBe(true);
	});

	test("kayıtlı noktadan farklı bir değere dönmek dirty yapar", () => {
		const history = new HistoryManager(A);
		history.push(B);
		history.markSaved();
		history.push(C);
		history.undo();
		history.undo();
		history.push(D);
		expect(history.isDirty).toBe(true);
	});

	test("değer kayıtlı duruma eşitse konum farklı olsa da temiz sayılır", () => {
		// A -> B -> A: son durum içerik olarak kayıtlı A ile aynı.
		const history = new HistoryManager(A);
		expect(history.isDirty).toBe(false);
		history.push(B);
		expect(history.isDirty).toBe(true);
		history.push(state([10, 20, 30], { "--fds-accent": "#111111" }));
		expect(history.position).toBe(2);
		expect(history.isDirty).toBe(false);

		// Kayıtlı noktayı B'ye taşıyalım: artık her iki A da (konum 0 ve 2)
		// içerik olarak B'den farklı olduğu için kirli sayılmalıdır.
		expect(history.jumpTo(1)).toBe(B);
		history.markSaved();
		expect(history.isDirty).toBe(false);
		expect(history.undo()).toBe(A);
		expect(history.isDirty).toBe(true);
		expect(history.jumpTo(2)).toEqual(A);
		expect(history.isDirty).toBe(true);
		expect(history.redo()).toBeUndefined();
		expect(history.jumpTo(1)).toBe(B);
		expect(history.isDirty).toBe(false);
	});
});

describe("HistoryManager — maxEntries kırpması ve kayıtlı indeksin kayması", () => {
	test("varsayılan kapasite 100 kayıttır ve sınır aşılınca en eski kayıt düşer", () => {
		expect(DEFAULT_HISTORY_LIMIT).toBe(100);
		const history = new HistoryManager(0, { maxEntries: 3 });
		history.push(1);
		history.push(2);
		history.push(3);
		expect(history.size).toBe(3);
		expect(history.position).toBe(2);
		expect(history.labels).toEqual([null, null, null]);

		// 0 düştü: artık iki kez geri alınca 1'e ulaşılır, 0'a ulaşılamaz.
		expect(history.undo()).toBe(2);
		expect(history.undo()).toBe(1);
		expect(history.undo()).toBeUndefined();
	});

	test("eski kayıtlar düşerken savedIndex doğru kayar ve kayıtlı duruma dönüş temizdir", () => {
		const history = new HistoryManager(A, { maxEntries: 4 });
		history.push(B, { label: "B" });
		history.push(C, { label: "C" });
		history.push(D, { label: "D" });
		history.markSaved();
		expect(history.savedIndex).toBe(3);

		// A düşer: [B, C, D, E]; kayıtlı D artık 2. indekste.
		history.push(E, { label: "E" });
		expect(history.size).toBe(4);
		expect(history.savedIndex).toBe(2);
		expect(history.isDirty).toBe(true);

		history.undo();
		expect(history.present).toBe(D);
		expect(history.isDirty).toBe(false);
		history.undo();
		expect(history.present).toBe(C);
		expect(history.isDirty).toBe(true);
	});

	test("kayıtlı nokta yığının dışına düşerse savedIndex null olur; değer karşılaştırması sürer", () => {
		const history = new HistoryManager(A, { maxEntries: 3 });
		history.push(B, { label: "B" });
		history.push(C, { label: "C" });
		history.markSaved();
		expect(history.savedIndex).toBe(2);

		history.push(D, { label: "D" }); // [B, C, D] — A düştü, kayıt C'de (1)
		expect(history.savedIndex).toBe(1);
		history.push(E, { label: "E" }); // [C, D, E] — B düştü, kayıt C'de (0)
		expect(history.savedIndex).toBe(0);
		expect(history.isDirty).toBe(true);

		history.push(F, { label: "F" }); // [D, E, F] — kayıt C düştü
		expect(history.savedIndex).toBeNull();
		expect(history.isDirty).toBe(true);
		expect(history.inspect().savedIndex).toBeNull();

		// Kayıt noktası yığında olmasa bile değer olarak kayıtlı duruma
		// (C) dönmek temiz sayılır; başka bir değer kirli kalır.
		history.undo(); // E
		history.undo(); // D
		expect(history.isDirty).toBe(true);
		history.push(C);
		expect(history.present).toBe(C);
		expect(history.isDirty).toBe(false);
		expect(history.savedIndex).toBeNull();
	});

	test("geri alıp yeni push atınca redo dalındaki kayıtlı nokta düşer (savedIndex null)", () => {
		const history = new HistoryManager(A);
		history.push(B);
		history.push(C);
		history.markSaved();
		expect(history.savedIndex).toBe(2);

		history.undo(); // B
		history.push(D, { label: "D" }); // C redo dalından silindi
		expect(history.canRedo).toBe(false);
		expect(history.savedIndex).toBeNull();
		expect(history.isDirty).toBe(true);

		// Kayıtlı değere (C) elle dönmek yine de temiz sonuç verir.
		history.undo(); // B
		history.push(C);
		expect(history.isDirty).toBe(false);
		expect(history.savedIndex).toBeNull();
	});

	test("coalesce kayıtlı kaydın üzerine yazarsa savedIndex null olur ve dirty doğru kalır", () => {
		const clock = manualClock(1_000);
		const history = new HistoryManager(A, { now: clock.now });

		history.push(B, { label: "Vurgu", coalesceKey: "accent", coalesceWindowMs: 500 });
		history.markSaved();
		expect(history.savedIndex).toBe(1);
		expect(history.isDirty).toBe(false);

		clock.set(1_100);
		history.push(C, { label: "Vurgu", coalesceKey: "accent", coalesceWindowMs: 500 });
		expect(history.size).toBe(2);
		expect(history.present).toBe(C);
		expect(history.savedIndex).toBeNull();
		expect(history.isDirty).toBe(true);
		// Kayıtlı B artık kayıtta yok: undo doğrudan A'ya döner.
		expect(history.undo()).toBe(A);
		expect(history.isDirty).toBe(true);
	});

	test("maxEntries = 1 yalnızca mevcut durumu tutar; geri al yoktur", () => {
		const history = new HistoryManager(A, { maxEntries: 1 });
		expect(history.push(B)).toBe(true);
		expect(history.size).toBe(1);
		expect(history.position).toBe(0);
		expect(history.present).toBe(B);
		expect(history.canUndo).toBe(false);
		expect(history.undo()).toBeUndefined();
		expect(history.savedIndex).toBeNull();
		expect(history.isDirty).toBe(true);

		// Eski kayıtlı değere (A) dönmek değer karşılaştırmasıyla temiz olur.
		expect(history.push(A)).toBe(true);
		expect(history.isDirty).toBe(false);
	});

	test("geçersiz maxEntries hata fırlatır (0, negatif, kesirli, NaN, sonsuz)", () => {
		for (const invalid of [0, -1, -100, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
			expect(() => new HistoryManager(A, { maxEntries: invalid })).toThrow(RangeError);
		}
	});
});

describe("HistoryManager — jumpTo, reset ve clear", () => {
	test("jumpTo geçerli indekse atlar ve etiketleri günceller", () => {
		const history = new HistoryManager(A, { initialLabel: "A" });
		history.push(B, { label: "B" });
		history.push(C, { label: "C" });
		history.push(D, { label: "D" });

		expect(history.jumpTo(1)).toBe(B);
		expect(history.position).toBe(1);
		expect(history.undoLabel).toBe("B");
		expect(history.redoLabel).toBe("C");
		expect(history.canUndo).toBe(true);
		expect(history.canRedo).toBe(true);
		expect(history.isDirty).toBe(true);

		// Aynı konuma atlamak durumu değiştirmez ama mevcut durumu döndürür.
		expect(history.jumpTo(1)).toBe(B);
		expect(history.jumpTo(0)).toBe(A);
		expect(history.canUndo).toBe(false);
		expect(history.jumpTo(3)).toBe(D);
		expect(history.canRedo).toBe(false);
	});

	test("jumpTo geçersiz indekste undefined döner ve konumu değiştirmez", () => {
		const history = new HistoryManager(A);
		history.push(B);
		history.push(C);
		history.undo();
		expect(history.position).toBe(1);

		for (const invalid of [-1, 3, 100, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
			expect(history.jumpTo(invalid)).toBeUndefined();
			expect(history.position).toBe(1);
			expect(history.present).toBe(B);
			expect(history.canRedo).toBe(true);
		}
	});

	test("reset geçmişi tek kayda indirir, yeni durumu kayıtlı kabul eder", () => {
		const history = new HistoryManager(A, { initialLabel: "Eski" });
		history.push(B, { label: "B" });
		history.push(C, { label: "C" });
		history.undo();
		expect(history.isDirty).toBe(true);

		history.reset(D, "Yeni proje");
		expect(history.present).toBe(D);
		expect(history.size).toBe(1);
		expect(history.position).toBe(0);
		expect(history.savedIndex).toBe(0);
		expect(history.labels).toEqual(["Yeni proje"]);
		expect(history.canUndo).toBe(false);
		expect(history.canRedo).toBe(false);
		expect(history.undoLabel).toBeNull();
		expect(history.redoLabel).toBeNull();
		expect(history.undo()).toBeUndefined();
		expect(history.redo()).toBeUndefined();
		expect(history.isDirty).toBe(false);

		// Etiketsiz reset de çalışır.
		history.reset(A);
		expect(history.labels).toEqual([null]);
		expect(history.present).toBe(A);
	});

	test("reset coalesce zamanlayıcısını sıfırlar", () => {
		const clock = manualClock(1_000);
		const history = new HistoryManager(A, { now: clock.now });
		history.push(B, { coalesceKey: "k", coalesceWindowMs: 5_000 });
		history.reset(D);
		clock.set(1_100);
		history.push(E, { coalesceKey: "k", coalesceWindowMs: 5_000 });
		expect(history.size).toBe(2);
		expect(history.present).toBe(E);
	});

	test("clear geçmişi siler ama mevcut durumu ve dirty bilgisini korur", () => {
		const history = new HistoryManager(A);
		history.push(B, { label: "B" });
		history.push(C, { label: "C" });
		history.undo();
		expect(history.isDirty).toBe(true);

		history.clear();
		expect(history.present).toBe(B);
		expect(history.size).toBe(1);
		expect(history.position).toBe(0);
		expect(history.labels).toEqual(["B"]);
		expect(history.canUndo).toBe(false);
		expect(history.canRedo).toBe(false);
		expect(history.undo()).toBeUndefined();
		expect(history.redo()).toBeUndefined();
		// Kayıtlı nokta A idi; B hâlâ kaydedilmemiş sayılmalı.
		expect(history.savedIndex).toBeNull();
		expect(history.isDirty).toBe(true);

		history.markSaved();
		expect(history.savedIndex).toBe(0);
		expect(history.isDirty).toBe(false);

		history.clear();
		expect(history.savedIndex).toBe(0);
		expect(history.isDirty).toBe(false);
	});
});

describe("HistoryManager — zaman enjeksiyonu ve yapılandırma", () => {
	test("now çağrısı push sırasında bir kez yapılır ve varsayılan saat çalışır", () => {
		let calls = 0;
		const options: HistoryManagerOptions<TestState> = {
			now: () => {
				calls += 1;
				return 1_000 + calls;
			}
		};
		const history = new HistoryManager(A, options);
		history.push(B);
		expect(calls).toBe(1);
		history.push(C, { coalesceKey: "k" });
		expect(calls).toBe(2);
		history.push(C); // aynı durum: saat çağrılmadan çıkar
		expect(calls).toBe(2);
		history.undo();
		expect(calls).toBe(2);

		// Varsayılan saatli ayrı bir örnek temel akışı çalıştırır.
		const withDefaultClock = new HistoryManager(A);
		withDefaultClock.push(B, { coalesceKey: "k", coalesceWindowMs: 1_000 });
		withDefaultClock.push(C, { coalesceKey: "k", coalesceWindowMs: 1_000 });
		expect(withDefaultClock.size).toBe(2);
	});

	test("başlangıç etiketi ve push seçenekleri doğru saklanır", () => {
		const history = new HistoryManager(A, { initialLabel: "Açılış" });
		const options: HistoryPushOptions = { label: "Adım", coalesceKey: "k", coalesceWindowMs: 100 };
		history.push(B, options);
		expect(history.labels).toEqual(["Açılış", "Adım"]);
		expect(history.undoLabel).toBe("Adım");

		// Etiketsiz yeni kayıt undoLabel'ı null yapar ama önceki etiket korunur.
		history.push(C);
		expect(history.undoLabel).toBeNull();
		expect(history.labels).toEqual(["Açılış", "Adım", null]);
	});
});
