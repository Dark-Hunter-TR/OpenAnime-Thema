<script lang="ts">
	import { Flyout, Slider, TextBlock, TextBox } from "fluent-svelte-extra";
	import Tooltip from "$lib/components/ui/Tooltip.svelte";
	import ColorPicker from "$lib/components/ui/ColorPicker.svelte";
	import type { ColorTokenSpec } from "$lib/theme/customization";
	import { toCssColor } from "$lib/theme/customization";

	export let spec: ColorTokenSpec;
	export let hex = "#ffffff";
	export let alpha: number = spec.defaultAlpha;
	export let disabled = false;

	// Değeri üst bileşen `toCssColor` ile kendisi hesaplıyor; buradaki hesap
	// yalnızca önizleme çipi için. Böylece tek yönlü veri akışı korunuyor.
	$: css = toCssColor(hex, alpha);
	$: valid = css !== null;

	let pickerOpen = false;
</script>

<div class="color-field" class:disabled>
	<div class="color-row">
		<Flyout bind:open={pickerOpen} placement="bottom" alignment="end">
			<Tooltip text="Renk paletini aç">
				<button
					type="button"
					class="chip-button"
					{disabled}
					aria-label="{spec.label} için renk paleti"
				>
					<span class="chip" style={valid ? `background: ${css}` : ""}></span>
				</button>
			</Tooltip>
			<svelte:fragment slot="flyout">
				<ColorPicker bind:hex {disabled} />
			</svelte:fragment>
		</Flyout>

		<div class="meta">
			<Tooltip text="{spec.token} — {spec.hint}">
				<span class="label"><TextBlock variant="bodyStrong">{spec.label}</TextBlock></span>
			</Tooltip>
		</div>

		<div class="hex-wrap">
			<TextBox bind:value={hex} {disabled} placeholder="#ffffff" clearButton={false} />
		</div>
	</div>

	{#if spec.alpha}
		<div class="alpha">
			<div class="alpha-head">
				<TextBlock variant="caption">Saydamlık</TextBlock>
				<span class="value"><TextBlock variant="caption">%{alpha}</TextBlock></span>
			</div>
			<Slider bind:value={alpha} min={0} max={100} step={1} {disabled} suffix="%" tooltip={false} />
		</div>
	{/if}
</div>

<style>
	.color-field {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 8px 10px;
		border: 1px solid var(--fds-divider-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		background-color: var(--fds-subtle-fill-transparent);
	}

	.color-field.disabled {
		opacity: 0.72;
	}

	.color-row {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.color-row :global(.tooltip-trigger) {
		flex: 0 0 auto;
		display: flex;
	}

	.chip-button {
		flex: 0 0 auto;
		width: 30px;
		height: 30px;
		padding: 0;
		display: grid;
		place-items: center;
		border: 1px solid var(--fds-control-stroke-default);
		border-radius: var(--fds-control-corner-radius);
		background: transparent;
		cursor: pointer;
	}

	.chip-button:hover:not(:disabled) {
		background-color: var(--fds-subtle-fill-secondary);
	}

	.chip-button:focus-visible {
		outline: none;
		box-shadow: var(--fds-focus-stroke);
	}

	.chip-button:disabled {
		cursor: default;
	}

	.chip {
		width: 20px;
		height: 20px;
		display: block;
		border-radius: calc(var(--fds-control-corner-radius) - 1px);
		border: 1px solid var(--fds-control-stroke-default);
		background-color: var(--fds-control-alt-fill-tertiary);
	}

	.meta {
		flex: 1 1 auto;
		min-width: 0;
		overflow: hidden;
	}

	.label {
		display: block;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.label :global(.text-block) {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--fds-body-font-size);
	}

	.hex-wrap {
		flex: 0 0 106px;
		min-width: 0;
	}

	.alpha {
		display: flex;
		flex-direction: column;
		gap: 0;
	}

	.alpha-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	.value {
		display: inline-flex;
		font-variant-numeric: tabular-nums;
		color: var(--fds-text-secondary);
	}

	.value :global(.text-block) {
		color: inherit;
		font-size: inherit;
		line-height: inherit;
	}

	.alpha :global(.slider) {
		min-block-size: 26px;
		block-size: 26px;
	}
</style>
