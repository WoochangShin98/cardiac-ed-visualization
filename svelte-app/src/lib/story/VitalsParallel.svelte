<script lang="ts">
	import { getCell, COLORS, NON_CARDIAC, fmt1, type Cube } from '#lib/cube.ts';
	import { filters } from '#lib/state.svelte.ts';
	import { showTip, hideTip } from '#lib/tooltip.svelte.ts';

	let { cube }: { cube: Cube } = $props();

	const META: Record<string, { label: string; unit: string; normal: [number, number]; domain: [number, number] }> = {
		heartrate: { label: 'Heart rate', unit: 'bpm', normal: [60, 100], domain: [40, 140] },
		sbp: { label: 'Systolic BP', unit: 'mmHg', normal: [90, 120], domain: [80, 200] },
		dbp: { label: 'Diastolic BP', unit: 'mmHg', normal: [60, 80], domain: [40, 120] },
		o2sat: { label: 'O₂ saturation', unit: '%', normal: [95, 100], domain: [85, 100] },
		resprate: { label: 'Respiratory rate', unit: '/min', normal: [12, 20], domain: [8, 30] },
		temperature: { label: 'Temperature', unit: '°F', normal: [97, 99], domain: [95, 102] }
	};

	const W = 700;
	const H = 270;
	const left = 58;
	const right = 18;
	const top = 38;
	const bottom = 56;
	const groups = $derived([
		{ cell: getCell(cube, filters), name: filters.group, color: COLORS.focus },
		{ cell: getCell(cube, filters, { group: NON_CARDIAC }), name: NON_CARDIAC, color: COLORS.baseline }
	]);
	const axes = $derived(cube.meta.vitals.map((key) => {
		const meta = META[key];
		const ranges = groups
			.map((group) => group.cell?.vitals[key])
			.filter((stats): stats is NonNullable<typeof stats> => stats?.q1 != null && stats.q3 != null);
		const low = ranges.length ? Math.min(...ranges.map((stats) => stats.q1!)) : meta.domain[0];
		const high = ranges.length ? Math.max(...ranges.map((stats) => stats.q3!)) : meta.domain[1];
		return { key, ...meta, domain: low < high ? [low, high] as [number, number] : meta.domain };
	}));
	const axisX = (index: number) => left + index * ((W - left - right) / Math.max(axes.length - 1, 1));
	const axisY = (value: number, domain: [number, number]) => top + (1 - (Math.max(domain[0], Math.min(domain[1], value)) - domain[0]) / (domain[1] - domain[0])) * (H - top - bottom);
	const quantilePoints = (groupIndex: number, quantile: 'q1' | 'q3') => axes.map((axis, index) => {
		const value = groups[groupIndex].cell?.vitals[axis.key]?.[quantile];
		return value == null ? null : { x: axisX(index), y: axisY(value, axis.domain), value };
	});
	const bandPolygon = (groupIndex: number) => {
		const upper = quantilePoints(groupIndex, 'q3').filter((point): point is { x: number; y: number; value: number } => point != null);
		const lower = quantilePoints(groupIndex, 'q1').filter((point): point is { x: number; y: number; value: number } => point != null).reverse();
		return [...upper, ...lower].map((point) => `${point.x},${point.y}`).join(' ');
	};
	const points = (groupIndex: number) => axes.map((axis, index) => {
		const median = groups[groupIndex].cell?.vitals[axis.key]?.median;
		return median == null ? null : { x: axisX(index), y: axisY(median, axis.domain), value: median };
	});
	const path = (groupIndex: number) => points(groupIndex).filter((point): point is { x: number; y: number; value: number } => point != null).map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ');
</script>

<div class="parallel-title">Vital signs across groups</div>
<div class="parallel-sub">Bands show the middle 50% of each group’s values (Q1–Q3); thick lines mark medians. Green bands mark typical adult ranges.</div>

<svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Parallel coordinates plot of median triage vital signs">
	{#each axes as axis, index}
		{@const x = axisX(index)}
		<rect x={x - 10} y={axisY(axis.normal[1], axis.domain)} width="20" height={axisY(axis.normal[0], axis.domain) - axisY(axis.normal[1], axis.domain)} fill="#ecfdf5" />
		<line x1={x} x2={x} y1={top} y2={H - bottom} stroke="#94a3b8" stroke-width="1.5" />
		<text x={x} y="18" class="axis-label" text-anchor="middle">{axis.label}</text>
		<text x={x} y="30" class="unit" text-anchor="middle">{axis.unit}</text>
		<text x={x - 5} y={top + 4} class="tick" text-anchor="end">{axis.domain[1]}</text>
		<text x={x - 5} y={H - bottom + 4} class="tick" text-anchor="end">{axis.domain[0]}</text>
	{/each}
	{#each groups as group, groupIndex}
		<polygon points={bandPolygon(groupIndex)} fill={group.color} opacity="0.14" stroke="none" role="presentation"
			onmousemove={(event) => showTip(event, [`${group.name} middle 50%`, 'Range between the first and third quartiles'])} onmouseleave={hideTip} />
	{/each}
	{#each groups as group, groupIndex}
		{@const groupPoints = points(groupIndex)}
		<path d={path(groupIndex)} fill="none" stroke={group.color} stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.85" role="presentation"
			onmousemove={(event) => showTip(event, [`${group.name} median vital signs`, ...axes.map((axis, index) => `${axis.label}: ${groupPoints[index]?.value == null ? 'not available' : `${fmt1(groupPoints[index]!.value)} ${axis.unit}`}`)])} onmouseleave={hideTip} />
		{#each groupPoints as point, index}
			{#if point}
				<circle cx={point.x} cy={point.y} r="5" fill={group.color} role="presentation"
					onmousemove={(event) => showTip(event, [`${group.name} · ${axes[index].label}`, `Median ${fmt1(point.value)} ${axes[index].unit}`])} onmouseleave={hideTip} />
			{/if}
			{/each}
	{/each}
</svg>

<div class="legend"><span><i style:background={COLORS.focus}></i>{groups[0].name}</span><span><i style:background={COLORS.baseline}></i>Non-cardiac</span><span><i class="band-swatch"></i>Q1–Q3 band</span><span><i class="median-swatch"></i>Median</span></div>

<style>
	.parallel-title { margin-top: 10px; font-size: 0.95rem; font-weight: 700; }
	.parallel-sub { margin-top: 2px; font-size: 0.74rem; line-height: 1.4; color: #64748b; }
	svg { display: block; width: 100%; height: auto; margin-top: 4px; }
	.axis-label { font-size: 10px; font-weight: 800; fill: #172033; }
	.unit, .tick { font-size: 9px; fill: #64748b; }
	.legend { display: flex; gap: 12px; font-size: 0.72rem; color: #475569; }
	.legend span { display: inline-flex; align-items: center; gap: 5px; }
	.legend i { width: 9px; height: 9px; border-radius: 2px; display: inline-block; }
	.legend .band-swatch { background: #94a3b8; opacity: 0.35; }
	.legend .median-swatch { width: 14px; height: 0; border-top: 3px solid #64748b; border-radius: 0; }
</style>
