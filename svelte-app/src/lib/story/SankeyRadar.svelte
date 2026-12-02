<!--
  Linked multi-view: Sankey (left) + radar / spider chart (right), same aggregated data.
  SANKEY  group -> gender -> reported pain (0 / 1-3 / 4-6 / 7-10).
          Each group is scaled to 100% of its own visits so cardiac and non-cardiac can be compared.
  RADAR   the 5 spokes are triage acuity 1-5; distance from the centre = share of the selected visits at that level.
          Two shapes only: cardiac vs non-cardiac, both recomputed for whatever is selected on the left
          (gender and/or pain band). If a group is picked, that group's shape is bold and the other stays as a faint reference.
  LINKING click a Sankey node (group, gender, pain), a ribbon (that exact slice) or a shape to select.
-->
<script lang="ts">
	import { COLORS, NON_CARDIAC, CARDIAC_ALL, nz, fmtInt, pct, type Cube } from '#lib/cube.ts';
	import { filters } from '#lib/state.svelte.ts';
	import { storyCell } from './story.ts';
	import { showTip, hideTip } from '#lib/tooltip.svelte.ts';

	let { cube, step = 0 }: { cube: Cube; step?: number } = $props();

	const ACU = ['1', '2', '3', '4', '5'];
	const SEX = ['Female', 'Male'];
	const PAIN = [
		{ label: 'No pain (0)', short: 'None', idx: [0] },
		{ label: 'Mild (1–3)', short: 'Mild', idx: [1, 2, 3] },
		{ label: 'Moderate (4–6)', short: 'Moderate', idx: [4, 5, 6] },
		{ label: 'Severe (7–10)', short: 'Severe', idx: [7, 8, 9, 10] }
	];
	const focusName = $derived(filters.group === CARDIAC_ALL ? 'Cardiac' : filters.group);
	const GROUPS = $derived([
		{ g: filters.group, name: focusName, color: COLORS.focus },
		{ g: NON_CARDIAC, name: 'Non-cardiac', color: COLORS.baseline }
	]);

	// share of a cell's visits that fall in pain band pi (pain is asked of most, not all, patients)
	const bandShare = (dist: (number | null)[] | undefined, pi: number) => {
		const d = (dist ?? []).map(nz);
		const t = d.reduce((x, y) => x + y, 0);
		return t ? PAIN[pi].idx.reduce((s, k) => s + d[k], 0) / t : 0;
	};

	// ---------- Sankey data: one path per group x gender x pain band ----------
	type Path = { gi: number; si: number; pi: number; v: number };
	const paths = $derived.by(() => {
		const out: Path[] = [];
		GROUPS.forEach((gr, gi) => {
			const cells = SEX.map((s) => storyCell(cube, gr.g, { gender: s }));
			const total = cells.reduce((t, c) => t + (c?.n ?? 0), 0) || 1;
			cells.forEach((c, si) => {
				if (!c) return;
				PAIN.forEach((_, pi) => out.push({ gi, si, pi, v: (c.n / total) * bandShare(c.pain.dist, pi) * 0.5 }));
			});
		});
		return out;
	});

	// ---------- selection (linked) ----------
	type Sel = { gi?: number; si?: number; pi?: number } | null;
	let picked = $state<Sel>(null);
	const stepSel = $derived<Sel>(step === 1 ? { gi: 0 } : null);
	const sel = $derived(picked ?? stepSel);
	const same = (a: Sel, b: Sel) => !!a && !!b && a.gi === b.gi && a.si === b.si && a.pi === b.pi;
	const toggle = (s: NonNullable<Sel>) => (picked = same(picked, s) ? null : s);
	const keep = (k: 'gi' | 'si' | 'pi') => (sel?.[k] != null ? { [k]: sel[k] } : {});
	const nodeClick = (c: number, i: number) => {
		if (c === 0) toggle({ ...keep('pi'), gi: i });
		else if (c === 1) toggle({ ...keep('gi'), ...keep('pi'), si: i });
		else toggle({ ...keep('gi'), ...keep('si'), pi: i });
	};

	// ---------- radar data: one shape per group, for the visits currently selected (gender and pain band) ----------
	const glyphs = $derived.by(() =>
		GROUPS.map((gr, gi) => {
			const sexes = sel?.si != null ? [SEX[sel.si]] : SEX;
			const raw = ACU.map((a) => {
				let n = 0, hidden = false;
				for (const sx of sexes) {
					const c = storyCell(cube, gr.g, { acuity: a, gender: sx });
					if (!c) { hidden = true; continue; }
					n += sel?.pi != null ? c.n * bandShare(c.pain.dist, sel.pi) : c.n;
				}
				return { n: hidden && n === 0 ? null : n };
			});
			const tot = raw.reduce((t, r) => t + (r.n ?? 0), 0) || 1;
			return { gi, tot, vals: raw.map((r) => ({ n: r.n, share: r.n == null ? null : r.n / tot })) };
		})
	);
	const glyphOn = (g: { gi: number }) => sel?.gi == null || sel.gi === g.gi;

	// ---------- Sankey layout ----------
	let sw = $state(520);
	let sh = $state(360);
	const narrow = $derived(sw < 520);
	const COLS = $derived([
		{ title: 'Group', labels: GROUPS.map((g) => g.name), key: (p: Path) => p.gi },
		{ title: 'Gender', labels: ['Women', 'Men'], key: (p: Path) => p.si },
		{ title: narrow ? 'Pain' : 'Reported pain', labels: PAIN.map((p) => (narrow ? p.short : p.label)), key: (p: Path) => p.pi }
	]);
	const TOP = 30, BOT = 8, NW = 12, GAP = 12;
	const xs = $derived.by(() => {
		const x0 = 84, x2 = sw - (narrow ? 70 : 108);
		return [x0, (x0 + x2) / 2, x2];
	});
	const avail = $derived(Math.max(80, sh - TOP - BOT - GAP * 3));
	const nodes = $derived(
		COLS.map((col) => {
			const sizes = col.labels.map((_, i) => paths.filter((p) => col.key(p) === i).reduce((t, p) => t + p.v, 0));
			let y = TOP;
			const gap = col.labels.length > 1 ? (sh - TOP - BOT - avail) / (col.labels.length - 1) : 0;
			return sizes.map((v) => { const n = { y, h: v * avail }; y += n.h + gap; return n; });
		})
	);
	// every ribbon keeps its group, gender and pain identity, so any selection lights up exactly its strands
	const ribbons = $derived.by(() => {
		const out: { c: number; d: string; w: number; gi: number; si: number; pi: number; v: number; from: string; to: string }[] = [];
		for (let c = 0; c < 2; c++) {
			const A = COLS[c], B = COLS[c + 1];
			const list = paths.map((p) => ({ s: A.key(p), t: B.key(p), ...p }));
			const order = (a: typeof list[number], b: typeof list[number]) => a.gi - b.gi || a.si - b.si || a.pi - b.pi;
			const outOff = nodes[c].map((n) => n.y), inOff = nodes[c + 1].map((n) => n.y);
			const yOut = new Map<object, number>();
			for (const r of [...list].sort((a, b) => a.s - b.s || a.t - b.t || order(a, b))) { yOut.set(r, outOff[r.s]); outOff[r.s] += r.v * avail; }
			for (const r of [...list].sort((a, b) => a.t - b.t || a.s - b.s || order(a, b))) {
				const w = r.v * avail, y0 = yOut.get(r)! + w / 2, y1 = inOff[r.t] + w / 2;
				inOff[r.t] += w;
				const x0 = xs[c] + NW / 2, x1 = xs[c + 1] - NW / 2, mx = (x0 + x1) / 2;
				out.push({ c, d: `M${x0},${y0} C${mx},${y0} ${mx},${y1} ${x1},${y1}`, w, gi: r.gi, si: r.si, pi: r.pi, v: r.v * 2,
					from: c === 0 ? A.labels[r.s] : `${GROUPS[r.gi].name} ${A.labels[r.s].toLowerCase()}`, to: B.labels[r.t] });
			}
		}
		return out;
	});
	const ribbonOn = (r: { gi: number; si: number; pi: number }) =>
		!sel || ((sel.gi == null || sel.gi === r.gi) && (sel.si == null || sel.si === r.si) && (sel.pi == null || sel.pi === r.pi));

	// ---------- radar layout ----------
	let pw = $state(380);
	let ph = $state(360);
	const cx = $derived(pw / 2);
	const cy = $derived(ph / 2 + 4);
	const R = $derived(Math.max(60, Math.min(pw / 2 - 72, ph / 2 - 40)));
	// square-root radius so small shares (acuity 1, 4, 5) stay visible next to the big ones (2, 3)
	const MAXS = 0.7;
	const rad = (s: number) => Math.sqrt(Math.min(s, MAXS) / MAXS) * R;
	const ang = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / ACU.length;
	const pt = (i: number, s: number) => [cx + Math.cos(ang(i)) * rad(s), cy + Math.sin(ang(i)) * rad(s)];
	const RINGS = [0.05, 0.2, 0.4, 0.7];
	const poly = (vals: { share: number | null }[]) => vals.map((v, i) => pt(i, v.share ?? 0).join(',')).join(' ');
	const ring = (s: number) => ACU.map((_, i) => pt(i, s).join(',')).join(' ');
	const diamond = (x: number, y: number, s: number) => `M${x},${y - s} L${x + s},${y} L${x},${y + s} L${x - s},${y} Z`;
	// draw the faded shape first so the selected one sits on top
	const drawOrder = $derived([...glyphs].sort((a, b) => Number(glyphOn(a)) - Number(glyphOn(b))));
	const who = $derived([sel?.si != null ? (sel.si === 0 ? 'women' : 'men') : null, sel?.pi != null ? `${PAIN[sel.pi].short.toLowerCase()} pain` : null].filter(Boolean).join(', '));

	// one-line reading of the picture: share triaged acuity 1-2, focus vs non-cardiac (within the current pain / gender pick)
	const hi12 = (gi: number) => { const g = glyphs[gi]; return (g.vals[0].share ?? 0) + (g.vals[1].share ?? 0); };
	const selText = $derived(
		!sel ? 'Nothing selected: showing everyone'
			: [sel.gi != null ? GROUPS[sel.gi].name : null, sel.si != null ? (sel.si === 0 ? 'women' : 'men') : null, sel.pi != null ? `${PAIN[sel.pi].short.toLowerCase()} pain` : null].filter(Boolean).join(' · ')
	);
