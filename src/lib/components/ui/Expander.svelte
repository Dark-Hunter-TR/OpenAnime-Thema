<script context="module" lang="ts">
	let expanderId = 0;
</script>

<script lang="ts">
	/**
	 * openani.me'nin `fluent-svelte-extra` Expander'ı ile BİREBİR aynı DOM,
	 * sınıf adları ve görünüm; tek fark açılış animasyonunun süresi.
	 *
	 * Site ayarlar sayfasındaki her katlanır satır bu bileşenin aynısını
	 * kullanıyor. fluent'in kendi bileşeni süreyi `getCSSDuration()` ile
	 * okuyor ve hareket azaltma açıkken `0ms` oluyor; buradaki kopya
	 * `expander.ts` üzerinden sitenin normal sürelerine (500ms gövde /
	 * 167ms ok) düşüyor. Ayrıntılı gerekçe `expander.ts` başında.
	 */
	import { createEventDispatcher } from "svelte";
	import { expoOut } from "svelte/easing";

	import {
		expanderChevronDurationMs,
		expanderSlideDurationMs,
		fadeSlide,
		findScrollContainer,
		followScrollBottom,
		isScrolledToBottom
	} from "$lib/components/ui/expander";

	/** Katlanır satır açık mı? */
	export let expanded = false;
	/** Kapatılırsa başlık tıklanamaz ve ok düğmesi çizilmez (sabit satır). */
	export let expandable = true;
	/** Gövde açılış/kapanış animasyonu oynasın mı? */
	export let animate = true;
	/** Açılma yönü — sitedeki gibi varsayılan aşağı. */
	export let direction: "down" | "up" = "down";

	let className = "";
	export { className as class };

	/** İsteğe bağlı DOM referansları (fluent bileşenindeki API'nin aynısı). */
	export let containerElement: HTMLDivElement | null = null;
	export let headerElement: HTMLDivElement | null = null;
	export let contentElement: HTMLDivElement | null = null;

	const dispatch = createEventDispatcher<{ expand: void; collapse: void }>();

	const uid = (prefix: string) => `${prefix}${++expanderId}`;
	const headerId = uid("fds-expander-header-");
	const contentId = uid("fds-expander-content-");

	/**
	 * Ok dönüşü CSS geçişiyle yapılıyor (sitede olduğu gibi). Süre
	 * `--fds-control-fast-duration` token'ından gelir; hareket azaltma onu
	 * sıfırladıysa sitenin normal değeri olan 167ms kullanılır.
	 */
	const chevronDuration = expanderChevronDurationMs();

	$: dispatch(expanded ? "expand" : "collapse");

	/**
	 * Satır açılır/kapanırken kullanıcı sayfanın en altındaysa kaydırmayı
	 * openani.me'deki gibi satırın yeni yüksekliğiyle birlikte sürükler:
	 * açılışta en alta iner, kapanışta kapanmış hâlin en altına döner.
	 */
	function toggle() {
		if (!expandable) return;
		const container = findScrollContainer(containerElement);
		if (container && isScrolledToBottom(container)) {
			followScrollBottom(container, animate ? expanderSlideDurationMs() : 0);
		}
		expanded = !expanded;
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			toggle();
		}
	}
</script>

<div
	bind:this={containerElement}
	class="expander direction-{direction} {className}"
	style="--oa-expander-chevron-duration: {chevronDuration}ms"
	role="region"
	class:expanded
	class:expandable
	{...$$restProps}
