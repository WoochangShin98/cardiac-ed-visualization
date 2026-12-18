<!--
  One scrollytelling scene: text steps on the left, sticky chart on the right.
  `steps` are short HTML strings we write ourselves (numbers come from the cube).
-->
<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import Scrolly from './Scrolly.svelte';
	import { filters } from '#lib/state.svelte.ts';

	let {
		num,
		kicker,
		title,
		steps,
		graphic,
		step = $bindable(0),
		mobileInline = true,
		mobileTabs = false
	}: {
		num: string;
		kicker: string;
		title: string;
		steps: string[];
		graphic: Snippet<[number]>;
		step?: number;
		/** on a phone, show each step's chart right under its text instead of a pinned chart */
		mobileInline?: boolean;
		/** on a phone, show one chart with its caption under it and Prev / Next buttons (used for the 3D finale) */
		mobileTabs?: boolean;
	} = $props();

	let narrow = $state(false);
	onMount(() => {
		const mq = window.matchMedia('(max-width: 860px)');
		const on = () => (narrow = mq.matches);
		on();
		mq.addEventListener('change', on);
		return () => mq.removeEventListener('change', on);
	});
	const tabs = $derived(narrow && mobileTabs);
	const inline = $derived(narrow && mobileInline && !mobileTabs);
	const go = (d: number) => (step = Math.max(0, Math.min(steps.length - 1, step + d)));
</script>

