/**
 * Discord Rich Presence — ince bir sarmalayıcı.
 *
 * Bağlantı, yeniden bağlanma ve hız sınırlaması tamamen Rust tarafında
 * (bkz. `src-tauri/src/discord.rs`). Burada yalnızca çağrı yüzeyi ve
 * "aynı durumu iki kez gönderme" filtresi var.
 *
 * ## Neden burada da bir filtre var
 *
 * `+page.svelte` bu fonksiyonları reaktif bir ifadeden çağırıyor ve Svelte o
 * ifadeyi bağımlılıkların DEĞERİ değişmese bile yeniden çalıştırabiliyor (ör.
 * `settings` nesnesi yeniden oluşturulduğunda). Filtre olmasaydı her tuş
 * vuruşunda boşuna bir IPC çağrısı yapılırdı. Rust tarafı bunu zaten yutuyor
 * ama IPC'ye hiç girmemek daha ucuz.
 */
import { invoke } from "@tauri-apps/api/core";

import type { NavId } from "$lib/services/nav";

export type DiscordEditMode = "visual" | "code";

/**
 * En son gönderilen yük.
 *
 * Modül düzeyinde: uygulama ömrü boyunca tek bir Discord bağlantısı var,
 * dolayısıyla tek bir "son gönderilen" durumu var.
 */
let lastSent = "";

/** Bir sonraki `updatePresence` çağrısının filtreyi atlamasını sağlar. */
function invalidate(): void {
	lastSent = "";
}

/**
 * Görünen durumu bildirir.
 *
 * Çağıran tarafın hata yakalamasına gerek yok — Rich Presence'ın başarısız
 * olması editörü etkilememeli, bu yüzden reddetmeler burada yutuluyor.
 * Uygulama Tauri dışında (ör. `vite dev` ile tarayıcıda) çalıştırıldığında da
 * `invoke` reddediyor; o durumda da sessiz kalmak doğru davranış.
 */
export function updatePresence(
	view: NavId,
	themeName: string,
	editMode: DiscordEditMode,
	showThemeName: boolean
): void {
	const key = `${view} ${themeName} ${editMode} ${showThemeName}`;
	if (key === lastSent) return;
	lastSent = key;

	void invoke("discord_update", {
		view,
		themeName,
		editMode,
		showThemeName
	}).catch(() => {
		// Gönderilemedi; filtreyi sıfırla ki bir sonraki değişimde aynı durum
		// yeniden denensin. Aksi hâlde tek bir başarısız çağrı, durum bir daha
		// değişene kadar presence'ı eski hâlinde dondururdu.
		invalidate();
	});
}

/**
 * Özelliği açar/kapatır.
 *
 * "Açık" yalnızca ana anahtarı değil, kapsam ayarını da içeriyor: kullanıcı
 * presence'ı "sadece düzenlerken" seçtiyse editörden çıkıldığında buraya
 * `false` geliyor. Kararı çağıran veriyor; burası ve Rust tarafı yalnızca
 * "görünsün mü" sorusunun yanıtını taşıyor.
 *
 * Kapatıldığında Rust tarafı mevcut aktiviteyi Discord'dan temizliyor.
 * Yeniden açıldığında filtre sıfırlanıyor: Discord o sırada hiçbir şey
 * bilmediği için bir sonraki `updatePresence` çağrısının gerçekten gitmesi
 * gerekiyor.
 */
export function setPresenceEnabled(enabled: boolean): void {
	invalidate();
	void invoke("discord_set_enabled", { enabled }).catch(() => {});
}

