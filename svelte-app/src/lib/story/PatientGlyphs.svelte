<!--
  Patient glyphs: the walking-patient character turned into a data glyph.
  One woman + one man glyph per patient group (aggregated cube, nothing patient-level).
    heart beat speed   = median heart rate at triage (one beat every 60 / bpm seconds)
    breathing speed    = median respiratory rate (chest expands every 60 / breaths-per-minute seconds)
    face (mouth)       = mean reported pain (0 = smile ... 10 = deep frown)
    body colour        = share triaged as urgent (acuity 1-2): darker = more urgent
    bar under the feet = median ED stay (hours)
  Click a group to see its two glyphs large, with the numbers behind every visual cue.
-->
<script lang="ts">
	import { ALL, NON_CARDIAC, CARDIAC_ALL, nz, fmt1, pct, getCell, DEFAULT_FILTERS, type Cube } from '#lib/cube.ts';
	import { filters } from '#lib/state.svelte.ts';
	import { showTip, hideTip } from '#lib/tooltip.svelte.ts';
	import { reduceMotion } from './story.ts';

	let { cube }: { cube: Cube } = $props();

	const groups = $derived([NON_CARDIAC, CARDIAC_ALL, ...cube.meta.dim_values.group.filter((g) => ![ALL, NON_CARDIAC, CARDIAC_ALL].includes(g))]);
	const label = (g: string) => (g === CARDIAC_ALL ? 'All cardiac' : g === 'MI / ischemia' ? 'Myocardial infarction (MI)' : g);
	const short = (g: string) => (g === CARDIAC_ALL ? 'All cardiac' : g.replace(' / ischemia', '').replace(' / symptoms', '').replace('Other cardiovascular', 'Other CV'));

	type G = { hr: number | null; rr: number | null; pain: number | null; urgent: number | null; stay: number | null; adm: number | null; n: number };
	const stats = (g: string, s: string): G => {
		const c = getCell(cube, { ...DEFAULT_FILTERS, group: g, gender: s });
		let u = 0, t = 0;
		for (const a of ['1', '2', '3', '4', '5']) {
			const n = getCell(cube, { ...DEFAULT_FILTERS, group: g, gender: s, acuity: a })?.n ?? 0;
			t += n; if (a === '1' || a === '2') u += n;
		}
		const d = c?.dispo.map(nz) ?? [];
		const dt = d.reduce((x, y) => x + y, 0);
		return {
			hr: c?.vitals?.heartrate?.median ?? null,
			rr: c?.vitals?.resprate?.median ?? null,
			pain: c?.pain.mean ?? null,
			urgent: t ? u / t : null,
			stay: c?.los.median ?? null,
			adm: dt ? d[0] / dt : null,
			n: c?.n ?? 0
		};
	};
	const data = $derived(groups.map((g) => ({ g, f: stats(g, 'Female'), m: stats(g, 'Male') })));
	let chosen = $state<string>('MI / ischemia');
	const cur = $derived(data.find((d) => d.g === chosen) ?? data[0]);
	const base = $derived(data.find((d) => d.g === NON_CARDIAC)!);

	// visual mappings
	const urgentColor = (u: number | null) => {
		if (u == null) return '#cbd5e1';
		const t = Math.max(0, Math.min(1, (u - 0.2) / 0.6)); // 20% -> light, 80% -> dark
		const a = [254, 224, 210], b = [165, 15, 21];
		return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
	};
	const mouth = (p: number | null) => {
		const c = p == null ? 0 : 6 - (p / 10) * 12; // +6 = smile, -6 = frown
		return `M31,31 Q40,${31 + c} 49,31`;
	};
	const beat = (hr: number | null) => (reduceMotion() || hr == null ? '0s' : `${(60 / hr).toFixed(2)}s`);
	const breath = (rr: number | null) => (reduceMotion() || rr == null ? '0s' : `${(60 / rr).toFixed(2)}s`);
	const STAYMAX = 9;
</script>