<section class="scene">
	<header class="scene-head">
		<span class="num">{num}</span>
		<div>
			<div class="kicker">{kicker}</div>
			<h2>{title}</h2>
		</div>
	</header>

	{#if tabs}
		<!-- phone: one view, its caption right underneath, and buttons to step through -->
		<div class="tabs">
			<div class="tgraphic">{@render graphic(step)}</div>
			<div class="tnav" role="group" aria-label="Step through">
				<button onclick={() => go(-1)} disabled={step === 0}>← Prev</button>
				<span class="tdots">{#each steps as _, i}<button class="tdot" class:on={i === step} aria-label={`Step ${i + 1}`} onclick={() => (step = i)}></button>{/each}</span>
				<button onclick={() => go(1)} disabled={step === steps.length - 1}>Next →</button>
			</div>
			<div class="card mcard">
				<span class="dot">{step + 1}/{steps.length}</span>
				<div class="txt">{@html steps[step]}</div>
			</div>
		</div>
	{:else if inline}
		<!-- phone: text, then the chart for that step, one after another (nothing overlaps) -->
		<div class="mlist">
			{#each steps as text, i}
				<div class="mstep">
					<div class="card mcard">
						<span class="dot">{i + 1}/{steps.length}</span>
						<div class="txt">{@html text}</div>
					</div>
					<div class="mgraphic">{@render graphic(i)}</div>
				</div>
			{/each}
		</div>
	{:else}
	<div class="layout" class:pinned={narrow}>
		<div class="steps">
			<Scrolly bind:value={step}>
				{#each steps as text, i}
					<div class="step" class:active={step === i}>
						<div class="card">
							<span class="dot">{i + 1}/{steps.length}</span>
							<div class="txt">{@html text}</div>
						</div>
					</div>
				{/each}
			</Scrolly>
			<div class="spacer"></div>
		</div>
		<div class="graphic">
			<div class="graphic-inner">
				{#if filters.gender !== 'All'}
					<div class="sexchip">{filters.gender === 'Female' ? 'Women' : 'Men'} only</div>
				{/if}
				{@render graphic(step)}
			</div>
		</div>
	</div>
	{/if}
</section>

<style>
	.scene { margin: 0 auto; max-width: 1400px; padding: 8vh 28px 0; scroll-margin-top: 60px; }
	.scene-head { display: flex; gap: 18px; align-items: baseline; margin-bottom: 4vh; }
	.num { font-size: 3.4rem; font-weight: 800; color: #dbe4f3; line-height: 1; }
	.kicker { font-size: 0.78rem; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: #2563eb; }
	h2 { margin: 4px 0 0; font-size: clamp(1.6rem, 3vw, 2.3rem); letter-spacing: -0.025em; line-height: 1.15; }

	.layout { display: grid; grid-template-columns: minmax(250px, 0.62fr) minmax(0, 1.9fr); gap: 32px; }
	.steps { position: relative; z-index: 2; }
	.step { min-height: 78vh; display: flex; align-items: center; }
	.step:first-child { min-height: 50vh; align-items: flex-start; }
	.spacer { height: 20vh; }
	.card {
		background: #fff; border-radius: 16px; padding: 22px 24px;
		box-shadow: 0 10px 30px rgba(23, 43, 77, 0.08); border: 1px solid #e6ebf3;
		opacity: 0.35; transform: translateY(8px);
		transition: opacity 0.4s ease, transform 0.4s ease, border-color 0.4s;
	}
	.step.active .card { opacity: 1; transform: none; border-color: #bfd3fb; }
	.dot { font-size: 0.72rem; font-weight: 800; color: #94a3b8; letter-spacing: 0.08em; }
	.card .txt { margin: 6px 0 0; font-size: 1.05rem; line-height: 1.65; color: #1e293b; }
	/* key term explained inside the story (not only in the top bar) */
	.card :global(.def) { display: block; margin: 0 0 10px; padding: 8px 12px; border-radius: 10px; background: #f1f5f9; font-size: 0.88rem; line-height: 1.5; color: #334155; }
	.card :global(.def b) { color: #172b4d; }
	/* the one sentence the reader should remember from this step */
	.card :global(.km) { display: block; margin-top: 12px; padding: 9px 12px; border-radius: 10px; background: #fff7d6; border: 1px solid #fde68a; font-weight: 800; font-size: 0.98rem; color: #78350f; }
	.card :global(mark) { background: #fde68a; color: inherit; padding: 0 3px; border-radius: 3px; }
	.card :global(b.c) { color: #2563eb; }
	.card :global(b.n) { color: #d9622b; }

	.graphic { position: relative; }
	.graphic-inner {
		position: sticky; top: calc(8vh + 52px + var(--terms-h, 0px)); height: calc(84vh - 52px - var(--terms-h, 0px));
		background: #fff; border-radius: 20px; border: 1px solid #e6ebf3;
		box-shadow: 0 16px 40px rgba(23, 43, 77, 0.08);
		padding: 22px 24px; display: flex; flex-direction: column;
	}
	.sexchip {
		position: absolute; top: 14px; right: 16px; z-index: 3;
		font-size: 0.75rem; font-weight: 800; color: #fff; background: #172b4d;
		border-radius: 999px; padding: 3px 10px; letter-spacing: 0.02em;
	}

	@media (max-width: 860px) {
		.scene { padding: 6vh 12px 0; }
		.scene-head { margin-bottom: 2vh; }
		.num { font-size: 2.4rem; }
		/* inline mode (most scenes) */
		.mlist { display: flex; flex-direction: column; gap: 26px; padding-bottom: 4vh; }
		.mcard { opacity: 1; transform: none; padding: 16px 16px; border-color: #bfd3fb; }
		.mgraphic { margin-top: 10px; background: #fff; border: 1px solid #e6ebf3; border-radius: 16px; padding: 12px 10px; overflow-x: auto; }
		/* tabs mode (3D finale) */
		.tabs { display: flex; flex-direction: column; gap: 10px; padding-bottom: 4vh; }
		.tgraphic { background: #fff; border: 1px solid #e6ebf3; border-radius: 16px; padding: 10px; }
		.tnav { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
		.tnav > button { font: inherit; font-size: 0.85rem; font-weight: 700; border: 1px solid #cbd5e1; background: #fff; color: #172b4d; border-radius: 999px; padding: 7px 14px; }
		.tnav > button:disabled { opacity: 0.35; }
		.tdots { display: inline-flex; gap: 6px; }
		.tdot { width: 9px; height: 9px; padding: 0; border-radius: 50%; border: 0; background: #cbd5e1; }
		.tdot.on { background: #2563eb; }
		/* pinned mode: the chart stays under the progress bar, compact captions scroll underneath */
		.layout.pinned { grid-template-columns: minmax(0, 1fr); gap: 0; }
		.pinned .graphic { grid-row: 1; position: sticky; top: calc(var(--stepper-h, 0px) + var(--terms-h, 0px)); z-index: 3; min-width: 0; padding-bottom: 8px; background: #f4f6fa; }
		.pinned .graphic-inner { position: relative; top: 0; height: 56vh; padding: 8px; border-radius: 14px; }
		.pinned .steps { z-index: 1; min-width: 0; }
		.pinned .step { min-height: 55vh; align-items: flex-end; }
		.pinned .step:first-child { min-height: 30vh; }
		.pinned .card { background: #fff; padding: 12px 14px; font-size: 0.86rem; }
		.pinned .spacer { height: 6vh; }
		.pinned .card .txt { font-size: 0.9rem; line-height: 1.5; }
		.mcard .txt { font-size: 0.98rem; line-height: 1.6; }
	}
</style>
