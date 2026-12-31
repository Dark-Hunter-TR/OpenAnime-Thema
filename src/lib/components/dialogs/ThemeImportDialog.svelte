<script lang="ts">
	/**
	 * Tema paketi / paylaşım kodu içe aktarma diyaloğu.
	 *
	 * İki giriş yolu var ve ikisi de aynı doğrulayıcıdan geçiyor:
	 *   · `.oatheme.json` dosyası (`parseThemePackage`)
	 *   · kopyala-yapıştır paylaşım kodu (`decodeShareCode`)
	 *
	 * Ayrıştırma başarılı olunca paket önce özet kartında gösteriliyor; kullanıcı
	 * adı, yazarı ve rengi görmeden içe aktarmıyor. Gerçek proje dönüşümü
	 * çağıran tarafta (`+page.svelte` -> `handleImportPackage`) yapılıyor; bu
	 * bileşen yalnızca doğrulama ve önizleme sorumluluğunu taşıyor.
	 */
	import {
		Button,
		ContentDialog,
		ProgressRing,
		TextBlock,
		TextArea
	} from "fluent-svelte-extra";
	import { open as openDialog } from "@tauri-apps/plugin-dialog";

	import Icon from "$lib/components/ui/Icon.svelte";
	import StatusBar from "$lib/components/ui/StatusBar.svelte";
	import { readCssFile } from "$lib/theme/theme";
	import {
		ThemePackageError,
		decodeShareCode,
		parseThemePackage,
		type ThemePackage
	} from "$lib/theme/themePackage";

	/** Diyalog açık mı. `bind:open` ile kullanılmalı. */
	export let open = false;
	/** Doğrulanmış paketi ana sayfaya teslim eder. */
	export let onImport: (pkg: ThemePackage) => void;

	let codeInput = "";
	let preview: ThemePackage | null = null;
	let fileName = "";
	let busy = false;
	let error = "";

	const MODE_LABEL: Record<string, string> = {
		light: "Açık",
		dark: "Koyu",
		system: "Sistem"
	};

	function reset() {
		codeInput = "";
		preview = null;
		fileName = "";
		busy = false;
		error = "";
	}

	// Her açılışta önceki denemenin özeti/hata mesajı temizlenir.
	//
	// `wasOpen` aynı blokta güncellenir: ayrı bir `$: wasOpen = open` ifadesi
	// Svelte'in bağımlılık sıralamasında bu bloktan önce çalışır ve koşul
	// hiçbir zaman doğru olmazdı (reset hiç çağrılmazdı).
	let wasOpen = false;
	$: if (open !== wasOpen) {
		wasOpen = open;
		if (open) reset();
	}

	function describeError(e: unknown): string {
		if (e instanceof ThemePackageError) return e.message;
		return e instanceof Error ? e.message : String(e);
	}

	function accept(pkg: ThemePackage, sourceLabel: string) {
		preview = pkg;
		fileName = sourceLabel;
		error = "";
	}

	/** Dosya seçiciyi açar, seçilen JSON'u doğrular ve önizlemeye koyar. */
	async function pickFile() {
		error = "";
		busy = true;
		try {
			const selected = await openDialog({
				multiple: false,
				filters: [{ name: "OpenAnime tema paketi", extensions: ["json"] }]
			});
			if (typeof selected !== "string") return;
			const contents = await readCssFile(selected);
			accept(parseThemePackage(contents), selected.split(/[\\/]/).pop() ?? selected);
		} catch (e) {
			preview = null;
			error = describeError(e);
		} finally {
			busy = false;
		}
	}

	/** Yapıştırılan paylaşım kodunu çözer; kod önekini `decodeShareCode` doğrular. */
	async function decodeCode() {
		error = "";
		preview = null;
		if (!codeInput.trim()) {
			error = "Önce bir paylaşım kodu yapıştırın.";
			return;
		}
		busy = true;
		try {
			accept(await decodeShareCode(codeInput), "Paylaşım kodu");
		} catch (e) {
			preview = null;
			error = describeError(e);
		} finally {
			busy = false;
		}
	}

	function confirmImport() {
		if (!preview) return;
		const pkg = preview;
		open = false;
		onImport(pkg);
	}

	$: accentCss = preview ? `hsl(${preview.accent[0]}, ${preview.accent[1]}%, ${preview.accent[2]}%)` : "";
	$: tokenCount = preview ? Object.keys(preview.doc.tokenOverrides ?? {}).length : 0;
	$: ruleCount = preview ? Object.keys(preview.doc.ruleOverrides ?? {}).length : 0;
