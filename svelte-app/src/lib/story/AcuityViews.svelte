<script lang="ts">
	import { COLORS, NON_CARDIAC, fmtInt, type Cube } from '#lib/cube.ts';
	import { filters } from '#lib/state.svelte.ts';
	import { storyCell } from './story.ts';
	import { showTip, hideTip } from '#lib/tooltip.svelte.ts';

	let { cube, step }: { cube: Cube; step: number } = $props();
	let selectedPieGroup = $state(0);

	const levels = ['1', '2', '3', '4'];
	const arrivalOptions = [
		{ key: 'AMBULANCE', label: 'Ambulance', index: 0, color: '#0f766e' },
		{ key: 'WALK IN', label: 'Walk-in', index: 1, color: '#2563eb' },
		{ key: 'HELICOPTER', label: 'Helicopter', index: 2, color: '#7c3aed' },
		{ key: 'OTHER', label: 'Other', index: 3, color: '#d97706' },
		{ key: 'UNKNOWN', label: 'Unknown', index: 4, color: '#94a3b8' }
	];
	const cardiacAcuityColors = ['#071a52', '#123b9e', '#8bb8ff', '#eef7ff', '#dbeeff'];
	const nonCardiacAcuityColors = ['#511504', '#8f2907', '#ffbf88', '#fff1df', '#ffe0b2'];
	const cardiacArrivalColors = ['#0b3d91', '#2563eb', '#4f8df7', '#8bb8ff', '#dbeeff'];
	const nonCardiacArrivalColors = ['#7c2d12', '#c2410c', '#ea580c', '#fb923c', '#fed7aa'];
	const groupData = $derived([
		{ key: filters.group, color: COLORS.focus },
		{ key: NON_CARDIAC, color: COLORS.baseline }
	]);
	const rows = $derived(
		levels.map((acuity) =>
			groupData.map((group) => {
				const cell = storyCell(cube, group.key, { acuity });
				const parts = arrivalOptions.map((option) => cell?.transport[option.index] ?? 0);
				return { ...group, acuity, parts, n: parts.reduce((sum, value) => sum + value, 0) };
			})
		)
	);
	const maxCount = $derived(Math.max(...rows.flatMap((row) => row.map((value) => value.n)), 1));
	const selectedPie = $derived(groupData[selectedPieGroup]);
	const rowY = (index: number) => levels.length === 1 ? 165 : 60 + index * (200 / (levels.length - 1));
	const pieColors = $derived(selectedPieGroup === 0 ? cardiacAcuityColors : nonCardiacAcuityColors);
	const pieCounts = $derived(rows.map((row, index) => ({ acuity: levels[index], n: row[selectedPieGroup].n })));
	const pieTotal = $derived(pieCounts.reduce((sum, value) => sum + value.n, 0) || 1);
	const pieSegments = $derived.by(() => {
		let start = -Math.PI / 2;
		return pieCounts.map((item, index) => {
			const end = start + (item.n / pieTotal) * Math.PI * 2;
			const largeArc = end - start > Math.PI ? 1 : 0;
			const x1 = 140 + 100 * Math.cos(start);
			const y1 = 130 + 100 * Math.sin(start);
			const x2 = 140 + 100 * Math.cos(end);
			const y2 = 130 + 100 * Math.sin(end);
			const path = item.n === 0 ? '' : item.n === pieTotal
				? 'M 140 30 A 100 100 0 1 1 139.99 30 Z'
				: `M 140 130 L ${x1} ${y1} A 100 100 0 ${largeArc} 1 ${x2} ${y2} Z`;
			start = end;
			return { ...item, index, path };
		});
	});
	const label = (group: string) => (group === NON_CARDIAC ? 'Non-cardiac' : group);
	const activeAcuity = (acuity: string) => step >= 1 && (acuity === '1' || acuity === '2');
	const formatCount = (value: number) => fmtInt(Math.round(value));
	const choosePieGroup = (index: number) => (selectedPieGroup = index);
	const acuityColor = (groupIndex: number, acuityIndex: number) =>
		(groupIndex === 0 ? cardiacAcuityColors : nonCardiacAcuityColors)[acuityIndex];
