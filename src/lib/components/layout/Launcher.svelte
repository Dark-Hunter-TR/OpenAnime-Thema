<script lang="ts">
	/**
	 * Ana ekran.
	 *
	 * Uygulama artık doğrudan editöre düşmüyor; önce burası açılıyor.
	 * Düzen openani.me'nin kendi sayfa iskeletini izliyor: geniş bir dış boşluk
	 * (site `2.5rem` kullanıyor), üstte başlık, altında `gap: 2rem` ile ayrılmış
	 * bölümler ve her bölümün kendi içinde `gap: .5rem`.
	 */
	import {
		Button,
		ContentDialog,
		IconButton,
		MenuFlyout,
		MenuFlyoutDivider,
		MenuFlyoutItem,
		TextBlock,
		TextBox
	} from "fluent-svelte-extra";
	import Tooltip from "$lib/components/ui/Tooltip.svelte";
	import { unclip } from "$lib/services/unclip";

	import Icon from "$lib/components/ui/Icon.svelte";
	import { isEnter } from "$lib/services/events";
	import { formatUpdated, type ProjectSummary } from "$lib/services/projects";
	import { newYearActive, newYearTargetYear, seasonalImage } from "$lib/services/newYear";

	export let projects: ProjectSummary[] = [];
	export let onOpen: (id: string) => void;
	/** Sıfırdan yeni tema oluşturma eylemi (hero CTA ve normal modda üst satır). */
	export let onCreate: (() => void) | null = null;
	/** Kayıtlı bir projeyi editöre girmeden tema paketi olarak dışa aktarmayı açar. */
	export let onExportPackage: (id: string) => void;
	export let onRename: (id: string, name: string) => void;
	export let onDelete: (id: string) => void;
	export let onSetCover: (id: string) => void;
	export let onRemoveCover: (id: string) => void;
	export let onExportCss: (id: string) => void;

	// --- Kart önizlemesi -----------------------------------------------------
	// Kartta temanın gerçek accent rengini, sitenin gerçek zemin renginin
	// üstünde gösteriyoruz. Değerler uydurma değil: fluent-svelte-extra'nın
	// `--fds-solid-background-base` varsayılanları (bkz. PLAN.md §2.5).
	// "Sistem" modunda uygulamanın kendi zeminini kullanıyoruz ki kart
	// gerçekten sistemin o anki tercihini yansıtsın.
	const SURFACE: Record<string, string> = {
		light: "hsl(0, 0%, 100%)",
		dark: "hsl(0, 0%, 13%)",
		system: "var(--fds-solid-background-base)"
	};

	const accentCss = (accent: [number, number, number]) =>
		`hsl(${accent[0]}, ${accent[1]}%, ${accent[2]}%)`;

	const MODE_LABEL: Record<string, string> = {
		light: "Açık",
		dark: "Koyu",
		system: "Sistem"
	};

	// --- Yeniden adlandırma / silme -----------------------------------------
	let renaming: ProjectSummary | null = null;
	let renameValue = "";

	function startRename(project: ProjectSummary) {
		renaming = project;
		renameValue = project.name;
	}

	function confirmRename() {
		if (!renaming) return;
		const name = renameValue.trim();
		// Boş ada izin vermiyoruz; diyalog açık kalsın ki kullanıcı düzeltsin.
		if (!name) return;
		onRename(renaming.id, name);
		renaming = null;
	}

	let deleting: ProjectSummary | null = null;

	function confirmDelete() {
		if (!deleting) return;
		onDelete(deleting.id);
		deleting = null;
	}

	$: nyYear = newYearTargetYear();
</script>

