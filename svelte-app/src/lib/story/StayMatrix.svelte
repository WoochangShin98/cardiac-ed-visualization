<!--
  Stay matrix: heart condition (rows) x triage acuity (columns) x gender (two triangles per cell).
  step 0: color = median ED stay (women = upper-left triangle, men = lower-right)
  step 1: color = gender gap (women minus men), diverging scale
  Hidden cells (fewer than min_cell_size visits) are hatched, never shown as zero.
-->
<script lang="ts">
	import { ALL, NON_CARDIAC, CARDIAC_ALL, fmt1, fmtInt, getCell, DEFAULT_FILTERS, type Cube } from '#lib/cube.ts';
	import { filters } from '#lib/state.svelte.ts';
	import { showTip, hideTip } from '#lib/tooltip.svelte.ts';
	import { COND_COLORS } from './story.ts';

	let { cube, step }: { cube: Cube; step: number } = $props();

	const ACU = ['1', '2', '3', '4'];
	const groups = $derived([
		NON_CARDIAC,
		CARDIAC_ALL,
		...cube.meta.dim_values.group.filter((g) => ![ALL, NON_CARDIAC, CARDIAC_ALL].includes(g))
	]);
	const med = (g: string, a: string, gender: string) =>
		getCell(cube, { ...DEFAULT_FILTERS, group: g, acuity: a, gender })?.los.median ?? null;
	const nOf = (g: string, a: string, gender: string) =>
		getCell(cube, { ...DEFAULT_FILTERS, group: g, acuity: a, gender })?.n ?? null;

	const grid = $derived(
		groups.map((g) => ({
			g,
			cells: ACU.map((a) => ({ a, f: med(g, a, 'Female'), m: med(g, a, 'Male'), nf: nOf(g, a, 'Female'), nm: nOf(g, a, 'Male') }))
		}))
	);

	// color scales
	const LO = 2, HI = 8;
	// single-hue green scale (colorblind-safe: only lightness changes): light = short stay, dark green = long stay.
	// Lightness rises steadily, so it also reads correctly in grayscale.
	const seq = ['#f7fcf5', '#c7e9c0', '#74c476', '#238b45', '#00441b'];
	function lerp(a: string, b: string, t: number) {
		const p = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
		const [x, y] = [p(a), p(b)];
		return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`;
	}
	const stayColor = (v: number | null) => {
		if (v == null) return null;
		const t = Math.max(0, Math.min(1, (v - LO) / (HI - LO))) * (seq.length - 1);
		const i = Math.min(seq.length - 2, Math.floor(t));
		return lerp(seq[i], seq[i + 1], t - i);
	};
	// pick white or dark text for a value printed on a colored cell
	const stayDark = (v: number | null) => v != null && (v - LO) / (HI - LO) > 0.55;
	const gapDark = (d: number | null) => d != null && Math.abs(d) / 1.2 > 0.6;
	const gapColor = (d: number | null) => {
		if (d == null) return null;
		const t = Math.max(-1, Math.min(1, d / 1.2));
		// colorblind-safe diverging scale (PuOr): purple = women longer, orange = men longer
		return t >= 0 ? lerp('#f7f7f7', '#5e3c99', t) : lerp('#f7f7f7', '#e66101', -t);
	};

	let w = $state(700);
	let h = $state(440);
	// phone widths: short row labels, numbered columns, smaller margins
	const narrow = $derived(w < 560);
	const shortLabel = (g: string) =>
		g === CARDIAC_ALL ? 'All cardiac' : g.replace(' / ischemia', '').replace(' / symptoms', '').replace('Other cardiovascular', 'Other CV');
	// left margin grows with the longest row label so 'Chest pain / symptoms' is never cut off
	const m = $derived(
		narrow
			? { top: 44, right: 6, bottom: 30, left: Math.max(...groups.map((g) => shortLabel(g).length)) * 7 + 14 }
			: { top: 34, right: 16, bottom: 36, left: Math.max(168, Math.max(...groups.map((g) => (g === CARDIAC_ALL ? 11 : g.length))) * 7.6 + 24) }
	);
	const cw = $derived((w - m.left - m.right) / ACU.length);
	const rh = $derived(Math.min(80, (h - m.top - m.bottom) / groups.length));
	const label = (g: string) => (g === CARDIAC_ALL ? 'All cardiac' : g);
	const rowLabel = (g: string) => (narrow ? shortLabel(g) : label(g));

	const womenLonger = $derived(
		grid.filter((r) => r.g !== NON_CARDIAC && r.g !== CARDIAC_ALL)
			.flatMap((r) => r.cells).filter((c) => c.f != null && c.m != null)
	);
	const kW = $derived(womenLonger.filter((c) => c.f! > c.m!).length);
	// annotation targets for the story steps
	const bigGap = $derived.by(() => {
		let best: { i: number; j: number; d: number } | null = null;
		grid.forEach((r, i) => {
			if (r.g === NON_CARDIAC || r.g === CARDIAC_ALL) return;
			r.cells.forEach((c, j) => {
				if (c.f == null || c.m == null) return;
				const d = c.f - c.m;
				if (!best || Math.abs(d) > Math.abs(best.d)) best = { i, j, d };
			});
		});
		return best as { i: number; j: number; d: number } | null;
	});
</script>

<div class="title">{step <= 1 ? 'Median ED stay: condition × acuity × gender' : 'Gender gap in ED stay (women − men)'}</div>
<div class="sub">
	<span class="cellkey"><svg width="34" height="24" aria-hidden="true"><path d="M1,1 L33,1 L1,23 Z" fill="#c7e9c0" /><path d="M33,1 L33,23 L1,23 Z" fill="#74c476" /><text x="5" y="11" class="sym">♀</text><text x="29" y="21" text-anchor="end" class="sym">♂</text></svg>
		<span>each cell: <b>♀ women</b> (upper-left) · <b>♂ men</b> (lower-right)</span></span> <span>Hatched = too few visits.</span>
	<span class="legend">
		{#if step <= 1}
			{LO} h <span class="bar" style:background={`linear-gradient(90deg, ${seq.join(',')})`}></span> {HI}+ h
		{:else}
			men longer <span class="bar" style:background="linear-gradient(90deg,#e66101,#f7f7f7,#5e3c99)"></span> women longer
		{/if}
	</span>
</div>

<div class="wrap" bind:clientWidth={w} bind:clientHeight={h}>
	<svg width={w} height={h} role="img" aria-label="Heatmap of median ED stay by condition, acuity and gender">
		<defs>
			<pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
				<rect width="6" height="6" fill="#f1f5f9" /><line x1="0" y1="0" x2="0" y2="6" stroke="#cbd5e1" stroke-width="2" />
			</pattern>
		</defs>
		{#if narrow}
			<text x={m.left} y={m.top - 28} class="colhead">Triage acuity (1 = most urgent) →</text>
		{/if}
		{#each ACU as a, j}
			<text x={m.left + (j + 0.5) * cw} y={m.top - 10} text-anchor="middle" class="col">{narrow ? a : `Acuity ${a}${a === '1' ? ' (most urgent)' : ''}`}</text>
		{/each}
		{#each grid as r, i}
			{@const y = m.top + i * rh}
			<text x={m.left - 12} y={y + rh / 2 + 4} text-anchor="end" class="row"
				class:sel={filters.group === r.g}>{rowLabel(r.g)}</text>
			{#if i === 2}<line x1={Math.max(0, m.left - 150)} x2={m.left + cw * ACU.length} y1={y} y2={y} stroke="#94a3b8" stroke-dasharray="3 3" />{/if}
			{#each r.cells as c, j}
				{@const x = m.left + j * cw + 2}
				{@const cwi = cw - 4} {@const rhi = rh - 4}
				{@const fc = step <= 1 ? stayColor(c.f) : gapColor(c.f != null && c.m != null ? c.f - c.m : null)}
				{@const mc = step <= 1 ? stayColor(c.m) : gapColor(c.f != null && c.m != null ? c.f - c.m : null)}
				<g role="presentation"
					onmousemove={(e) => showTip(e, [`${label(r.g)} · acuity ${c.a}`,
						`Women: ${c.f != null ? fmt1(c.f) + ' h' : 'hidden'}${c.nf ? ` (n ≈ ${fmtInt(c.nf)})` : ''}`,
						`Men: ${c.m != null ? fmt1(c.m) + ' h' : 'hidden'}${c.nm ? ` (n ≈ ${fmtInt(c.nm)})` : ''}`,
						c.f != null && c.m != null ? `Women − men: ${c.f - c.m >= 0 ? '+' : ''}${fmt1(c.f - c.m)} h` : ''])}
					onmouseleave={hideTip}>
					<path d={`M${x},${y + 2} L${x + cwi},${y + 2} L${x},${y + 2 + rhi} Z`} fill={fc ?? 'url(#hatch)'} class="tri" />
					<path d={`M${x + cwi},${y + 2} L${x + cwi},${y + 2 + rhi} L${x},${y + 2 + rhi} Z`} fill={mc ?? 'url(#hatch)'} class="tri" />
					<rect x={x} y={y + 2} width={cwi} height={rhi} fill="none" stroke="#fff" stroke-width="2" rx="3" />
					{#if step >= 2 && c.f != null && c.m != null}
						<text x={x + cwi / 2} y={y + 2 + rhi / 2 + 4} text-anchor="middle" class="gap" class:light={gapDark(c.f - c.m)}>{c.f - c.m >= 0 ? '+' : ''}{fmt1(c.f - c.m)}</text>
					{:else if step <= 1}
						<text x={x + 6} y={y + 16} class="v" class:light={stayDark(c.f)}>♀{cwi > 90 && c.f != null ? ' ' + fmt1(c.f) : ''}</text>
						<text x={x + cwi - 6} y={y + rhi - 4} text-anchor="end" class="v" class:light={stayDark(c.m)}>{cwi > 90 && c.m != null ? fmt1(c.m) + ' ' : ''}♂</text>
					{/if}
				</g>
			{/each}
		{/each}
		<!-- story annotations: focus on one data point per step -->
		{#if step === 1}
			<rect x={m.left} y={m.top} width={cw} height={rh * grid.length} rx="6" class="focus" />
			<text x={m.left + cw / 2} y={m.top + rh * grid.length + 16} text-anchor="middle" class="callout">Most urgent, yet among the shortest stays</text>
		{:else if step >= 2 && bigGap}
			<rect x={m.left + bigGap.j * cw} y={m.top + bigGap.i * rh} width={cw} height={rh} rx="6" class="focus" />
		{/if}
	</svg>
</div>
<p class="foot">
	{step <= 1 ? 'Darker = longer stay. Hover or tap a cell for both values and the gap.' : `Women stay longer than men in ${kW} of ${womenLonger.length} condition × acuity cells.${bigGap ? ` Outlined = biggest gap: ${label(grid[bigGap.i].g)}, acuity ${ACU[bigGap.j]} (${bigGap.d >= 0 ? 'women' : 'men'} +${fmt1(Math.abs(bigGap.d))} h).` : ''}`}
</p>

<style>
	.title { font-size: 1.1rem; font-weight: 700; }
	.sub { font-size: 0.8rem; color: #64748b; margin-top: 4px; display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
	.legend { display: inline-flex; align-items: center; gap: 6px; font-weight: 700; color: #334155; }
	.bar { display: inline-block; width: 120px; height: 10px; border-radius: 5px; }
	.wrap { flex: 1 1 auto; min-height: 0; }
	svg { display: block; }
	.col { font-size: 12px; font-weight: 800; fill: #334155; }
	.row { font-size: 13px; font-weight: 800; fill: #334155; }
	.row.sel { fill: #2563eb; text-decoration: underline; }
	.cellkey { display: inline-flex; align-items: center; gap: 6px; }
	.cellkey svg { display: inline-block; }
	.sym { font-size: 12px; font-weight: 800; fill: #1e293b; }
	.focus { fill: none; stroke: #f59e0b; stroke-width: 3.5; pointer-events: none; }
	.callout { font-size: 12px; font-weight: 800; fill: #b45309; paint-order: stroke; stroke: #fff; stroke-width: 4px; pointer-events: none; }
	.tri { transition: fill 0.7s ease; }
	.v { font-size: 12.5px; font-weight: 800; fill: #1e293b; pointer-events: none; }
	.v.light, .gap.light { fill: #fff; }
	.gap { font-size: 12px; font-weight: 800; fill: #1e293b; pointer-events: none; }
	.foot { margin: 2px 0 0; font-size: 12.5px; font-weight: 700; color: #334155; line-height: 1.45; }
	.colhead { font-size: 11px; font-weight: 700; fill: #64748b; }
	@media (max-width: 560px) {
		.title { font-size: 1rem; }
		.sub { font-size: 0.74rem; gap: 4px 10px; }
		.bar { width: 80px; }
		.row { font-size: 12px; }
	}
</style>
