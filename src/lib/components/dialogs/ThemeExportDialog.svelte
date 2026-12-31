<script lang="ts">
	/**
	 * Tema paketi dışa aktarma diyaloğu.
	 *
	 * İki çıkış sunar:
	 *   1. `.oatheme.json` dosyası — belge, kontrol durumu (`ui`), üretilmiş CSS
	 *      ve varsa kapak görseliyle birlikte tam yedek. Başka bir kurulumda
	 *      "Tema paketi içe aktar" ile açıldığında kullanıcı bıraktığı yerden
	 *      devam eder.
	 *   2. Paylaşım kodu (`oa1.` / `oa1z.`) — sıkıştırılmış, kopyala-yapıştır
	 *      dostu metin. Varsayılan olarak kapak ve arayüz durumu dışarıda kalır
	 *      (`themePackage.ts` -> `encodeShareCode`); böylece kod kısa kalır ve
	 *      yalnızca temanın kendisi paylaşılır.
	 *
	 * Dosya yazma/okuma için `theme.ts`'teki genel metin köprüleri kullanılıyor
	 * (`writeCssFile`/`readCssFile`): Rust tarafındaki komutlar uzantıya bakmadan
	 * UTF-8 metin okur/yazar, paket JSON'u da düz metindir.
	 */
	import {
		Button,
		ContentDialog,
		TextArea,
		TextBlock,
		TextBox,
		ToggleSwitch
	} from "fluent-svelte-extra";
	import { save as saveDialog } from "@tauri-apps/plugin-dialog";

	import Icon from "$lib/components/ui/Icon.svelte";
	import StatusBar from "$lib/components/ui/StatusBar.svelte";
	import type { EditorUiState } from "$lib/services/projects";
	import type { ThemeDoc } from "$lib/theme/theme";
	import { writeCssFile } from "$lib/theme/theme";
	import {
		ThemePackageError,
		createThemePackage,
		encodeShareCode,
		serializeThemePackage,
		themePackageFilename,
		type ThemePackageInput
	} from "$lib/theme/themePackage";

	/** Diyalog açık mı. `bind:open` ile kullanılmalı. */
	export let open = false;
	/** Dışa aktarılacak temanın adı (öneri olarak forma yazılır). */
	export let name = "Tema";
	export let doc: ThemeDoc;
	export let ui: EditorUiState | Record<string, unknown> | undefined = undefined;
	export let css = "";
	export let cover: string | null = null;
	export let source: string | null = null;
	export let createdAt: number | undefined = undefined;
	export let updatedAt: number | undefined = undefined;

	/** Yazar/açıklama kullanıcının kendi bilgisi; sonraki dışa aktarmalarda hatırlanır. */
	const META_AUTHOR_KEY = "oa.themeExport.author";
	const META_DESC_KEY = "oa.themeExport.description";

	let nameInput = "";
	let authorInput = "";
	let descriptionInput = "";
	let includeCoverInShare = false;
	let shareCode = "";
	let copied = false;
	let copyTimer: ReturnType<typeof setTimeout> | null = null;
	let busy = false;
	let error = "";
	let status = "";

	function readMeta(key: string): string {
		try {
			return localStorage.getItem(key) ?? "";
		} catch {
			return "";
		}
	}

	function writeMeta(key: string, value: string) {
		try {
			if (value) localStorage.setItem(key, value);
			else localStorage.removeItem(key);
		} catch {
			// Depolama kapalıysa (ör. kısıtlı bağlam) sessizce geç: dışa aktarma çalışır.
		}
	}

	function reset() {
		nameInput = name || "Tema";
		authorInput = readMeta(META_AUTHOR_KEY);
		descriptionInput = readMeta(META_DESC_KEY);
		includeCoverInShare = false;
		shareCode = "";
		copied = false;
		busy = false;
		error = "";
		status = "";
	}

	// Diyalog her açıldığında formu tazele. Kapanışta değil açılışta sıfırlamak
	// önemli: bileşen başka bir proje için yeniden açıldığında önceki projenin
	// adı/paylaşım kodu ekranda kalmasın.
	//
	// `wasOpen` güncellemesi aynı reaktif blokta: ayrı `$: wasOpen = open`
	// yazılırsa Svelte onu bağımlılık sırasına göre önce çalıştırır, koşul
	// `open && !wasOpen` hiç doğru olmaz ve reset hiç çağrılmazdı.
	let wasOpen = false;
	$: if (open !== wasOpen) {
		wasOpen = open;
		if (open) reset();
	}

	function currentInput(): ThemePackageInput {
		const now = Date.now();
		return {
			name: nameInput.trim() || "Tema",
			author: authorInput.trim() || null,
			description: descriptionInput.trim() || null,
			createdAt: createdAt ?? now,
			updatedAt: updatedAt ?? now,
			cover: cover ?? null,
			source: source ?? null,
			doc,
			ui: ui ?? null,
			css: css || null
		};
	}

	/** Seçilen dosya yoluna kanonik `.oatheme.json` uzantısını uygular. */
	function ensurePackageExtension(path: string): string {
		if (/\.oatheme\.json$/i.test(path)) return path;
		if (/\.json$/i.test(path)) return path.replace(/\.json$/i, ".oatheme.json");
		return `${path}.oatheme.json`;
	}

	function persistMeta() {
		writeMeta(META_AUTHOR_KEY, authorInput.trim());
		writeMeta(META_DESC_KEY, descriptionInput.trim());
	}

	/** Paketi doğrular, serileştirir ve kullanıcının seçtiği dosyaya yazar. */
	async function savePackage() {
		error = "";
		status = "";
		busy = true;
		try {
			const pkg = createThemePackage(currentInput());
			const text = serializeThemePackage(pkg);
			const chosen = await saveDialog({
				defaultPath: themePackageFilename(pkg.name),
				filters: [{ name: "OpenAnime tema paketi", extensions: ["json"] }]
			});
			if (typeof chosen !== "string") return;
			const target = ensurePackageExtension(chosen);
			await writeCssFile(target, text);
			persistMeta();
			status = `${target} kaydedildi.`;
		} catch (e) {
			error = e instanceof ThemePackageError ? e.message : String(e);
		} finally {
			busy = false;
		}
	}

	/** Paylaşım kodunu üretir ve alanı doldurur. */
	async function generateShare() {
		error = "";
		status = "";
		busy = true;
		try {
			shareCode = await encodeShareCode(currentInput(), {
				includeCover: includeCoverInShare,
				includeUi: false
			});
			copied = false;
			persistMeta();
			status = `Paylaşım kodu hazır (${shareCode.length} karakter).`;
		} catch (e) {
			shareCode = "";
			error = e instanceof ThemePackageError ? e.message : String(e);
		} finally {
			busy = false;
		}
	}

	/** Paylaşım kodunu panoya kopyalar; kod henüz yoksa önce üretir. */
	async function copyShare() {
		error = "";
		busy = true;
		try {
			if (!shareCode) {
				shareCode = await encodeShareCode(currentInput(), {
					includeCover: includeCoverInShare,
					includeUi: false
				});
				persistMeta();
			}
			await navigator.clipboard.writeText(shareCode);
			copied = true;
			status = "Paylaşım kodu panoya kopyalandı.";
			if (copyTimer) clearTimeout(copyTimer);
			copyTimer = setTimeout(() => (copied = false), 1800);
		} catch (e) {
			error = e instanceof ThemePackageError ? e.message : String(e);
		} finally {
			busy = false;
		}
	}

	function selectShareCode(event: FocusEvent) {
		(event.currentTarget as HTMLTextAreaElement | null)?.select();
	}
