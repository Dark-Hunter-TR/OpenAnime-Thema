<script lang="ts">
	// Özel başlık çubuğu. Pencere `decorations: false` ile açıldığı için
	// (tauri.conf.json) sürükleme, küçültme, büyütme ve kapatma işlerini
	// buradan yürütüyoruz.
	//
	// Sürükleme native tarafta: `data-tauri-drag-region` taşıyan bir elemana
	// basıldığında Tauri `start_dragging`'i kendisi çağırıyor. Öznitelik
	// yalnızca olayın HEDEFİNDE aranıyor, bu yüzden düğmeler kendiliğinden
	// hariç kalıyor — onlara ayrıca bir şey eklemek gerekmiyor.

	import { onDestroy, onMount } from "svelte";
	import { fly } from "svelte/transition";
	import { cubicOut } from "svelte/easing";
	import {
		Button,
		IconButton,
		MenuFlyout,
		MenuFlyoutDivider,
		MenuFlyoutItem,
		TextBlock
	} from "fluent-svelte-extra";
	import { openUrl } from "@tauri-apps/plugin-opener";
	import Tooltip from "$lib/components/ui/Tooltip.svelte";
	import { getCurrentWindow } from "@tauri-apps/api/window";

	import Icon from "$lib/components/ui/Icon.svelte";
	import { newYearActive } from "$lib/services/newYear";
	import type { AccountInfo } from "$lib/theme/theme";

	/** Kullanıcının OpenAnime hesabına giriş yapıp yapmadığı. */
	export let loggedIn = false;

	/** Giriş yapılmışsa üst bardaki avatar ve hesap menüsü için bilgiler. */
	export let account: AccountInfo | null = null;
	export let accountLoading = false;
	export let accountError = "";
	export let loggingOut = false;

	/** Giriş yapılmadığında sağdaki "Giriş yap" düğmesinin eylemi. */
	export let onLogin: (() => void) | null = null;

	/** Giriş yapıldığında menüdeki "Hesap ve ayarlar" eylemi. */
	export let onOpenAccount: (() => void) | null = null;

	/** Hesap bilgisi alınamadığında veya güncellenmek istendiğinde yenileme. */
	export let onRefreshAccount: (() => void) | null = null;

	/** Menüdeki "Çıkış yap" eylemi. */
	export let onLogout: (() => void) | null = null;

	/**
	 * Hesap açılır menüsünün açık durumu. Editörde native önizleme webview'i
	 * host içeriğinin üstüne çizildiği için çağıran taraf bu değeri izleyip
	 * menü açıkken önizlemeyi geçici olarak gizleyebilir.
	 */
	export let menuOpen = false;

	const DECORATION_BASE = "https://static.openani.me/avatar-decorations/";

	function str(value: unknown): string {
		return typeof value === "string" ? value : "";
	}

	$: avatar = account ? str(account.avatar) : "";
	$: username = account ? str(account.username) : "";
	$: userId = account ? str(account.id) : "";
	$: decoration =
		account && typeof account.avatarDecoration === "number" && account.avatarDecoration > 0
			? account.avatarDecoration
			: 0;
	$: status = (account?.status ?? null) as { emoji?: unknown; text?: unknown } | null;
	$: statusEmoji = str(status?.emoji);
	$: statusText = str(status?.text);
	$: statusSummary = [statusEmoji, statusText].filter(Boolean).join(" ").trim();

	let failedAvatarUrl = "";
	$: showAvatarImg = !!avatar && avatar !== failedAvatarUrl;
	$: accountTooltip = username || "Hesap";
	$: if (!loggedIn && menuOpen) menuOpen = false;

	function handleMenuOpen() {
		if (loggedIn && !account && !accountLoading && onRefreshAccount) {
			onRefreshAccount();
		}
	}

	function openProfile() {
		if (userId) {
			void openUrl(`https://openani.me/profile/${userId}`);
			return;
		}
		onOpenAccount?.();
	}

	/**
	 * "Geri" oku. `null` ise hiç yok; bir fonksiyon verilirse logonun SOLUNDA
	 * belirir.
	 *
	 * Sitenin kendi üst çubuğu bunu BİREBİR böyle yapıyor (bundle'dan
	 * doğrulandı, `openanime-bzhM1JJJ.js`): ana sayfadayken logo tek başına
	 * bir bağlantı (`homepage-nav`), herhangi bir alt sayfadaysa
	 * (`route.id != "/"`) `fluent:arrow-left-24-regular` oku logonun önüne
	 * `fly({x:-10, duration:300, easing: <cubic-out>})` ile kayarak giriyor.
	 *
	 * Derlenmiş koddaki iz (`xn(e,Tn,{...},!0)` girişte, aynı örnek üstünde
	 * `.run(1)`/`.run(0)` ile yön değiştirilerek çıkışta) tek bir çift yönlü
	 * `transition:` yönergesinin imzası — Svelte'in ayrı `in:`/`out:`
	 * çiftinde ürettiği `create_in_transition`/`create_out_transition`
	 * değil. Aşağıda da bilerek `transition:fly` (tek yönerge) kullanılıyor;
	 * ayrı `in:fly`+`out:fly` görünüşte aynı dursa da yarıda kesilen bir
	 * geçişi TERSİNE çevirmek yerine sıfırdan başlatır.
	 *
	 * Bizde "alt sayfa" karşılığı Editör — Ana Sayfa/Ayarlar/Hakkında'dan
	 * girildiği için oradan geri dönmenin bir yolu olmalı.
	 */
	export let onBack: (() => void) | null = null;

	const appWindow = getCurrentWindow();

	/**
	 * macOS'ta pencere `decorations: true` + `titleBarStyle: "Overlay"` ile
	 * açılıyor (bkz. `tauri.macos.conf.json`), yani sistemin kendi trafik ışıkları
	 * duruyor. Kendi küçült/büyüt/kapat düğmelerimizi orada göstermek onların
	 * ikizini çizmek olurdu; bunun yerine düğmeleri gizleyip sola trafik
	 * ışıklarının kaplayacağı kadar dolgu bırakıyoruz.
	 *
	 * Tespit `navigator` üzerinden: `@tauri-apps/plugin-os` yalnızca bu tek
	 * bilgi için bir eklenti daha eklemeyi gerektirirdi ve WKWebView'in
	 * userAgent'ı bu konuda güvenilir.
	 */
	const isMac = typeof navigator !== "undefined" && /Mac/i.test(navigator.userAgent);

	/** Büyütme düğmesinin ikonu pencerenin gerçek durumunu göstermeli. */
	let maximized = false;

	let unlisten: (() => void) | null = null;

	async function sync() {
		maximized = await appWindow.isMaximized();
	}

	$: hasAccountAction = (loggedIn && (!!onOpenAccount || !!onLogout)) || (!loggedIn && !!onLogin);

	onMount(async () => {
		await sync();
		// Kullanıcı pencereyi kenardan çift tıklayarak ya da Win+Yukarı ile de
		// büyütebiliyor; durumu düğmemizden değil, pencerenin kendisinden
		// öğreniyoruz ki ikon her yolda doğru kalsın.
		unlisten = await appWindow.onResized(sync);
	});

	onDestroy(() => unlisten?.());
