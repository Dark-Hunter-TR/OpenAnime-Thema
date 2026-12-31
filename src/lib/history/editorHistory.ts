/**
 * Tema editörünün geri al / yinele + "kaydedilmemiş değişiklik" (dirty) çekirdeği.
 *
 * Bu modül bilinçli olarak DOM'a, Svelte'e ve Tauri'ye hiç dokunmaz: editör
 * durumunun (`ThemeDoc` + `EditorUiState`) anlık görüntülerini saf bir zaman
 * çizelgesinde tutar. Böylece hem `+page.svelte` içinde kullanılabilir hem de
 * `bun:test` altında gerçek tarayıcı olmadan doğrulanabilir.
 *
 * ## Zaman çizelgesi modeli
 *
 *   entries:  [ başlangıç, adım 1, adım 2, adım 3 ]
 *   index:                         ^ mevcut konum (`present`)
 *
 * - `push` / `update`: mevcut konumun sağına yeni kayıt ekler. Konum arada bir
 *   yerdeyse (yani undo yapılmışsa) sağdaki redo dalı atılır.
 * - `undo` / `redo`: konumu bir kayıt sola / sağa taşır ve yeni durumu döndürür.
 * - `present` / `current`: konumdaki durum.
 *
 * ## Durumların değişmezliği (immutability)
 *
 * Durumlar referans olarak saklanır; her `push`'ta kopyalamak pahalı olurdu
 * (tema belgeleri büyük olabilir). Çağıran taraf her değişiklikte yeni bir
 * nesne üretmelidir (Svelte'deki `doc = { ...doc, ... }` alışkanlığı gibi) ya da
 * yerinde değiştirilen bir yapı kullanıyorsa `structuredClone` ile anlık görüntü
 * almalıdır. Aksi hâlde geçmişteki kayıtlar da aynı nesneyi gösterir.
 *
 * ## Coalesce (ardışık değişiklikleri tek adımda toplama)
 *
 * Slider sürüklemesi saniyede onlarca `push` üretir. Aynı `coalesceKey` ve
 * `coalesceWindowMs` içinde gelen ardışık değişiklikler üstteki kaydı
 * değiştirir; kullanıcı Ctrl+Z'ye bastığında sürüklemenin tamamı tek adımda
 * geri alınır. Pencere, her birleştirmede son değişiklikten itibaren yeniden
 * hesaplanır; farklı anahtar (ör. "accent" → "radius"), anahtarsız push,
 * `undo`/`redo`/`jumpTo`/`reset`/`clear`/`sealCoalesce` sonrası ilk push ve
 * saat geriye gittiğinde (negatif geçen süre) yeni bir adım açılır.
 *
 * ## Kayıtlı nokta (dirty tracking)
 *
 * `markSaved()` o anki durumu "kayıtlı" olarak işaretler. `isDirty`, mevcut
 * durumun kayıtlı durumla `equals` üzerinden karşılaştırılmasıyla bulunur;
 * yani A → B → A gibi bir dönüşte konum farklı olsa bile içerik kayıtlıyla
 * aynıysa temiz sayılır. Başlangıçta ilk kayıt kayıtlı kabul edilir.
 *
 * `savedIndex`, kayıtlı kaydın zaman çizelgesindeki güncel indeksidir ve
 * kapasite kırpmasında (`maxEntries`) eski kayıtlarla birlikte kayar. Kayıtlı
 * kayıt yığından tamamen düşerse (kapasite taşması, redo dalının atılması,
 * coalesce'un kayıtlı kaydın üzerine yazması ya da `clear`) `savedIndex` `null`
 * olur; ancak kayıtlı DURUMUN değeri (`savedState`) korunmaya devam eder ve
 * `isDirty` yine doğru çalışır. Bu sayede "kayıtlı hâle elle geri dönüldü mü?"
 * sorusunun yanıtı kaybolmaz.
 */

/** Zaman çizelgesinde tutulacak varsayılan azami kayıt sayısı (başlangıç dahil). */
export const DEFAULT_HISTORY_LIMIT = 100;

