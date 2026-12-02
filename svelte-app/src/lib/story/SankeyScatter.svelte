<!--
  Linked multi-view: Sankey (left) + scatterplot (right), same aggregated data.
  SANKEY  group -> gender -> triage acuity (1-4) -> reported pain (0 / 1-3 / 4-6 / 7-10).
          Each group is scaled to 100% of its own visits so cardiac and non-cardiac can be compared
          (otherwise non-cardiac, ~7x larger, would swamp the picture). Ribbons are colored by group.
  SCATTER one dot per group x gender x acuity: x = average pain, y = median ED stay,
          size = visits, color = group, shape = gender (circle women, diamond men), number = acuity.
  LINKING click a Sankey node (group, gender, acuity) or a dot to select; the matching ribbons and dots
          stay bright and everything else fades. Click again (or "Clear") to reset.
-->
<script lang="ts">
	import { COLORS, NON_CARDIAC, CARDIAC_ALL, nz, fmt1, fmtInt, pct, type Cube } from '#lib/cube.ts';
	import { filters } from '#lib/state.svelte.ts';
	import { storyCell } from './story.ts';
	import { showTip, hideTip } from '#lib/tooltip.svelte.ts';

	let { cube, step = 0 }: { cube: Cube; step?: number } = $props();

	const ACU = ['1', '2', '3', '4'];
	const SEX = ['Female', 'Male'];
	const PAIN = [
		{ label: 'No pain (0)', idx: [0] },
		{ label: 'Mild (1–3)', idx: [1, 2, 3] },
		{ label: 'Moderate (4–6)', idx: [4, 5, 6] },
		{ label: 'Severe (7–10)', idx: [7, 8, 9, 10] }
	];
	const focusName = $derived(filters.group === CARDIAC_ALL ? 'Cardiac' : filters.group);
	const GROUPS = $derived([
		{ g: filters.group, name: focusName, color: COLORS.focus },
		{ g: NON_CARDIAC, name: 'Non-cardiac', color: COLORS.baseline }
	]);

	// ---------- data: one path per group x gender x acuity x pain band (shares within the group) ----------
	type Path = { gi: number; si: number; ai: number; pi: number; v: number };
	const model = $derived.by(() => {
		const paths: Path[] = [];
		const dots: { gi: number; si: number; ai: number; n: number; pain: number | null; stay: number | null }[] = [];
		GROUPS.forEach((gr, gi) => {
			const cells = SEX.map((s) => ACU.map((a) => storyCell(cube, gr.g, { acuity: a, gender: s })));
			const total = cells.flat().reduce((t, c) => t + (c?.n ?? 0), 0) || 1;
			cells.forEach((row, si) =>
				row.forEach((c, ai) => {
					if (!c) return;
					const d = c.pain.dist.map(nz);
					const dt = d.reduce((x, y) => x + y, 0) || 1;
					PAIN.forEach((p, pi) => {
						const share = p.idx.reduce((t, k) => t + d[k], 0) / dt;
						paths.push({ gi, si, ai, pi, v: (c.n / total) * share * 0.5 }); // each group = half the height
					});
					dots.push({ gi, si, ai, n: c.n, pain: c.pain.mean, stay: c.los.median });
				})
			);
		});
		return { paths, dots };
	});

	// ---------- selection (linked) ----------
	type Sel = { gi?: number; si?: number; ai?: number } | null;
	let picked = $state<Sel>(null);
	// the story step suggests a selection until the reader clicks something
	const stepSel = $derived<Sel>(step === 1 ? { gi: 0 } : step >= 2 ? { gi: 0, si: 0 } : null);
	const sel = $derived(picked ?? stepSel);
	const match = (o: { gi: number; si: number; ai: number }) =>
		!sel || ((sel.gi == null || sel.gi === o.gi) && (sel.si == null || sel.si === o.si) && (sel.ai == null || sel.ai === o.ai));
	const toggle = (s: NonNullable<Sel>) => {
		const same = picked && picked.gi === s.gi && picked.si === s.si && picked.ai === s.ai;
		picked = same ? null : s;
	};

	// ---------- Sankey layout ----------
	let sw = $state(560);
	let sh = $state(360);
	const narrow = $derived(sw < 560); // short labels when the panel is small
	const COLS = $derived([
		{ title: 'Group', labels: GROUPS.map((g) => g.name), key: (p: Path) => p.gi },
		{ title: 'Gender', labels: ['Women', 'Men'], key: (p: Path) => p.si },
		{ title: 'Acuity', labels: ACU.map((a) => (narrow ? a : `Acuity ${a}`)), key: (p: Path) => p.ai },
		{ title: narrow ? 'Pain' : 'Reported pain', labels: PAIN.map((p, i) => (narrow ? ['None', 'Mild', 'Moderate', 'Severe'][i] : p.label)), key: (p: Path) => p.pi }
	]);
	const TOP = 30, BOT = 8, NW = 12, GAP = 10;
	const xs = $derived.by(() => {
		const x0 = 84, x3 = sw - (narrow ? 66 : 92);
		return [x0, x0 + (x3 - x0) * 0.34, x0 + (x3 - x0) * 0.67, x3];
	});
	const avail = $derived(Math.max(80, sh - TOP - BOT - GAP * 3));
	const nodes = $derived(
		COLS.map((col) => {
			const sizes = col.labels.map((_, i) => model.paths.filter((p) => col.key(p) === i).reduce((t, p) => t + p.v, 0));
			let y = TOP;
			const gap = col.labels.length > 1 ? (sh - TOP - BOT - avail) / (col.labels.length - 1) : 0;
			return sizes.map((v) => { const n = { y, h: v * avail, v }; y += n.h + gap; return n; });
		})
	);
	// ribbons between neighbouring columns, one per (source node, target node, group, gender, acuity)
	const ribbons = $derived.by(() => {
		const out: { d: string; w: number; gi: number; si: number; ai: number; v: number; from: string; to: string }[] = [];
		for (let c = 0; c < 3; c++) {
			const A = COLS[c], B = COLS[c + 1];
			const groups = new Map<string, { s: number; t: number; gi: number; si: number; ai: number; v: number }>();
			for (const p of model.paths) {
				const s = A.key(p), t = B.key(p);
				// keep gender & acuity identity on ribbons that pass through them, so selections can light them up
				// gender is known on every ribbon (it is column 2); acuity from the 2nd ribbon layer on
				const k = `${s}|${t}|${p.gi}|${p.si}|${c >= 1 ? p.ai : -1}`;
				const g = groups.get(k) ?? { s, t, gi: p.gi, si: p.si, ai: c >= 1 ? p.ai : -1, v: 0 };
				g.v += p.v;
				groups.set(k, g);
			}
			const list = [...groups.values()];
			const outOff = nodes[c].map((n) => n.y), inOff = nodes[c + 1].map((n) => n.y);
			const order = (a: typeof list[number], b: typeof list[number]) => a.gi - b.gi || a.si - b.si || a.ai - b.ai;
			const bySrc = [...list].sort((a, b) => a.s - b.s || a.t - b.t || order(a, b));
			const yOut = new Map<object, number>();
			for (const r of bySrc) { yOut.set(r, outOff[r.s]); outOff[r.s] += r.v * avail; }
			const byTgt = [...list].sort((a, b) => a.t - b.t || a.s - b.s || order(a, b));
			for (const r of byTgt) {
				const w = r.v * avail, y0 = yOut.get(r)! + w / 2, y1 = inOff[r.t] + w / 2;
				inOff[r.t] += w;
				const x0 = xs[c] + NW / 2, x1 = xs[c + 1] - NW / 2, mx = (x0 + x1) / 2;
				out.push({ d: `M${x0},${y0} C${mx},${y0} ${mx},${y1} ${x1},${y1}`, w, gi: r.gi, si: r.si, ai: r.ai, v: r.v * 2, from: A.labels[r.s], to: B.labels[r.t] });
			}
		}
		return out;
	});
	const ribbonOn = (r: { gi: number; si: number; ai: number }) =>
		!sel || ((sel.gi == null || sel.gi === r.gi) && (sel.si == null || sel.si === r.si) && (sel.ai == null || r.ai === -1 || sel.ai === r.ai));
	const nodeClick = (c: number, i: number) => {
		if (c === 0) toggle({ gi: i });
		else if (c === 1) toggle({ ...(sel?.gi != null ? { gi: sel.gi } : {}), si: i });
		else if (c === 2) toggle({ ...(sel?.gi != null ? { gi: sel.gi } : {}), ...(sel?.si != null ? { si: sel.si } : {}), ai: i });
	};

	// ---------- scatter layout ----------
	let pw = $state(380);
	let ph = $state(360);
	const m = { top: 18, right: 14, bottom: 40, left: 46 };
	const xDom = $derived.by(() => {
		const v = model.dots.map((d) => d.pain ?? 0);
		return [Math.floor(Math.min(...v) - 0.3), Math.ceil(Math.max(...v) + 0.3)];
	});
	const yDom = $derived.by(() => {
		const v = model.dots.map((d) => d.stay ?? 0);
		return [Math.max(0, Math.floor(Math.min(...v) - 0.5)), Math.ceil(Math.max(...v) + 0.5)];
	});
	const px = (v: number) => m.left + ((v - xDom[0]) / (xDom[1] - xDom[0])) * (pw - m.left - m.right);
	const py = (v: number) => m.top + (1 - (v - yDom[0]) / (yDom[1] - yDom[0])) * (ph - m.top - m.bottom);
	const maxN = $derived(Math.max(...model.dots.map((d) => d.n), 1));
	const r = (n: number) => 5 + Math.sqrt(n / maxN) * 16;
	const ticks = (dom: number[]) => { const out: number[] = []; for (let t = Math.ceil(dom[0]); t <= dom[1]; t++) out.push(t); return out; };
	const diamond = (x: number, y: number, s: number) => `M${x},${y - s} L${x + s},${y} L${x},${y + s} L${x - s},${y} Z`;
	const selText = $derived(
		!sel ? 'Nothing selected: showing everyone'
			: [sel.gi != null ? GROUPS[sel.gi].name : null, sel.si != null ? (sel.si === 0 ? 'women' : 'men') : null, sel.ai != null ? `acuity ${ACU[sel.ai]}` : null].filter(Boolean).join(' · ')
	);