</script>

<!-- svelte-ignore a11y-no-static-element-interactions -->
<div class="titlebar" class:mac={isMac} class:new-year={$newYearActive} data-tauri-drag-region>
	<!--
		Üç bölge, sitenin üst barındaki gibi:
		  sol   — geri oku (editörde) + logo + ad + rozet
		  orta  — boş sürükleme alanı
		  sağ   — profil avatarı/menü (veya giriş yap) + ayraç + pencere düğmeleri
	-->
	<div class="brand" data-tauri-drag-region>
		{#if onBack}
			<div class="back-button" transition:fly={{ x: -10, duration: 300, easing: cubicOut }}>
				<Tooltip text="Ana sayfaya dön">
					<IconButton on:click={onBack} aria-label="Ana sayfaya dön">
						<Icon name="back" size={16} />
					</IconButton>
				</Tooltip>
			</div>
		{/if}
		<span class="app-icon-wrap" data-tauri-drag-region>
			<img class="app-icon" src="/app-icon.png" alt="" draggable="false" data-tauri-drag-region />
			{#if $newYearActive}
				<img
					class="ny-holly"
					src="/xmas/ornament.webp"
					alt=""
					aria-hidden="true"
					draggable="false"
				/>
			{/if}
		</span>
		<TextBlock variant="caption">OpenAnime</TextBlock>
		<!-- Sitedeki "Next-Gen" rozetinin karşılığı; stili birebir onunki. -->
		<span class="badge"><TextBlock variant="caption">Tema Editörü</TextBlock></span>
	</div>

	<div class="context" data-tauri-drag-region></div>

	{#if hasAccountAction || !isMac}
		<div class="right-section" data-tauri-drag-region>
			{#if loggedIn && (onOpenAccount || onLogout)}
				<div class="account-menu-anchor">
					<MenuFlyout
						bind:open={menuOpen}
						placement="bottom"
						alignment="end"
						offset={8}
						closeOnSelect
						on:open={handleMenuOpen}
					>
						<Tooltip text={menuOpen ? "" : accountTooltip}>
							<button
								type="button"
								class="avatar-btn"
								class:open={menuOpen}
								aria-label={accountTooltip}
								aria-haspopup="menu"
								aria-expanded={menuOpen}
							>
								<span class="avatar-circle">
									{#if showAvatarImg}
										<img
											class="avatar-img"
											src={avatar}
											alt={username || "Profil"}
											draggable="false"
											on:error={() => (failedAvatarUrl = avatar)}
										/>
									{:else}
										<span class="avatar-fallback">
											<Icon name="person" size={16} />
										</span>
									{/if}
								</span>
								{#if decoration}
									<img
										class="avatar-decoration"
										src={`${DECORATION_BASE}${decoration}.png`}
										alt=""
										aria-hidden="true"
										draggable="false"
									/>
								{/if}
							</button>
						</Tooltip>

						<svelte:fragment slot="flyout">
							<div
								class="account-menu-header"
								role="presentation"
								on:click|stopPropagation
							>
								<span class="menu-avatar-wrap">
									<span class="menu-avatar-circle">
										{#if showAvatarImg}
											<img
												class="avatar-img"
												src={avatar}
												alt=""
												draggable="false"
												on:error={() => (failedAvatarUrl = avatar)}
											/>
										{:else}
											<span class="avatar-fallback">
												<Icon name="person" size={18} />
											</span>
										{/if}
									</span>
									{#if decoration}
										<img
											class="avatar-decoration"
											src={`${DECORATION_BASE}${decoration}.png`}
											alt=""
											aria-hidden="true"
											draggable="false"
										/>
									{/if}
								</span>
								<div class="menu-user-meta">
									<span class="menu-username">
										{username || (accountLoading ? "Yükleniyor…" : "OpenAnime hesabı")}
									</span>
									<span class="menu-subtitle">
										{#if statusSummary}
											{statusSummary}
										{:else if accountError && !account}
											Bilgiler alınamadı
										{:else}
											OpenAnime
										{/if}
									</span>
								</div>
							</div>

							<MenuFlyoutDivider />

							<MenuFlyoutItem on:click={openProfile}>
								<svelte:fragment slot="icon">
									<Icon name="person" size={16} />
								</svelte:fragment>
								Profil
							</MenuFlyoutItem>

							{#if onOpenAccount}
								<MenuFlyoutItem on:click={onOpenAccount}>
									<svelte:fragment slot="icon">
										<Icon name="navSettings" size={16} />
									</svelte:fragment>
									Ayarlar
								</MenuFlyoutItem>
							{/if}

							{#if onRefreshAccount && (!account || accountError)}
								<MenuFlyoutItem disabled={accountLoading} on:click={onRefreshAccount}>
									<svelte:fragment slot="icon">
										<Icon name="refresh" size={16} />
									</svelte:fragment>
									{accountLoading ? "Yenileniyor…" : "Bilgileri yenile"}
								</MenuFlyoutItem>
							{/if}

							{#if onLogout}
								<MenuFlyoutDivider />
								<MenuFlyoutItem
									class="account-menu-logout"
									disabled={loggingOut}
									on:click={onLogout}
								>
									<svelte:fragment slot="icon">
										<Icon name="signOut" size={16} />
									</svelte:fragment>
									{loggingOut ? "Çıkış yapılıyor…" : "Çıkış yap"}
								</MenuFlyoutItem>
							{/if}
						</svelte:fragment>
					</MenuFlyout>
				</div>
			{:else if !loggedIn && onLogin}
				<Tooltip text="OpenAnime hesabına giriş yap">
					<Button
						variant="standard"
						class="account-btn no-ornament"
						on:click={onLogin}
						aria-label="Giriş yap"
					>
						<Icon name="person" size={16} />
						<span class="account-label">Giriş yap</span>
					</Button>
				</Tooltip>
			{/if}

			{#if hasAccountAction && !isMac}
				<span class="controls-divider" aria-hidden="true" data-tauri-drag-region></span>
			{/if}

			{#if !isMac}
				<div class="controls">
					<Tooltip text="Simge durumuna küçült">
						<IconButton on:click={() => appWindow.minimize()} aria-label="Simge durumuna küçült">
							<Icon name="minimize" size={16} />
						</IconButton>
					</Tooltip>

					<Tooltip text={maximized ? "Geri yükle" : "Ekranı kapla"}>
						<IconButton
							on:click={async () => {
								await appWindow.toggleMaximize();
								await sync();
							}}
							aria-label={maximized ? "Geri yükle" : "Ekranı kapla"}
						>
							<Icon name={maximized ? "restore" : "maximize"} size={16} />
						</IconButton>
					</Tooltip>

					<Tooltip text="Kapat">
						<IconButton class="close" on:click={() => appWindow.close()} aria-label="Kapat">
							<Icon name="close" size={16} />
						</IconButton>
					</Tooltip>
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	/* Renk ve tipografi kararları --fds-* token'larından; buradaki tek sabit
	   değer kapatma düğmesinin kırmızısı (aşağıda gerekçesi var).

	   Yerleşim sitenin canlı `.topbar` kuralının birebir aynısı
	   (`openanime-CtLsnAnr.css`, `svelte-1jpbqve` kapsamı):

	     .topbar        { padding: .6rem; position: relative; width: 100%;
	                      z-index: 100; display: flex; align-items: center;
	                      justify-content: space-between;
	                      transition: all var(--fds-control-fast-duration) }
	     .topbar .logo  { display: flex; align-items: center; justify-content: center }
	     .topbar .logo img { margin-left: .75rem; margin-right: 1rem;
	                         width: 1.1rem; height: 1.1rem }
	     #search        { position: absolute; left: 50%; transform: translate(-50%);
	                      width: 40%; z-index: 1 }
	     .header-right  { display: flex; gap: .5rem; align-items: center }

	   Sol kenar çubuğuyla (`NavRail.svelte`) tek bir bütün krom çerçeve
	   oluşturması için aynı acrylic yüzey ve alt kenarlık token'larını
	   kullanıyor; böylece tam genişlikli hero alanı kesintisiz bir L
	   çerçeve içinde duruyor. */
	.titlebar {
		flex: 0 0 auto;
		position: relative;
		width: 100%;
		z-index: 100;
		display: flex;
		align-items: center;
		justify-content: space-between;
		background-color: var(--oa-acrylic-fill);
		background-image: var(--oa-acrylic-tint);
		backdrop-filter: blur(20px);
		-webkit-backdrop-filter: blur(20px);
		border-bottom: 1px solid var(--oa-sidebar-border, var(--fds-card-stroke-default));
		transition: all var(--fds-control-fast-duration);
		/* Sağ dolgu 4px: pencere düğmeleri Windows konvansiyonu gereği
		   köşeye yakın durmalı, .6rem onları içeri kaçırırdı. */
		padding: 0.6rem 4px 0.6rem 0.6rem;
		box-sizing: border-box;
		/* Başlık çubuğu bir sürükleme yüzeyi; metin seçimi imleci burada
		   sürüklemeyi bozuyor. */
		user-select: none;
		-webkit-user-select: none;
	}

	/* macOS: sistemin trafik ışıkları başlık çubuğunun üstüne biniyor
	   (`titleBarStyle: "Overlay"`). 78px onların kapladığı şeritten biraz
	   geniş — logo tam bitişiğine değil, rahat bir boşluktan sonra başlıyor.
	   Sağdaki 4px'lik dar dolgu da kalkıyor: orada artık pencere düğmesi yok,
	   Windows konvansiyonunu macOS'a taşımanın anlamı olmaz. */
	.titlebar.mac {
		padding-left: 78px;
		padding-right: 0.6rem;
	}

	.titlebar.mac .app-icon-wrap {
		margin-left: 0;
	}

	/* Sitenin `.topbar .logo` kuralı. */
	.brand {
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		transition: all var(--fds-control-fast-duration);
	}

	/* Geri oku: logonun soluna, aralarında IconButton'ın kendi dolgusu yeterli
	   boşluğu bıraktığı için ek bir margin gerekmiyor — sitede de böyle. */
	.back-button {
		display: flex;
		align-items: center;
		flex: none;
	}

	/* Sitenin `.topbar .logo img` kuralı: 1.1rem kare, solda .75rem,
	   sağda 1rem boşluk. Yılbaşı çelengi ikonun üstüne bineceği için
	   sarmalayıcı `position: relative`. */
	.app-icon-wrap {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		margin-left: 0.75rem;
		margin-right: 1rem;
		flex: none;
	}

	.app-icon {
		width: 1.1rem;
		height: 1.1rem;
		display: block;
	}

	.ny-holly {
		position: absolute;
		top: -7px;
		left: -10px;
		width: 18px;
		height: 18px;
		object-fit: contain;
		pointer-events: none;
		user-select: none;
		-webkit-user-drag: none;
		filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.35));
		transform: rotate(-12deg);
	}

	/* Sitenin `#badge` kuralının birebir aynısı. */
	.badge {
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0.05rem 0.25rem;
		margin-left: 0.5rem;
		border-radius: var(--fds-control-corner-radius);
		background: linear-gradient(
			135deg,
			hsl(var(--fds-accent-light-1)) 0%,
			var(--fds-accent-default) 100%
		);
		color: var(--fds-text-on-accent-primary);
		flex: none;
	}

	.titlebar.new-year .badge {
		background: linear-gradient(135deg,hsl(var(--fds-accent-light-1)) 0%,var(--fds-accent-default) 100%);
		box-shadow: 0 1px 6px rgba(189, 50, 64, 0.3);
	}

	.badge :global(.text-block) {
		text-transform: uppercase;
		font-size: 10px;
		font-weight: 600;
		letter-spacing: 0.5px;
	}

	/* Orta bölge: boş pencere sürükleme alanı. */
	.context {
		flex: 1 1 auto;
		min-width: 16px;
		align-self: stretch;
	}

	/* Sağ bölge: hesap/giriş düğmesi, ayraç ve pencere kontrolleri. */
	.right-section {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 4px;
		flex: none;
	}

	.account-menu-anchor {
		display: flex;
		align-items: center;
		margin-inline: 2px;
	}

	/* Sitenin üst sağındaki yuvarlak 32px profil avatarı düğmesi. */
	.avatar-btn {
		appearance: none;
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		height: 30px;
		padding: 0;
		border: none;
		border-radius: 999px;
		background: transparent;
		cursor: pointer;
		outline: none;
		overflow: visible;
		transition: transform var(--fds-control-faster-duration)
				var(--fds-control-fast-out-slow-in-easing),
			box-shadow var(--fds-control-faster-duration) ease;
	}

	.avatar-btn:hover .avatar-circle,
	.avatar-btn.open .avatar-circle {
		box-shadow: 0 0 0 2px var(--fds-control-strong-stroke-default);
	}

	.avatar-btn:active {
		transform: scale(0.95);
	}

	.avatar-btn:focus-visible {
		box-shadow: var(--fds-focus-stroke);
	}

	.avatar-circle {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
		border-radius: 999px;
		overflow: hidden;
		background-color: var(--fds-subtle-fill-secondary);
		transition: box-shadow var(--fds-control-faster-duration) ease;
	}

	.avatar-img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
		user-select: none;
		-webkit-user-drag: none;
	}

	.avatar-fallback {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
		color: var(--fds-text-secondary);
	}

	.avatar-decoration {
		position: absolute;
		inset: -12%;
		width: 124%;
		height: 124%;
		pointer-events: none;
		user-select: none;
		-webkit-user-drag: none;
	}

	/* Açılır hesap menüsü */
	.account-menu-anchor :global(.menu-flyout) {
		min-inline-size: 224px;
		max-inline-size: 280px;
	}

	.account-menu-header {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 10px 12px;
		user-select: none;
		cursor: default;
	}

	.menu-avatar-wrap {
		position: relative;
		flex: none;
		width: 36px;
		height: 36px;
	}

	.menu-avatar-circle {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
		border-radius: 999px;
		overflow: hidden;
		background-color: var(--fds-subtle-fill-secondary);
	}

	.menu-user-meta {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 1;
		gap: 1px;
	}

	.menu-username {
		font-size: 13px;
		font-weight: 600;
		line-height: 18px;
		color: var(--fds-text-primary);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.menu-subtitle {
		font-size: 11px;
		line-height: 15px;
		color: var(--fds-text-tertiary);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.account-menu-anchor :global(.menu-flyout-item :is(svg, .icon)) {
		flex: none;
	}

	.account-menu-anchor :global(.menu-flyout-item.account-menu-logout:not(.disabled)) {
		color: var(--error-text, #ff8a8a);
	}

	.account-menu-anchor :global(.menu-flyout-item.account-menu-logout:not(.disabled):hover) {
		background-color: var(--error-bg, rgba(196, 43, 28, 0.16));
		color: var(--error-text, #ff8a8a);
	}

	.titlebar .right-section :global(.button.account-btn) {
		min-block-size: 30px;
		block-size: 30px;
		padding-block: 0;
		padding-inline: 10px;
		gap: 6px;
		background-color: var(--fds-subtle-fill-transparent);
		border-color: transparent;
		color: var(--fds-text-primary);
		font-size: 12px;
		font-weight: 500;
		line-height: 1;
		white-space: nowrap;
	}

	.titlebar .right-section :global(.button.account-btn:hover) {
		background-color: var(--fds-subtle-fill-secondary);
		border-color: transparent;
		color: var(--fds-text-primary);
	}

	.titlebar .right-section :global(.button.account-btn:active) {
		background-color: var(--fds-subtle-fill-tertiary);
		border-color: transparent;
		color: var(--fds-text-secondary);
	}

	.titlebar .right-section :global(.button.account-btn:focus-visible) {
		box-shadow: var(--fds-focus-stroke);
	}

	.titlebar .right-section :global(.button.account-btn .icon) {
		flex: none;
	}

	.controls-divider {
		width: 1px;
		height: 18px;
		background-color: var(--fds-divider-stroke-default);
		margin-inline: 2px;
		flex: none;
	}

	/* Sağdaki pencere düğmeleri: Windows başlık çubuğu konvansiyonu gereği
	   bitişik duruyorlar, aksi hâlde OS kromu gibi görünmezlerdi. */
	.controls {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 2px;
		flex: none;
	}

	/* Kapatma düğmesi: Windows/Fluent konvansiyonu gereği hover'da kırmızı.
	   Bu bilinçli olarak --fds-accent-* DIŞINDA tutuldu — kullanıcının seçtiği
	   vurgu rengi ne olursa olsun "kapat" aynı sistem rengiyle uyarılmalı.
	   Değerler Windows 11'in başlık çubuğu kırmızısı.
	   `:global` şart: sınıf IconButton'ın kök elemanına gidiyor.

	   Seçici zinciri (.titlebar .controls) bilerek uzun: IconButton'ın kendi
	   kuralı `.icon-button:not(.animated):not(:disabled):not(.disabled):hover`
	   ile geliyor ve tek sınıfla yazınca özgüllük eşitleniyor, sıralama da
	   kütüphaneden yana çıkıyordu (hover gri kalıyordu). */
	.titlebar .controls :global(.icon-button.close:hover) {
		background-color: #c42b1c;
		color: #ffffff;
	}

	.titlebar .controls :global(.icon-button.close:active) {
		background-color: #b22a1d;
		color: #ffffff;
	}

	/* Dar pencerelerde marka, giriş düğmesi ve pencere kontrollerinin
	   çakışmaması için metinleri ve dolguları sadeleştir. */
	@media (max-width: 760px) {
		.account-label {
			display: none;
		}

		.titlebar .right-section :global(.button.account-btn) {
			padding-inline: 7px;
			min-inline-size: 30px;
		}
	}
</style>
