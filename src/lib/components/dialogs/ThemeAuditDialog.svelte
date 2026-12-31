<script lang="ts">
	/**
	 * Tema erişilebilirlik (WCAG kontrast) ve CSS kalite denetimi diyaloğu.
	 *
	 * Hesapların tamamı `$lib/theme/themeAudit.ts` içindeki saf fonksiyonlarda:
	 * bu bileşen yalnızca sonuçları gösterir ve kullanıcının önerilen rengi tek
	 * tıkla ilgili token'a yazmasını sağlar. `tokens` prop'u ana sayfadan
	 * türetilmiş etkin token haritasıdır; öneri uygulandığında `onApplyFix`
	 * çağrılır, ana sayfa `doc.tokenOverrides`u günceller ve yeni `tokens`
	 * aşağı inince bulgular kendiliğinden tazelenir.
	 *
	 * Renk körlüğü simülasyonu önizleme swatch'larına uygulanır (gerçek
	 * preview native webview'i diyalog açıkken gizli olduğundan CSS filtresi
	 * oraya enjekte edilemez; aynı matris yerel olarak renklere uygulanıyor).
	 */
	import { Button, ContentDialog, TextBlock } from "fluent-svelte-extra";

	import Icon from "$lib/components/ui/Icon.svelte";
	import {
		analyzeCss,
		auditTheme,
		colorBlindnessMatrix,
		compositeOver,
		parseColor,
		resolveTokenColor,
		suggestAccessibleColor,
		type ColorBlindnessType,
		type ContrastFinding,
		type Rgba,
		type TokenMap
	} from "$lib/theme/themeAudit";

	/** Diyalog açık mı. `bind:open` ile kullanılmalı. */
	export let open = false;
	/** Denetlenecek etkin token haritası. */
	export let tokens: TokenMap = {};
	/** CSS kalite taraması için editördeki güncel CSS metni. */
	export let cssText = "";
	/** Kullanıcı öneriyi uyguladığında çağrılır (token adı, önerilen hex). */
	export let onApplyFix: (token: string, hex: string) => void;

	type VisionMode = "none" | ColorBlindnessType;

	const VISION_OPTIONS: { id: VisionMode; label: string }[] = [
		{ id: "none", label: "Normal görüş" },
		{ id: "protanopia", label: "Protanopi (kırmızı körlüğü)" },
		{ id: "deuteranopia", label: "Deuteranopi (yeşil körlüğü)" },
		{ id: "tritanopia", label: "Tritanopi (mavi körlüğü)" },
		{ id: "achromatopsia", label: "Akromatopsi (renksiz görüş)" }
	];

	let tab: "contrast" | "css" = "contrast";
	let vision: VisionMode = "none";
	let appliedNote = "";

	// Her açılışta sekme/simülasyon varsayılana döner; önceki oturumun
	// filtresi ya da notu yeni denetimi yanıltmasın. `wasOpen` aynı blokta
	// güncellenir; ayrı bir `$: wasOpen = open` bağımlılık sırasında önce
	// çalışıp koşulu hep yanlış yapardı.
	let wasOpen = false;
	$: if (open !== wasOpen) {
		wasOpen = open;
		if (open) {
			tab = "contrast";
			vision = "none";
			appliedNote = "";
		}
	}

	$: contrast = auditTheme(tokens);
	$: cssResult = analyzeCss(cssText);
	$: cssSummary = cssResult.summary;
	$: contrastSummary = contrast.summary;
	$: findingsView = buildFindingsView(contrast.findings, tokens, vision);
	$: hasCssText = cssText.trim().length > 0;

	interface FindingView {
		finding: ContrastFinding;
		foregroundCss: string;
		backgroundCss: string;
		suggestion: string | null;
		suggestionCss: string | null;
		canApply: boolean;
	}

	function clampByte(value: number): number {
		return Math.max(0, Math.min(255, Math.round(value)));
	}

	/** Ön plan/arka plan ucunu çözer: token adıysa token haritasından, değilse ham metinden. */
	function resolveEndpoint(
		tokenOrValue: string,
		resolvedValue: string | null,
		map: TokenMap
	): Rgba | null {
		const trimmed = tokenOrValue.trim();
		if (trimmed.startsWith("--")) {
			const fromTokens = resolveTokenColor(map, trimmed);
			if (fromTokens) return fromTokens;
		}
		if (resolvedValue) {
			const parsed = parseColor(resolvedValue);
			if (parsed) return parsed;
		}
		return parseColor(trimmed);
	}

	/** Bir rengi seçili renk körlüğü matrisinden geçirip CSS `rgb()` metnine çevirir. */
	function previewColor(color: Rgba, mode: VisionMode, backdrop: Rgba | null = null): string {
		let effective = color;
		if (effective.a < 1) {
			effective = compositeOver(effective, backdrop ?? { r: 255, g: 255, b: 255, a: 1 });
		}
		let r = effective.r;
		let g = effective.g;
		let b = effective.b;
		if (mode !== "none") {
			const matrix = colorBlindnessMatrix(mode);
			const rr = r;
			const gg = g;
			const bb = b;
			r = clampByte(matrix[0][0] * rr + matrix[0][1] * gg + matrix[0][2] * bb);
			g = clampByte(matrix[1][0] * rr + matrix[1][1] * gg + matrix[1][2] * bb);
			b = clampByte(matrix[2][0] * rr + matrix[2][1] * gg + matrix[2][2] * bb);
		}
		return `rgb(${r}, ${g}, ${b})`;
	}

	function buildFindingsView(
		findings: ContrastFinding[],
		map: TokenMap,
		mode: VisionMode
	): FindingView[] {
		return findings.map((finding) => {
			const white: Rgba = { r: 255, g: 255, b: 255, a: 1 };
			const fg = resolveEndpoint(finding.foreground, finding.foregroundValue, map);
			const bg = resolveEndpoint(finding.background, finding.backgroundValue, map);
			const opaqueBg = bg ? (bg.a < 1 ? compositeOver(bg, white) : bg) : null;
			const fgOnBg = fg ? (fg.a < 1 && opaqueBg ? compositeOver(fg, opaqueBg) : fg) : null;
			const backgroundCss = bg ? previewColor(bg, mode, white) : "transparent";
			const foregroundCss = fgOnBg ? previewColor(fgOnBg, mode) : "transparent";

			let suggestion: string | null = null;
			if (finding.ratio !== null && !finding.passesAA && fg && bg) {
				suggestion = suggestAccessibleColor(fg, bg, finding.requiredRatio);
			}
			let suggestionCss: string | null = null;
			if (suggestion) {
				const parsed = parseColor(suggestion);
				suggestionCss = parsed ? previewColor(parsed, mode) : suggestion;
			}
			const canApply = Boolean(suggestion) && finding.foreground.trim().startsWith("--");
			return {
				finding,
				foregroundCss,
				backgroundCss,
				suggestion,
				suggestionCss,
				canApply
			};
		});
	}

	function applySuggestion(view: FindingView) {
		if (!view.canApply || !view.suggestion) return;
		const token = view.finding.foreground.trim();
		onApplyFix(token, view.suggestion);
		appliedNote = `${token} → ${view.suggestion} uygulandı.`;
	}

	function severityLabel(severity: string): string {
		if (severity === "error") return "Hata";
		if (severity === "warning") return "Uyarı";
		return "Bilgi";
	}