<div class="page" use:unclip>
	{#if $newYearActive}
		<!-- Yılbaşı afişi: openani.me'nin yılbaşı hero görseli + Antigravity
		     tarzı cam hap/ortam ışıması + Claude tarzı serif başlık. Tam genişlikte
		     (kenardan kenara) ve alttaki sayfa zeminine kesintisiz geçişli. -->
		<section class="ny-hero" aria-label="Yeni yıl">
			<img class="ny-art" src="/new-year/hero-desktop.webp" alt="" draggable="false" />
			<div class="ny-scrim"></div>
			<div class="ny-copy">
				<span class="ny-pill">
					<img src="/xmas/ornament.webp" alt="" draggable="false" />
					Yeni Yıl {nyYear}
				</span>
				<h1 class="ny-title">Yeni yıl, yeni temalar</h1>
				<p class="ny-text">
					OpenAnime'nin yılbaşı havasını kendi temanla yakala. Kayıtlı bir temayı aç,
					sıfırdan yeni bir tane oluştur ya da GitHub'dan içe aktar.
				</p>
				{#if onCreate}
					<button type="button" class="ny-cta" on:click={onCreate}>
						<Icon name="add" size={16} />
						<span>Yeni tema oluştur</span>
					</button>
				{/if}
			</div>
		</section>
	{/if}

	<div class="content" class:content-with-hero={$newYearActive}>
		{#if !$newYearActive}
			<header class="head">
				<TextBlock variant="title">Ana Sayfa</TextBlock>
				<TextBlock variant="body" class="text-secondary">
					Kayıtlı bir temayı açın, sıfırdan yeni bir tane oluşturun ya da GitHub'dan içe aktarın.
				</TextBlock>
			</header>
		{/if}

		<section class="section">
		<div class="row-between">
			<TextBlock variant="bodyStrong">
				Kayıtlı temalar{projects.length ? ` (${projects.length})` : ""}
			</TextBlock>
			{#if !$newYearActive && onCreate}
				<Button variant="accent" class="no-ornament" on:click={onCreate}>
					<Icon name="add" size={16} /><span class="gap">Yeni tema oluştur</span>
				</Button>
			{/if}
		</div>

		{#if projects.length === 0}
			<!--
				Boş durum: kullanıcıyı suçlamayan, tek bir sonraki adım öneren metin.
				Yapı sitenin boş durum bileşenlerinin aynısı (`.notification-empty-wrap`):
				dikey flex, ortalanmış, `gap: .5rem`, 48px'lik üçüncül renkte ikon,
				`type-body-strong` başlık ve `type-caption` + ikincil renkte açıklama.
			-->
			<div class="empty">
				<!-- Güncel Setsuki maskotu (openani.me'nin boş durum görseli);
				     yılbaşında CSS/store üzerinden Noel şapkalı xmas/pen.webp'e döner. -->
				<img
					class="empty-mascot"
					src={seasonalImage("chibiPen", $newYearActive)}
					alt=""
					draggable="false"
				/>
				<TextBlock variant="bodyStrong">Henüz kayıtlı tema yok</TextBlock>
				<TextBlock variant="caption" class="text-secondary">
					Bir tema oluşturup editörde "Projeyi kaydet" dediğinizde burada listelenir.
				</TextBlock>
			</div>
		{:else}
			<div class="grid">
				{#each projects as project (project.id)}
					<div class="card">
						<!--
							Kartın gövdesi tek bir düğme: tıklanınca proje kaldığı
							yerden açılıyor. Menü düğmesi kasıtlı olarak bu düğmenin
							DIŞINDA — iç içe düğme geçersiz HTML olurdu ve klavyeyle
							gezinirken menüye hiç ulaşılamazdı.
						-->
						<button class="card-main" on:click={() => onOpen(project.id)}>
							<span
								class="preview"
								style="background: {SURFACE[project.mode] ?? SURFACE.dark}"
							>
								{#if project.coverImage}
									<img class="preview-cover" src={project.coverImage} alt="" />
								{:else}
									<span class="preview-bar" style="background: {accentCss(project.accent)}"></span>
									<span class="preview-dot" style="background: {accentCss(project.accent)}"></span>
								{/if}
							</span>
							<span class="card-text">
								<!-- Tarih/kaynak bilgisi üçüncül renkte: sitede de mod ve
								     süre bilgisi `.text-tertiary` taşıyor. -->
								<TextBlock variant="bodyStrong">{project.name}</TextBlock>
								<TextBlock variant="caption" class="text-tertiary">
									{MODE_LABEL[project.mode] ?? project.mode} · {formatUpdated(project.updatedAt)}
								</TextBlock>
								{#if project.source}
									<TextBlock variant="caption" class="text-tertiary">
										GitHub'dan içe aktarıldı
									</TextBlock>
								{/if}
							</span>
						</button>

						<div class="card-menu">
							<MenuFlyout placement="bottom" alignment="end" closeOnSelect>
								<Tooltip text="Proje işlemleri">
									<IconButton aria-label="{project.name} için işlemler">
										<Icon name="more" size={16} />
									</IconButton>
								</Tooltip>
								<svelte:fragment slot="flyout">
									<MenuFlyoutItem on:click={() => onOpen(project.id)}>Aç</MenuFlyoutItem>
									<MenuFlyoutItem on:click={() => startRename(project)}>
										Yeniden adlandır…
									</MenuFlyoutItem>
									<MenuFlyoutDivider />
									<MenuFlyoutItem on:click={() => onExportCss(project.id)}>
										CSS olarak kaydet…
									</MenuFlyoutItem>
									<MenuFlyoutItem on:click={() => onExportPackage(project.id)}>
										Tema paketi olarak dışa aktar…
									</MenuFlyoutItem>
									<MenuFlyoutItem on:click={() => onSetCover(project.id)}>
										{project.coverImage ? "Kapak görselini değiştir…" : "Kapak görseli ekle…"}
									</MenuFlyoutItem>
									{#if project.coverImage}
										<MenuFlyoutItem on:click={() => onRemoveCover(project.id)}>
											Kapak görselini kaldır
										</MenuFlyoutItem>
									{/if}
									<MenuFlyoutDivider />
									<MenuFlyoutItem on:click={() => (deleting = project)}>Sil…</MenuFlyoutItem>
								</svelte:fragment>
							</MenuFlyout>
						</div>
					</div>
				{/each}
			</div>
		{/if}
		</section>
	</div>
</div>

<!-- --- Yeniden adlandırma ---------------------------------------------- -->
<ContentDialog open={renaming !== null} title="Yeniden adlandır" size="standard">
	<!-- svelte-ignore a11y-label-has-associated-control -->
	<label>
		<TextBlock variant="caption">Proje adı</TextBlock>
		<TextBox
			bind:value={renameValue}
			clearButton={false}
			on:keydown={(e) => isEnter(e) && confirmRename()}
		/>
	</label>

	<svelte:fragment slot="footer">
		<Button variant="accent" disabled={!renameValue.trim()} on:click={confirmRename}>Kaydet</Button>
		<Button on:click={() => (renaming = null)}>Vazgeç</Button>
	</svelte:fragment>
</ContentDialog>

<!-- --- Silme onayı ------------------------------------------------------ -->
<ContentDialog open={deleting !== null} title="Proje silinsin mi?" size="standard">
	<TextBlock>
		<strong>{deleting?.name}</strong> kalıcı olarak silinecek. Bu işlem geri alınamaz.
	</TextBlock>
	<TextBlock variant="caption">
		Daha önce dışa aktardığınız .css dosyaları bundan etkilenmez.
	</TextBlock>

	<svelte:fragment slot="footer">
		<Button variant="accent" on:click={confirmDelete}>
			<Icon name="remove" size={14} /><span class="gap">Evet, sil</span>
		</Button>
		<Button on:click={() => (deleting = null)}>Vazgeç</Button>
	</svelte:fragment>
</ContentDialog>

<style>
	/* Görsel karar yok: tüm renk / kenarlık / yarıçap / gölge değerleri
	   --fds-* token'larından. Buradaki her şey yerleşim ve sitenin kendi
	   boşluk ölçekleri (dış boşluk 2.5rem, bölümler arası 2rem, bölüm içi
	   .5rem — openani.me'nin Ayarlar sayfasından ölçüldü). */
	.page {
		box-sizing: border-box;
		height: 100%;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 0;
		padding: 0;
		background-color: var(--fds-solid-background-base);
	}

	.content {
		display: flex;
		flex-direction: column;
		gap: 2rem;
		padding: 2.5rem;
	}

	.content.content-with-hero {
		padding-top: 1.5rem;
	}

	.head {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.ny-hero {
		position: relative;
		flex: 0 0 auto;
		display: flex;
		align-items: center;
		width: 100%;
		/* Tam genişlikte hero: altındaki "Kayıtlı temalar" bölümünü de görünür
		   bırakacak yükseklikte. */
		height: clamp(340px, 52vh, 580px);
		overflow: hidden;
		background-color: #0a1530;
		isolation: isolate;
	}

	.ny-art {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		/* Yılbaşı hero görselinin üst bandını (ay, aurora, Noel şapkalı
		   Setsuki) göster; alt köy manzarası kırpılabilir. */
		object-position: center 20%;
		display: block;
		z-index: -2;
	}

	.ny-scrim {
		position: absolute;
		inset: 0;
		z-index: -1;
		background:
			linear-gradient(
				180deg,
				rgba(7, 14, 34, 0.25) 0%,
				rgba(7, 14, 34, 0) 18%
			),
			linear-gradient(
				0deg,
				var(--fds-solid-background-base) 0%,
				var(--fds-solid-background-base) 2%,
				transparent 40%
			),
			linear-gradient(
				90deg,
				rgba(7, 14, 34, 0.88) 0%,
				rgba(7, 14, 34, 0.64) 34%,
				rgba(7, 14, 34, 0.18) 60%,
				rgba(7, 14, 34, 0) 80%
			);
	}

	.ny-copy {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 10px;
		max-width: min(56%, 560px);
		padding: 40px 2.5rem;
		color: #ffffff;
	}

	.ny-pill {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 3px 11px 3px 4px;
		border-radius: 999px;
		background: rgba(9, 19, 44, 0.52);
		border: 1px solid rgba(187, 226, 255, 0.3);
		backdrop-filter: blur(8px);
		-webkit-backdrop-filter: blur(8px);
		color: #d8ecff;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 1.2px;
		text-transform: uppercase;
	}

	.ny-pill img {
		width: 20px;
		height: 20px;
		object-fit: contain;
	}

	/* openani.me'nin yılbaşı başlığı ile birebir: Shantell Sans Variable,
	   700, 40px / 1.15 (mobilde 30px). */
	.ny-title {
		margin: 0;
		font-family: "Shantell Sans Variable", var(--fds-font-family-display);
		font-size: 40px;
		font-weight: 700;
		line-height: 1.15;
		letter-spacing: 0;
		text-wrap: balance;
		text-shadow: 0 2px 14px rgba(0, 0, 0, 0.45);
	}

	.ny-text {
		margin: 0;
		max-width: 44ch;
		font-size: 14px;
		line-height: 1.45;
		color: #deeaf7;
		text-wrap: balance;
		text-shadow: 0 1px 5px rgba(0, 0, 0, 0.45);
	}

	/* openani.me'nin hero CTA düğmesi ("Etkinliğe git") ile aynı sakin,
	   cam görünümlü stil. */
	.ny-cta {
		appearance: none;
		display: inline-flex;
		align-items: center;
		gap: 8px;
		margin-top: 8px;
		padding: 8px 18px;
		border-radius: var(--fds-control-corner-radius);
		border: 1px solid rgba(255, 255, 255, 0.22);
		background: rgba(255, 255, 255, 0.14);
		backdrop-filter: blur(10px);
		-webkit-backdrop-filter: blur(10px);
		color: #ffffff;
		font: inherit;
		font-size: 13px;
		font-weight: 500;
		line-height: 1.2;
		cursor: pointer;
		transition: background var(--fds-control-faster-duration) ease,
			border-color var(--fds-control-faster-duration) ease,
			transform var(--fds-control-faster-duration)
				var(--fds-control-fast-out-slow-in-easing);
	}

	.ny-cta:hover {
		background: rgba(255, 255, 255, 0.24);
		border-color: rgba(255, 255, 255, 0.34);
	}

	.ny-cta:active {
		background: rgba(255, 255, 255, 0.18);
		transform: scale(0.97);
	}

	.ny-cta:focus-visible {
		outline: none;
		box-shadow: var(--fds-focus-stroke);
	}

	@media (max-width: 760px) {
		.ny-hero {
			height: clamp(280px, 46vh, 400px);
		}

		.ny-copy {
			max-width: 100%;
			padding: 20px 1.25rem;
		}

		.content {
			padding: 1.5rem 1.25rem 2rem;
		}

		.content.content-with-hero {
			padding-top: 1.25rem;
		}

		.ny-title {
			font-size: 30px;
		}

		.ny-scrim {
			background:
				linear-gradient(
					180deg,
					rgba(7, 14, 34, 0.25) 0%,
					rgba(7, 14, 34, 0) 18%
				),
				linear-gradient(
					0deg,
					var(--fds-solid-background-base) 0%,
					var(--fds-solid-background-base) 2%,
					transparent 42%
				),
				linear-gradient(
					90deg,
					rgba(7, 14, 34, 0.92) 0%,
					rgba(7, 14, 34, 0.66) 55%,
					rgba(7, 14, 34, 0.22) 100%
				);
		}
	}

	.section {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.row-between {
		display: flex;
		justify-content: space-between;
		align-items: center;
	}

	/* Kart ızgarası: sabit sütun sayısı yok; pencere daraldıkça kartlar
	   kendiliğinden alt satıra iniyor. */
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
		gap: 12px;
	}

	/* Sitenin `.card-wrapper` kartı: `overlay-corner-radius`, hover'da
	   `translateY(-2px)` + `--fds-flyout-shadow`. Süre kart hover'ı için
	   250ms (`--fds-control-normal-duration`), easing `cubic-bezier(0,0,0,1)`.
	   Sitenin kendi kuralı `transition: transform .2s` diyor; aradaki 50ms'yi
	   şartnamedeki ölçeğe yuvarlıyoruz ki uygulamada tek bir süre tablosu
	   olsun. */
	.card {
		position: relative;
		border-radius: var(--fds-overlay-corner-radius);
		background-color: var(--fds-card-background-default);
		border: 1px solid var(--fds-card-stroke-default);
		box-shadow: var(--fds-card-shadow);
		/* `overflow: hidden` BİLEREK burada değil: `.card-menu`'nün açılır menüsü
		   de bu kartın bir çocuğu ve menü kartın altına taşacak kadar uzunsa
		   (CSS/kapak görseli eylemleri eklendikten sonra artık öyle) burada
		   kesilip görünmez olurdu. Köşe yuvarlaklığının klibi yerine, ona
		   gerçekten ihtiyacı olan tek şeye — `.card-main`'in hover dolgusuna —
		   taşındı. */
		transition: transform var(--fds-control-normal-duration)
				var(--fds-control-fast-out-slow-in-easing),
			box-shadow var(--fds-control-normal-duration) var(--fds-control-fast-out-slow-in-easing);
	}

	.card:hover {
		transform: translateY(-2px);
		box-shadow: var(--fds-flyout-shadow);
	}

	/* Kartın tıklanabilir gövdesi. Zemini şeffaf: kartın kendi yüzeyi görünsün.
	   Köşe yuvarlaklığı ve klip burada — `.card` yerine — çünkü kesilmesi
	   gereken tek şey bu (hover dolgusu, kapak görseli); menü kartın DIŞINDA. */
	.card-main {
		appearance: none;
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px;
		border: none;
		border-radius: var(--fds-overlay-corner-radius);
		overflow: hidden;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.card-main:hover {
		background-color: var(--fds-subtle-fill-secondary);
	}

	.card-main:active {
		background-color: var(--fds-subtle-fill-tertiary);
	}

	.card-main:focus-visible {
		outline: none;
		box-shadow: var(--fds-focus-stroke);
	}

	/* Mini önizleme: temanın zemini + accent rengi. */
	.preview {
		position: relative;
		display: block;
		height: 76px;
		border-radius: var(--fds-control-corner-radius);
		border: 1px solid var(--fds-control-stroke-default);
		overflow: hidden;
	}

	.preview-bar {
		position: absolute;
		left: 10px;
		top: 12px;
		width: 3px;
		height: 16px;
		border-radius: 3px;
	}

	.preview-dot {
		position: absolute;
		left: 24px;
		top: 14px;
		width: 44px;
		height: 12px;
		border-radius: var(--fds-control-corner-radius);
	}

	.preview-cover {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}

	.card-text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		/* Uzun proje adı kartı genişletmesin. */
		min-width: 0;
	}

	/* Menü düğmesi kartın sağ üstünde; gövde düğmesinin dışında. */
	.card-menu {
		position: absolute;
		top: 6px;
		right: 6px;
	}

	/* Sitenin `.notification-empty-wrap` / `.mobile-notification-empty`
	   kuralları: dikey flex, ortalanmış, `gap: .5rem`, üstte `2rem` boşluk.
	   Çerçeve YOK — sitenin boş durumları çizgisiz. */
	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
		margin-top: 2rem;
		text-align: center;
	}

	/* Boş durumdaki Setsuki maskotu: openani.me'nin güncel boş durum görseli
	   (`setsuki/chibi/pen.png`; yılbaşında `xmas/pen.webp`). */
	.empty-mascot {
		width: 150px;
		max-width: 46%;
		height: auto;
		object-fit: contain;
		user-select: none;
		pointer-events: none;
		-webkit-user-drag: none;
		filter: drop-shadow(0 8px 18px rgba(0, 0, 0, 0.22));
	}

	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.gap {
		margin-left: 6px;
	}
</style>