{#snippet glyph(s: G, sex: 'f' | 'm', size: number)}
	<svg width={size * 0.6} height={size} viewBox="0 0 80 150" class="glyph" aria-hidden="true">
		{#if sex === 'f'}<path d="M24,24 Q22,4 40,4 Q58,4 56,24 L58,44 L22,44 Z" fill="#4b3621" />{/if}
		<circle cx="40" cy="24" r="15" fill="#f1c7a3" />
		{#if sex === 'm'}<path d="M26,18 Q27,6 40,6 Q53,6 54,18 Q47,12 40,13 Q33,12 26,18 Z" fill="#2b1d12" />{/if}
		<circle cx="34" cy="21" r="1.8" fill="#1e293b" /><circle cx="46" cy="21" r="1.8" fill="#1e293b" />
		<path d={mouth(s.pain)} fill="none" stroke="#1e293b" stroke-width="2.2" stroke-linecap="round" />
		<g class="chest" style:animation-duration={breath(s.rr)}>
			{#if sex === 'f'}
				<path d="M30,42 L50,42 L60,104 L20,104 Z" fill={urgentColor(s.urgent)} />
			{:else}
				<rect x="24" y="42" width="32" height="60" rx="9" fill={urgentColor(s.urgent)} />
			{/if}
		</g>
		<path class="heart" style:animation-duration={beat(s.hr)} d="M40,70 C30,62 31,53 37,53 C39,53 40,55 40,56 C40,55 41,53 43,53 C49,53 50,62 40,70 Z" fill="#fff" />
		<line x1="33" y1="103" x2="33" y2="134" stroke="#1e3a8a" stroke-width="7" stroke-linecap="round" />
		<line x1="47" y1="103" x2="47" y2="134" stroke="#1e3a8a" stroke-width="7" stroke-linecap="round" />
		<rect x="4" y="142" width="72" height="5" rx="2.5" fill="#e2e8f0" />
		<rect x="4" y="142" width={Math.min(72, ((s.stay ?? 0) / STAYMAX) * 72)} height="5" rx="2.5" fill="#172b4d" />
	</svg>
{/snippet}

<div class="pg">
	<div class="title">Meet the patients: one glyph per group</div>
	<div class="sub">The walking patient becomes a chart. Every visual cue is driven by the data — click a group to compare it with the non-cardiac baseline.</div>

	<div class="layout">
		<div class="grid" role="list">
			{#each data as d}
				<button class="cell" class:on={chosen === d.g} role="listitem" onclick={() => (chosen = d.g)}
					onmousemove={(e) => showTip(e, [label(d.g), `Women: HR ${d.f.hr ?? '–'} · pain ${fmt1(d.f.pain)} · stay ${fmt1(d.f.stay)} h`, `Men: HR ${d.m.hr ?? '–'} · pain ${fmt1(d.m.pain)} · stay ${fmt1(d.m.stay)} h`])}
					onmouseleave={hideTip}>
					<div class="pair">{@render glyph(d.f, 'f', 78)}{@render glyph(d.m, 'm', 78)}</div>
					<div class="nm">{short(d.g)}</div>
				</button>
			{/each}
		</div>

		<div class="detail">
			<div class="dh">{label(cur.g)} <span>vs non-cardiac</span></div>
			<div class="big">
				{#each [['f', 'Women'], ['m', 'Men']] as [k, nm]}
					{@const s = k === 'f' ? cur.f : cur.m}
					{@const b = k === 'f' ? base.f : base.m}
					<div class="col">
						<div class="who">{nm}</div>
						{@render glyph(s, k as 'f' | 'm', 170)}
						<table>
							<tbody>
								<tr><th>♥ Heart rate</th><td>{s.hr ?? '–'} bpm</td><td class="b">{b.hr ?? '–'}</td></tr>
								<tr><th>☺ Pain</th><td>{fmt1(s.pain)} / 10</td><td class="b">{fmt1(b.pain)}</td></tr>
								<tr><th>■ Urgent (1–2)</th><td>{s.urgent != null ? pct(s.urgent) : '–'}</td><td class="b">{b.urgent != null ? pct(b.urgent) : '–'}</td></tr>
								<tr><th>▬ ED stay</th><td>{fmt1(s.stay)} h</td><td class="b">{fmt1(b.stay)}</td></tr>
								<tr><th>Admitted</th><td>{s.adm != null ? pct(s.adm) : '–'}</td><td class="b">{b.adm != null ? pct(b.adm) : '–'}</td></tr>
							</tbody>
						</table>
					</div>
				{/each}
			</div>
			<div class="tnote">Grey numbers = non-cardiac {`(same gender)`}. Medians at triage; pain = mean of reported scores.</div>
		</div>
	</div>

	<div class="legend">
		<span><b>Heart beat speed</b> = heart rate</span>
		<span><b>Chest breathing</b> = respiratory rate</span>
		<span><b>Face</b> = reported pain (smile → frown)</span>
		<span><b>Body colour</b> = share triaged urgent <i class="ramp"></i></span>
		<span><b>Bar under the feet</b> = median ED stay (0–{STAYMAX} h)</span>
	</div>
</div>

<style>
	.pg { background: #fff; border: 1px solid #e6ebf3; border-radius: 20px; padding: 20px 22px; box-shadow: 0 10px 30px rgba(23, 43, 77, 0.06); }
	.title { font-size: 1.1rem; font-weight: 700; }
	.sub { font-size: 0.82rem; color: #64748b; margin-top: 4px; }
	.layout { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 18px; margin-top: 12px; }
	.grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; align-content: start; }
	.cell { font: inherit; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 8px 4px 6px; cursor: pointer; text-align: center; }
	.cell:hover { border-color: #93c5fd; }
	.cell.on { background: #eef4ff; border-color: #2563eb; box-shadow: 0 0 0 2px #bfdbfe; }
	.pair { display: flex; justify-content: center; gap: 2px; }
	.nm { font-size: 0.74rem; font-weight: 800; color: #334155; margin-top: 2px; }
	.detail { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 12px 14px; }
	.dh { font-weight: 800; font-size: 1rem; color: #172b4d; }
	.dh span { font-weight: 600; color: #94a3b8; font-size: 0.82rem; }
	.big { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 6px; }
	.col { display: flex; flex-direction: column; align-items: center; }
	.who { font-size: 0.8rem; font-weight: 800; color: #475569; }
	table { border-collapse: collapse; font-size: 0.74rem; margin-top: 4px; width: 100%; }
	th { text-align: left; font-weight: 700; color: #475569; padding: 2px 3px; white-space: nowrap; }
	td { text-align: right; font-weight: 800; color: #172b4d; padding: 2px 3px; white-space: nowrap; }
	td.b { color: #94a3b8; font-weight: 600; }
	.tnote { font-size: 0.7rem; color: #64748b; margin-top: 6px; }
	.legend { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-top: 12px; font-size: 0.76rem; color: #475569; }
	.ramp { display: inline-block; width: 60px; height: 9px; border-radius: 4px; background: linear-gradient(90deg, rgb(254,224,210), rgb(165,15,21)); vertical-align: -1px; margin-left: 4px; }
	.glyph { display: block; overflow: visible; }
	.glyph .heart { transform-box: fill-box; transform-origin: center; animation: beat 1s ease-in-out infinite; }
	.glyph .chest { transform-box: fill-box; transform-origin: center bottom; animation: breathe 3s ease-in-out infinite; }
	@keyframes beat { 0%, 100% { transform: scale(1); } 15% { transform: scale(1.35); } 30% { transform: scale(0.95); } 45% { transform: scale(1.15); } }
	@keyframes breathe { 0%, 100% { transform: scaleX(1); } 50% { transform: scaleX(1.07); } }
	@media (prefers-reduced-motion: reduce) { .glyph .heart, .glyph .chest { animation: none; } }
	@media (max-width: 900px) { .layout { grid-template-columns: 1fr; } .grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
</style>
