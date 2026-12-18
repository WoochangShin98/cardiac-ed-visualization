<script lang="ts">
	import { onMount } from 'svelte';
	import { asset } from '$app/paths';
	import { COLORS, CARDIAC_ALL, NON_CARDIAC, ALL, nz, fmt1, pct, getCell, DEFAULT_FILTERS, type Cell, type Cube } from '#lib/cube.ts';
	import { filters, resetFilters } from '#lib/state.svelte.ts';
	import { tip } from '#lib/tooltip.svelte.ts';
	import { storyCell } from '#lib/story/story.ts';

	import Hero from '#lib/story/Hero.svelte';
	import IntroScenes from '#lib/story/IntroScenes.svelte';
	import StoryScene from '#lib/story/StoryScene.svelte';
	import GapChart from '#lib/story/GapChart.svelte';
	import SplitChart from '#lib/story/SplitChart.svelte';
	import MorphChart from '#lib/story/MorphChart.svelte';
	import JourneyStepper from '#lib/story/JourneyStepper.svelte';
	import ConditionMap from '#lib/story/ConditionMap.svelte';
	import StayMatrix from '#lib/story/StayMatrix.svelte';
	import PatientScene from '#lib/story/PatientScene.svelte';
	import StageTerms from '#lib/story/StageTerms.svelte';
	import SankeyDumbbell from '#lib/story/SankeyDumbbell.svelte';
	import GenderDumbbell from '#lib/story/GenderDumbbell.svelte';
	import PatientRoom3D from '#lib/story/PatientRoom3D.svelte';

	import FilterBar from '#lib/components/FilterBar.svelte';
	import LosByAcuity from '#lib/components/LosByAcuity.svelte';
	import PainDistribution from '#lib/components/PainDistribution.svelte';
	import GroupOverview from '#lib/components/GroupOverview.svelte';
	import VitalsPanel from '#lib/components/VitalsPanel.svelte';

	let cube = $state<Cube | null>(null);
	let error = $state('');
	let dispositionStayWindow = $state<[number, number] | null>(null);

	onMount(async () => {
		try {
			// Aggregated summaries only - built by src/build_web_aggregates.py
			const res = await fetch(asset('data/ed_cube.json'));
			if (!res.ok) throw new Error(`Could not load ed_cube.json (HTTP ${res.status}). Run src/build_web_aggregates.py first.`);
			cube = await res.json();
		} catch (e) {
			error = e instanceof Error ? e.message : 'Failed to load data.';
		}
	});

	// ---------- numbers used in the narration (all computed from the cube) ----------
	const share = (arr: (number | null)[], from: number) => {
		const v = arr.map(nz);
		const t = v.reduce((a, b) => a + b, 0) || 1;
		return v.slice(from).reduce((a, b) => a + b, 0) / t;
	};
	const admit = (c: Cell | null) => {
		const d = c?.dispo.map(nz) ?? [];
		const t = d.reduce((a, b) => a + b, 0);
		return t ? d[0] / t : 0;
	};
	const sexWord = $derived(filters.gender === 'Female' ? 'female ' : filters.gender === 'Male' ? 'male ' : '');
	const G = $derived(sexWord + (filters.group === CARDIAC_ALL ? 'cardiac' : filters.group));
	const Gc = $derived(G.charAt(0).toUpperCase() + G.slice(1));

	const N = $derived.by(() => {
		if (!cube) return null;
		const cb = cube;
		const f = storyCell(cb, filters.group);
		const b = storyCell(cb, NON_CARDIAC);
		const kOfN = (dispo: string) => {
			let k = 0, n = 0;
			for (const a of ['1', '2', '3', '4', '5']) {
				const x = storyCell(cb, filters.group, { acuity: a, dispo })?.los.median;
				const y = storyCell(cb, NON_CARDIAC, { acuity: a, dispo })?.los.median;
				if (x != null && y != null) { n++; if (x > y) k++; }
			}
			return { k, n };
		};
		const conds = cb.meta.dim_values.group
			.filter((g) => ![ALL, NON_CARDIAC, CARDIAC_ALL].includes(g))
			.map((g) => ({ g, c: storyCell(cb, g) }))
			.filter((x) => x.c);
		const acu12 = (g: string) => {
			const tot = ['1', '2', '3', '4', '5'].reduce((a, x) => a + (storyCell(cb, g, { acuity: x })?.n ?? 0), 0) || 1;
			return ((storyCell(cb, g, { acuity: '1' })?.n ?? 0) + (storyCell(cb, g, { acuity: '2' })?.n ?? 0)) / tot;
		};
		const dx3 = (g: string, dispo: string) => {
			const c = storyCell(cb, g, { dispo });
			return c ? share(c.dx, 3) : 0; // dx labels: 0,1,2,3,... -> index 3 = "3"
		};
		const home = (c: Cell | null) => {
			const d = c?.dispo.map(nz) ?? [];
			const t = d.reduce((a, x) => a + x, 0);
			return t ? d[1] / t : 0;
		};
		const byLos = [...conds].sort((p, q) => nz(p.c!.los.median) - nz(q.c!.los.median));
		const byAdm = [...conds].sort((p, q) => admit(p.c) - admit(q.c));
		return {
			losF: f?.los.median, losB: b?.los.median,
			gap: f?.los.median != null && b?.los.median != null ? f.los.median - b.los.median : null,
			tailF: f ? share(f.los.hist, 6) : 0, tailB: b ? share(b.los.hist, 6) : 0,
			kAll: kOfN(ALL), kAdm: kOfN('Admitted'), kHome: kOfN('Home'),
			sevF: f ? share(f.pain.dist, 7) : 0, sevB: b ? share(b.pain.dist, 7) : 0,
			meanF: f?.pain.mean, meanB: b?.pain.mean,
			losLo: byLos[0], losHi: byLos[byLos.length - 1],
			admLo: byAdm[0], admHi: byAdm[byAdm.length - 1],
			// journey-stage numbers
			ambF: f ? (nz(f.transport[0]) + nz(f.transport[2])) / Math.max(1, f.n) : 0,
			ambB: b ? (nz(b.transport[0]) + nz(b.transport[2])) / Math.max(1, b.n) : 0,
			acu12F: acu12(filters.group), acu12B: acu12(NON_CARDIAC),
			sbpF: f?.vitals.sbp?.median, sbpB: b?.vitals.sbp?.median,
			hrF: f?.vitals.heartrate?.median, hrB: b?.vitals.heartrate?.median,
			admF: admit(f), admB: admit(b),
			homeF: home(f),
			dx3F: f ? share(f.dx, 3) : 0, dx3B: b ? share(b.dx, 3) : 0, // index 3 = "3 diagnoses"
			dx3HomeF: dx3(filters.group, 'Home'), dx3HomeB: dx3(NON_CARDIAC, 'Home'),
			total: cb.meta.total_encounters,
			// hero numbers are always for everyone (not affected by the gender switch)
			cardiac: storyCell(cb, CARDIAC_ALL, { gender: ALL })?.n ?? 0,
		};
	});

	// numbers for the summary that connects the three stages before Explore
	// numbers quoted in the 3D finale: female vs male per heart condition (same measures as the glyphs)
	const ROOM = $derived.by(() => {
		const cb = cube;
		if (!cb) return null;
		const one = (g: string, sex: string) => {
			const c = getCell(cb, { ...DEFAULT_FILTERS, group: g, gender: sex });
			const counts = ['1', '2', '3', '4', '5'].map((a) => getCell(cb, { ...DEFAULT_FILTERS, group: g, gender: sex, acuity: a })?.n ?? 0);
			const tot = counts.reduce((x, y) => x + y, 0);
			let cum = 0, acu: number | null = null;
			for (let i = 0; i < 5 && acu == null; i++) { if (counts[i] && cum + counts[i] >= tot / 2) acu = i + 0.5 + (tot / 2 - cum) / counts[i]; cum += counts[i]; }
			const d = c?.dispo.map((v) => v ?? 0) ?? [];
			const dt = d.reduce((x, y) => x + y, 0);
			return { hr: c?.vitals?.heartrate?.median ?? '–', pain: c?.pain.median ?? '–', acu, adm: dt ? d[0] / dt : 0, stay: c?.los.median ?? null };
		};
		const pair = (g: string) => ({ f: one(g, 'Female'), m: one(g, 'Male') });
		return { all: pair(CARDIAC_ALL), mi: pair('MI / ischemia'), arr: pair('Arrhythmia'), chest: pair('Chest pain / symptoms') };
	});
	const SUM = $derived.by(() => {
		if (!cube) return null;
		const cb = cube;
		const med = (g: string, o = {}) => storyCell(cb, g, o)?.los.median ?? null;
		let k = 0, n = 0;
		for (const g of cb.meta.dim_values.group.filter((x) => ![ALL, NON_CARDIAC, CARDIAC_ALL].includes(x)))
			for (const a of ['1', '2', '3', '4']) {
				const f = getCell(cb, { ...DEFAULT_FILTERS, group: g, acuity: a, gender: 'Female' })?.los.median;
				const m = getCell(cb, { ...DEFAULT_FILTERS, group: g, acuity: a, gender: 'Male' })?.los.median;
				if (f != null && m != null) { n++; if (f > m) k++; }
			}
		return {
			homeF: med(filters.group, { dispo: 'Home' }), homeB: med(NON_CARDIAC, { dispo: 'Home' }),
			admF: med(filters.group, { dispo: 'Admitted' }), admB: med(NON_CARDIAC, { dispo: 'Admitted' }),
			wk: k, wn: n
		};
	});

	// privacy: share of cardiac visits that fall in hidden cells at the most detailed level we show
	const hiddenShare = $derived.by(() => {
		if (!cube) return null;
		const vd = cube.meta.dim_values;
		const conds = vd.group.filter((g) => ![ALL, NON_CARDIAC, CARDIAC_ALL].includes(g));
		let total = 0, shown = 0;
		for (const g of conds) {
			total += cube.cells[`${g}|All|All|All|All`]?.n ?? 0;
			for (const a of vd.acuity.filter((x) => x !== ALL))
				for (const d of vd.dispo.filter((x) => x !== ALL))
					for (const s of vd.gender.filter((x) => x !== ALL))
						shown += cube.cells[`${g}|${a}|${d}|${s}|All`]?.n ?? 0;
		}
		return total ? Math.max(0, 1 - shown / total) : null;
	});

	const mostly = (x: { k: number; n: number }) => x.n > 0 && x.k >= Math.max(1, x.n - 1);
	const few = (x: { k: number; n: number }) => x.k <= Math.floor(x.n / 2);
	const verdict = (x: { k: number; n: number }) =>
		mostly(x) ? 'urgency alone does <b>not</b> explain the gap' : 'so urgency explains only part of the picture';

	// Scene 3 conclusion depends on where the gap actually lives.
	const admText = $derived(
		N ? `The box plots show the interquartile lengths of stay in the ED. We can look at these distributions for patients admitted to the hospital from the ED, as well as patients who were sent home.` : ''
	);
	const homeText = $derived(
		N ? `Hospital admissions are likely to be completed in 4–15 hours, while people discharged home have more variable stay time.` : ''
	);
	const painText = $derived(
		N ? `Interestingly, more urgent conditions reported less pain than less urgent conditions. See the average pain scores are lower for more severe acuities` : ''
	);
	const chestLink = $derived(
		N && N.losHi?.g === N.admLo?.g
			? ` ${N.losHi?.g} visits stay the longest yet are admitted least often — the same "long stay, then home" pattern we just saw.`
			: ''
	);
