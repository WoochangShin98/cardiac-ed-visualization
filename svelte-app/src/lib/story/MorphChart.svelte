<!-- Coordinated views of reported pain: averages and full distributions. -->
<script lang="ts">
	import { COLORS, NON_CARDIAC, nz, fmt1, fmtInt, pct, type Cell, type Cube } from '#lib/cube.ts';
	import { filters } from '#lib/state.svelte.ts';
	import { storyCell } from './story.ts';
	import { showTip, hideTip } from '#lib/tooltip.svelte.ts';

	let { cube, step }: { cube: Cube; step: number } = $props();
	let selectedAcuity = $state<string | null>(null);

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
				const cell = storyCell(cube, group.g, { acuity });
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
	const meanPosition = (bar: (typeof bars)[number]) => {
		const mean = Math.max(0, Math.min(10, bar.mean));
		const lowerPain = Math.floor(mean);
		const before = bar.shares.slice(0, lowerPain).reduce((sum, share) => sum + share, 0);
		return before + (mean - lowerPain) * (bar.shares[lowerPain] ?? 0);
	};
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
		<p class="view-sub">Share of visits at each pain score; darker colors indicate more pain. The diamond marks the mean. Click an acuity label to focus on one level.</p>
		<svg viewBox={`0 0 ${distView.w} ${distView.h}`} role="img" aria-label="Full distribution of reported pain by triage acuity">
			{#each visibleLevels as acuity, ai}
				<g class:chosen={selectedAcuity === acuity} class="acuity-choice" role="button" tabindex="0" aria-pressed={selectedAcuity === acuity} aria-label={`Show only pain distribution for acuity ${acuity}`} onclick={() => chooseAcuity(acuity)} onkeydown={(event) => (event.key === 'Enter' || event.key === ' ') && chooseAcuity(acuity)}>
					<text x={distView.left - 8} y={distView.top + ai * (distributionChartHeight / visibleLevels.length) + 20} class="lbl" text-anchor="end">Acuity {acuity}</text>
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
						{@const previous = bar.shares.slice(0, pain).reduce((a, b) => a + b, 0)}
						<rect x={distributionX(previous)} y={y} width={Math.max(0, bar.shares[pain] * distributionChartWidth - 0.6)} height="12" style:fill={painFill(bi, pain)}
							role="presentation"
							onmousemove={(event) => showTip(event, [`${displayName(bar.g)} · acuity ${bar.acuity}`, `Pain ${pain}: ${pct(bar.shares[pain])} of visits`, `n = ${fmtInt(bar.cell?.pain.n)}`])}
							onmouseleave={hideTip} />
					{/each}
					{@const meanMarkerX = distributionX(meanPosition(bar))}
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
	.views { display: block; flex: 1 1 auto; min-height: 0; }
	.view { min-width: 0; padding: 10px 10px 6px; border: 1px solid #e6ebf3; border-radius: 12px; background: #fbfcfe; opacity: 0.7; transition: opacity 0.35s ease, border-color 0.35s ease, box-shadow 0.35s ease; }
	.view.active { opacity: 1; border-color: #bfd3fb; box-shadow: 0 6px 16px rgba(37, 99, 235, 0.08); }
	h3 { margin: 0; font-size: 0.9rem; }
	.view-sub { margin: 3px 0 0; min-height: 30px; font-size: 0.72rem; line-height: 1.35; color: #64748b; }
	svg { display: block; width: 100%; height: auto; margin-top: 4px; }
	.legend { display: flex; flex-wrap: wrap; gap: 8px 12px; font-size: 0.68rem; color: #475569; }
	.legend span { display: inline-flex; align-items: center; gap: 4px; }
	.legend i { width: 9px; height: 9px; border-radius: 2px; display: inline-block; }
	.hidden-box { fill: #f8fafc; stroke-dasharray: 4 3; stroke-width: 1.5; }
	.hidden-txt { font-size: 9px; font-weight: 700; fill: #64748b; }
	.note { font-size: 0.78rem; color: #64748b; margin-top: 4px; }
	.tick { font-size: 10px; fill: #64748b; }
	.lbl { font-size: 10.5px; font-weight: 700; fill: #172033; }
	.mean-swatch { width: 0 !important; height: 12px !important; border-left: 3px solid #64748b; border-radius: 0 !important; }
	.acuity-choice { cursor: pointer; }
	.acuity-choice.chosen .lbl { fill: #2563eb; }
	.clear-selection { margin-top: 4px; align-self: flex-start; font: inherit; font-size: 0.72rem; padding: 4px 8px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; color: #2563eb; cursor: pointer; }
	.foot { font-size: 0.88rem; margin-top: 6px; transition: opacity 0.35s ease; }
</style>