/**
 * `coalesceKey` verilip `coalesceWindowMs` verilmediğinde kullanılan varsayılan
 * birleştirme penceresi (ms). Sürükleme sırasındaki olay aralıklarını tek adımda
 * toplamaya yetecek kadar kısa, ama ayrı iki kullanıcı hareketini yanlışlıkla
 * birleştirmeyecek kadar kısa bir değer.
 */
export const DEFAULT_COALESCE_WINDOW_MS = 600;

/** `push` / `update` çağrısının isteğe bağlı seçenekleri. */
export interface HistoryPushOptions {
	/** Geri al / yinele düğmelerinde gösterilecek insan okunur adım adı. */
	label?: string;
	/**
	 * Aynı anahtarlı ve zaman penceresi içindeki ardışık push'lar üstteki
	 * kaydı değiştirir. Verilmezse her push ayrı bir adım açar.
	 */
	coalesceKey?: string;
	/** Birleştirme penceresi (ms). Verilmezse `DEFAULT_COALESCE_WINDOW_MS`. */
	coalesceWindowMs?: number;
}

/** `HistoryManager` yapılandırması. */
export interface HistoryManagerOptions<T> {
	/** Durum karşılaştırması; varsayılan `deepEqual`. */
	equals?: (a: T, b: T) => boolean;
	/**
	 * Zaman çizelgesindeki azami kayıt sayısı (başlangıç kaydı dahil).
	 * 1 veya daha büyük bir tam sayı olmalıdır; aksi hâlde `RangeError` atılır.
	 */
	maxEntries?: number;
	/** Zaman kaynağı; testlerde gerçek saat beklemeden pencere sınamak için. */
	now?: () => number;
	/** Başlangıç kaydının etiketi (isteğe bağlı). */
	initialLabel?: string;
}

/** `inspect()` çıktısı: yığının anlık, salt okunur özeti. */
export interface HistoryInspection {
	size: number;
	position: number;
	savedIndex: number | null;
	canUndo: boolean;
	canRedo: boolean;
	undoLabel: string | null;
	redoLabel: string | null;
	isDirty: boolean;
}

interface HistoryEntry<T> {
	state: T;
	label?: string;
	coalesceKey?: string;
	timestamp: number;
}

/**
 * Yapısal (derin) eşitlik karşılaştırması — `HistoryManager`'ın varsayılanı.
 *
 * Düz JSON benzeri durumlar için tasarlandı: ilkeller, diziler, `Date`,
 * `RegExp` ve kendi numaralanabilir anahtarlarına sahip nesneler. Nesne
 * anahtarlarının sırası önemsizdir; `NaN` kendisine eşittir; `0` ile `-0`
 * farklı sayılır (`Object.is`). Döngüsel referanslar sonsuz döngüye girmeden
 * ele alınır.
 */
export function deepEqual(a: unknown, b: unknown): boolean {
	return deepEqualInternal(a, b, new WeakMap());
}

function deepEqualInternal(
	a: unknown,
	b: unknown,
	seen: WeakMap<object, WeakSet<object>>
): boolean {
	// Object.is: ilkeller, aynı referans ve NaN davranışını tek yerde çözer.
	if (Object.is(a, b)) return true;
	if (typeof a !== "object" || a === null || typeof b !== "object" || b === null) {
		return false;
	}

	if (a instanceof Date || b instanceof Date) {
		return a instanceof Date && b instanceof Date && Object.is(a.getTime(), b.getTime());
	}
	if (a instanceof RegExp || b instanceof RegExp) {
		return a instanceof RegExp && b instanceof RegExp && a.source === b.source && a.flags === b.flags;
	}

	if (Array.isArray(a) || Array.isArray(b)) {
		if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
		if (alreadyCompared(seen, a, b)) return true;
		for (let i = 0; i < a.length; i++) {
			if (!deepEqualInternal(a[i], b[i], seen)) return false;
		}
		return true;
	}

	// Farklı sınıflardan nesneleri (ör. düz nesne ile sınıf örneği) eşit sayma.
	if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
	if (alreadyCompared(seen, a, b)) return true;

	const left = a as Record<string, unknown>;
	const right = b as Record<string, unknown>;
	const keysA = Object.keys(left);
	const keysB = Object.keys(right);
	if (keysA.length !== keysB.length) return false;
	for (const key of keysA) {
		if (!Object.prototype.hasOwnProperty.call(right, key)) return false;
		if (!deepEqualInternal(left[key], right[key], seen)) return false;
	}
	return true;
}

