<!--
  Dumbbell chart: median ED stay for women vs men in every patient group.
  One row per group; purple dot = women, orange dot = men, the line between them is the gap.
  Buttons pick the triage acuity (All, 1-4). The row with the largest gap is outlined.
-->
<script lang="ts">
	import { ALL, NON_CARDIAC, CARDIAC_ALL, fmt1, fmtInt, getCell, DEFAULT_FILTERS, type Cube } from '#lib/cube.ts';
	import { filters } from '#lib/state.svelte.ts';
	import { showTip, hideTip } from '#lib/tooltip.svelte.ts';

	let { cube }: { cube: Cube } = $props();
	const WOMEN = '#5e3c99', MEN = '#e66101';
	let acuity = $state(ALL);

	const groups = $derived([NON_CARDIAC, CARDIAC_ALL, ...cube.meta.dim_values.group.filter((g) => ![ALL, NON_CARDIAC, CARDIAC_ALL].includes(g))]);
	const label = (g: string) => (g === CARDIAC_ALL ? 'All cardiac' : g);
	const cell = (g: string, s: string) => getCell(cube, { ...DEFAULT_FILTERS, group: g, acuity, gender: s });
	const rows = $derived(groups.map((g) => {
		const f = cell(g, 'Female'), m = cell(g, 'Male');
		return { g, f: f?.los.median ?? null, m: m?.los.median ?? null, nf: f?.n ?? 0, nm: m?.n ?? 0 };
	}));
	const big = $derived.by(() => {
		let best = -1, d = 0;
		rows.forEach((r, i) => { if (r.g !== NON_CARDIAC && r.g !== CARDIAC_ALL && r.f != null && r.m != null && Math.abs(r.f - r.m) > d) { d = Math.abs(r.f - r.m); best = i; } });
		return best;
	});
	const longer = $derived(rows.filter((r) => r.g !== NON_CARDIAC && r.g !== CARDIAC_ALL && r.f != null && r.m != null));
	const kW = $derived(longer.filter((r) => r.f! > r.m!).length);

	let w = $state(640);
	let h = $state(380);
	const m = { l: 170, r: 70, t: 26, b: 34 };
	const vals = $derived(rows.flatMap((r) => [r.f, r.m]).filter((v) => v != null) as number[]);
	const lo = $derived(Math.max(0, Math.floor(Math.min(...vals, 99)) - 0));
	const hi = $derived(Math.ceil(Math.max(...vals, lo + 2)));
	const x = (v: number) => m.l + ((v - lo) / (hi - lo)) * (w - m.l - m.r);
	const y = (i: number) => m.t + (i + 0.5) * ((h - m.t - m.b) / rows.length);
	const ticks = $derived(Array.from({ length: hi - lo + 1 }, (_, i) => lo + i));
</script>

<div class="title">Women vs men, side by side: median ED stay</div>
<div class="sub">
	<span class="k"><i style:background={WOMEN}></i>Women</span>
	<span class="k"><i style:background={MEN}></i>Men</span>
	<span>the line between them is the gender gap</span>
	<span class="seg" role="group" aria-label="Triage acuity">
		{#each [ALL, '1', '2', '3', '4'] as a}
			<button class:on={acuity === a} onclick={() => (acuity = a)}>{a === ALL ? 'All acuities' : `Acuity ${a}`}</button>
		{/each}
	</span>
</div>

<div class="wrap" bind:clientWidth={w} bind:clientHeight={h}>
	<svg width={w} height={h} role="img" aria-label="Dumbbell chart of median ED stay for women and men by patient group">
		{#each ticks as t}
			<line x1={x(t)} x2={x(t)} y1={m.t - 6} y2={h - m.b} stroke="#eef2f7" />
			<text x={x(t)} y={h - m.b + 18} text-anchor="middle" class="tk">{t} h</text>
		{/each}
		{#each rows as r, i}
			{#if i === big}<rect x={8} y={y(i) - 16} width={w - 16} height={32} rx="8" class="focus" />{/if}
			<text x={m.l - 12} y={y(i) + 4} text-anchor="end" class="row" class:sel={filters.group === r.g}>{label(r.g)}</text>
			{#if i === 2}<line x1={14} x2={w - 14} y1={y(i) - (h - m.t - m.b) / rows.length / 2} y2={y(i) - (h - m.t - m.b) / rows.length / 2} stroke="#cbd5e1" stroke-dasharray="3 3" />{/if}
			{#if r.f != null && r.m != null}
				<line x1={x(r.f)} x2={x(r.m)} y1={y(i)} y2={y(i)} stroke="#94a3b8" stroke-width="4" stroke-linecap="round" class="bar" />
				<text x={w - m.r + 10} y={y(i) + 4} class="gap" style:fill={r.f >= r.m ? WOMEN : MEN}>{r.f >= r.m ? '♀' : '♂'} +{fmt1(Math.abs(r.f - r.m))} h</text>
			{/if}
			{#each [['f', WOMEN, 'Women'], ['m', MEN, 'Men']] as [k, col, nm]}
				{@const v = k === 'f' ? r.f : r.m}
				{#if v != null}
					<circle cx={x(v)} cy={y(i)} r="8" fill={col} stroke="#fff" stroke-width="2" class="dot" role="presentation"
						onmousemove={(e) => showTip(e, [`${label(r.g)} · ${nm}`, `Median stay ${fmt1(v)} h`, `n ≈ ${fmtInt(k === 'f' ? r.nf : r.nm)}`])} onmouseleave={hideTip} />
				{:else}
					<text x={m.l + 4} y={y(i) + 4} class="hid">{nm}: hidden (too few visits)</text>
				{/if}
			{/each}
		{/each}
	</svg>
</div>
<div class="msg">Key message: women stay longer than men in <b>{kW} of {longer.length}</b> heart conditions{acuity === ALL ? '' : ` at acuity ${acuity}`}.</div>

<style>
	.title { font-size: 1.1rem; font-weight: 700; }
	.sub { font-size: 0.8rem; color: #64748b; margin-top: 4px; display: flex; gap: 6px 12px; flex-wrap: wrap; align-items: center; }
	.k { display: inline-flex; align-items: center; gap: 5px; font-weight: 700; color: #334155; }
	.k i { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
	.seg { display: inline-flex; border: 1px solid #cbd5e1; border-radius: 999px; overflow: hidden; margin-left: auto; }
	.seg button { font: inherit; font-size: 0.74rem; font-weight: 700; border: 0; background: #fff; color: #334155; padding: 3px 10px; cursor: pointer; }
	.seg button.on { background: #172b4d; color: #fff; }
	.wrap { flex: 1 1 auto; min-height: 0; }
	svg { display: block; }
	.tk { font-size: 11px; fill: #64748b; }
	.row { font-size: 13px; font-weight: 800; fill: #334155; }
	.row.sel { fill: #2563eb; text-decoration: underline; }
	.gap { font-size: 12px; font-weight: 800; }
	.hid { font-size: 11px; font-style: italic; fill: #94a3b8; }
	.focus { fill: #fff7d6; stroke: #f59e0b; stroke-width: 2; }
	.dot { transition: cx 0.6s ease; }
	.bar { transition: x1 0.6s ease, x2 0.6s ease; }
	.msg { margin-top: 6px; padding: 6px 10px; border-radius: 8px; background: #fff7d6; border: 1px solid #fde68a; font-size: 0.85rem; color: #334155; }
</style>
