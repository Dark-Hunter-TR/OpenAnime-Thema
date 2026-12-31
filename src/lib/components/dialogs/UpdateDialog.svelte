<script lang="ts">
	/**
	 * "Yeni sürüm mevcut" diyaloğu.
	 *
	 * `DialogShell`'i `AboutDialog.svelte` ile PAYLAŞIYOR — aynı banner/logo
	 * başlığı, aynı kapatma animasyonu. Yalnızca `#content` ve durum
	 * makinesi (sürüm karşılaştırması, sürüm notları, indirme ilerlemesi,
	 * hata, başarı) buraya özel.
	 */
	import { Button, ProgressBar, TextBlock } from "fluent-svelte-extra";

	import DialogShell from "$lib/components/dialogs/DialogShell.svelte";
	import { newYearActive } from "$lib/services/newYear";
	import { downloadAndInstallUpdate, type UpdateCheck, type UpdateProgress } from "$lib/services/updater";

	export let open = false;
	export let update: UpdateCheck | null = null;
	/** Şu an kurulu sürüm — "Mevcut → Yeni" karşılaştırması için. */
	export let appVersion = "";
	/** Diyaloğu bu oturum için kapatır — sürümü ATLAMAZ, bir sonraki açılışta
	 * yine sorulur. */
	export let onClose: () => void;
	/** "Daha Sonra Hatırlat" — bu SÜRÜMÜ kalıcı olarak atlar (bkz.
	 * `settings.ts` -> `updateSkipVersion`). Yeni bir sürüm çıkana kadar
	 * tekrar sorulmaz. */
	export let onSkip: () => void;

	type Status = "idle" | "downloading" | "installing" | "success" | "error";

	let status: Status = "idle";
	let percent = 0;
	let errorMessage = "";

	let downloadedBytes = 0;
	let totalBytes = 0;

	// İndirme başladıktan sonra yanlışlıkla kapatılmasın diye kilitliyoruz —
	// installer NSIS ile çalışıp süreci yeniden başlatana kadar diyalog açık
	// kalmalı, X/Escape/arka plan tıklaması hiçbir şey yapmamalı.
	$: closable = status === "idle" || status === "error";

	// Kanal adı da başlıkta: ön-sürüm kullanan biri neyi kurduğunu görmeli.
	$: subtitle = update
		? `Sürüm v${update.version ?? "?"} · ${update.channelLabel}${
				update.date ? ` — ${formatDate(update.date)}` : ""
			}`
		: "";

	$: currentLabel = appVersion
		? appVersion.startsWith("v")
			? appVersion
			: `v${appVersion}`
		: "—";
	$: nextLabel = update?.version ? `v${update.version}` : "—";

	// Aynı diyalog yeni bir sürüm için tekrar açıldığında eski durum kalmasın.
	let shownVersion = "";
	$: if (open && update && update.version !== shownVersion) {
		shownVersion = update.version ?? "";
		status = "idle";
		percent = 0;
		errorMessage = "";
		downloadedBytes = 0;
		totalBytes = 0;
	}

	function formatDate(iso: string): string {
		const d = new Date(iso);
		return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("tr-TR");
	}

	function formatBytes(bytes: number): string {
		if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
		if (bytes >= 1024 * 1024) {
			return `${(bytes / (1024 * 1024)).toLocaleString("tr-TR", {
				maximumFractionDigits: 1
			})} MB`;
		}
		return `${Math.max(1, Math.round(bytes / 1024))} KB`;
	}

	// Toplama Rust tarafında yapılıyor (bkz. `updater.rs` -> `Progress`);
	// indirme ayrı bir süreçte ilerlediği için burada yalnızca son duruma
	// yazıyoruz, bayt sayacı tutmuyoruz.
	function handleProgress(progress: UpdateProgress) {
		if (progress.status === "downloading") {
			status = "downloading";
			downloadedBytes = progress.downloaded;
			totalBytes = progress.total ?? 0;
			percent = progress.percent;
		} else if (progress.status === "installing") {
			status = "installing";
			percent = 100;
		} else if (progress.status === "success") {
			status = "success";
			percent = 100;
		} else if (progress.status === "error") {
			status = "error";
			errorMessage = progress.message ?? "Bilinmeyen hata.";
		}
	}

	async function startDownload() {
		if (!update || status !== "idle") return;
		status = "downloading";
		try {
			await downloadAndInstallUpdate(handleProgress);
			status = "success";
			// Rust tarafı kurulumdan sonra süreci yeniden başlatıyor; buraya
			// yalnızca yeniden başlatma gecikirse ulaşılır.
		} catch (e) {
			status = "error";
			errorMessage = String(e);
		}
	}
</script>

