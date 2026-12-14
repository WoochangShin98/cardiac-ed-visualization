<!--
  Linked multi-view: Sankey (left) + dumbbell chart (right), same aggregated data.
  SANKEY   group -> gender -> reported pain, each group scaled to 100% of its own visits.
           The reader can reorder the columns (gender before or after pain) and flip the pain order.
  DUMBBELL one row per triage acuity (1-5): share of the selected visits at that level,
           cardiac dot vs non-cardiac dot joined by a line (replaces the old spider chart, which made
           the two groups hard to compare). It is recomputed for whatever is selected in the Sankey.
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
	// the triage story always compares ALL cardiac visits with non-cardiac visits,
	// whatever group was clicked elsewhere on the page (feedback: label it "Cardiac")
	const focusName = 'Cardiac';
	const GROUPS = $derived([
		{ g: CARDIAC_ALL, name: focusName, color: COLORS.focus },
		{ g: NON_CARDIAC, name: 'Non-cardiac', color: COLORS.baseline }
	]);
	const bandShare = (dist: (number | null)[] | undefined, pi: number) => {
		const d = (dist ?? []).map(nz);
		const t = d.reduce((x, y) => x + y, 0);
		return t ? PAIN[pi].idx.reduce((s, k) => s + d[k], 0) / t : 0;
	};

	// ---------- data: one path per group x gender x pain band ----------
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

	// ---------- reorderable columns ----------
	type Dim = 'gi' | 'si' | 'pi';
	let painFirst = $state(false); // Group -> Pain -> Gender
	let severeTop = $state(false); // pain bands Severe ... None
	const painOrder = $derived(severeTop ? [3, 2, 1, 0] : [0, 1, 2, 3]);
	let sw = $state(520);
	let sh = $state(360);
	const narrow = $derived(sw < 520);
	const dimCol = $derived({
		gi: { dim: 'gi' as Dim, title: 'Group', order: [0, 1], label: (i: number) => GROUPS[i].name },
		si: { dim: 'si' as Dim, title: 'Gender', order: [0, 1], label: (i: number) => ['Women', 'Men'][i] },
		pi: { dim: 'pi' as Dim, title: narrow ? 'Pain' : 'Reported pain', order: painOrder, label: (i: number) => (narrow ? PAIN[i].short : PAIN[i].label) }
	});
	const COLS = $derived(painFirst ? [dimCol.gi, dimCol.pi, dimCol.si] : [dimCol.gi, dimCol.si, dimCol.pi]);

	// ---------- selection ----------
	type Sel = { gi?: number; si?: number; pi?: number } | null;
	let picked = $state<Sel>(null);
	const stepSel = $derived<Sel>(step === 1 ? { gi: 0 } : null);
	const sel = $derived(picked ?? stepSel);
	const same = (a: Sel, b: Sel) => !!a && !!b && a.gi === b.gi && a.si === b.si && a.pi === b.pi;
	const toggle = (s: NonNullable<Sel>) => (picked = same(picked, s) ? null : s);
	const pick = (dim: Dim, i: number) => {
		const base: NonNullable<Sel> = { ...(sel ?? {}) };
		if (base[dim] === i) delete base[dim]; else base[dim] = i;
		picked = Object.keys(base).length ? base : null;
	};

	// ---------- Sankey layout ----------
	const TOP = 30, BOT = 8, NW = 12;
	const xs = $derived.by(() => {
		const x0 = 84, x2 = sw - (narrow ? 70 : 108);
		return [x0, (x0 + x2) / 2, x2];
	});
	const avail = $derived(Math.max(80, sh - TOP - BOT - 36));
	// node positions per column, in display order
	const nodes = $derived(
		COLS.map((col) => {
			const n = col.order.length;
			const gap = n > 1 ? (sh - TOP - BOT - avail) / (n - 1) : 0;
			const pos: Record<number, { y: number; h: number }> = {};
			let y = TOP;
			for (const i of col.order) {
				const v = paths.filter((p) => p[col.dim] === i).reduce((t, p) => t + p.v, 0);
				pos[i] = { y, h: v * avail };
				y += v * avail + gap;
			}
			return pos;
		})
	);
	const ribbons = $derived.by(() => {
		const out: { d: string; w: number; gi: number; si: number; pi: number; v: number; from: string; to: string }[] = [];
		for (let c = 0; c < 2; c++) {
			const A = COLS[c], B = COLS[c + 1];
			const rankA = (i: number) => A.order.indexOf(i), rankB = (i: number) => B.order.indexOf(i);
			const list = paths.map((p) => ({ s: p[A.dim], t: p[B.dim], ...p }));
			const tie = (a: Path, b: Path) => a.gi - b.gi || a.si - b.si || painOrder.indexOf(a.pi) - painOrder.indexOf(b.pi);
			const outOff: Record<number, number> = {}, inOff: Record<number, number> = {};
			for (const i of A.order) outOff[i] = nodes[c][i].y;
			for (const i of B.order) inOff[i] = nodes[c + 1][i].y;
			const yOut = new Map<object, number>();
			for (const r of [...list].sort((a, b) => rankA(a.s) - rankA(b.s) || rankB(a.t) - rankB(b.t) || tie(a, b))) { yOut.set(r, outOff[r.s]); outOff[r.s] += r.v * avail; }
			for (const r of [...list].sort((a, b) => rankB(a.t) - rankB(b.t) || rankA(a.s) - rankA(b.s) || tie(a, b))) {
				const w = r.v * avail, y0 = yOut.get(r)! + w / 2, y1 = inOff[r.t] + w / 2;
				inOff[r.t] += w;
				const x0 = xs[c] + NW / 2, x1 = xs[c + 1] - NW / 2, mx = (x0 + x1) / 2;
				out.push({ d: `M${x0},${y0} C${mx},${y0} ${mx},${y1} ${x1},${y1}`, w, gi: r.gi, si: r.si, pi: r.pi, v: r.v * 2, from: A.label(r.s), to: B.label(r.t) });
			}
		}
		return out;
	});
	const ribbonOn = (r: { gi: number; si: number; pi: number }) =>
		!sel || ((sel.gi == null || sel.gi === r.gi) && (sel.si == null || sel.si === r.si) && (sel.pi == null || sel.pi === r.pi));
	const ribbonPick = (r: { gi: number; si: number; pi: number }) => toggle({ gi: r.gi, si: r.si, pi: r.pi });

	// ---------- dumbbell data: acuity shares for the selected visits ----------
	const rows = $derived.by(() =>
		ACU.map((a) => {
			const vals = GROUPS.map((gr) => {
				const sexes = sel?.si != null ? [SEX[sel.si]] : SEX;
				let n = 0, hidden = false;
				for (const sx of sexes) {
					const c = storyCell(cube, gr.g, { acuity: a, gender: sx });
					if (!c) { hidden = true; continue; }
					n += sel?.pi != null ? c.n * bandShare(c.pain.dist, sel.pi) : c.n;
				}
				return hidden && n === 0 ? null : n;
			});
			return { a, vals };
		})
	);
	const totals = $derived([0, 1].map((gi) => rows.reduce((t, r) => t + (r.vals[gi] ?? 0), 0) || 1));
	const share = (r: (typeof rows)[number], gi: number) => (r.vals[gi] == null ? null : r.vals[gi]! / totals[gi]);
	const hi12 = (gi: number) => (rows[0].vals[gi] ?? 0) / totals[gi] + (rows[1].vals[gi] ?? 0) / totals[gi];
	let dw = $state(380);
	let dh = $state(300);
	const dm = { l: 132, r: 18, t: 22, b: 30 };
	const XMAX = $derived(Math.min(1, Math.ceil((Math.max(...rows.flatMap((r) => [share(r, 0) ?? 0, share(r, 1) ?? 0])) + 0.05) * 10) / 10));
	const dx = (v: number) => dm.l + (v / XMAX) * (dw - dm.l - dm.r);
	const dy = (i: number) => dm.t + (i + 0.5) * ((dh - dm.t - dm.b) / ACU.length);
	const who = $derived([sel?.si != null ? (sel.si === 0 ? 'women' : 'men') : null, sel?.pi != null ? `${PAIN[sel.pi].short.toLowerCase()} pain` : null].filter(Boolean).join(', '));
	const selText = $derived(
		!sel ? 'Nothing selected: showing everyone'
			: [sel.gi != null ? GROUPS[sel.gi].name : null, sel.si != null ? (sel.si === 0 ? 'women' : 'men') : null, sel.pi != null ? `${PAIN[sel.pi].short.toLowerCase()} pain` : null].filter(Boolean).join(' · ')
	);