</script>

<ContentDialog bind:open title="Tema paketi içe aktar" size="max">
	<div class="dialog">
		<TextBlock variant="caption" class="text-secondary">
			Başka bir OpenAnime Tema Editörü'nden dışa aktarılmış <code>.oatheme.json</code>
			dosyasını açın ya da size gönderilen paylaşım kodunu yapıştırın. Paket önce
			doğrulanır, ardından yeni bir proje olarak kaydedilir.
		</TextBlock>

		<div class="method">
			<div class="method-head">
				<TextBlock variant="bodyStrong">Paket dosyası</TextBlock>
				<Button on:click={pickFile} disabled={busy}>
					<Icon name="box" size={14} /><span class="gap">Dosya seç…</span>
				</Button>
			</div>
			<TextBlock variant="caption" class="text-secondary">
				Uzantı: <code>.oatheme.json</code>
			</TextBlock>
		</div>

		<div class="method">
			<div class="method-head">
				<TextBlock variant="bodyStrong">Paylaşım kodu</TextBlock>
				<Button on:click={decodeCode} disabled={busy || !codeInput.trim()}>
					<Icon name="importIcon" size={14} /><span class="gap">Kodu çöz</span>
				</Button>
			</div>
			<TextArea
				bind:value={codeInput}
				placeholder="oa1z.… ile başlayan kodu buraya yapıştırın"
			/>
		</div>

		{#if busy}
			<div class="busy">
				<ProgressRing size={20} />
				<TextBlock variant="caption">Paket okunuyor…</TextBlock>
			</div>
		{/if}

		{#if error}
			<StatusBar severity="critical" title="Paket okunamadı" message={error} closable={false} />
		{/if}

		{#if preview}
			<div class="preview">
				<div class="preview-head">
					{#if preview.cover}
						<img class="cover" src={preview.cover} alt="" />
					{:else}
						<span class="accent-chip" style="background: {accentCss}"></span>
					{/if}
					<div class="preview-text">
						<TextBlock variant="bodyStrong">{preview.name}</TextBlock>
						{#if preview.author}
							<TextBlock variant="caption" class="text-secondary">{preview.author}</TextBlock>
						{/if}
						{#if preview.description}
							<TextBlock variant="caption" class="text-secondary">{preview.description}</TextBlock>
						{/if}
					</div>
				</div>
				<TextBlock variant="caption" class="text-tertiary">
					{MODE_LABEL[preview.mode] ?? preview.mode} mod · {tokenCount} token · {ruleCount} kural
					{#if preview.ui}· kontrol durumu dahil{/if}
					{#if preview.css}· {preview.css.length} karakter CSS{/if}
				</TextBlock>
				{#if preview.source}
					<TextBlock variant="caption" class="text-tertiary">Kaynak: {preview.source}</TextBlock>
				{/if}
				<TextBlock variant="caption" class="text-tertiary">{fileName} doğrulandı.</TextBlock>
			</div>
		{/if}
	</div>

	<svelte:fragment slot="footer">
		<Button variant="accent" disabled={busy || !preview} on:click={confirmImport}>
			<Icon name="download" size={14} /><span class="gap">İçe aktar</span>
		</Button>
		<Button on:click={() => (open = false)} disabled={busy}>Vazgeç</Button>
	</svelte:fragment>
</ContentDialog>

<style>
	.dialog {
		display: flex;
		flex-direction: column;
		gap: 12px;
		max-block-size: 64vh;
		overflow-y: auto;
		padding-inline-end: 2px;
	}

	.method {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 10px;
		border: 1px solid var(--fds-card-stroke-default);
		border-radius: var(--fds-overlay-corner-radius);
		background-color: var(--fds-layer-background-default);
	}

	.method-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		flex-wrap: wrap;
	}

	.busy {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.preview {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 10px;
		border: 1px solid var(--fds-card-stroke-default);
		border-radius: var(--fds-overlay-corner-radius);
		background-color: var(--fds-solid-background-secondary);
	}

	.preview-head {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.cover {
		inline-size: 72px;
		block-size: 44px;
		object-fit: cover;
		border-radius: var(--fds-control-corner-radius);
		flex-shrink: 0;
	}

	.accent-chip {
		inline-size: 44px;
		block-size: 44px;
		border-radius: var(--fds-control-corner-radius);
		flex-shrink: 0;
	}

	.preview-text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-inline-size: 0;
	}

	.gap {
		margin-left: 6px;
	}
</style>