/**
 * `(a, b)` çifti bu karşılaştırmada daha önce görüldüyse true döner.
 * Döngüsel yapıda aynı çifte tekrar rastlamak "şimdilik eşit varsay" demektir;
 * gerçek bir fark varsa başka bir dalda yakalanır.
 */
function alreadyCompared(
	seen: WeakMap<object, WeakSet<object>>,
	a: object,
	b: object
): boolean {
	let partners = seen.get(a);
	if (!partners) {
		partners = new WeakSet();
		seen.set(a, partners);
	}
	if (partners.has(b)) return true;
	partners.add(b);
	return false;
}

/** Geçersiz pencere değerlerini güvenli bir sayıya indirger. */
function normalizeCoalesceWindow(value: number | undefined): number {
	if (value === undefined || !Number.isFinite(value)) return DEFAULT_COALESCE_WINDOW_MS;
	return Math.max(0, value);
}

/**
 * Durumdan bağımsız geri al / yinele yığını.
 *
 * @example
 * const history = new HistoryManager<EditorSnapshot>(initial, { maxEntries: 100 });
 * history.push(next, { label: "Vurgu rengi", coalesceKey: "accent:slider" });
 * history.undo();      // önceki durum ya da undefined
 * history.markSaved(); // kaydedildi
 * history.isDirty;     // kaydedilmiş durumdan farklı mı?
 */
export class HistoryManager<T> {
	private readonly equals: (a: T, b: T) => boolean;
	private readonly maxEntries: number;
	private readonly now: () => number;

	private entries: HistoryEntry<T>[];
	private index = 0;

	/**
	 * Kayıtlı kaydın zaman çizelgesindeki indeksi. `null` ise kayıtlı kayıt
	 * artık yığında değildir (düşmüş / üzerine yazılmış); kayıtlı değer yine
	 * `savedState` içinde durur.
	 */
	private savedIndexValue: number | null = 0;
	private savedState: T;

	/**
	 * Mevcut uç kaydın son push/coalesce zamanı. `null` ise bir sonraki push
	 * yeni adım açar (undo/redo/jumpTo/reset/clear sonrası olduğu gibi).
	 */
	private lastEditAt: number | null = null;

	constructor(initial: T, options: HistoryManagerOptions<T> = {}) {
		const maxEntries = options.maxEntries ?? DEFAULT_HISTORY_LIMIT;
		if (!Number.isInteger(maxEntries) || maxEntries < 1) {
			throw new RangeError(
				`maxEntries 1 veya daha büyük bir tam sayı olmalıdır (verilen: ${String(maxEntries)}).`
			);
		}
		this.equals = options.equals ?? deepEqual;
		this.maxEntries = maxEntries;
		this.now = options.now ?? (() => Date.now());
		this.savedState = initial;
		// Başlangıç kaydının zaman damgası coalesce'ta kullanılmaz (ilk kayıt
		// asla üstteki kayıt olarak birleştirilmez); bu yüzden `now()` çağrılmaz.
		this.entries = [{ state: initial, label: options.initialLabel, timestamp: 0 }];
	}

	/** Mevcut konumdaki durum. */
	get present(): T {
		return this.entries[this.index]!.state;
	}

	/** `present` için okunabilirlik takma adı. */
	get current(): T {
		return this.present;
	}

	/** Zaman çizelgesindeki toplam kayıt sayısı (başlangıç ve redo dalı dahil). */
	get size(): number {
		return this.entries.length;
	}

	/** Mevcut konumun zaman çizelgesindeki indeksi (0 tabanlı). */
	get position(): number {
		return this.index;
	}