</script>

<ContentDialog bind:open title="Tema paketi olarak dışa aktar" size="max">
	<div class="dialog">
		<TextBlock variant="caption" class="text-secondary">
			Tema belgesi, ayarlar ve varsa kapak görseli tek bir <code>.oatheme.json</code>
			dosyasında toplanır. Paylaşım kodu ise yalnızca temayı taşıyan kısa bir metindir;
			buradan kopyalanıp başka bir kullanıcıya gönderilebilir.
		</TextBlock>

		<!-- svelte-ignore a11y-label-has-associated-control -->
		<label>
			<TextBlock variant="caption">Tema adı</TextBlock>
			<TextBox bind:value={nameInput} clearButton={false} disabled={busy} />
		</label>

		<div class="row">
			<!-- svelte-ignore a11y-label-has-associated-control -->
			<label class="grow">
				<TextBlock variant="caption">Yazar (isteğe bağlı)</TextBlock>
				<TextBox
					bind:value={authorInput}
					placeholder="Adınız ya da kullanıcı adınız"
					clearButton={false}
					disabled={busy}
				/>
			</label>
		</div>

		<!-- svelte-ignore a11y-label-has-associated-control -->
		<label>
			<TextBlock variant="caption">Açıklama (isteğe bağlı)</TextBlock>
			<TextArea
				bind:value={descriptionInput}
				placeholder="Temayı kısaca anlatın: hangi renk paleti, hangi ruh hâli…"
			/>
		</label>

		{#if cover}
			<ToggleSwitch bind:checked={includeCoverInShare} disabled={busy}>
				Kapak görselini paylaşım koduna da ekle
			</ToggleSwitch>
		{/if}

		{#if error}
			<StatusBar severity="critical" title="Dışa aktarılamadı" message={error} closable={false} />
		{/if}
		{#if status}
			<StatusBar severity="success" title="" message={status} closable={false} />
		{/if}

		<div class="share-block">
			<div class="share-head">
				<TextBlock variant="bodyStrong">Paylaşım kodu</TextBlock>
				<div class="share-actions">
					<Button on:click={generateShare} disabled={busy}>
						<Icon name="share" size={14} /><span class="gap">Kod üret</span>
					</Button>
					<Button on:click={copyShare} disabled={busy}>
						<Icon name="exportIcon" size={14} /><span class="gap">
							{copied ? "Kopyalandı ✓" : "Panoya kopyala"}
						</span>
					</Button>
				</div>
			</div>
			<textarea
				class="share-code"
				readonly
				spellcheck="false"
				placeholder="Paylaşım kodu üretmek için “Kod üret”e basın."
				value={shareCode}
				on:focus={selectShareCode}
			></textarea>
		</div>
	</div>

	<svelte:fragment slot="footer">
		<Button variant="accent" on:click={savePackage} disabled={busy}>
			<Icon name="save" size={14} /><span class="gap">Dosyaya kaydet…</span>
		</Button>
		<Button on:click={() => (open = false)} disabled={busy}>Kapat</Button>
	</svelte:fragment>
</ContentDialog>

<style>
	.dialog {
		display: flex;
		flex-direction: column;
		gap: 12px;
		max-block-size: 62vh;
		overflow-y: auto;
		padding-inline-end: 2px;
	}

	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.row {
		display: flex;
		gap: 12px;
	}

	.grow {
		flex: 1;
	}

	.share-block {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding-block-start: 8px;
		border-block-start: 1px solid var(--fds-card-stroke-default);
	}

	.share-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		flex-wrap: wrap;
	}

	.share-actions {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}

	/* Paylaşım kodu uzun ve tek satırlık bir metin: kendi seçilebilir
	   alanımızı kullanıyoruz ki tıklayınca tamamı seçilebilsin. */
	.share-code {
		box-sizing: border-box;
		inline-size: 100%;
		min-block-size: 76px;
		resize: vertical;
		padding: 8px;
		border: 1px solid var(--fds-control-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-solid-background-secondary);
		color: var(--fds-text-primary);
		font-family: "Cascadia Mono", "Consolas", monospace;
		font-size: var(--fds-caption-font-size);
		white-space: pre-wrap;
		word-break: break-all;
		user-select: text;
	}

	.gap {
		margin-left: 6px;
	}
</style>