<DialogShell {open} {onClose} title="Yeni Sürüm Mevcut!" {subtitle} {closable}>
	{#if update}
		{#if $newYearActive}
			<div class="ny-greeting">
				<img class="holly" src="/xmas/ornament.webp" alt="" draggable="false" />
				<TextBlock variant="caption">
					Yeni yılınız kutlu olsun — bu güncelleme yeni yıla özel süslerle geliyor.
				</TextBlock>
			</div>
		{/if}

		<div class="version-row">
			<div class="version-chip current">
				<span class="chip-label">Mevcut</span>
				<strong>{currentLabel}</strong>
			</div>
			<span class="version-arrow" aria-hidden="true">→</span>
			<div class="version-chip next">
				<span class="chip-label">Yeni</span>
				<strong>{nextLabel}</strong>
			</div>
			<span class="channel-pill">{update.channelLabel}</span>
		</div>

		<h4 class="text-block type-subtitle svelte-9tjxrp">Sürüm Notları</h4>
		<div class="changelog-wrap">
			<span class="text-block type-body text-tertiary svelte-9tjxrp changelog">
				{update.body?.trim() || "Herhangi bir sürüm notu bulunmuyor."}
			</span>
		</div>

		{#if status === "idle" || status === "error"}
			{#if status === "error"}
				<div class="status-error">
					<TextBlock variant="caption">Güncelleme başarısız: {errorMessage}</TextBlock>
				</div>
			{/if}
			<hr class="horizontal svelte-cc3kyp" />
			<div class="action-buttons">
				<Button on:click={onSkip}>Daha Sonra Hatırlat</Button>
				<Button variant="accent" on:click={startDownload}>İndir ve Kur</Button>
			</div>
		{:else}
			<div class="progress-panel">
				<div class="progress-row">
					<TextBlock variant="caption">
						{#if status === "downloading"}
							Güncelleme indiriliyor…
						{:else if status === "installing"}
							İndirme bitti, kuruluyor…
						{:else if status === "success"}
							Kurulum başlatıldı, uygulama yeniden başlatılıyor…
						{/if}
					</TextBlock>
					<!-- `totalBytes` sunucudan hiç gelmeyebilir (bazı CDN'ler
					     Content-Length atlar) — o durumda belirsiz (indeterminate)
					     çubuğa düşüyoruz, yüzde göstermek yanıltıcı olurdu. -->
					{#if status === "downloading" && totalBytes > 0}
						<TextBlock variant="caption" class="text-tertiary">{percent}%</TextBlock>
					{/if}
				</div>
				{#if status === "downloading" && totalBytes > 0}
					<div class="progress-bytes">
						<TextBlock variant="caption" class="text-tertiary">
							{formatBytes(downloadedBytes)} / {formatBytes(totalBytes)}
						</TextBlock>
					</div>
				{/if}
				<ProgressBar value={status === "downloading" && totalBytes > 0 ? percent : undefined} />
			</div>
		{/if}
	{/if}
</DialogShell>

<style>
	.ny-greeting {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 7px 10px;
		border-radius: var(--fds-control-corner-radius, 4px);
		border: 1px solid rgba(189, 50, 64, 0.28);
		background:
			linear-gradient(120deg, rgba(189, 50, 64, 0.12), rgba(49, 134, 255, 0.1) 65%, rgba(31, 157, 99, 0.1));
	}

	.ny-greeting .holly {
		width: 24px;
		height: 24px;
		object-fit: contain;
		flex: none;
	}

	.ny-greeting :global(.text-block) {
		color: var(--fds-text-secondary);
		font-size: 12px;
		line-height: 1.4;
	}

	.version-row {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}

	.version-chip {
		display: inline-flex;
		align-items: baseline;
		gap: 6px;
		padding: 5px 10px;
		border-radius: var(--fds-control-corner-radius, 4px);
		border: 1px solid var(--fds-card-stroke-default);
		background-color: var(--fds-card-background-default);
	}

	.version-chip .chip-label {
		font-size: 10px;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		color: var(--fds-text-tertiary);
	}

	.version-chip strong {
		font-size: 14px;
		font-weight: 600;
		color: var(--fds-text-primary);
	}

	.version-chip.next {
		border-color: rgba(189, 50, 64, 0.4);
		background: linear-gradient(120deg, rgba(189, 50, 64, 0.14), rgba(49, 134, 255, 0.08));
	}

	.version-arrow {
		color: var(--fds-text-tertiary);
		font-size: 14px;
	}

	.channel-pill {
		margin-left: auto;
		padding: 2px 8px;
		border-radius: 999px;
		background-color: var(--fds-subtle-fill-secondary);
		color: var(--fds-text-secondary);
		font-size: 10px;
		font-weight: 600;
		letter-spacing: 0.4px;
		text-transform: uppercase;
	}

	.changelog-wrap {
		max-height: 180px;
		overflow-y: auto;
		padding: 10px 12px;
		border-radius: var(--fds-control-corner-radius, 4px);
		border: 1px solid var(--fds-card-stroke-default);
		background-color: var(--fds-card-background-default);
	}

	.changelog {
		display: block;
		white-space: pre-wrap;
		font-size: 12.5px;
		line-height: 1.55;
	}

	.action-buttons {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 8px;
		width: 100%;
		flex-wrap: wrap;
	}

	.progress-panel {
		display: flex;
		flex-direction: column;
		gap: 6px;
		background-color: var(--fds-subtle-fill-secondary);
		border: 1px solid var(--fds-divider-stroke-default, rgba(255, 255, 255, 0.08));
		border-radius: var(--fds-control-corner-radius, 4px);
		padding: 12px;
	}

	.progress-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.progress-bytes {
		margin-top: -4px;
	}

	.status-error {
		padding: 8px 12px;
		border-radius: 6px;
		background-color: var(--error-bg);
		border: 1px solid var(--error-border);
		color: var(--error-text);
	}

	.status-error :global(.text-block) {
		color: inherit;
	}
</style>