	/** Kayıtlı kaydın güncel indeksi; kayıtlı kayıt yığından düştüyse `null`. */
	get savedIndex(): number | null {
		return this.savedIndexValue;
	}

	get canUndo(): boolean {
		return this.index > 0;
	}

	get canRedo(): boolean {
		return this.index < this.entries.length - 1;
	}

	/** Undo çağrılırsa geri alınacak adımın etiketi (yoksa `null`). */
	get undoLabel(): string | null {
		if (this.index <= 0) return null;
		return this.entries[this.index]!.label ?? null;
	}

	/** Redo çağrılırsa yinelenecek adımın etiketi (yoksa `null`). */
	get redoLabel(): string | null {
		if (this.index >= this.entries.length - 1) return null;
		return this.entries[this.index + 1]!.label ?? null;
	}

	/**
	 * Mevcut durum kayıtlı noktadan farklı mı?
	 * Değer karşılaştırması yapılır; kayıtlı kayıt yığından düşmüş olsa bile
	 * kayıtlı değer korunduğu için sonuç doğru kalır.
	 */
	get isDirty(): boolean {
		return !this.equals(this.present, this.savedState);
	}

	/** Zaman çizelgesindeki kayıtların etiketleri (etiketsizler `null`). Kopyadır. */
	get labels(): readonly (string | null)[] {
		return this.entries.map((entry) => entry.label ?? null);
	}

	/** Yığının anlık özeti; dönen nesne yeni bir kopyadır. */
	inspect(): HistoryInspection {
		return {
			size: this.size,
			position: this.position,
			savedIndex: this.savedIndex,
			canUndo: this.canUndo,
			canRedo: this.canRedo,
			undoLabel: this.undoLabel,
			redoLabel: this.redoLabel,
			isDirty: this.isDirty
		};
	}

	/**
	 * Yeni bir durumu geçmişe ekler.
	 *
	 * @returns Geçmiş değiştiyse (yeni kayıt açıldı ya da üstteki kayıt
	 * birleştirilerek güncellendiyse) `true`; durum mevcut durumla eşitse
	 * hiçbir şeye dokunmadan `false`.
	 */
	push(state: T, options: HistoryPushOptions = {}): boolean {
		// Aynı durumun tekrarı yığını kirletmez; redo dalı da korunur.
		if (this.equals(state, this.present)) return false;

		const timestamp = this.now();
		const tipIndex = this.entries.length - 1;
		const current = this.entries[this.index]!;
		const key = options.coalesceKey;

		// Coalesce yalnızca yığının ucundayken (redo dalı yokken), başlangıç
		// kaydı hariç, aynı anahtar ve geçerli zaman penceresi içinde yapılır.
		if (
			key !== undefined &&
			this.index === tipIndex &&
			this.index > 0 &&
			current.coalesceKey === key &&
			this.lastEditAt !== null
		) {
			const elapsed = timestamp - this.lastEditAt;
			const windowMs = normalizeCoalesceWindow(options.coalesceWindowMs);
			if (elapsed >= 0 && elapsed <= windowMs) {
				current.state = state;
				// Yeni etiket verilmediyse mevcut adımın etiketi korunur.
				if (options.label !== undefined) current.label = options.label;
				current.timestamp = timestamp;
				this.lastEditAt = timestamp;
				// Kayıtlı nokta bu kaydı gösteriyorduysa artık farklı bir durumu
				// gösterir; kayıtlı giriş yığın içinde sayılmaz. `savedState`
				// eski değeri koruduğu için isDirty doğru kalır.
				if (this.savedIndexValue === this.index) this.savedIndexValue = null;
				return true;
			}
		}

		// Yeni kayıt: önce redo dalını at.
		if (this.index < tipIndex) {
			const removedFrom = this.index + 1;
			// Kayıtlı nokta atılan dalda kalıyorsa artık yığında değildir.
			if (this.savedIndexValue !== null && this.savedIndexValue >= removedFrom) {
				this.savedIndexValue = null;
			}
			this.entries.length = this.index + 1;
		}

		this.entries.push({ state, label: options.label, coalesceKey: key, timestamp });
		this.index = this.entries.length - 1;
		this.lastEditAt = timestamp;

		// Kapasite aşıldıysa en eski kayıtları düşür ve indeksleri kaydır.
		if (this.entries.length > this.maxEntries) {
			const dropCount = this.entries.length - this.maxEntries;
			this.entries.splice(0, dropCount);
			this.index -= dropCount;
			if (this.savedIndexValue !== null) {
				this.savedIndexValue -= dropCount;
				if (this.savedIndexValue < 0) this.savedIndexValue = null;
			}
		}

		return true;
	}