</script>

<ContentDialog bind:open title="Tema denetimi" size="max">
	<div class="dialog">
		<TextBlock variant="caption" class="text-secondary">
			Kontrast oranları WCAG 2.1 bağıl parlaklık formülüyle hesaplanır; CSS taraması
			bilinmeyen token'ları, aşırı <code>!important</code> kullanımını, boş ve yinelenen
			kuralları satır numarasıyla listeler.
		</TextBlock>

		<div class="tabs" role="tablist" aria-label="Denetim bölümleri">
			<button
				type="button"
				role="tab"
				aria-selected={tab === "contrast"}
				class="tab"
				class:active={tab === "contrast"}
				on:click={() => (tab = "contrast")}
			>
				Kontrast
				<span class="tab-count" class:bad={contrastSummary.failedAA > 0}>
					{contrastSummary.failedAA} sorun
				</span>
			</button>
			<button
				type="button"
				role="tab"
				aria-selected={tab === "css"}
				class="tab"
				class:active={tab === "css"}
				on:click={() => (tab = "css")}
			>
				CSS kalitesi
				<span class="tab-count" class:bad={cssSummary.issueCount > 0}>
					{cssSummary.issueCount} sorun
				</span>
			</button>
		</div>

		{#if tab === "contrast"}
			<div class="stats">
				<div class="stat">
					<span class="stat-value">{contrastSummary.checked}</span>
					<span class="stat-label">denetlenen çift</span>
				</div>
				<div class="stat ok">
					<span class="stat-value">{contrastSummary.passedAA}</span>
					<span class="stat-label">AA geçti</span>
				</div>
				<div class="stat bad">
					<span class="stat-value">{contrastSummary.failedAA}</span>
					<span class="stat-label">AA kaldı</span>
				</div>
				<div class="stat">
					<span class="stat-value">{contrastSummary.unresolved}</span>
					<span class="stat-label">çözülemeyen</span>
				</div>
			</div>

			<div class="vision-row">
				<label for="oa-audit-vision">Renk körlüğü simülasyonu</label>
				<select id="oa-audit-vision" class="vision-select" bind:value={vision}>
					{#each VISION_OPTIONS as option (option.id)}
						<option value={option.id}>{option.label}</option>
					{/each}
				</select>
			</div>

			{#if appliedNote}
				<TextBlock variant="caption" class="applied-note">{appliedNote}</TextBlock>
			{/if}

			<div class="list">
				{#each findingsView as view (view.finding.id)}
					<div
						class="finding"
						class:fail={view.finding.severity === "error"}
						class:warn={view.finding.severity === "warning"}
					>
						<div
							class="swatch"
							style="background: {view.backgroundCss}; color: {view.foregroundCss}"
							aria-hidden="true"
						>
							Aa
						</div>
						<div class="finding-body">
							<div class="finding-head">
								<span class="finding-label">
									{view.finding.label ?? view.finding.id}
								</span>
								<span class="ratio">
									{view.finding.ratio !== null
										? `${view.finding.ratio.toFixed(2)}:1`
										: "—"}
								</span>
								<span
									class="level"
									class:level-fail={view.finding.level === "fail"}
									class:level-warn={view.finding.level === "AA"}
									class:level-ok={view.finding.level === "AAA"}
								>
									{view.finding.level ?? "?"}
								</span>
							</div>
							<div class="tokens">
								<code>{view.finding.foreground}</code>
								<span> / </span>
								<code>{view.finding.background}</code>
							</div>
							<TextBlock variant="caption" class="message">{view.finding.message}</TextBlock>
							{#if view.suggestion}
								<div class="fix">
									<span class="fix-label">Erişilebilir öneri</span>
									<span
										class="mini-swatch"
										style="background: {view.suggestionCss}"
										aria-hidden="true"
									></span>
									<code>{view.suggestion}</code>
									{#if view.canApply}
										<Button on:click={() => applySuggestion(view)}>
											<Icon name="accessibility" size={14} /><span class="gap">Uygula</span>
										</Button>
									{/if}
								</div>
							{/if}
						</div>
					</div>
				{/each}
			</div>
		{:else}
			<div class="stats">
				<div class="stat">
					<span class="stat-value">{cssSummary.ruleCount}</span>
					<span class="stat-label">kural</span>
				</div>
				<div class="stat">
					<span class="stat-value">{cssSummary.declarationCount}</span>
					<span class="stat-label">bildirim</span>
				</div>
				<div class="stat" class:bad={cssSummary.importantCount > 2}>
					<span class="stat-value">{cssSummary.importantCount}</span>
					<span class="stat-label">!important</span>
				</div>
				<div class="stat bad">
					<span class="stat-value">{cssSummary.issueCount}</span>
					<span class="stat-label">bulgu</span>
				</div>
			</div>

			{#if !hasCssText}
				<TextBlock variant="caption" class="text-secondary">
					Denetlenecek CSS metni yok.
				</TextBlock>
			{:else if cssResult.issues.length === 0}
				<div class="clean">
					<Icon name="shieldCheck" size={18} />
					<TextBlock variant="caption">
						CSS temiz görünüyor: bilinmeyen token, boş ya da yinelenen kural yok.
					</TextBlock>
				</div>
			{:else}
				<div class="list">
					{#each cssResult.issues as issue, index (index)}
						<div
							class="css-issue"
							class:fail={issue.severity === "error"}
							class:warn={issue.severity === "warning"}
						>
							<span class="line-no">satır {issue.line}</span>
							<span class="severity">{severityLabel(issue.severity)}</span>
							<span class="issue-message">{issue.message}</span>
						</div>
					{/each}
				</div>
			{/if}
		{/if}
	</div>

	<svelte:fragment slot="footer">
		<Button on:click={() => (open = false)}>Kapat</Button>
	</svelte:fragment>
</ContentDialog>

<style>
	.dialog {
		display: flex;
		flex-direction: column;
		gap: 10px;
		max-block-size: 64vh;
		overflow-y: auto;
		padding-inline-end: 2px;
	}

	.tabs {
		display: flex;
		gap: 4px;
		border-block-end: 1px solid var(--fds-card-stroke-default);
		padding-block-end: 4px;
	}

	.tab {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 6px 10px;
		border: none;
		border-radius: var(--fds-control-corner-radius);
		background: transparent;
		color: var(--fds-text-secondary);
		font-family: var(--fds-font-family-text);
		font-size: var(--fds-body-font-size);
		cursor: pointer;
	}

	.tab:hover {
		background-color: var(--fds-subtle-fill-secondary);
		color: var(--fds-text-primary);
	}

	.tab.active {
		background-color: var(--fds-subtle-fill-tertiary);
		color: var(--fds-text-primary);
		font-weight: 600;
	}

	.tab-count {
		font-size: var(--fds-caption-font-size);
		color: var(--fds-text-tertiary);
	}

	.tab-count.bad {
		color: var(--fds-system-critical);
	}

	.stats {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 8px;
	}

	.stat {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 8px;
		border: 1px solid var(--fds-card-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-solid-background-secondary);
	}

	.stat-value {
		font-size: var(--fds-subtitle-font-size);
		font-weight: 600;
		color: var(--fds-text-primary);
	}

	.stat-label {
		font-size: var(--fds-caption-font-size);
		color: var(--fds-text-tertiary);
	}

	.stat.ok .stat-value {
		color: var(--fds-system-success);
	}

	.stat.bad .stat-value {
		color: var(--fds-system-critical);
	}

	.vision-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		flex-wrap: wrap;
		font-size: var(--fds-caption-font-size);
		color: var(--fds-text-secondary);
	}

	.vision-select {
		min-inline-size: 180px;
		padding: 5px 8px;
		border: 1px solid var(--fds-control-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-control-fill-default);
		color: var(--fds-text-primary);
		font-family: var(--fds-font-family-text);
		font-size: var(--fds-caption-font-size);
	}

	.dialog :global(.applied-note) {
		color: var(--fds-system-success);
	}

	.list {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.finding {
		display: flex;
		gap: 10px;
		padding: 8px;
		border: 1px solid var(--fds-card-stroke-default);
		border-inline-start: 3px solid var(--fds-card-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-solid-background-secondary);
	}

	.finding.fail {
		border-inline-start-color: var(--fds-system-critical);
	}

	.finding.warn {
		border-inline-start-color: var(--fds-system-caution);
	}

	.swatch {
		inline-size: 48px;
		block-size: 48px;
		flex-shrink: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		border: 1px solid var(--fds-card-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		font-weight: 600;
		font-size: 16px;
	}

	.finding-body {
		display: flex;
		flex-direction: column;
		gap: 3px;
		min-inline-size: 0;
		flex: 1;
	}

	.finding-head {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}

	.finding-label {
		font-weight: 600;
		font-size: var(--fds-body-font-size);
		color: var(--fds-text-primary);
	}

	.ratio {
		font-size: var(--fds-caption-font-size);
		color: var(--fds-text-secondary);
		font-variant-numeric: tabular-nums;
	}

	.level {
		padding: 1px 6px;
		border-radius: 999px;
		font-size: 11px;
		font-weight: 600;
		border: 1px solid currentColor;
		color: var(--fds-text-tertiary);
	}

	.level-fail {
		color: var(--fds-system-critical);
	}

	.level-warn {
		color: var(--fds-system-caution);
	}

	.level-ok {
		color: var(--fds-system-success);
	}

	.tokens {
		font-size: var(--fds-caption-font-size);
		color: var(--fds-text-tertiary);
		word-break: break-all;
	}

	.tokens code,
	.fix code {
		font-family: "Cascadia Mono", "Consolas", monospace;
		font-size: 11px;
	}

	.dialog :global(.message) {
		color: var(--fds-text-secondary);
	}

	.fix {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: wrap;
		margin-block-start: 2px;
		font-size: var(--fds-caption-font-size);
		color: var(--fds-text-secondary);
	}

	.fix-label {
		color: var(--fds-text-tertiary);
	}

	.mini-swatch {
		inline-size: 14px;
		block-size: 14px;
		border-radius: 3px;
		border: 1px solid var(--fds-card-stroke-default);
	}

	.css-issue {
		display: grid;
		grid-template-columns: auto auto 1fr;
		gap: 8px;
		align-items: baseline;
		padding: 6px 8px;
		border: 1px solid var(--fds-card-stroke-default);
		border-inline-start: 3px solid var(--fds-card-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-solid-background-secondary);
		font-size: var(--fds-caption-font-size);
	}

	.css-issue.fail {
		border-inline-start-color: var(--fds-system-critical);
	}

	.css-issue.warn {
		border-inline-start-color: var(--fds-system-caution);
	}

	.line-no {
		font-family: "Cascadia Mono", "Consolas", monospace;
		color: var(--fds-text-tertiary);
		white-space: nowrap;
	}

	.severity {
		font-weight: 600;
		color: var(--fds-system-caution);
		white-space: nowrap;
	}

	.fail .severity {
		color: var(--fds-system-critical);
	}

	.issue-message {
		color: var(--fds-text-primary);
		word-break: break-word;
	}

	.clean {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 10px;
		border: 1px solid var(--fds-card-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-solid-background-secondary);
		color: var(--fds-system-success);
	}

	.clean :global(.text-block) {
		color: var(--fds-text-secondary);
	}

	.gap {
		margin-left: 6px;
	}
</style>