>
	<svelte:element this="h">
		<div
			role="button"
			id={headerId}
			aria-controls={contentId}
			class="expander-header"
			aria-expanded={expanded}
			tabindex={expandable ? 0 : -1}
			bind:this={headerElement}
			on:keydown={handleKeydown}
			on:click={toggle}
		>
			{#if $$slots.icon}
				<div class="expander-icon">
					<slot name="icon" />
				</div>
			{/if}
			<span class="expander-header-title">
				<slot />
			</span>

			{#if expandable}
				<button
					class="expander-chevron"
					type="button"
					tabindex="-1"
					id={contentId}
					aria-labelledby={headerId}
				>
					<svg
						xmlns="http://www.w3.org/2000/svg"
						width="12"
						height="12"
						viewBox="0 0 12 12"
					>
						{#if direction === "down"}
							<path
								fill="currentColor"
								d="M2.14645 4.64645C2.34171 4.45118 2.65829 4.45118 2.85355 4.64645L6 7.79289L9.14645 4.64645C9.34171 4.45118 9.65829 4.45118 9.85355 4.64645C10.0488 4.84171 10.0488 5.15829 9.85355 5.35355L6.35355 8.85355C6.15829 9.04882 5.84171 9.04882 5.64645 8.85355L2.14645 5.35355C1.95118 5.15829 1.95118 4.84171 2.14645 4.64645Z"
							/>
						{:else}
							<path
								fill="currentColor"
								d="M2.14645 7.35355C2.34171 7.54882 2.65829 7.54882 2.85355 7.35355L6 4.20711L9.14645 7.35355C9.34171 7.54882 9.65829 7.54882 9.85355 7.35355C10.0488 7.15829 10.0488 6.84171 9.85355 6.64645L6.35355 3.14645C6.15829 2.95118 5.84171 2.95118 5.64645 3.14645L2.14645 6.64645C1.95118 6.84171 1.95118 7.15829 2.14645 7.35355Z"
							/>
						{/if}
					</svg>
				</button>
			{/if}
		</div>
	</svelte:element>

	{#if expanded}
		<div
			class="expander-content-anchor"
			transition:fadeSlide={{
				duration: animate ? expanderSlideDurationMs() : 0,
				easing: expoOut
			}}
		>
			<div class="expander-content" bind:this={contentElement}>
				<slot name="content" />
			</div>
		</div>
	{/if}
</div>

<style>
	.expander {
		border-radius: var(--fds-control-corner-radius);
		color: var(--fds-text-primary);
		display: flex;
		flex-direction: column;
		inline-size: 100%;
		user-select: none;
	}

	.expander .expander-header {
		transition: var(--fds-control-faster-duration) ease background;
	}

	.expander.expandable .expander-header:hover {
		background-color: var(--fds-control-fill-secondary);
		border: 1px solid var(--fds-control-stroke-default);
	}

	.expander.expandable .expander-header:active {
		background-color: var(--fds-control-fill-tertiary);
		border: 1px solid var(--fds-control-stroke-default);
	}

	.expander.direction-down .expander-content {
		border-block-start: none;
		border-radius: var(--fds-control-corner-radius);
		border-start-end-radius: 0 !important;
		border-start-start-radius: 0 !important;
	}

	.expander.direction-down.expanded .expander-header {
		border-end-end-radius: 0 !important;
		border-end-start-radius: 0 !important;
		border-radius: var(--fds-control-corner-radius);
	}

	.expander.direction-up .expander-content {
		border-bottom: none;
		border-end-end-radius: 0 !important;
		border-end-start-radius: 0 !important;
		border-radius: var(--fds-control-corner-radius);
	}

	.expander.direction-up .expander-content-anchor {
		order: -1;
	}

	.expander.direction-up.expanded .expander-header {
		border-radius: var(--fds-control-corner-radius);
		border-start-end-radius: 0 !important;
		border-start-start-radius: 0 !important;
	}

	.expander.expanded .expander-content {
		transform: none;
	}

	.expander.expanded .expander-chevron :global(svg) {
		transform: rotate(180deg);
	}

	.expander > :global(h3) {
		display: contents;
	}

	.expander-icon {
		margin-inline-end: 16px;
		block-size: 16px;
		color: var(--fds-text-primary);
		flex: 0 0 auto;
		inline-size: 16px;
	}

	.expander-icon > :global(svg) {
		fill: currentColor;
		block-size: auto;
		inline-size: 16px;
	}

	.expander-header {
		padding-inline-start: 16px;
		align-items: center;
		background-clip: padding-box;
		background-color: var(--fds-card-background-default);
		border: 1px solid var(--fds-card-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		box-sizing: border-box;
		display: flex;
		font-family: var(--fds-font-family-text);
		font-size: var(--fds-body-font-size);
		font-weight: 400;
		line-height: 20px;
		min-height: 50px;
		outline: none;
		padding: 8px;
		padding-inline-start: 16px;
		text-align: start;
		user-select: none;
	}

	.expander-header-title {
		flex: 1 1 auto;
	}

	.expander-header:focus-visible {
		box-shadow: var(--fds-focus-stroke);
	}

	.expander-header:active .expander-chevron {
		color: var(--fds-text-secondary);
	}

	.expander-chevron {
		margin-inline-start: 20px;
		align-items: center;
		appearance: none;
		background-color: var(--fds-subtle-fill-transparent);
		block-size: 32px;
		border: none;
		border-radius: var(--fds-control-corner-radius);
		color: var(--fds-text-primary);
		display: flex;
		flex: 0 0 auto;
		inline-size: 32px;
		justify-content: center;
		outline: none;
	}

	.expander-chevron:focus-visible {
		box-shadow: var(--fds-focus-stroke);
	}

	.expander-chevron :global(svg) {
		fill: currentColor;
		block-size: 12px;
		inline-size: 12px;
		transition: transform var(--oa-expander-chevron-duration, 167ms)
			var(--fds-control-fast-out-slow-in-easing);
	}

	.expander-content {
		background-clip: padding-box;
		background-color: var(--fds-card-background-secondary);
		border: 1px solid var(--fds-card-stroke-default);
		font-family: var(--fds-font-family-text);
		font-size: var(--fds-body-font-size);
		font-weight: 400;
		line-height: 20px;
		padding: 16px;
		transition: var(--fds-control-fast-duration) cubic-bezier(1, 1, 0, 1) transform;
		user-select: none;
	}

	.expander-content-anchor {
		max-block-size: 6.02e23vmax;
		position: relative;
	}
</style>
