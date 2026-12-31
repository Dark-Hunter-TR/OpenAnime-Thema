<script lang="ts">
	/**
	 * "Hakkında" diyaloğu.
	 *
	 * Görsel kabuk `DialogShell`'de: openani.me'nin güncel `about-banner-base.png`
	 * (yılbaşında `--about-banner` ile xmas afişi) üzerine logo + başlık.
	 * İçerik burada: sürüm, kısa tanıtım, üç özellik kartı, yasal bağlantılar.
	 */
	import DialogShell from "$lib/components/dialogs/DialogShell.svelte";
	import { newYearActive, newYearTargetYear } from "$lib/services/newYear";

	export let open = false;
	export let appVersion = "v0.1.0";
	export let onClose: () => void;

	$: versionLabel = appVersion.startsWith("v") ? appVersion : `v${appVersion}`;
	$: targetYear = newYearTargetYear();
</script>

<DialogShell {open} {onClose} title="OpenAnime Tema Editörü" subtitle={`Sürüm ${versionLabel}`}>
	{#if $newYearActive}
		<div class="ny-greeting">
			<img class="holly" src="/xmas/ornament.webp" alt="" draggable="false" />
			<div class="ny-greeting-text">
				<strong>Yeni yılınız kutlu olsun!</strong>
				<span>Yeni yıl, yeni temalar. {targetYear} sizi ışıl ışıl karşılasın.</span>
			</div>
		</div>
	{/if}

	<h4 class="text-block type-subtitle svelte-9tjxrp">Hakkında</h4>
	<p class="about-lead">
		Bu uygulama, openani.me sitesi için temalar oluşturmanıza, görsel ve kod düzenleyicileri
		ile canlı olarak özelleştirmenize ve .css temaları dışa aktarmanıza olanak sağlar.
		Üretilen temalar sitenin resmî tema sistemi ile %100 uyumludur.
	</p>

	<div class="features">
		<div class="feature">
			<span class="feature-title">Canlı önizleme</span>
			<span class="feature-text">
				openani.me'nin kendisi sağ panelde; her değişiklik anında yansır.
			</span>
		</div>
		<div class="feature">
			<span class="feature-title">Çift yönlü editör</span>
			<span class="feature-text">
				Görsel kontroller ve CSS editörü aynı belge üzerinde çalışır.
			</span>
		</div>
		<div class="feature">
			<span class="feature-title">Resmî tema uyumu</span>
			<span class="feature-text">
				--fds-* token'ları ve sitenin tema yuvası ile birebir uyumlu çıktı.
			</span>
		</div>
	</div>

	<hr class="horizontal svelte-cc3kyp" />
	<div id="buttons" class="svelte-cc3kyp">
		<a
			role="button"
			href="https://openani.me/tos"
			target="_blank"
			rel="noreferrer"
			class="button style-hyperlink svelte-nqc07q"
			tabindex="0"
		>
			Hizmet Sözleşmesi
		</a>
		<a
			role="button"
			href="https://openani.me/cookies"
			target="_blank"
			rel="noreferrer"
			class="button style-hyperlink svelte-nqc07q"
			tabindex="0"
		>
			Çerez Politikası
		</a>
		<a
			role="button"
			href="https://openani.me/privacy"
			target="_blank"
			rel="noreferrer"
			class="button style-hyperlink svelte-nqc07q"
			tabindex="0"
		>
			Gizlilik Politikası
		</a>
	</div>

	<div class="about-footer">
		<span class="about-meta">Topluluk projesi · MIT lisansı</span>
		<a
			class="about-repo"
			href="https://github.com/Dark-Hunter-TR/OpenAnime-Thema"
			target="_blank"
			rel="noreferrer"
		>
			GitHub'da kaynak kodu
		</a>
	</div>
</DialogShell>

<style>
	.ny-greeting {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 9px 12px;
		border-radius: var(--fds-control-corner-radius, 4px);
		border: 1px solid rgba(189, 50, 64, 0.28);
		background:
			linear-gradient(120deg, rgba(189, 50, 64, 0.12), rgba(49, 134, 255, 0.1) 65%, rgba(31, 157, 99, 0.1));
	}

	.holly {
		width: 30px;
		height: 30px;
		object-fit: contain;
		flex: none;
		filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.25));
	}

	.ny-greeting-text {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}

	.ny-greeting-text strong {
		font-size: 13px;
		font-weight: 600;
		color: var(--fds-text-primary);
	}

	.ny-greeting-text span {
		font-size: 12px;
		line-height: 1.4;
		color: var(--fds-text-secondary);
	}

	.about-lead {
		margin: 0;
		font-size: 13px;
		line-height: 1.55;
		color: var(--fds-text-tertiary);
	}

	.features {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
		margin-top: 2px;
	}

	.feature {
		display: flex;
		flex-direction: column;
		gap: 3px;
		padding: 10px 11px;
		border-radius: var(--fds-control-corner-radius, 4px);
		background-color: var(--fds-card-background-default);
		border: 1px solid var(--fds-card-stroke-default);
	}

	.feature-title {
		font-size: 12px;
		font-weight: 600;
		color: var(--fds-text-primary);
	}

	.feature-text {
		font-size: 11.5px;
		line-height: 1.42;
		color: var(--fds-text-tertiary);
	}

	.about-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
		padding-top: 2px;
	}

	.about-meta {
		font-size: 11.5px;
		color: var(--fds-text-tertiary);
	}

	.about-repo {
		font-size: 11.5px;
		color: var(--fds-accent-text-primary);
		text-decoration: none;
		border-radius: var(--fds-control-corner-radius, 4px);
	}

	.about-repo:hover {
		text-decoration: underline;
	}

	.about-repo:focus-visible {
		outline: none;
		box-shadow: var(--fds-focus-stroke);
	}

	@media (max-width: 520px) {
		.features {
			grid-template-columns: 1fr;
		}
	}
</style>
