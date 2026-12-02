<!--
  Triage: two linked views (multi-view, multivariate).
  LEFT  butterfly chart: share of each group's visits at acuity 1-4, each bar split by arrival method.
        Shares (not counts) so cardiac and non-cardiac are comparable despite very different sizes.
  RIGHT detail for the selected acuity row: reported pain (0-10) for cardiac / non-cardiac x women / men,
        plus how many arrived by ambulance.
  Click (or focus + Enter) an acuity row on the left to update the right panel.
  Attributes shown together: patient group, acuity, arrival method, gender, pain.
-->
<script lang="ts">
	import { COLORS, NON_CARDIAC, CARDIAC_ALL, nz, fmt1, fmtInt, pct, type Cube, type Cell } from '#lib/cube.ts';
	import { filters } from '#lib/state.svelte.ts';
	import { storyCell } from './story.ts';
	import { showTip, hideTip } from '#lib/tooltip.svelte.ts';

	let { cube, step }: { cube: Cube; step: number } = $props();

	const levels = ['1', '2', '3', '4'];
	const arrival = [
		{ label: 'Ambulance', idx: [0] },
		{ label: 'Helicopter', idx: [2] },
		{ label: 'Walk-in', idx: [1] },
		{ label: 'Other / unknown', idx: [3, 4] }
	];
	const CARD = ['#0b3d91', '#5b21b6', '#4f8df7', '#bcd4fb'];
	const NONC = ['#7c2d12', '#9d174d', '#f08a4b', '#fbd5b5'];
	// pain 0 starts at a visible tint (not white) so a large "no pain" share does not look like empty space
	const PAIN_C = ['#dfe8f7', '#cfdffa', '#bcd3fb', '#a3c3fa', '#84aff8', '#5f98f5', '#3b82f6', '#2563eb', '#1d4ed8', '#1e40af', '#172554'];
	const PAIN_N = ['#f5e6da', '#f9d9c0', '#fbc9a3', '#fcb682', '#fb9e5e', '#f9853b', '#f97316', '#ea580c', '#c2410c', '#9a3412', '#7c2d12'];
	const PAIN_G = ['#e5e7eb', '#d1d5db', '#bfc4cc', '#a8afb9', '#8f98a5', '#77818f', '#606b7a', '#4b5563', '#374151', '#252e3c', '#111827'];

	let selected = $state('2');
	const focusName = $derived(filters.group === CARDIAC_ALL ? 'Cardiac' : filters.group);
	const groups = $derived([
		{ g: filters.group, name: focusName, colors: CARD, pain: PAIN_C, line: COLORS.focus },
		{ g: NON_CARDIAC, name: 'Non-cardiac', colors: NONC, pain: PAIN_N, line: COLORS.baseline }
	]);

	// LEFT: share of the group's visits (acuity 1-4) per acuity x arrival method
	const butterfly = $derived(
		groups.map((gr) => {
			const cells = levels.map((a) => storyCell(cube, gr.g, { acuity: a }));
			const total = cells.reduce((s, c) => s + (c?.n ?? 0), 0) || 1;
			return levels.map((a, i) => {
				const c = cells[i];
				const t = c?.transport.map(nz) ?? [0, 0, 0, 0, 0];
				const tt = t.reduce((x, y) => x + y, 0) || 1;
				const share = (c?.n ?? 0) / total;
				return { a, share, n: c?.n ?? 0, parts: arrival.map((ar) => (ar.idx.reduce((s, k) => s + t[k], 0) / tt) * share) };
			});
		})
	);
	const maxShare = $derived(Math.max(0.6, ...butterfly.flatMap((g) => g.map((r) => r.share))));

	// RIGHT: pain distribution for the selected acuity, by group x gender
	const painDist = (c: Cell | null) => {
		const v = c?.pain.dist.map(nz) ?? [];
		const t = v.reduce((x, y) => x + y, 0);
		return t ? v.map((x) => x / t) : null;
	};
	const detail = $derived(
		groups.flatMap((gr) =>
			['Female', 'Male'].map((sex) => {
				const c = storyCell(cube, gr.g, { acuity: selected, gender: sex });
				const d = painDist(c);
				return { gr, sex, c, d, mean: c?.pain.mean ?? null, severe: d ? d.slice(7).reduce((x, y) => x + y, 0) : null };
			})
		)
	);
	const takeaway = $derived.by(() => {
		const m = (gi: number, sex: string) => detail.find((x) => x.gr === groups[gi] && x.sex === sex)?.mean ?? null;
		const cw = m(0, 'Female'), cm = m(0, 'Male'), nw = m(1, 'Female'), nm = m(1, 'Male');
		const out: string[] = [];
		if (cw != null && cm != null && nw != null && nm != null) {
			if (cw > cm && nw > nm) out.push(`Women report more pain than men in both groups.`);
			else if (cw < cm && nw < nm) out.push(`Men report more pain than women in both groups.`);
			else out.push(`The gender gap in pain is not the same for both groups.`);
			const c = (cw + cm) / 2, n = (nw + nm) / 2;
			out.push(Math.abs(c - n) < 0.3
				? `${focusName} and non-cardiac patients report about the same pain here.`
				: `${c > n ? focusName : 'Non-cardiac'} patients report more pain here (avg ${fmt1(Math.max(c, n))} vs ${fmt1(Math.min(c, n))}).`);
		}
		return out.join(' ');
	});
	const amb = $derived(
		groups.map((gr) => {
			const c = storyCell(cube, gr.g, { acuity: selected });
			const t = c?.transport.map(nz) ?? [];
			const tt = t.reduce((x, y) => x + y, 0);
			return tt ? (t[0] + t[2]) / tt : null;
		})
	);

	// geometry for the butterfly (viewBox units)
	// sized to the space the card gives it, so tall screens get taller rows instead of empty space
	let lw = $state(620);
	let lh = $state(300);
	const W = $derived(Math.max(320, lw));
	const H = $derived(Math.max(240, lh));
	const MID = $derived(W / 2);
	const HALF = $derived(W / 2 - 84);
	const TOP = 34;
	const ROW = $derived((H - TOP) / levels.length);
	const BH = $derived(Math.max(24, Math.min(52, ROW * 0.5)));
	const bx = (v: number) => (v / maxShare) * HALF;
	const meanX = (d: number[], m: number | null) => {
		if (m == null) return null;
		const lo = Math.floor(Math.min(10, Math.max(0, m)));
		return (d.slice(0, lo).reduce((s, v) => s + v, 0) + (m - lo) * (d[lo] ?? 0)) * 300;
	};
	const hi = (a: string) => step >= 1 && (a === '1' || a === '2');
	const choose = (a: string) => (selected = a);