</script>

<div class="title">How urgent is each visit at triage?</div>
<div class="sub">Population pyramid · acuity by patient group, with each bar segmented by arrival method · 1 = most urgent · acuity 5 omitted because there are too few cases</div>

<div class="group-tabs" role="tablist" aria-label="Select a patient group for the acuity breakdown">
	{#each groupData as group, index}
		<button class:active={selectedPieGroup === index} role="tab" aria-selected={selectedPieGroup === index} onclick={() => choosePieGroup(index)}>
			<span class="swatch" style:background={group.color}></span>{label(group.key)}
		</button>
	{/each}
</div>

<div class="charts">
	<div>
		<svg viewBox="0 0 700 330" role="img" aria-label="Population pyramid of triage acuity visit counts segmented by arrival method">
			{#each [0, 0.25, 0.5, 0.75, 1] as tick}
				{@const count = tick * maxCount}
				<line x1={350 - tick * 220} x2={350 - tick * 220} y1="48" y2="282" stroke={COLORS.grid} />
				<line x1={350 + tick * 220} x2={350 + tick * 220} y1="48" y2="282" stroke={COLORS.grid} />
				{#if tick > 0}
					<text x={350 - tick * 220} y="305" class="tick" text-anchor="middle">{formatCount(count)}</text>
					<text x={350 + tick * 220} y="305" class="tick" text-anchor="middle">{formatCount(count)}</text>
				{/if}
			{/each}
			<line x1="350" x2="350" y1="42" y2="282" stroke="#94a3b8" stroke-width="2" />
			<text x="225" y="28" class="group-label" text-anchor="middle">{label(groupData[0].key)}</text>
			<text x="475" y="28" class="group-label" text-anchor="middle">Non-cardiac</text>
			{#each levels as acuity, ai}
				{@const y = rowY(ai)}
				{#each [0, 1] as gi}
					{@const row = rows[ai][gi]}
					{#each row.parts as count, arrivalIndex}
						{@const previous = row.parts.slice(0, arrivalIndex).reduce((sum, value) => sum + value, 0)}
						<rect x={gi === 0 ? 350 - ((previous + count) / maxCount) * 220 : 350 + (previous / maxCount) * 220} y={y - 12} width={(count / maxCount) * 220} height="24" fill={(gi === 0 ? cardiacArrivalColors : nonCardiacArrivalColors)[arrivalIndex]} opacity={selectedPieGroup === gi ? 1 : 0.72} stroke="#fff" stroke-width="0.75" role="button" tabindex="0" aria-label={`Select ${label(groupData[gi].key)} for acuity breakdown`}
							onclick={() => choosePieGroup(gi)} onkeydown={(event) => (event.key === 'Enter' || event.key === ' ') && choosePieGroup(gi)}
							onmousemove={(event) => showTip(event, [`${label(groupData[gi].key)} · acuity ${acuity}`, `${arrivalOptions[arrivalIndex].label}: ${formatCount(count)} visits`])} onmouseleave={hideTip} />
					{/each}
				{/each}
				<text x="350" y={y + 5} class="axis-label" text-anchor="middle">Acuity {acuity}</text>
			{/each}
		</svg>
	</div>

	<section class="pie-panel" aria-label={`Acuity breakdown for ${label(selectedPie.key)}`}>
		<h3>Acuity breakdown</h3>
		<p>{label(selectedPie.key)} · {formatCount(pieTotal)} visits</p>
		<svg viewBox="0 0 280 280" role="img" aria-label={`Pie chart of acuity breakdown for ${label(selectedPie.key)}`}>
			{#each pieSegments as segment}
				{#if segment.path}
					<path d={segment.path} fill={pieColors[segment.index]} stroke="#fff" stroke-width="2" role="presentation"
						onmousemove={(event) => showTip(event, [`${label(selectedPie.key)} · acuity ${segment.acuity}`, `${formatCount(segment.n)} visits`, `${Math.round((segment.n / pieTotal) * 100)}% of group`])} onmouseleave={hideTip} />
				{/if}
			{/each}
			<circle cx="140" cy="130" r="48" fill="#fff" />
			<text x="140" y="126" class="donut-total" text-anchor="middle">{formatCount(pieTotal)}</text>
			<text x="140" y="143" class="donut-label" text-anchor="middle">visits</text>
		</svg>
		<div class="pie-legend">
			{#each pieSegments as segment}
				<span><i style:background={pieColors[segment.index]}></i>Acuity {segment.acuity}: {formatCount(segment.n)}</span>
			{/each}
		</div>
	</section>
</div>

<div class="legend"><span><i style:background={COLORS.focus}></i>{label(groupData[0].key)}</span><span><i style:background={COLORS.baseline}></i>Non-cardiac</span></div>
<div class="arrival-legend"><b>Arrival method:</b>{#each arrivalOptions as option}<span><i style:background={cardiacArrivalColors[option.index]}></i><i style:background={nonCardiacArrivalColors[option.index]}></i>{option.label}</span>{/each}<span class="color-note">blue shades = cardiac · orange shades = non-cardiac</span></div>

<style>
	.title { font-size: 1.1rem; font-weight: 700; }
	.sub { font-size: 0.8rem; color: #64748b; margin-top: 4px; line-height: 1.45; }
	.group-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0 4px; }
	.group-tabs button { display: inline-flex; align-items: center; gap: 5px; font: inherit; font-size: 0.72rem; padding: 5px 9px; border: 1px solid #cbd5e1; border-radius: 999px; background: #fff; color: #475569; cursor: pointer; }
	.group-tabs button.active { border-color: #2563eb; background: #eef4ff; color: #172033; font-weight: 700; }
	.swatch { width: 9px; height: 9px; border-radius: 2px; }
	.charts { display: grid; grid-template-columns: minmax(0, 1.65fr) minmax(190px, 0.75fr); gap: 12px; align-items: start; }
	svg { display: block; width: 100%; height: auto; margin-top: 8px; }
	.pie-panel { padding: 10px 10px 8px; border: 1px solid #e6ebf3; border-radius: 12px; background: #fbfcfe; }
	.pie-panel h3 { margin: 0; font-size: 0.9rem; }
	.pie-panel p { margin: 3px 0 0; color: #64748b; font-size: 0.72rem; }
	.pie-panel svg { max-width: 230px; margin: 4px auto 0; }
	.donut-total { font-size: 18px; font-weight: 800; fill: #172033; }
	.donut-label { font-size: 10px; fill: #64748b; }
	.pie-legend { display: grid; gap: 4px; font-size: 0.68rem; color: #475569; }
	.pie-legend span, .legend span { display: inline-flex; align-items: center; gap: 5px; }
	.pie-legend i, .legend i { width: 9px; height: 9px; border-radius: 2px; display: inline-block; }
	.legend { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 2px; font-size: 0.72rem; color: #475569; }
	.arrival-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-top: 6px; font-size: 0.7rem; color: #475569; }
	.arrival-legend span { display: inline-flex; align-items: center; gap: 4px; }
	.arrival-legend i { width: 9px; height: 9px; border-radius: 2px; display: inline-block; }
	.tick { font-size: 10px; fill: #64748b; }
	.axis-label { font-size: 11px; font-weight: 700; fill: #172033; }
	.group-label { font-size: 12px; font-weight: 800; fill: #172033; }
	@media (max-width: 760px) { .charts { grid-template-columns: 1fr; } }
</style>
