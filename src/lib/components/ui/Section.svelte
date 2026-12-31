<script lang="ts">
	import { onMount } from "svelte";
	import { expoOut } from "svelte/easing";
	import { TextBlock } from "fluent-svelte-extra";
	import Tooltip from "$lib/components/ui/Tooltip.svelte";
	import {
		expanderChevronDurationMs,
		expanderSlideDurationMs,
		fadeSlide,
		findScrollContainer,
		followScrollBottom,
		isScrolledToBottom
	} from "$lib/components/ui/expander";
	import Icon from "$lib/components/ui/Icon.svelte";
	import type { IconName } from "$lib/components/ui/icons";

	export let icon: IconName;
	export let title: string;
	export let expanded = false;
	/**
	 * Verilirse başlıkta o bölüme özel bir "Sıfırla" düğmesi çıkar.
	 * Verilmezse düğme hiç render edilmez — her bölüm sıfırlanabilir olmak
	 * zorunda değil (ör. yalnız gezinme amaçlı olanlar).
	 */
	export let onReset: (() => void) | null = null;

	/**
	 * Bazı bölümler açık başlıyor; ilk kurulumda hepsi birden "açılıyor" gibi
	 * görünmesin diye giriş animasyonu yalnızca kullanıcı tıklamalarında
	 * oynasın (açılış süresi openani.me Expander'ıyla aynı: 500ms, expoOut).
	 */
	let ready = false;
	onMount(() => {
		ready = true;
	});

	/** Ok dönüşü de openani.me'deki Expander gibi 167ms'de tamamlanır. */
	const chevronDuration = expanderChevronDurationMs();

	let rootElement: HTMLElement | null = null;

	function toggle() {
		const container = findScrollContainer(rootElement);
		if (ready && container && isScrolledToBottom(container)) {
			followScrollBottom(container, expanderSlideDurationMs());
		}
		expanded = !expanded;
	}

	function handleReset(event: MouseEvent) {
		// Sıfırlama düğmesi başlık düğmesinin kardeşi; yine de olayın yukarı
		// kabarıp bölümü açıp kapatmasını istemiyoruz.
		event.stopPropagation();
		onReset?.();
	}
</script>

<!--
	Panelin her bölümü aynı sade kart kalıbından geçer. Fluent Expander
	yerine kendi hafif başlık düğmemiz kullanılıyor: başlık, ikon, açılır ok
	ve sıfırlama düğmesi tek hizada kalıyor; panelde gereksiz iç içe kutu ve
	`overflow` sürprizi oluşmuyor.
-->
<section class="oa-section" class:expanded bind:this={rootElement}>
	<div class="section-head">
		<button
			type="button"
			class="section-toggle"
			aria-expanded={expanded}
			on:click={toggle}
		>
			<span class="section-icon"><Icon name={icon} size={16} /></span>
			<span class="section-title">
				<TextBlock variant="bodyStrong">{title}</TextBlock>
			</span>
			<span
				class="section-chevron"
				class:open={expanded}
				style="--oa-expander-chevron-duration: {chevronDuration}ms"
			>
				<Icon name="chevronDown" size={14} />
			</span>
		</button>
		{#if onReset}
			<Tooltip text="{title} bölümünü varsayılana döndür">
				<button
					type="button"
					class="section-reset"
					aria-label="{title} bölümünü sıfırla"
					on:click={handleReset}
				>
					<Icon name="reset" size={14} />
				</button>
			</Tooltip>
		{/if}
	</div>

	{#if expanded}
		<div
			class="section-content"
			transition:fadeSlide={{
				duration: ready ? expanderSlideDurationMs() : 0,
				easing: expoOut
			}}
		>
			<slot />
		</div>
	{/if}
</section>

<style>
	.oa-section {
		border: 1px solid var(--fds-card-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-card-background-default);
		overflow: hidden;
		transition:
			border-color var(--fds-control-fast-duration) ease,
			background-color var(--fds-control-fast-duration) ease;
	}

	.oa-section:hover {
		border-color: var(--fds-control-stroke-default);
	}

	.section-head {
		display: flex;
		align-items: center;
		gap: 2px;
		min-height: 46px;
		padding-right: 8px;
	}

	.section-head :global(.tooltip-trigger) {
		flex: 0 0 auto;
		display: flex;
	}

	.section-toggle {
		flex: 1 1 auto;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 4px 8px 10px;
		border: none;
		border-radius: var(--fds-control-corner-radius);
		background: transparent;
		color: var(--fds-text-primary);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.section-toggle:hover {
		background-color: var(--fds-subtle-fill-secondary);
	}

	.section-toggle:focus-visible,
	.section-reset:focus-visible {
		outline: none;
		box-shadow: var(--fds-focus-stroke);
	}

	.section-icon {
		flex: 0 0 auto;
		width: 28px;
		height: 28px;
		display: grid;
		place-items: center;
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-subtle-fill-secondary);
		color: var(--fds-text-secondary);
	}

	.expanded .section-icon {
		color: var(--fds-accent-default);
	}

	.section-title {
		flex: 1 1 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.section-chevron {
		flex: 0 0 auto;
		display: inline-flex;
		color: var(--fds-text-tertiary);
		transition: transform var(--oa-expander-chevron-duration, 167ms)
			var(--fds-control-fast-out-slow-in-easing);
	}

	.section-chevron.open {
		transform: rotate(180deg);
	}

	.section-reset {
		flex: 0 0 auto;
		width: 28px;
		height: 28px;
		display: grid;
		place-items: center;
		border: none;
		border-radius: var(--fds-control-corner-radius);
		background: transparent;
		color: var(--fds-text-tertiary);
		cursor: pointer;
	}

	.section-reset:hover {
		background-color: var(--fds-subtle-fill-secondary);
		color: var(--fds-text-primary);
	}

	.section-content {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 12px 14px 14px;
		border-top: 1px solid var(--fds-divider-stroke-default);
	}

	/* `overflow: hidden` taşıyan çocuklar dikey flex içinde sıfır yüksekliğe
	   ezilebiliyor — hiçbiri küçülmesin. */
	.section-content > :global(*) {
		flex: 0 0 auto;
	}
</style>
