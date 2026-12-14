<!-- Coordinated views of reported pain: averages and full distributions. -->
<script lang="ts">
	import { COLORS, NON_CARDIAC, nz, fmt1, fmtInt, pct, type Cell, type Cube } from '#lib/cube.ts';
	import { filters } from '#lib/state.svelte.ts';
	import { storyCell, reduceMotion } from './story.ts';
	import { Tween } from 'svelte/motion';
	import { cubicInOut } from 'svelte/easing';
	import { showTip, hideTip } from '#lib/tooltip.svelte.ts';

	let { cube, step }: { cube: Cube; step: number } = $props();
	let selectedAcuity = $state<string | null>(null);

	// Women -> men animation (local to this chart; the page-wide Gender switch is not changed).
	// null = follow the page setting.
	// scroll-driven: the first card of this chart shows women, the next card shows men (no button needed)
	const localSex = $derived<'Female' | 'Male'>(step >= 1 ? 'Male' : 'Female');

	const levels = ['1', '2', '3', '4'];
	const K = 11;
	const distView = { w: 700, h: 330, left: 88, right: 74, top: 28, bottom: 42 };
	const CARDIAC_PAIN_COLORS = [
		'#ffffff', '#eff6ff', '#dbeafe', '#bfdbfe', '#93c5fd', '#60a5fa',
		'#3b82f6', '#2563eb', '#1d4ed8', '#1e40af', '#172554'
	];
	const NON_CARDIAC_PAIN_COLORS = [
		'#ffffff', '#fff7ed', '#ffedd5', '#fed7aa', '#fdba74', '#fb923c',
		'#f97316', '#ea580c', '#c2410c', '#9a3412', '#7c2d12'
	];

	const dist = (c: Cell | null) => {
		const values = c?.pain.dist.map(nz) ?? new Array(K).fill(0);
		const total = values.reduce((a, b) => a + b, 0) || 1;
		return values.map((value) => value / total);
	};

	const bars = $derived(
		levels.flatMap((acuity, ai) =>
			[
				{ g: filters.group, col: COLORS.focus, gi: 0 },
				{ g: NON_CARDIAC, col: COLORS.baseline, gi: 1 }
			].map((group) => {
				const cell = storyCell(cube, group.g, localSex ? { acuity, gender: localSex } : { acuity });
				return {
					...group,
					ai,
					acuity,
					cell,
					mean: cell?.pain.mean ?? 0,
					shares: dist(cell),
					ok: !!cell && cell.pain.n > 0
				};
			})
		)
	);

	const distributionChartWidth = distView.w - distView.left - distView.right;
	const distributionChartHeight = distView.h - distView.top - distView.bottom;
	const displayName = (group: string) => (group === NON_CARDIAC ? 'Non-cardiac' : group);
	const severe = (shares: number[]) => shares.slice(7).reduce((a, b) => a + b, 0);
	const all = $derived({
		f: dist(storyCell(cube, filters.group)),
		b: dist(storyCell(cube, NON_CARDIAC))
	});

	const visibleLevels = $derived(selectedAcuity ? [selectedAcuity] : levels);
	const distributionY = (ai: number, gi: number) =>
		distView.top + ai * (distributionChartHeight / visibleLevels.length) + 7 + gi * 17;
	const distributionX = (share: number) => distView.left + share * distributionChartWidth;
	const meanX = distView.w - distView.right + 8;
	// bars are left-aligned from the most severe pain (10) down to no pain (0),
	// so the coloured part of every bar starts at the same left edge
	const posOf = (shares: number[], m: number) => {
		const mean = Math.max(0, Math.min(10, m));
		const lowerPain = Math.floor(mean);
		const before = shares.slice(0, lowerPain).reduce((sum, share) => sum + share, 0);
		return 1 - (before + (mean - lowerPain) * (shares[lowerPain] ?? 0));
	};
	const above = (shares: number[], pain: number) => shares.slice(pain + 1).reduce((a, b) => a + b, 0);

	// bars slide instead of jumping whenever the data behind them changes (gender, group, ...)
	const tw = Tween.of(() => bars.map((b) => ({ s: b.shares, m: b.mean })), {
		duration: reduceMotion() ? 0 : 1100,
		easing: cubicInOut
	});
	const cur = (bi: number) => tw.current[bi] ?? { s: bars[bi].shares, m: bars[bi].mean };

	// women's mean-marker positions, shown as a ghost once the chart has moved on to men
	const ghost = $derived(
		localSex === 'Male'
			? levels.flatMap((acuity) => [filters.group, NON_CARDIAC].map((g) => {
				const c = storyCell(cube, g, { acuity, gender: 'Female' });
				return posOf(dist(c), c?.pain.mean ?? 0);
			}))
			: null
	);
	const chooseAcuity = (acuity: string) => {
		selectedAcuity = selectedAcuity === acuity ? null : acuity;
	};
	const painFill = (barIndex: number, pain: number) => {
		const bar = bars[barIndex];
		return (bar.g === NON_CARDIAC ? NON_CARDIAC_PAIN_COLORS : CARDIAC_PAIN_COLORS)[pain];
	};
