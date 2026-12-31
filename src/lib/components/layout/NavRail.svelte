<script lang="ts">
	/**
	 * OpenAnime Theme Editor Sol Kenar Çubuğu (Sidebar / NavRail).
	 *
	 * openani.me sitesinin canlı sidebar yapısı (`.sidebar.svelte-vlp10v` +
	 * `.list-item.svelte-5v8lrk`) ile birebir görsel ve animasyon uyumu:
	 *
	 *   - Genişlik: Sabit 72px.
	 *   - Yerleşim: Flexbox space-between, #top en üstte, #bottom en altta
	 *     (margin-bottom: 12px), gruplar arası boşluk 4px.
	 *   - Buton Kutusu: 64px x 59.2px, taşan kısmı kırpılır.
	 *   - Aktif Gösterge: Sol kenarda 4px x 24px, 3px köşe yarıçaplı accent çubuk.
	 *     Seçiliyken dikey olarak büyür (167ms), basılıyken scaleY(0.625) olur.
	 *   - Zemin: Hover/seçili subtle-fill-secondary, seçili ayrıca
	 *     control-solid-fill-default + 167ms `strong-fill-disabled` geçişi;
	 *     basılıyken subtle-fill-tertiary.
	 *   - İkonlar: Ana Sayfa ve Ayarlar openani.me'deki Lottie animasyonu
	 *     (basılı tutunca 8. karede çerçeve, bırakınca doldurulmuş ikona morph);
	 *     Editör ve Hakkında statik regular/filled Fluent ikonu (24px, accent renk).
	 *   - Etiket: Seçiliyken DOM'dan kaldırılır; giriş/çıkış Svelte `fade` ile
	 *     `--fds-control-faster-duration` (83ms) sürer.
	 *   - Eylem Düğmeleri: `onImportGithub`, `onOpenCss`, `onImportPackage`
	 *     callback'leri verildiğinde üst grupta "Ana Sayfa" ve "Editör"ün
	 *     ardından aynı `.list-item` ölçü/stilleriyle gösterilir. Gezinme
	 *     olmadıkları için seçili durum ve accent çubuk taşımazlar; etiketleri
	 *     her zaman görünür kalır (ikon 12px alt boşlukla, etiket altta).
	 *
	 * `prefers-reduced-motion: reduce` altında `--fds-control-*` süreleri `0ms`
	 * olabildiği için sidebar süreleri JS'te normal değerlere düşülerek okunur
	 * (bkz. `motion.ts`) ve yerel `--oa-nav-*` değişkenleriyle CSS'e verilir.
	 *
	 * Ölçüler `rem` yerine px: uygulamanın kök (`html`) font-size'ı fluent
	 * token'ıyla 14px'e sabit; sitenin kökü 16px. `4.5rem` sitede 72px iken
	 * burada 63px'e düşüp 64px'lik Lottie ikonunu yatayda kırpıyordu.
	 */
	import { fade } from "svelte/transition";
	import homeAnimation from "$lib/assets/lottie/home.json";
	import settingsAnimation from "$lib/assets/lottie/settings.json";
	import NavLottieIcon from "$lib/components/layout/NavLottieIcon.svelte";
	import { navMotionDurations } from "$lib/components/layout/navLottie";
	import Icon from "$lib/components/ui/Icon.svelte";
	import type { IconName } from "$lib/components/ui/icons";
	import { readCssTokenDurationMs } from "$lib/components/ui/motion";
	import Tooltip from "$lib/components/ui/Tooltip.svelte";
	import type { NavId } from "$lib/services/nav";

	interface NavEntry {
		id: NavId;
		label: string;
		icon: IconName;
		iconOn: IconName;
		hint: string;
		/** Varsa site gibi Lottie animasyonlu ikon; yoksa statik Fluent ikonu. */
		animation?: unknown;
	}

	interface NavAction {
		id: string;
		label: string;
		ariaLabel: string;
		hint: string;
		icon: IconName;
		run: () => void;
	}

	export let current: NavId = "home";
	export let aboutOpen = false;
	export let onNavigate: (id: NavId) => void;
	export let onOpenAbout: () => void;
	/**
	 * Üst grupta "Ana Sayfa" ve "Editör"ün ardından gösterilen içe aktarma
	 * eylemleri. Verilmeyen (null) callback'lerin düğmesi kullanıcıya
	 * gösterilmez; ana ekran dışında prop geçilmediğinde sidebar sade kalır.
	 */
	export let onImportGithub: (() => void) | null = null;
	export let onOpenCss: (() => void) | null = null;
	export let onImportPackage: (() => void) | null = null;

	const { fastMs, fasterMs } = navMotionDurations(readCssTokenDurationMs);

	const TOP: NavEntry[] = [
		{
			id: "home",
			label: "Ana Sayfa",
			icon: "navHome",
			iconOn: "navHomeOn",
			hint: "Kayıtlı temalar ve yeni tema oluşturma",
			animation: homeAnimation
		},
		{
			id: "editor",
			label: "Editör",
			icon: "navEditor",
			iconOn: "navEditorOn",
			hint: "Açık temayı düzenle"
		}
	];

	const BOTTOM: NavEntry[] = [
		{
			id: "about",
			label: "Hakkında",
			icon: "navAbout",
			iconOn: "navAboutOn",
			hint: "OpenAnime hakkında"
		},
		{
			id: "settings",
			label: "Ayarlar",
			icon: "navSettings",
			iconOn: "navSettingsOn",
			hint: "Uygulama ayarları",
			animation: settingsAnimation
		}
	];

	/**
	 * Yalnızca callback'i verilen eylemler düğmeye dönüşür. Sıralama üst
	 * gruptaki klasik gezinme öğelerinin ("Ana Sayfa", "Editör") ardından
	 * gelir; `filter` sayesinde null olanlar DOM'a hiç girmez.
	 */
	$: actions = [
		onImportGithub && {
			id: "import-github",
			label: "GitHub",
			ariaLabel: "GitHub'dan içe aktar",
			hint: "GitHub'dan içe aktar",
			icon: "github" as IconName,
			run: onImportGithub
		},
		onOpenCss && {
			id: "open-css",
			label: "CSS aç",
			ariaLabel: "CSS dosyası aç…",
			hint: "CSS dosyası aç…",
			icon: "open" as IconName,
			run: onOpenCss
		},
		onImportPackage && {
			id: "import-package",
			label: "Paket",
			ariaLabel: "Tema paketi içe aktar…",
			hint: "Tema paketi içe aktar…",
			icon: "box" as IconName,
			run: onImportPackage
		}
	].filter((action): action is NavAction => action !== null);

	/**
	 * Hiçbir giriş devre dışı değil — Editör dâhil. Açık tema yoksa
	 * `+page.svelte` "ne yapmak istersiniz?" seçicisini açıyor (yeni tema /
	 * GitHub'dan içe aktar / CSS dosyası aç); düğmeyi kapalı göstermek
	 * kullanıcıya nasıl açılacağını göstermezdi.
	 */
	function go(entry: NavEntry) {
		if (entry.id === "about") {
			onOpenAbout();
			return;
		}
		onNavigate(entry.id);
	}
