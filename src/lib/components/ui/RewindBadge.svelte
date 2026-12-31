<script lang="ts">
	/**
	 * OpenAnime Rewind rozeti görseli.
	 *
	 * Site bu rozeti istemcide deterministik SVG olarak üretiyor
	 * (`openanime-x0Nw4ept.js`); üretici `$lib/components/ui/rewindBadge.ts` içine birebir
	 * port edildi. Burada yalnızca üretilen SVG basılıyor.
	 */
	import { buildRewindBadgeSvg, type RewindBadgeInfo } from "$lib/components/ui/rewindBadge";

	export let badge: RewindBadgeInfo;
	export let size = 24;

	$: svg = buildRewindBadgeSvg(badge, { size, label: badge.name ?? "" });
</script>

<span class="rewind-badge-host" style="width:{size}px;height:{size}px">{@html svg}</span>

<style>
	.rewind-badge-host {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		line-height: 0;
	}

	.rewind-badge-host :global(.rewind-badge) {
		display: inline-flex;
		width: 100%;
		height: 100%;
	}

	.rewind-badge-host :global(svg) {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