	/** `push` için okunabilirlik takma adı (UI işleyicilerinde "güncelle" anlamı). */
	update(state: T, options: HistoryPushOptions = {}): boolean {
		return this.push(state, options);
	}

	/**
	 * Açık coalesce zincirini kapatır. Slider'ın `change` olayı (sürükleme
	 * bitti / klavyeyle değer onaylandı) gibi jest sonlarında çağrılır: aynı
	 * anahtarla hemen başlayan yeni bir sürükleme, pencere dolmamış olsa bile
	 * ayrı bir geri al adımı açar. Kayıtları veya konumu değiştirmez.
	 */
	sealCoalesce(): void {
		this.lastEditAt = null;
	}

	/**
	 * Bir adım geri gider ve ulaşılan durumu döndürür.
	 * Geri alınacak adım yoksa hiçbir şeyi değiştirmeden `undefined` döner.
	 */
	undo(): T | undefined {
		if (!this.canUndo) return undefined;
		this.index -= 1;
		this.lastEditAt = null;
		return this.present;
	}

	/**
	 * Bir adım ileri gider ve ulaşılan durumu döndürür.
	 * Yinelenebilir adım yoksa hiçbir şeyi değiştirmeden `undefined` döner.
	 */
	redo(): T | undefined {
		if (!this.canRedo) return undefined;
		this.index += 1;
		this.lastEditAt = null;
		return this.present;
	}

	/**
	 * Geçerli bir indekse atlar (ör. geçmiş listesinden bir kayda tıklama).
	 * Geçersiz indekste (`< 0`, `>= size`, tam sayı değil) `undefined` döner ve
	 * konum değişmez. Atlama sonrası ilk push coalesce edilmez.
	 */
	jumpTo(target: number): T | undefined {
		if (!Number.isInteger(target) || target < 0 || target >= this.entries.length) {
			return undefined;
		}
		this.index = target;
		this.lastEditAt = null;
		return this.present;
	}

	/** Mevcut konumu "kaydedildi" olarak işaretler. */
	markSaved(): void {
		this.savedIndexValue = this.index;
		this.savedState = this.present;
	}

	/**
	 * Yeni bir belge/oturum için geçmişi sıfırlar: tek kayıt, konum 0 ve bu
	 * durum kayıtlı (temiz) kabul edilir. Açılan/kaydedilmiş projeler için
	 * uygundur.
	 */
	reset(state: T, initialLabel?: string): void {
		this.entries = [{ state, label: initialLabel, timestamp: 0 }];
		this.index = 0;
		this.savedIndexValue = 0;
		this.savedState = state;
		this.lastEditAt = null;
	}

	/**
	 * Geri al / yinele geçmişini siler ama mevcut durumu tek kayıt olarak korur.
	 *
	 * Kayıtlı nokta bilinçli olarak sıfırlanmaz: kayıtlı durum mevcut durumla
	 * aynıysa temiz, değilse kirli kalır. Böylece geçmişi temizlemek kaydedilmemiş
	 * değişiklikleri gizlemez.
	 */
	clear(): void {
		const current = this.entries[this.index]!;
		// Kayıtlı giriş tam olarak mevcut girişse tek kayıt olarak korunur;
		// başka bir indeksteyse (ya da zaten düştüyse) artık yığında değildir.
		this.savedIndexValue = this.savedIndexValue === this.index ? 0 : null;
		this.entries = [
			{
				state: current.state,
				label: current.label,
				coalesceKey: undefined,
				timestamp: current.timestamp
			}
		];
		this.index = 0;
		this.lastEditAt = null;
	}
}