</script>

<nav
	class="sidebar no-select"
	style="--oa-nav-fast-duration: {fastMs}ms; --oa-nav-faster-duration: {fasterMs}ms"
>
	<div id="top" class="group" role="group">
		{#each TOP as entry (entry.id)}
			{@const selected = aboutOpen ? false : current === entry.id}
			<button
				type="button"
				class="list-item no-select"
				class:selected
				aria-label={entry.label}
				on:click={() => go(entry)}
			>
				<span class="text-block type-body">
					{#if entry.animation}
						<NavLottieIcon {selected} json={entry.animation} />
					{:else}
						<Icon name={selected ? entry.iconOn : entry.icon} size={24} />
					{/if}
					{#if !selected}
						<div id="label" transition:fade={{ duration: fasterMs }}>
							<span class="text-block type-caption text-tertiary" style="font-size: 10px;"
								>{entry.label}</span
							>
						</div>
					{/if}
				</span>
			</button>
		{/each}
		{#if actions.length > 0}
			<div class="group-divider" aria-hidden="true"></div>
		{/if}
		{#each actions as action (action.id)}
			<Tooltip text={action.hint} placement="right">
				<button
					type="button"
					class="list-item action-item no-select"
					aria-label={action.ariaLabel}
					on:click={() => action.run()}
				>
					<span class="text-block type-body">
						<Icon name={action.icon} size={24} />
						<div id="label">
							<span class="text-block type-caption text-tertiary" style="font-size: 10px;"
								>{action.label}</span
							>
						</div>
					</span>
				</button>
			</Tooltip>
		{/each}
	</div>

	<div id="bottom" class="group" role="group">
		{#each BOTTOM as entry (entry.id)}
			{@const selected = aboutOpen ? entry.id === "about" : current === entry.id}
			<button
				type="button"
				class="list-item no-select"
				class:selected
				aria-label={entry.label}
				on:click={() => go(entry)}
			>
				<span class="text-block type-body">
					{#if entry.animation}
						<NavLottieIcon {selected} json={entry.animation} />
					{:else}
						<Icon name={selected ? entry.iconOn : entry.icon} size={24} />
					{/if}
					{#if !selected}
						<div id="label" transition:fade={{ duration: fasterMs }}>
							<span class="text-block type-caption text-tertiary" style="font-size: 10px;"
								>{entry.label}</span
							>
						</div>
					{/if}
				</span>
			</button>
		{/each}
	</div>
</nav>

<style>
	.sidebar {
		box-sizing: border-box;
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: space-between;
		min-width: 72px;
		max-width: 72px;
		height: 100%;
		flex: 0 0 auto;
		z-index: 10;
		transition: all var(--oa-nav-fast-duration, 167ms);
		background-color: var(--oa-acrylic-fill);
		background-image: var(--oa-acrylic-tint);
		backdrop-filter: blur(20px);
		-webkit-backdrop-filter: blur(20px);
		border-right: 1px solid var(--oa-sidebar-border, var(--fds-card-stroke-default));
		user-select: none;
		-webkit-user-select: none;
	}

	.group {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		margin: 0;
		padding: 0;
		width: 100%;
	}

	.group-divider {
		width: 32px;
		height: 1px;
		background-color: var(--fds-divider-stroke-default);
		margin: 4px 0;
		flex: 0 0 auto;
	}

	/* openani.me canlı CSS kuralı: #bottom { margin-bottom: .75rem } */
	#bottom {
		margin-bottom: 12px;
	}

	/* Genel `.list-item` (openani.me `svelte-5v8lrk`) zemin/durum kuralları */
	.list-item {
		box-sizing: border-box;
		position: relative;
		display: flex;
		align-items: center;
		flex: 0 0 auto;
		background-color: var(--fds-subtle-fill-transparent);
		border-radius: var(--fds-control-corner-radius);
		color: var(--fds-text-primary);
		cursor: default;
		outline: none;
		text-decoration: none;
		white-space: nowrap;
		user-select: none;
		-webkit-user-select: none;
		transition: var(--oa-nav-faster-duration, 83ms) ease background;
	}

	.list-item:hover,
	.list-item.selected {
		background-color: var(--fds-subtle-fill-secondary);
	}

	.list-item:active {
		background-color: var(--fds-subtle-fill-tertiary);
		color: var(--fds-text-secondary);
	}

	.list-item:focus-visible {
		box-shadow: var(--fds-focus-stroke);
	}

	/* Sol kenar aktif çubuğu (4px x 24px; opacity anlık, boyu transform ile) */
	.list-item::before {
		content: "";
		position: absolute;
		inset-inline-start: 0;
		inline-size: 4px;
		block-size: 24px;
		border-radius: 3px;
		background-color: var(--fds-accent-default);
		opacity: 0;
		transform: scaleY(0);
		transition: transform var(--oa-nav-fast-duration, 167ms)
			var(--fds-control-fast-out-slow-in-easing);
	}

	.list-item.selected::before {
		opacity: 1;
		transform: scaleY(1);
	}

	.list-item:active::before {
		transform: scaleY(0.625);
	}

	/* Sidebar butonu (openani.me `.sidebar a`) */
	.list-item {
		width: 64px;
		height: 59.2px;
		padding-inline: 0;
		justify-content: center;
		margin: 0;
		overflow: hidden;
		border: none;
		font: inherit;
		line-height: 20px;
	}

	.sidebar .list-item::before {
		block-size: 24px;
		inline-size: 4px;
	}

	/* Seçili zemin (#454545 / var(--fds-control-solid-fill-default)) */
	.sidebar .list-item.selected {
		background-color: var(--fds-control-solid-fill-default);
		animation: oa-nav-selected-background var(--oa-nav-fast-duration, 167ms);
	}

	@keyframes oa-nav-selected-background {
		0% {
			background-color: var(--fds-control-strong-fill-disabled);
		}
		to {
			background-color: var(--fds-control-solid-fill-default);
		}
	}

	.sidebar .list-item > span {
		display: flex !important;
		justify-content: center;
		align-items: center;
		flex-direction: column;
		min-width: 24px;
		min-height: 24px;
		color: var(--fds-text-tertiary) !important;
		transition: color var(--oa-nav-faster-duration, 83ms) ease;
	}

	/* Statik ikonlar (Editör / Hakkında): regular → filled, accent renk */
	.sidebar .list-item :global(.icon) {
		margin-bottom: 12px;
		transition: margin-bottom var(--oa-nav-fast-duration, 167ms)
			var(--fds-control-fast-out-slow-in-easing);
	}

	.sidebar .list-item.selected :global(.icon) {
		margin-bottom: 0;
		color: var(--fds-accent-default);
	}

	.sidebar .list-item #label {
		position: absolute;
		bottom: 4px;
		pointer-events: none;
	}

	.sidebar .list-item #label span {
		display: inline-block;
		margin: 0;
		padding: 0;
		font-family: var(--fds-font-family-small);
		font-size: 10px;
		font-weight: 400;
		line-height: 16px;
		letter-spacing: normal;
		color: var(--fds-text-tertiary) !important;
	}

	/* Eylem düğmeleri gezinme değil: seçili durum/accent çubuk olmaz, etiket
	   her zaman görünür kalır ve tek satırda taşmadan durur. */
	.sidebar .list-item.action-item {
		cursor: pointer;
	}

	.sidebar .list-item.action-item::before {
		display: none;
	}

	.sidebar .list-item.action-item #label span {
		white-space: nowrap;
	}
</style>