</script>

<svelte:head>
	<title>Cardiac Patients in the ED | CSCI 5609</title>
	<meta name="description" content="How do cardiac patients' emergency department experiences differ from non-cardiac patients? A scrollytelling exploration of MIMIC-IV-ED (aggregated)." />
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
</svelte:head>

{#if error}
	<p class="error">{error}</p>
{:else if !cube || !N}
	<p class="status">Loading…</p>
{:else}
		<IntroScenes />
		<Hero total={N.total} cardiac={N.cardiac} />

	<div id="story" class="story">
		<JourneyStepper stages={[
			{ id: 'stage-triage', label: 'Triage' },
			{ id: 'stage-stay', label: 'ED stay' },
			{ id: 'stage-dispo', label: 'Disposition' },
			{ id: 'explore', label: 'Explore' }
		]} />
		<StageTerms sets={[
			{ id: 'stage-triage', label: 'Triage', terms: [
				{ t: 'Triage', s: 'first check by a nurse', d: 'The first check by a nurse, who decides how quickly the patient needs care.' },
				{ t: 'Acuity (ESI 1–5)', s: '1 = most urgent, 5 = least', d: '1 = needs care immediately, 5 = least urgent. A lower number means more urgent.' },
				{ t: 'Pain score', s: 'patient-reported, 0–10', d: 'Pain reported by the patient, from 0 (none) to 10 (worst imaginable).' },
				{ t: 'Arrival method', s: 'ambulance, walk-in, …', d: 'How the patient got to the ED: ambulance, helicopter, walk-in, or other.' }
			] },
			{ id: 'stage-stay', label: 'ED stay', terms: [
				{ t: 'ED stay', s: 'arrival → leaving the ED', d: 'Total time from arriving at the ED to leaving it: waiting, tests, treatment, and waiting for a hospital bed. Not just time with a doctor.' },
				{ t: 'Median', s: 'the middle value', d: 'Half of visits are shorter and half are longer. Less affected by a few very long stays than the average.' },
				{ t: 'Acuity', s: '1 = most urgent', d: 'Triage level from 1 (needs care immediately) to 5 (least urgent).' }
			] },
			{ id: 'stage-dispo', label: 'Disposition', terms: [
				{ t: 'Disposition', s: 'where the patient goes next', d: 'Where the patient goes after the ED: admitted, sent home, or other.' },
				{ t: 'Admitted', s: 'moved into a hospital bed', d: 'Moved from the ED into a hospital bed for further care.' },
				{ t: 'Other', s: 'transfer, left early, …', d: 'Everything else, e.g. transferred to another hospital or left before treatment was finished.' },
				{ t: 'Box plot', s: 'box = middle 50%', d: 'The box holds the middle 50% of visits; the thick tick is the median; the line spans the 10th to 90th percentile.' }
			] }
		]} />

		<section class="journey-intro" aria-labelledby="journey-intro-title">
			<div class="kicker">The ED journey</div>
			<h2 id="journey-intro-title">Follow the patient through three stages</h2>
			<p>We follow one patient from triage through the ED stay to the final disposition, comparing the experience of cardiac and non-cardiac patients along the way.</p>
		</section>

		<!-- ================= Stage 1 · Triage ================= -->
		<div id="stage-triage" class="stage">
				<PatientScene stage={0} kicker="Stage 1 · Triage" title="Triage nurse determines urgency of patient condition" />
			<StoryScene num="1" kicker="Triage" title="How gender and reported pain affect triage acuity"
				steps={[
					`<span class="def"><b>Triage acuity</b> is the urgency a nurse gives a patient on arrival, from <b>1</b> (needs care immediately) to <b>5</b> (least urgent).</span>Cardiac visits are much more likely to be triaged as urgent (acuity 1–2) than non-cardiac visits: <b class="c">${pct(N.acu12F)}</b> vs <b class="n">${pct(N.acu12B)}</b>.<span class="km">Key message: cardiac patients are treated as more urgent.</span>`,
					`This holds for women and for men. <b>Click</b> a gender or a pain band in the Sankey: the dumbbell on the right shows how urgent <i>those</i> patients were — the further apart the two dots, the bigger the difference. Use <b>Pain → Gender</b> to reorder the columns.`,
					`<span class="def"><b>Pain score</b> is the patient's own rating at triage, from 0 (no pain) to 10 (worst pain).</span>Each bar starts with the most severe pain on the left, so <mark>a longer coloured bar means more pain</mark>. Bars get shorter as acuity goes from 4 to 1, and cardiac bars are shorter than non-cardiac ones.<span class="km">Key message: more urgent, but less pain.</span>`,
					`Keep scrolling: the same chart now shows <b>men</b>. At every acuity the bars get shorter and the mean (◆) moves left of the women's mean (◇).<span class="km">Key message: at the same urgency, women report more pain than men.</span>`
				]}>
				{#snippet graphic(step)}
					{#if step <= 1}<SankeyDumbbell cube={cube!} {step} />{:else}<MorphChart cube={cube!} step={step - 2} />{/if}
				{/snippet}
			</StoryScene>
		</div>

		<!-- ================= Stage 2 · ED stay ================= -->
		<div id="stage-stay" class="stage">
			<PatientScene stage={1} kicker="Stage 2 · ED stay" title="The patient waits, gets tested + monitored during their stay in the ED" />
			<StoryScene num="2" kicker="ED stay" title="Condition, acuity, and gender's effects on stay length"
				steps={[
					`<span class="def"><b>ED stay</b> is the time from arriving at the ED to leaving it. The <b>median</b> is the middle value: half of the patients stay shorter, half longer.</span>This matrix holds <b>four things at once</b>: heart condition (rows), triage acuity (columns), gender (♀ upper-left, ♂ lower-right of each cell) and median stay (darker green = longer).<span class="km">Key message: cardiac patients stay longer than non-cardiac patients.</span>`,
					`Look at the outlined column: the <mark>most urgent patients (acuity 1) do not stay the longest</mark> — they are likely moved on quickly, either into the hospital or to a procedure.`,
					`Now the colour shows the <b>gap between women and men</b>: purple = women stay longer, orange = men stay longer. The outlined cell is the biggest gap.<span class="km">Key message: in almost every cell, women stay longer.</span>`,
					`A <b>dumbbell chart</b> makes the two-group comparison direct: one row per group, a purple dot for women and an orange dot for men. Pick an acuity level to check that the gap holds.<span class="km">Key message: women with heart conditions stay longer than men.</span>`
				]}>
				{#snippet graphic(step)}{#if step <= 2}<StayMatrix cube={cube!} {step} />{:else}<GenderDumbbell cube={cube!} />{/if}{/snippet}
			</StoryScene>
		</div>

		<!-- ================= Stage 3 · Disposition ================= -->
		<div id="stage-dispo" class="stage">
			<PatientScene stage={2} kicker="Stage 3 · Disposition" title="Admitted upstairs, or sent home?"
				admitted={pct(N.admF)} home={pct(N.homeF)} />
			<StoryScene num="3" kicker="Disposition" title="Who spends the extra time?"
				steps={[
					`<span class="def"><b>Disposition</b> is where the patient goes next: <b>admitted</b> to a hospital bed, or <b>sent home</b>. A <b>box</b> holds the middle 50% of stays; the tick is the median.</span>${admText}`,
					`${homeText}<span class="km">Key message: the extra time for cardiac patients comes from those who are sent home.</span>`,
					`The bottom plot summarizes the data in a different way. Here every heart condition is one bubble: <b>further right</b> = longer ED stay, <b>higher</b> = more often admitted, <b>bigger</b> = more visits. Select a ED stay window to explore a subsection of the data.`,
					`Each bubble now splits into <b>women (circle)</b> and <b>men (diamond)</b>, joined by a line. A long line means a big gender gap; hover for both values.`,
					`Against the non-cardiac baseline, chest pain sits alone in the <b>longer stay, fewer admitted</b> corner, while MI and heart failure are admitted quickly. Click a bubble to follow that condition.`,
					`Men were more likely than women to be admitted to the hospital when presenting with an MI (87% vs 72%). Chest pain stays the longest in the ED, but only 26% are admitted to the hospital.<span class="km">Key message: chest pain means a long work-up, then usually home.</span>`
				]}>
				{#snippet graphic(step)}
					<div class="coordinated-views">
						<div class="coordinated-panel">
							<SplitChart cube={cube!} step={step < 2 ? step + 2 : 3} bind:selectedWindow={dispositionStayWindow} />
						</div>
						<div class="coordinated-panel">
							<ConditionMap cube={cube!} step={Math.max(0, step - 2)} stayWindow={dispositionStayWindow} />
						</div>
					</div>
				{/snippet}
			</StoryScene>
		</div>

	</div>

	<!-- short summary that ties the three stages together before the reader explores -->
	{#if SUM}
	<section class="summary" aria-labelledby="summary-title">
		<div class="kicker">Summary</div>
		<h2 id="summary-title">What the patient's journey showed</h2>
		<div class="sum-grid">
			<div class="sum-card"><span class="sn">1</span><div class="st">Triage</div><div class="sh">More urgent, but less pain</div>
				<p><b class="c">{pct(N.acu12F)}</b> of {G} visits are triaged acuity 1–2 vs <b class="n">{pct(N.acu12B)}</b> of non-cardiac visits, yet their mean pain is lower (<b class="c">{fmt1(N.meanF)}</b> vs <b class="n">{fmt1(N.meanB)}</b>). At the same acuity, women report more pain than men.</p></div>
			<div class="sum-card"><span class="sn">2</span><div class="st">ED stay</div><div class="sh">Longer stays, especially for women</div>
				<p>Median stay <b class="c">{fmt1(N.losF)} h</b> vs <b class="n">{fmt1(N.losB)} h</b>. Women stay longer than men in <b>{SUM.wk} of {SUM.wn}</b> heart-condition × acuity groups.</p></div>
			<div class="sum-card"><span class="sn">3</span><div class="st">Disposition</div><div class="sh">The extra time comes from going home</div>
				<p>Sent home: <b class="c">{fmt1(SUM.homeF)} h</b> vs <b class="n">{fmt1(SUM.homeB)} h</b>. Admitted: <b class="c">{fmt1(SUM.admF)} h</b> vs <b class="n">{fmt1(SUM.admB)} h</b>. Chest pain stays longest but is rarely admitted.</p></div>
		</div>
		<p class="sum-next">Now step into the ER yourself ↓</p>
	</section>
	{/if}

	<!-- finale: the two patients from the intro, now as every group in the ER (3D glyphs, guided tour, then free walk-through) -->
	{#if ROOM}
	<div class="room3d">
		<StoryScene num="★" mobileInline={false} kicker="Finale · 3D + your camera" title="Walk the ER: how do women's and men's visits differ?"
			steps={[
				`Remember the two patients from the start? Now <b>walk through an ED</b> where every bay holds one heart condition, with a <b>female</b> and a <b>male</b> patient side by side (non-cardiac on the far left as a reference). Each figure is not one person but a <b>group of real visits</b>.<span class="km">Purpose: compare women and men with the same heart condition in five ways at once.</span>`,
				`<span class="def"><b>♥ Heart beat</b> = median heart rate at triage. A faster beat means a faster pulse.</span>Look at arrhythmia: the woman's heart beats faster, <b>${ROOM.arr.f.hr} bpm</b> vs <b>${ROOM.arr.m.hr} bpm</b> for the man.`,
				`<span class="def"><b>♥ Heart colour</b> = median triage acuity, from 1 (most urgent) to 5. Darker red = triaged more urgently.</span>For MI, the man's heart is a little darker: median acuity <b>${fmt1(ROOM.mi.m.acu)}</b> vs <b>${fmt1(ROOM.mi.f.acu)}</b> for the woman.`,
				`<span class="def"><b>Face</b> = median reported pain (0–10). Little pain: a smile and round eyes. More pain: a frown, squinted eyes and lowered brows.</span>Women report more pain than men with the same condition: all cardiac <b>${ROOM.all.f.pain}</b> vs <b>${ROOM.all.m.pain}</b>, MI <b>${ROOM.mi.f.pain}</b> vs <b>${ROOM.mi.m.pain}</b>.<span class="km">Key message: women report more pain, yet are not triaged as more urgent.</span>`,
				`<span class="def"><b>IV bag</b> = % admitted to the hospital. It fills like a phone battery, with the percentage written inside.</span>In most bays the men's bags are fuller: all cardiac <b>${pct(ROOM.all.m.adm)}</b> of men vs <b>${pct(ROOM.all.f.adm)}</b> of women were admitted; MI <b>${pct(ROOM.mi.m.adm)}</b> vs <b>${pct(ROOM.mi.f.adm)}</b>.`,
				`<span class="def"><b>Pants colour</b> = median ED stay. Light green = short, dark green = long (the same greens as the stay matrix).</span>The women's pants are darker in most bays: chest pain <b>${fmt1(ROOM.chest.f.stay)} h</b> vs <b>${fmt1(ROOM.chest.m.stay)} h</b>, all cardiac <b>${fmt1(ROOM.all.f.stay)} h</b> vs <b>${fmt1(ROOM.all.m.stay)} h</b>.<span class="km">Key message: women with heart conditions stay longer but are admitted less often.</span>`,
				`<b>Now walk the ER yourself.</b> Turn on your camera and use hand gestures (✋ talk, 👈 👉 move to the next bay, ✌️ / 👍 turn, ✊ step back), or the arrow keys. Compare each pair side by side and talk to them to hear how their visits differ. Use <b>Top: stay</b> to see the trails behind them as a bar chart of stay. <b>Mission:</b> find the condition where women and men differ the most.`
			]}>
			{#snippet graphic(step)}<PatientRoom3D cube={cube!} tour={step} />{/snippet}
		</StoryScene>
	</div>
	{/if}

	<main id="explore" class="explore">
		<header class="explore-head">
			<span class="num">4</span>
			<div>
				<div class="kicker">Explore</div>
				<h2>Explore: test the pattern</h2>
			<p>Every chart below is linked. Change a filter, click an acuity label or a condition row, and all views update together. Hover any mark for exact numbers. Use the <b>Gender</b> switch to re-run every chart for women or men only and check whether each pattern still holds.</p>
			</div>
		</header>

		<FilterBar cube={cube!} />

		<div class="grid">
			<section class="card wide">
				<h3>Length of stay by triage acuity</h3>
				<p class="howto"><b>Read:</b> box = middle 50% of stays, thick tick = median, line = 10th–90th percentile. <b>Try:</b> click an acuity label · switch admitted / home.</p>
				<LosByAcuity cube={cube!} />
			</section>
			<section class="card wide">
				<h3>Reported pain (0–10) by triage acuity</h3>
				<p class="howto"><b>Read:</b> each bar = 100% of visits; darker = more pain. Top bar = focus group, bottom = non-cardiac.</p>
				<PainDistribution cube={cube!} />
			</section>
			<section class="card wide">
				<h3>Patient groups side by side</h3>
				<p class="howto"><b>Try:</b> click a row to make it the focus group for every chart.</p>
				<GroupOverview cube={cube!} />
			</section>
			<section class="card wide">
				<h3>Vital signs at triage</h3>
				<p class="howto">Median (dot) and middle 50% (bar). Green band = typical adult range.</p>
				<VitalsPanel cube={cube!} />
			</section>
		</div>

		<h3 class="sum-end">In short</h3>
		<section class="takeaways">
			<div><b>1</b><p>{Gc} visits last about {fmt1(N.gap)} h longer overall{few(N.kAdm) && mostly(N.kHome) ? ' — mostly among patients who are later discharged home' : mostly(N.kAll) ? ', even at the same triage acuity' : ''}.</p></div>
			<div><b>2</b><p>Severe pain (7–10) is reported in {pct(N.sevF)} of {G} vs {pct(N.sevB)} of non-cardiac visits — averages hide this.</p></div>
			<div><b>3</b><p>"Cardiac" is not one group: median stay ranges {fmt1(N.losLo?.c?.los.median)}–{fmt1(N.losHi?.c?.los.median)} h and admission {pct(admit(N.admLo?.c ?? null))}–{pct(admit(N.admHi?.c ?? null))} across conditions.</p></div>
		</section>

		<section class="notes">
			<h3>How to interpret these findings</h3>
			<ul>
				<li>Cardiac groups are defined by keywords in ED diagnosis titles — an exploratory definition, not a clinical one.</li>
				<li>All numbers are aggregated; groups with fewer than {cube.meta.min_cell_size} visits are hidden to protect privacy.{#if hiddenShare != null}{' '}At the most detailed level we show (condition × acuity × disposition × gender), hidden groups hold only about <b>{hiddenShare < 0.01 ? '<1%' : pct(hiddenShare)}</b> of cardiac visits, so they barely change the patterns above.{/if}</li>
				<li>These are associations, not causes.</li>
				{#if !cube.meta.age_available}<li>Age is not available in MIMIC-IV-ED alone, so it is not yet included.</li>{/if}
			</ul>
			<button class="reset" onclick={resetFilters}>Reset all filters</button>
		</section>
	</main>
{/if}

{#if tip.show}
	<div class="tooltip" style:left="{tip.x + 14}px" style:top="{tip.y + 14}px">
		{#each tip.lines as line, i}
			<div class:first={i === 0}>{line}</div>
		{/each}
	</div>
{/if}

<style>
	.story { --terms-h: 46px; --stepper-h: 37px; }
	.room3d { padding-bottom: 6vh; }
	.summary { max-width: 1240px; margin: 0 auto; padding: 10vh 28px 2vh; }
	.summary .kicker { font-size: 0.78rem; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: #2563eb; }
	.summary h2 { margin: 4px 0 0; font-size: clamp(1.6rem, 3vw, 2.3rem); letter-spacing: -0.025em; }
	.sum-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; margin-top: 18px; }
	.sum-card { position: relative; background: #fff; border: 1px solid #e6ebf3; border-radius: 16px; padding: 18px 20px; box-shadow: 0 10px 30px rgba(23, 43, 77, 0.06); }
	.sum-card .sn { position: absolute; top: 14px; right: 16px; font-size: 2.2rem; font-weight: 800; color: #dbe4f3; line-height: 1; }
	.sum-card .st { font-size: 0.74rem; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; color: #64748b; }
	.sum-card .sh { font-size: 1.08rem; font-weight: 800; color: #172b4d; margin-top: 4px; background: #fff7d6; display: inline-block; padding: 1px 6px; border-radius: 6px; }
	.sum-card p { margin: 10px 0 0; font-size: 0.92rem; line-height: 1.55; color: #334155; }
	.sum-card :global(b.c) { color: #2563eb; } .sum-card :global(b.n) { color: #d9622b; }
	.sum-next { margin: 16px 0 0; font-weight: 700; color: #2563eb; }
	.sum-end { margin: 28px 0 8px; font-size: 1.2rem; }
	@media (max-width: 860px) { .sum-grid { grid-template-columns: 1fr; } }
	:global(*) { box-sizing: border-box; }
	:global(html) { scroll-behavior: smooth; }
	:global(body) {
		margin: 0; background: #f4f6fa; color: #172033;
		font-family: Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif;
		-webkit-font-smoothing: antialiased;
		overflow-x: clip; /* nothing may widen the page on a phone */
	}
	:global(html) { overflow-x: clip; }
	@media (prefers-reduced-motion: reduce) { :global(html) { scroll-behavior: auto; } }

	.story { position: relative; padding-bottom: 8vh; }
	.coordinated-views { display: grid; grid-template-rows: repeat(2, minmax(0, 1fr)); gap: 16px; height: 100%; min-height: 0; }
	.coordinated-panel { min-height: 0; overflow: hidden; padding: 2px 0; display: flex; flex-direction: column; }
	.journey-intro { max-width: 900px; margin: 0 auto; padding: 9vh 28px 3vh; }
	.journey-intro .kicker { font-size: 0.78rem; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: #2563eb; }
	.journey-intro h2 { margin: 4px 0 0; font-size: clamp(1.7rem, 3vw, 2.5rem); letter-spacing: -0.025em; line-height: 1.15; }
	.journey-intro p { margin: 10px 0 0; max-width: 760px; color: #475569; line-height: 1.65; }

	.explore { max-width: 1240px; margin: 0 auto; padding: 10vh 28px 60px; }
	.explore-head { display: flex; gap: 18px; align-items: baseline; margin-bottom: 18px; }
	.explore-head .num { font-size: 3.4rem; font-weight: 800; color: #dbe4f3; line-height: 1; }
	.explore-head .kicker { font-size: 0.78rem; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: #2563eb; }
	.explore-head h2 { margin: 4px 0 0; font-size: clamp(1.6rem, 3vw, 2.3rem); letter-spacing: -0.025em; }
	.explore-head p { margin: 8px 0 0; color: #475569; max-width: 760px; line-height: 1.6; }

	.grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; }
	.card { background: #fff; border-radius: 18px; padding: 24px 26px; border: 1px solid #e6ebf3; box-shadow: 0 6px 20px rgba(23, 43, 77, 0.05); }
	.card h3 { margin: 0; font-size: 1.15rem; }
	.howto { margin: 6px 0 14px; font-size: 0.85rem; color: #475569; line-height: 1.55; }

	.takeaways { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; margin-top: 28px; }
	.takeaways div { background: #172b4d; color: #fff; border-radius: 16px; padding: 20px 22px; }
	.takeaways b { font-size: 1.6rem; color: #9cc0ff; }
	.takeaways p { margin: 6px 0 0; line-height: 1.55; color: #dbe5f5; }

	.notes { margin-top: 24px; background: #fff; border-radius: 16px; padding: 20px 24px; border: 1px solid #e6ebf3; }
	.notes h3 { margin: 0; font-size: 1.05rem; }
	.notes ul { margin: 10px 0 0; padding-left: 20px; line-height: 1.8; color: #475569; }
	.reset { margin-top: 10px; font: inherit; font-size: 0.85rem; padding: 8px 14px; border-radius: 10px; border: 1px solid #cbd5e1; background: #fff; cursor: pointer; }

	:global(.takeaway) { margin: 12px 0 0; padding: 12px 14px; background: #fffbea; border-radius: 10px; font-size: 0.92rem; line-height: 1.6; }
	:global(.controls) { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 8px; }
	:global(.ctl-label) { font-size: 12px; font-weight: 700; color: #64748b; margin-right: 4px; }
	:global(.seg) { font: inherit; font-size: 12px; padding: 5px 11px; border: 1px solid #cbd5e1; border-radius: 999px; background: #fff; cursor: pointer; }
	:global(.seg.active) { background: #2563eb; color: #fff; border-color: #2563eb; }

	.status, .error { padding: 40px; }
	.error { color: #b91c1c; }

	.tooltip { position: fixed; z-index: 50; pointer-events: none; background: #172033; color: #fff; font-size: 12px; line-height: 1.5; padding: 8px 10px; border-radius: 8px; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.2); max-width: 280px; }
	.tooltip .first { font-weight: 700; margin-bottom: 2px; }

	@media (max-width: 760px) {
		.coordinated-views { grid-template-rows: auto auto; height: auto; gap: 22px; }
		.coordinated-panel { height: 380px; }
		.takeaways { grid-template-columns: 1fr; }
		.explore { padding: 8vh 12px 40px; }
		.card { padding: 16px 14px; overflow-x: auto; }
		.summary, .room3d { padding-left: 0; padding-right: 0; }
	}
</style>