</script>

<div class="title">Follow every patient: group → gender → pain, and how urgent they were</div>
<div class="sub">
	<b>Left:</b> where each group's visits go (each group scaled to 100% so both can be compared).
	<b>Right:</b> how urgent the selected visits were — each spoke is a triage level; further out = a larger share at that level.
	<b>Click</b> any node or ribbon on the left and the spider chart updates.
</div>
<div class="selbar">
	<span>Selected: <b>{selText}</b></span>
	{#if picked}<button onclick={() => (picked = null)}>Clear</button>{/if}
</div>

<div class="views">
	<div class="sankey" bind:clientWidth={sw} bind:clientHeight={sh}>
		<svg width={sw} height={sh} role="img" aria-label="Sankey diagram from patient group to gender and reported pain">
			{#each COLS as col, c}
				<text x={xs[c]} y="14" text-anchor="middle" class="ct">{col.title}</text>
			{/each}
			{#each ribbons as rb}
				<path d={rb.d} fill="none" stroke={GROUPS[rb.gi].color} stroke-width={Math.max(0.6, rb.w)}
					stroke-opacity={ribbonOn(rb) ? 0.42 : 0.06} class="rib" role="button" tabindex="-1"
					onclick={() => toggle({ gi: rb.gi, si: rb.si, ...(rb.c === 1 ? { pi: rb.pi } : {}) })}
					onmousemove={(e) => showTip(e, [`${GROUPS[rb.gi].name}: ${rb.from} → ${rb.to}`, `${pct(rb.v)} of ${GROUPS[rb.gi].name.toLowerCase()} visits`])}
					onmouseleave={hideTip} />
			{/each}
			{#each nodes as col, c}
				{#each col as n, i}
					{@const on = c === 0 ? sel?.gi === i : c === 1 ? sel?.si === i : sel?.pi === i}
					<g class="clickable" class:on role="button" tabindex="0" aria-label={`Select ${COLS[c].labels[i]}`}
						onclick={() => nodeClick(c, i)} onkeydown={(e) => e.key === 'Enter' && nodeClick(c, i)}>
						<rect x={xs[c] - NW / 2} y={n.y} width={NW} height={Math.max(1, n.h)} rx="3"
							fill={c === 0 ? GROUPS[i].color : '#334155'} class="node" />
						<text x={c === 2 ? xs[c] + NW / 2 + 6 : xs[c] - NW / 2 - 6} y={n.y + n.h / 2 + 4}
							text-anchor={c === 2 ? 'start' : 'end'} class="nl">{COLS[c].labels[i]}</text>
					</g>
				{/each}
			{/each}
		</svg>
	</div>

	<div class="radar">
		<div class="plot" bind:clientWidth={pw} bind:clientHeight={ph}>
			<svg width={pw} height={ph} role="img" aria-label="Radar chart of triage acuity shares for each group and gender">
				{#each RINGS as s}
					<polygon points={ring(s)} fill="none" stroke="#e2e8f0" />
					<text x={cx + 4} y={cy - rad(s) + 11} class="rk">{Math.round(s * 100)}%</text>
				{/each}
				{#each ACU as a, i}
					{@const [ex, ey] = pt(i, MAXS)}
					{@const [lx, ly] = [cx + Math.cos(ang(i)) * (R + 18), cy + Math.sin(ang(i)) * (R + 18)]}
					<line x1={cx} y1={cy} x2={ex} y2={ey} stroke="#e2e8f0" />
					{@const anchor = Math.abs(lx - cx) < 4 ? 'middle' : lx > cx ? 'start' : 'end'}
					<text x={lx} y={ly + (a === '1' ? -6 : 4)} text-anchor={anchor} class="al">Acuity {a}</text>
					{#if a === '1' || a === '5'}
						<text x={lx} y={ly + (a === '1' ? 7 : 17)} text-anchor={anchor} class="as">{a === '1' ? 'most urgent' : 'least urgent'}</text>
					{/if}
				{/each}
				{#each drawOrder as g (g.gi)}
					{@const col = GROUPS[g.gi].color}
					{@const on = glyphOn(g)}
					{@const name = GROUPS[g.gi].name}
					<g class="glyph" class:off={!on} role="button" tabindex="0" aria-label={`Select ${name}`}
						onclick={() => toggle({ ...keep('si'), ...keep('pi'), gi: g.gi })}
						onkeydown={(e) => e.key === 'Enter' && toggle({ ...keep('si'), ...keep('pi'), gi: g.gi })}>
						<polygon points={poly(g.vals)} fill={col} fill-opacity={on ? 0.16 : 0.03} stroke={col}
							stroke-width={on ? 2.5 : 1.2} stroke-dasharray={on ? undefined : '4 3'} />
						{#each g.vals as v, i}
							{@const [x, y] = pt(i, v.share ?? 0)}
							<g role="presentation"
								onmousemove={(e) => showTip(e, [`${name}${who ? ` (${who})` : ''} · acuity ${ACU[i]}`,
									v.share == null ? 'Hidden (fewer than 11 visits)' : `${pct(v.share)} of these visits`,
									v.n != null ? `n ≈ ${fmtInt(Math.round(v.n / 10) * 10)}` : ''])}
								onmouseleave={hideTip}>
								{#if v.share == null}
									<circle cx={x} cy={y} r="4" fill="#fff" stroke={col} stroke-dasharray="2 2" />
								{:else}
									<circle cx={x} cy={y} r={on ? 5 : 3.5} fill={col} stroke="#fff" stroke-width="1.2" />
								{/if}
							</g>
						{/each}
					</g>
				{/each}
			</svg>
		</div>
		<table class="tbl">
			<thead><tr><th>Acuity</th>{#each ACU as a}<th>{a}</th>{/each}<th>1–2</th></tr></thead>
			<tbody>
				{#each glyphs as g}
					<tr class:dim={!glyphOn(g)}>
						<th><span class="sw" style:background={GROUPS[g.gi].color}></span>{GROUPS[g.gi].name}</th>
						{#each g.vals as v}<td>{v.share == null ? '–' : pct(v.share)}</td>{/each}
						<td class="hi" style:color={GROUPS[g.gi].color}>{pct(hi12(g.gi))}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>

<style>
	.title { font-size: 1.1rem; font-weight: 700; }
	.sub { font-size: 0.78rem; color: #64748b; margin-top: 4px; line-height: 1.45; }
	.selbar { display: flex; align-items: center; gap: 10px; margin: 6px 0 2px; font-size: 0.78rem; color: #475569; min-height: 26px; }
	.selbar button { font: inherit; font-size: 0.75rem; font-weight: 700; border: 1px solid #cbd5e1; background: #fff; border-radius: 999px; padding: 2px 10px; cursor: pointer; }
	.views { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 14px; flex: 1 1 auto; min-height: 0; }
	.sankey, .radar { min-height: 0; overflow: hidden; position: relative; }
	.radar { display: flex; flex-direction: column; }
	.plot { flex: 1 1 auto; min-height: 0; }
	svg { display: block; }
	.ct { font-size: 11px; font-weight: 800; fill: #64748b; text-transform: uppercase; letter-spacing: 0.06em; }
	.nl { font-size: 11.5px; font-weight: 700; fill: #172033; paint-order: stroke; stroke: #fff; stroke-width: 3px; }
	.rib { transition: stroke-opacity 0.35s; cursor: pointer; outline: none; }
	.rib:hover { stroke-opacity: 0.7; }
	.clickable { cursor: pointer; outline: none; }
	.clickable:hover .node, .on .node { stroke: #f59e0b; stroke-width: 2.5; }
	.rk { font-size: 9.5px; fill: #94a3b8; }
	.al { font-size: 11px; font-weight: 700; fill: #334155; }
	.as { font-size: 9.5px; fill: #64748b; }
	.glyph { cursor: pointer; outline: none; transition: opacity 0.35s; }
	.glyph polygon { transition: fill-opacity 0.35s, stroke-width 0.35s; }
	.glyph.off { opacity: 0.25; }
	.glyph:hover polygon { fill-opacity: 0.2; }
	.sw { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 5px; }
	.tbl { border-collapse: collapse; font-size: 0.72rem; margin: 2px auto 0; color: #334155; }
	.tbl th, .tbl td { padding: 2px 5px; text-align: right; white-space: nowrap; }
	.tbl thead th { font-weight: 700; color: #64748b; border-bottom: 1px solid #e2e8f0; }
	.tbl tbody th { text-align: left; font-weight: 700; }
	.tbl .hi { font-weight: 800; border-left: 1px solid #e2e8f0; }
	.tbl tr.dim { opacity: 0.4; }
	@media (max-width: 860px) { .views { grid-template-columns: 1fr; } }
</style>