</script>

<div class="title">Follow every patient: group → gender → acuity → pain</div>
<div class="sub">
	<b>Left:</b> where each group's visits go (each group scaled to 100% so both can be compared).
	<b>Right:</b> one dot per group × gender × acuity — further right = more pain, higher = longer stay.
	<b>Click</b> a node or a dot to highlight it in both views.
</div>
<div class="selbar">
	<span>Selected: <b>{selText}</b></span>
	{#if picked}<button onclick={() => (picked = null)}>Clear</button>{/if}
</div>

<div class="views">
	<div class="sankey" bind:clientWidth={sw} bind:clientHeight={sh}>
		<svg width={sw} height={sh} role="img" aria-label="Sankey diagram from patient group to gender, acuity and reported pain">
			{#each COLS as col, c}
				<text x={xs[c]} y="14" text-anchor="middle" class="ct">{col.title}</text>
			{/each}
			{#each ribbons as rb}
				<path d={rb.d} fill="none" stroke={GROUPS[rb.gi].color} stroke-width={Math.max(0.6, rb.w)}
					stroke-opacity={ribbonOn(rb) ? 0.42 : 0.06} class="rib" role="presentation"
					onmousemove={(e) => showTip(e, [`${GROUPS[rb.gi].name}: ${rb.from} → ${rb.to}`, `${pct(rb.v)} of ${GROUPS[rb.gi].name.toLowerCase()} visits`])}
					onmouseleave={hideTip} />
			{/each}
			{#each nodes as col, c}
				{#each col as n, i}
					{@const clickable = c < 3}
					{@const on = c === 0 ? sel?.gi === i : c === 1 ? sel?.si === i : c === 2 ? sel?.ai === i : false}
					<g class:clickable class:on role={clickable ? 'button' : undefined} tabindex={clickable ? 0 : undefined}
						aria-label={clickable ? `Select ${COLS[c].labels[i]}` : undefined}
						onclick={() => clickable && nodeClick(c, i)} onkeydown={(e) => clickable && e.key === 'Enter' && nodeClick(c, i)}>
						<rect x={xs[c] - NW / 2} y={n.y} width={NW} height={Math.max(1, n.h)} rx="3"
							fill={c === 0 ? GROUPS[i].color : '#334155'} class="node" />
						<text x={c === 3 ? xs[c] + NW / 2 + 6 : xs[c] - NW / 2 - 6} y={n.y + n.h / 2 + 4}
							text-anchor={c === 3 ? 'start' : 'end'} class="nl">{COLS[c].labels[i]}</text>
					</g>
				{/each}
			{/each}
		</svg>
	</div>

	<div class="scatter">
		<div class="plot" bind:clientWidth={pw} bind:clientHeight={ph}>
		<svg width={pw} height={ph} role="img" aria-label="Scatterplot of average pain versus median ED stay for each group, gender and acuity">
			{#each ticks(yDom) as t}
				<line x1={m.left} x2={pw - m.right} y1={py(t)} y2={py(t)} stroke="#eef2f7" />
				<text x={m.left - 6} y={py(t) + 4} text-anchor="end" class="tk">{t} h</text>
			{/each}
			{#each ticks(xDom) as t}
				<text x={px(t)} y={ph - m.bottom + 16} text-anchor="middle" class="tk">{t}</text>
			{/each}
			<text x={(m.left + pw - m.right) / 2} y={ph - 6} text-anchor="middle" class="ax">Average reported pain (0–10) →</text>
			<text transform={`translate(12 ${(m.top + ph - m.bottom) / 2}) rotate(-90)`} text-anchor="middle" class="ax">Median ED stay →</text>
			{#each model.dots as d}
				{#if d.pain != null && d.stay != null}
					{@const on = match(d)}
					{@const x = px(d.pain)} {@const y = py(d.stay)} {@const rr = r(d.n)}
					<g class="dot" class:off={!on} role="button" tabindex="0"
						aria-label={`${GROUPS[d.gi].name}, ${d.si === 0 ? 'women' : 'men'}, acuity ${ACU[d.ai]}`}
						onclick={() => toggle({ gi: d.gi, si: d.si, ai: d.ai })}
						onkeydown={(e) => e.key === 'Enter' && toggle({ gi: d.gi, si: d.si, ai: d.ai })}
						onmousemove={(e) => showTip(e, [`${GROUPS[d.gi].name} · ${d.si === 0 ? 'women' : 'men'} · acuity ${ACU[d.ai]}`, `Average pain ${fmt1(d.pain)} / 10`, `Median stay ${fmt1(d.stay)} h`, `n ≈ ${fmtInt(d.n)}`])}
						onmouseleave={hideTip}>
						{#if d.si === 0}
							<circle cx={x} cy={y} r={rr} fill={GROUPS[d.gi].color} />
						{:else}
							<path d={diamond(x, y, rr * 1.2)} fill={GROUPS[d.gi].color} />
						{/if}
						<text x={x} y={y + 4} text-anchor="middle" class="an">{ACU[d.ai]}</text>
					</g>
				{/if}
			{/each}
		</svg>
		</div>
		<div class="key">
			<span><svg width="10" height="10"><circle cx="5" cy="5" r="5" fill="#64748b" /></svg> women</span>
			<span><svg width="12" height="12"><path d={diamond(6, 6, 6)} fill="#64748b" /></svg> men</span>
			<span>number = acuity · size = visits</span>
		</div>
	</div>
</div>

<style>
	.title { font-size: 1.1rem; font-weight: 700; }
	.sub { font-size: 0.78rem; color: #64748b; margin-top: 4px; line-height: 1.45; }
	.selbar { display: flex; align-items: center; gap: 10px; margin: 6px 0 2px; font-size: 0.78rem; color: #475569; min-height: 26px; }
	.selbar button { font: inherit; font-size: 0.75rem; font-weight: 700; border: 1px solid #cbd5e1; background: #fff; border-radius: 999px; padding: 2px 10px; cursor: pointer; }
	.views { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 14px; flex: 1 1 auto; min-height: 0; }
	.sankey, .scatter { min-height: 0; overflow: hidden; position: relative; }
	.scatter { display: flex; flex-direction: column; }
	.plot { flex: 1 1 auto; min-height: 0; }
	svg { display: block; }
	.ct { font-size: 11px; font-weight: 800; fill: #64748b; text-transform: uppercase; letter-spacing: 0.06em; }
	.nl { font-size: 11.5px; font-weight: 700; fill: #172033; paint-order: stroke; stroke: #fff; stroke-width: 3px; pointer-events: none; }
	.rib { transition: stroke-opacity 0.35s; }
	.clickable { cursor: pointer; outline: none; }
	.clickable .nl { pointer-events: auto; } /* the label is clickable too, not just the thin bar */
	.clickable:hover .node, .on .node { stroke: #f59e0b; stroke-width: 2.5; }
	.tk { font-size: 10.5px; fill: #64748b; }
	.ax { font-size: 11.5px; font-weight: 700; fill: #334155; }
	.dot { cursor: pointer; outline: none; transition: opacity 0.35s; }
	.dot circle, .dot path { fill-opacity: 0.85; stroke: #fff; stroke-width: 1.5; }
	.dot:hover circle, .dot:hover path { stroke: #172033; }
	.dot.off { opacity: 0.12; }
	.an { font-size: 10px; font-weight: 800; fill: #fff; pointer-events: none; }
	.key { display: flex; gap: 12px; font-size: 0.72rem; color: #475569; padding-left: 46px; }
	.key span { display: inline-flex; align-items: center; gap: 4px; }
	@media (max-width: 860px) { .views { grid-template-columns: 1fr; } }
</style>