</script>

<div class="title">Who reports pain, and how urgent were they?</div>
<div class="sub">
	<b>Left:</b> where each group's visits go (each group scaled to 100%). <b>Right:</b> share of the selected visits at each triage level — the further apart the two dots, the bigger the difference.
	<b>Click</b> any node or ribbon on the left.
</div>
<div class="selbar">
	<span>Selected: <b>{selText}</b></span>
	{#if picked}<button onclick={() => (picked = null)}>Clear</button>{/if}
	<span class="spacer"></span>
	<span class="lbl">Order:</span>
	<button class:on={!painFirst} onclick={() => (painFirst = false)}>Gender → Pain</button>
	<button class:on={painFirst} onclick={() => (painFirst = true)}>Pain → Gender</button>
	<button onclick={() => (severeTop = !severeTop)} title="Flip the order of the pain bands">{severeTop ? 'Severe first' : 'None first'} ⇅</button>
</div>

<div class="views">
	<div class="sankey" bind:clientWidth={sw} bind:clientHeight={sh}>
		<svg width={sw} height={sh} role="img" aria-label="Sankey diagram of patient group, gender and reported pain">
			{#each COLS as col, c}
				<text x={xs[c]} y="14" text-anchor="middle" class="ct">{col.title}</text>
			{/each}
			{#each ribbons as rb}
				<path d={rb.d} fill="none" stroke={GROUPS[rb.gi].color} stroke-width={Math.max(0.6, rb.w)}
					stroke-opacity={ribbonOn(rb) ? 0.42 : 0.06} class="rib" role="button" tabindex="-1"
					onclick={() => ribbonPick(rb)}
					onmousemove={(e) => showTip(e, [`${GROUPS[rb.gi].name}: ${rb.from} → ${rb.to}`, `${pct(rb.v)} of ${GROUPS[rb.gi].name.toLowerCase()} visits`])}
					onmouseleave={hideTip} />
			{/each}
			{#each COLS as col, c}
				{#each col.order as i}
					{@const n = nodes[c][i]}
					{@const on = sel?.[col.dim] === i}
					<g class="clickable" class:on role="button" tabindex="0" aria-label={`Select ${col.label(i)}`}
						onclick={() => pick(col.dim, i)} onkeydown={(e) => e.key === 'Enter' && pick(col.dim, i)}>
						<rect x={xs[c] - NW / 2} y={n.y} width={NW} height={Math.max(1, n.h)} rx="3"
							fill={col.dim === 'gi' ? GROUPS[i].color : '#334155'} class="node" />
						<text x={c === 2 ? xs[c] + NW / 2 + 6 : xs[c] - NW / 2 - 6} y={n.y + n.h / 2 + 4}
							text-anchor={c === 2 ? 'start' : 'end'} class="nl">{col.label(i)}</text>
					</g>
				{/each}
			{/each}
		</svg>
	</div>

	<div class="dumb">
		<div class="plot" bind:clientWidth={dw} bind:clientHeight={dh}>
			<svg width={dw} height={dh} role="img" aria-label="Dumbbell chart of triage acuity shares, cardiac vs non-cardiac">
				<text x={dm.l} y="12" class="ct">Triage acuity{who ? ` · ${who}` : ''}</text>
				{#each [0, XMAX / 2, XMAX] as t}
					<line x1={dx(t)} x2={dx(t)} y1={dm.t} y2={dh - dm.b} stroke="#eef2f7" />
					<text x={dx(t)} y={dh - dm.b + 16} text-anchor="middle" class="tk">{Math.round(t * 100)}%</text>
				{/each}
				{#each rows as r, i}
					{@const a = share(r, 0)}
					{@const b = share(r, 1)}
					<text x={dm.l - 10} y={dy(i) + 4} text-anchor="end" class="al">Acuity {r.a}{r.a === '1' ? ' · most urgent' : ''}</text>
					{#if a != null && b != null}
						<line x1={dx(a)} x2={dx(b)} y1={dy(i)} y2={dy(i)} stroke="#94a3b8" stroke-width="3" stroke-linecap="round" />
					{/if}
					{#each [a, b] as v, gi}
						{#if v != null}
							<circle cx={dx(v)} cy={dy(i)} r="7" fill={GROUPS[gi].color} stroke="#fff" stroke-width="1.5"
								opacity={sel?.gi == null || sel.gi === gi ? 1 : 0.3} role="presentation"
								onmousemove={(e) => showTip(e, [`${GROUPS[gi].name}${who ? ` (${who})` : ''} · acuity ${r.a}`, `${pct(v)} of these visits`, `n ≈ ${fmtInt(Math.round((r.vals[gi] ?? 0) / 10) * 10)}`])}
								onmouseleave={hideTip} />
						{:else}
							<text x={dm.l + 4 + gi * 70} y={dy(i) + 4} class="hid" fill={GROUPS[gi].color}>{GROUPS[gi].name}: hidden</text>
						{/if}
					{/each}
				{/each}
			</svg>
		</div>
		<div class="key">
			<span><i style:background={GROUPS[0].color}></i>{GROUPS[0].name}</span>
			<span><i style:background={GROUPS[1].color}></i>Non-cardiac</span>
		</div>
		<div class="msg">
			Triaged acuity 1–2{who ? ` (${who})` : ''}:
			<b style:color={GROUPS[0].color}>{GROUPS[0].name} {pct(hi12(0))}</b> vs
			<b style:color={GROUPS[1].color}>non-cardiac {pct(hi12(1))}</b>
		</div>
	</div>
</div>

<style>
	.title { font-size: 1.1rem; font-weight: 700; }
	.sub { font-size: 0.78rem; color: #64748b; margin-top: 4px; line-height: 1.45; }
	.selbar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin: 6px 0 2px; font-size: 0.78rem; color: #475569; min-height: 26px; }
	.selbar .spacer { flex: 1; }
	.selbar .lbl { font-weight: 700; color: #64748b; }
	.selbar button { font: inherit; font-size: 0.74rem; font-weight: 700; border: 1px solid #cbd5e1; background: #fff; color: #334155; border-radius: 999px; padding: 2px 10px; cursor: pointer; }
	.selbar button.on { background: #172b4d; border-color: #172b4d; color: #fff; }
	.views { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 14px; flex: 1 1 auto; min-height: 0; }
	.sankey, .dumb { min-height: 0; overflow: hidden; position: relative; }
	.dumb { display: flex; flex-direction: column; }
	.plot { flex: 1 1 auto; min-height: 0; }
	svg { display: block; }
	.ct { font-size: 11px; font-weight: 800; fill: #64748b; text-transform: uppercase; letter-spacing: 0.06em; }
	.nl { font-size: 11.5px; font-weight: 700; fill: #172033; paint-order: stroke; stroke: #fff; stroke-width: 3px; }
	.rib { transition: stroke-opacity 0.35s; cursor: pointer; outline: none; }
	.rib:hover { stroke-opacity: 0.7; }
	.clickable { cursor: pointer; outline: none; }
	.clickable:hover .node, .on .node { stroke: #f59e0b; stroke-width: 2.5; }
	.tk { font-size: 10px; fill: #64748b; }
	.al { font-size: 11.5px; font-weight: 700; fill: #334155; }
	.hid { font-size: 10px; font-style: italic; }
	circle { transition: cx 0.6s ease, opacity 0.35s; }
	line { transition: x1 0.6s ease, x2 0.6s ease; }
	.key { display: flex; gap: 14px; justify-content: center; font-size: 0.74rem; color: #475569; }
	.key span { display: inline-flex; align-items: center; gap: 5px; }
	.key i { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
	.msg { margin-top: 6px; padding: 6px 10px; border-radius: 8px; background: #fff7d6; border: 1px solid #fde68a; font-size: 0.8rem; color: #334155; text-align: center; }
	@media (max-width: 860px) { .views { grid-template-columns: 1fr; } }
</style>