</script>

<div class="title">Who is triaged as urgent, how they arrive, and how much it hurts</div>
<div class="sub">Left: share of each group's visits at each acuity (1 = most urgent), split by arrival method. <b>Click a row</b> to see that acuity's pain on the right, by gender. Acuity 5 is omitted (too few cardiac visits).</div>

<div class="views">
	<section class="left">
		<div class="svgwrap" bind:clientWidth={lw} bind:clientHeight={lh}>
		<svg width={W} height={H} role="img" aria-label="Butterfly chart of acuity share by patient group, split by arrival method">
			<text x={MID - HALF / 2} y="18" text-anchor="middle" class="gl" style:fill={COLORS.focus}>{focusName}</text>
			<text x={MID + HALF / 2} y="18" text-anchor="middle" class="gl" style:fill={COLORS.baseline}>Non-cardiac</text>
			{#each levels as a, i}
				{@const y = TOP + i * ROW + (ROW - BH) / 2}
				<g class="row" class:sel={selected === a} class:dim={step >= 1 && !hi(a)} role="button" tabindex="0"
					aria-pressed={selected === a} aria-label={`Show pain for acuity ${a}`}
					onclick={() => choose(a)} onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && choose(a)}>
					<rect x="0" y={y - 8} width={W} height={BH + 16} rx="10" class="hit" />
					{#each [0, 1] as gi}
						{@const r = butterfly[gi][i]}
						{#each r.parts as p, k}
							{@const before = r.parts.slice(0, k).reduce((s, v) => s + v, 0)}
							<rect x={gi === 0 ? MID - 34 - bx(before + p) : MID + 34 + bx(before)} y={y} width={Math.max(0, bx(p) - 0.5)} height={BH}
								fill={groups[gi].colors[k]} class="seg"
								role="presentation"
								onmousemove={(e) => showTip(e, [`${groups[gi].name} · acuity ${a}`, `${pct(r.share)} of the group's visits`, `${arrival[k].label}: ${pct(r.share ? p / r.share : 0)} of these`, `n ≈ ${fmtInt(r.n)}`])}
								onmouseleave={hideTip} />
						{/each}
						<text x={gi === 0 ? MID - 40 - bx(r.share) : MID + 40 + bx(r.share)} y={y + BH / 2 + 5}
							text-anchor={gi === 0 ? 'end' : 'start'} class="val" style:fill={groups[gi].line}>{pct(r.share)}</text>
					{/each}
					<text x={MID} y={y + BH / 2 - 4} text-anchor="middle" class="al">Acuity</text>
					<text x={MID} y={y + BH / 2 + 13} text-anchor="middle" class="an">{a}</text>
				</g>
			{/each}
		</svg>
		</div>
		<div class="legend">
			{#each arrival as ar, k}
				<span><i style:background={CARD[k]}></i><i style:background={NONC[k]}></i>{ar.label}</span>
			{/each}
		</div>
	</section>

	<section class="right" aria-live="polite">
		<header>
			<h3>Pain at acuity {selected}{selected === '1' ? ' · most urgent' : ''}</h3>
			<p class="rs">Each bar = 100% of that group's visits, split by reported pain.</p>
			<div class="scale" aria-hidden="true">
				<span>0 none</span>{#each PAIN_G as c}<i style:background={c}></i>{/each}<span>10 worst</span><span class="mk">◆ avg</span>
			</div>
		</header>
		{#each detail as d}
			<div class="strip">
				<div class="sl">
					<span><b style:color={d.gr.line}>{d.gr.name}</b> · {d.sex === 'Female' ? 'women' : 'men'}</span>
					{#if d.d}<span class="nums" title="avg = average pain score (0–10); severe = share reporting 7–10">avg <b>{fmt1(d.mean)}</b> · severe <b>{pct(d.severe ?? 0)}</b></span>{/if}
				</div>
				{#if d.d}
					<svg viewBox="0 0 300 26" preserveAspectRatio="none" class="bar" role="img" aria-label={`${d.gr.name} ${d.sex}: mean pain ${fmt1(d.mean)}`}>
						{#each d.d as v, k}
							{@const x0 = d.d.slice(0, k).reduce((s, q) => s + q, 0) * 300}
							<rect x={x0} y="6" width={Math.max(0, v * 300 - 0.4)} height="18" fill={d.gr.pain[k]}
								role="presentation" onmousemove={(e) => showTip(e, [`${d.gr.name} · ${d.sex === 'Female' ? 'women' : 'men'} · acuity ${selected}`, `Pain ${k}: ${pct(v)}`, `n ≈ ${fmtInt(d.c?.pain.n)}`])} onmouseleave={hideTip} />
						{/each}
						<rect x="0.5" y="6" width="299" height="18" fill="none" stroke="#94a3b8" stroke-width="1" vector-effect="non-scaling-stroke" rx="2" />
						{#if d.mean != null}
							{@const mx = meanX(d.d, d.mean) ?? 0}
							<polygon points={`${mx},1 ${mx + 5},6 ${mx},11 ${mx - 5},6`} fill={d.gr.line} stroke="#fff" stroke-width="1" />
						{/if}
					</svg>
				{:else}
					<div class="hidden">Too few visits to show</div>
				{/if}
			</div>
		{/each}
		<p class="take"><b>What this shows:</b> {takeaway}
			By ambulance: <b style:color={COLORS.focus}>{amb[0] != null ? pct(amb[0]) : '–'}</b> {focusName.toLowerCase()} vs
			<b style:color={COLORS.baseline}>{amb[1] != null ? pct(amb[1]) : '–'}</b> non-cardiac.</p>
	</section>
</div>

<style>
	.title { font-size: 1.1rem; font-weight: 700; }
	.sub { font-size: 0.8rem; color: #64748b; margin-top: 4px; line-height: 1.45; }
	.views { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(240px, 1fr); grid-template-rows: minmax(0, 1fr); gap: 16px; margin-top: 10px; flex: 1 1 auto; min-height: 0; align-items: stretch; }
	.left { display: flex; flex-direction: column; min-height: 0; }
	.svgwrap { flex: 1 1 auto; min-height: 0; overflow: hidden; }
	svg { display: block; }
	.bar { width: 100%; }
	.gl { font-size: 14px; font-weight: 800; }
	.al { font-size: 10px; font-weight: 700; fill: #64748b; text-transform: uppercase; letter-spacing: 0.06em; }
	.an { font-size: 17px; font-weight: 800; fill: #172033; }
	.val { font-size: 13px; font-weight: 800; }
	.row { cursor: pointer; outline: none; transition: opacity 0.4s; }
	.row .hit { fill: transparent; transition: fill 0.2s; }
	.row:hover .hit, .row:focus-visible .hit { fill: #f1f5f9; }
	.row.sel .hit { fill: #eef4ff; stroke: #93c5fd; }
	.row.dim { opacity: 0.35; }
	.seg { transition: width 0.6s, x 0.6s; }
	.legend { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 0.72rem; color: #475569; margin-top: 4px; }
	.legend span { display: inline-flex; align-items: center; gap: 3px; }
	.legend i { width: 10px; height: 10px; border-radius: 2px; display: inline-block; }
	/* compact so the panel always fits inside the card */
	.right { background: #fbfcfe; border: 1px solid #e6ebf3; border-radius: 14px; padding: 10px 12px; max-height: 100%; overflow: auto;
		display: flex; flex-direction: column; justify-content: space-evenly; }
	.right h3 { margin: 0; font-size: 0.92rem; }
	.rs { margin: 1px 0 6px; font-size: 0.7rem; color: #64748b; }
	.strip { margin-bottom: 3px; }
	.sl { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 0.75rem; color: #475569; }
	.bar { height: clamp(16px, 2.8vh, 32px); border-radius: 4px; }
	.nums { font-size: 0.7rem; color: #475569; white-space: nowrap; }
	.hidden { font-size: 0.75rem; color: #94a3b8; padding: 6px 0; }
	.amb { margin-top: 6px; padding-top: 6px; font-size: 0.75rem; border-top: 1px dashed #e2e8f0; color: #334155; }
	@media (max-width: 760px) { .views { grid-template-columns: 1fr; } }
	.scale { display: flex; align-items: center; gap: 2px; margin: 2px 0 4px; font-size: 0.68rem; color: #64748b; flex-wrap: wrap; }
	.scale span { margin: 0 4px; }
	.scale i { width: 9px; height: 9px; display: inline-block; }
	/* short screens: drop the one-line explanation and tighten the summary so everything fits */
	@media (max-height: 760px) {
		.rs { display: none; }
		.scale span { margin: 0 2px; }
		.take { padding: 5px 8px; font-size: 0.7rem; }
		.sl { font-size: 0.7rem; }
	}
	.scale .mk { color: #334155; }
	.take { margin: 4px 0 0; padding: 7px 9px; border-radius: 8px; background: #fffbea; font-size: 0.76rem; line-height: 1.4; color: #334155; }
</style>