</script>

<div class="title">Reported pain by triage acuity</div>
<div class="sub">Full distribution of reported pain by triage acuity; mean pain is shown beside each group’s bar.</div>

<div class="views">
	<section class="view active">
		<h3>Full distribution of reported pain</h3>
		<p class="view-sub">Bars start at the left with the most severe pain (darkest) and end with no pain (white): a longer coloured bar = more pain. The diamond marks the mean. Click an acuity label to focus on one level.</p>
		<div class="play">
			<span class="sexpill" class:on={localSex === 'Female'}>Women</span><span class="arrow">→</span><span class="sexpill" class:on={localSex === 'Male'}>Men</span>
			<span class="now">{#if localSex === 'Male'}<span class="g">◇ = women's mean</span>: men report less pain, so every coloured bar gets shorter{:else}Keep scrolling to switch to men{/if}</span>
		</div>
		<svg viewBox={`0 0 ${distView.w} ${distView.h}`} role="img" aria-label="Full distribution of reported pain by triage acuity">
			<defs><marker id="shift-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#be185d" /></marker></defs>
			{#each visibleLevels as acuity, ai}
				<g class:chosen={selectedAcuity === acuity} class="acuity-choice" role="button" tabindex="0" aria-pressed={selectedAcuity === acuity} aria-label={`Show only pain distribution for acuity ${acuity}`} onclick={() => chooseAcuity(acuity)} onkeydown={(event) => (event.key === 'Enter' || event.key === ' ') && chooseAcuity(acuity)}>
					<text x={distView.left - 8} y={distView.top + ai * (distributionChartHeight / visibleLevels.length) + 20} class="lbl" text-anchor="end">Acuity {acuity}{#if acuity === '1'}<tspan x={distView.left - 8} dy="12" class="sub1">most urgent</tspan>{/if}</text>
				</g>
			{/each}
			{#each [0, 0.25, 0.5, 0.75, 1] as tick}
				<text x={distView.left + tick * distributionChartWidth} y={distView.h - 12} class="tick" text-anchor="middle">{tick * 100}%</text>
			{/each}
			{#each bars as bar, bi}
				{#if !selectedAcuity || bar.acuity === selectedAcuity}
					{@const rowIndex = visibleLevels.indexOf(bar.acuity)}
					{@const y = distributionY(rowIndex, bar.gi)}
				{#if bar.ok}
					{#each { length: K } as _, pain}
						{@const sh = cur(bi).s}
						{@const previous = above(sh, pain)}
						<rect x={distributionX(previous)} y={y} width={Math.max(0, (sh[pain] ?? 0) * distributionChartWidth - 0.6)} height="12" style:fill={painFill(bi, pain)}
							role="presentation"
							onmousemove={(event) => showTip(event, [`${displayName(bar.g)} · acuity ${bar.acuity}`, `Pain ${pain}: ${pct(bar.shares[pain])} of visits`, `n = ${fmtInt(bar.cell?.pain.n)}`])}
							onmouseleave={hideTip} />
					{/each}
					{@const meanMarkerX = distributionX(posOf(cur(bi).s, cur(bi).m))}
					{#if ghost && localSex === 'Male'}
						{@const gx = distributionX(ghost[bi])}
						<line x1={gx} x2={meanMarkerX + (meanMarkerX > gx ? -5 : 5)} y1={y - 2} y2={y - 2} stroke="#be185d" stroke-width="2" marker-end="url(#shift-arrow)" class="shift" />
						<polygon points={`${gx},${y - 7} ${gx + 4},${y - 2} ${gx},${y + 3} ${gx - 4},${y - 2}`} fill="#fff" stroke="#be185d" stroke-width="1.6" stroke-dasharray="2 1.5" />
					{/if}
					<line x1={meanMarkerX} x2={meanMarkerX} y1={y - 3} y2={y + 15} stroke={bar.col} stroke-width="2.5" />
					<polygon points={`${meanMarkerX},${y - 7} ${meanMarkerX + 4},${y - 2} ${meanMarkerX},${y + 3} ${meanMarkerX - 4},${y - 2}`} fill={bar.col} stroke="#fff" stroke-width="1" role="presentation"
						onmousemove={(event) => showTip(event, [`${displayName(bar.g)} · acuity ${bar.acuity}`, `Mean pain ${fmt1(bar.mean)} / 10`])} onmouseleave={hideTip} />
				{:else}
					<rect x={distView.left} y={y} width={distributionChartWidth} height="12" rx="3" class="hidden-box" style:stroke={bar.col} />
					<text x={distView.left + 6} y={y + 10} class="hidden-txt">Hidden for privacy</text>
				{/if}
				{/if}
			{/each}
		</svg>
		{#if selectedAcuity}<button class="clear-selection" onclick={() => (selectedAcuity = null)}>Show all acuities</button>{/if}
		<div class="legend"><span><i style:background={COLORS.focus}></i>Top bar: {displayName(filters.group)}</span><span><i style:background={COLORS.baseline}></i>Bottom bar: Non-cardiac</span><span><i class="mean-swatch"></i>Mean</span></div>
	</section>
</div>

{#if bars.some((bar) => !bar.ok)}
	<div class="note">Dashed boxes: fewer than {cube.meta.min_cell_size} visits, hidden to protect patient privacy.</div>
{/if}
<div class="foot" style:opacity={step >= 2 ? 1 : 0}>
	Severe pain (7–10): <b style:color={COLORS.focus}>{pct(severe(all.f))}</b> of {displayName(filters.group)} vs
	<b style:color={COLORS.baseline}>{pct(severe(all.b))}</b> of non-cardiac visits
</div>

<style>
	.title { font-size: 1.1rem; font-weight: 700; }
	.sub { font-size: 0.8rem; color: #64748b; margin-top: 6px; line-height: 1.45; }
	.views { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
	.view { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; min-width: 0; padding: 10px 10px 6px; border: 1px solid #e6ebf3; border-radius: 12px; background: #fbfcfe; opacity: 0.7; transition: opacity 0.35s ease, border-color 0.35s ease, box-shadow 0.35s ease; }
	.view.active { opacity: 1; border-color: #bfd3fb; box-shadow: 0 6px 16px rgba(37, 99, 235, 0.08); }
	h3 { margin: 0; font-size: 0.9rem; }
	.view-sub { margin: 3px 0 0; min-height: 30px; font-size: 0.72rem; line-height: 1.35; color: #64748b; }
	/* the chart shrinks to the space left in the card instead of spilling out of it */
	svg { display: block; width: 100%; flex: 1 1 0; min-height: 140px; margin-top: 4px; }
	.legend { display: flex; flex-wrap: wrap; gap: 8px 12px; font-size: 0.68rem; color: #475569; }
	.legend span { display: inline-flex; align-items: center; gap: 4px; }
	.legend i { width: 9px; height: 9px; border-radius: 2px; display: inline-block; }
	.hidden-box { fill: #f8fafc; stroke-dasharray: 4 3; stroke-width: 1.5; }
	.hidden-txt { font-size: 9px; font-weight: 700; fill: #64748b; }
	.note { font-size: 0.78rem; color: #64748b; margin-top: 4px; }
	.tick { font-size: 10px; fill: #64748b; }
	.lbl { font-size: 10.5px; font-weight: 700; fill: #172033; }
	.sub1 { font-size: 8.5px; font-weight: 600; fill: #64748b; }
	.mean-swatch { width: 0 !important; height: 12px !important; border-left: 3px solid #64748b; border-radius: 0 !important; }
	.acuity-choice { cursor: pointer; }
	.acuity-choice.chosen .lbl { fill: #2563eb; }
	.clear-selection { margin-top: 4px; align-self: flex-start; font: inherit; font-size: 0.72rem; padding: 4px 8px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; color: #2563eb; cursor: pointer; }
	.foot { font-size: 0.88rem; margin-top: 6px; transition: opacity 0.35s ease; }
	.play { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 6px 0 2px; font-size: 0.78rem; color: #475569; }
	.play button { font: inherit; font-weight: 700; border: 1px solid #be185d; color: #be185d; background: #fff; border-radius: 999px; padding: 4px 12px; cursor: pointer; }
	.play button.ghost { border-color: #cbd5e1; color: #475569; }
	.play .g { color: #be185d; font-weight: 700; }
	.sexpill { font-weight: 800; padding: 3px 12px; border-radius: 999px; border: 1px solid #cbd5e1; color: #94a3b8; transition: all 0.4s; }
	.sexpill.on { background: #172b4d; border-color: #172b4d; color: #fff; }
	.arrow { color: #94a3b8; font-weight: 800; }
	.shift { animation: grow 0.9s ease-out; }
	@keyframes grow { from { opacity: 0; } }
</style>
