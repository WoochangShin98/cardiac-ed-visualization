<!--
  Sticky "where is our patient?" progress bar.
  Highlights the stage whose section is in the middle of the screen; click a stage to jump to it.
-->
<script lang="ts">
	import { filters } from '#lib/state.svelte.ts';
	import { ALL, CARDIAC_ALL } from '#lib/cube.ts';

	const SEXES = [
		{ v: ALL, label: 'All' },
		{ v: 'Female', label: 'Women' },
		{ v: 'Male', label: 'Men' }
	];

	let { stages }: { stages: { id: string; label: string }[] } = $props();

	let active = $state(0);

	// a tiny patient walks along the bar to the current stage (same idea as the big scene, but no extra height)
	let ol: HTMLOListElement;
	let dots: HTMLSpanElement[] = $state([]);
	let px = $state(0);
	let walking = $state(false);
	let wt: ReturnType<typeof setTimeout>;
	function place() {
		const d = dots[active];
		if (!d || !ol) return;
		const next = d.getBoundingClientRect().left - ol.getBoundingClientRect().left - 17;
		if (Math.abs(next - px) > 2 && px !== 0) {
			walking = true;
			clearTimeout(wt);
			wt = setTimeout(() => (walking = false), 950);
		}
		px = next;
	}
	$effect(() => {
		active; dots.length;
		place();
		const ro = new ResizeObserver(place);
		ro.observe(ol);
		return () => ro.disconnect();
	});
	const STATION = ['at triage', 'waiting in the ED', 'admitted or sent home', 'exploring the data'];

	$effect(() => {
		const els = stages.map((s) => document.getElementById(s.id));
		const observer = new IntersectionObserver(
			(entries) => {
				for (const e of entries) {
					if (e.isIntersecting) active = els.indexOf(e.target as HTMLElement);
				}
			},
			{ rootMargin: '-45% 0px -50% 0px' }
		);
		els.forEach((el) => el && observer.observe(el));
		return () => observer.disconnect();
	});
</script>

<nav class="stepper" aria-label="Patient journey progress">
	<ol bind:this={ol}>
		<li class="walker" class:walking aria-hidden="true" style:transform={`translateX(${px}px)`}
			title={`Our patient is ${STATION[active] ?? ''}`}>
			<svg width="14" height="28" viewBox="-9 -1 18 37">
				{#if filters.gender === 'Female'}<path d="M-7 4 Q-7 -1 0 -1 Q7 -1 7 4 L7 11 L-7 11 Z" fill="#4b3621" />{/if}
				<circle cx="0" cy="5" r="5" fill="#f1c7a3" />
				{#if filters.gender === 'Female'}
					<path d="M-4 11 L4 11 L8 26 L-8 26 Z" fill="#2563eb" />
				{:else}
					<rect x="-6" y="11" width="12" height="15" rx="4" fill="#2563eb" />
				{/if}
				<line class="leg l" x1="-2.5" y1="25" x2="-2.5" y2="34" stroke="#1e3a8a" stroke-width="3" stroke-linecap="round" />
				<line class="leg r" x1="2.5" y1="25" x2="2.5" y2="34" stroke="#1e3a8a" stroke-width="3" stroke-linecap="round" />
			</svg>
		</li>
		{#each stages as s, i}
			<li class:done={i < active} class:now={i === active}>
				<a href={`#${s.id}`} aria-current={i === active ? 'step' : undefined}>
					<span class="dot" bind:this={dots[i]}>{i + 1}</span>
					<span class="lbl">{s.label}</span>
				</a>
			</li>
			{#if i < stages.length - 1}
				<li class="line" class:done={i < active} aria-hidden="true"></li>
			{/if}
		{/each}
	</ol>
	<div class="sex" role="group" aria-label="Gender: re-run every story chart for one gender">
		<span class="sex-lbl">Gender</span>
		{#each SEXES as s}
			<button class:on={filters.gender === s.v} aria-pressed={filters.gender === s.v}
				onclick={() => (filters.gender = s.v)}>{s.label}</button>
		{/each}
	</div>
	{#if filters.group !== CARDIAC_ALL}
		<div class="focus">
			Following: <b>{filters.group}</b>
			<button onclick={() => (filters.group = CARDIAC_ALL)}>all cardiac</button>
		</div>
	{/if}
</nav>

<style>
	.stepper {
		position: sticky; top: 0; z-index: 30;
		display: flex; align-items: center; gap: 16px; flex-wrap: wrap;
		padding: 8px 20px; background: rgba(244, 246, 250, 0.94); backdrop-filter: blur(6px);
		border-bottom: 1px solid #e2e8f0;
	}
	ol { position: relative; list-style: none; margin: 0 auto; padding: 0 0 0 20px; display: flex; align-items: center; gap: 6px; flex: 1; max-width: 900px; }
	li a { display: flex; align-items: center; gap: 8px; text-decoration: none; color: #64748b; font-size: 0.85rem; font-weight: 700; white-space: nowrap; }
	.dot {
		width: 26px; height: 26px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center;
		border: 2px solid #cbd5e1; background: #fff; font-size: 0.75rem; transition: all 0.4s;
	}
	li.done a, li.now a { color: #172b4d; }
	li.done .dot { background: #172b4d; border-color: #172b4d; color: #fff; }
	li.now .dot { background: #ffcc33; border-color: #172b4d; color: #172b4d; box-shadow: 0 0 0 4px #ffe9a6; }
	li.line { flex: 1; height: 3px; min-width: 12px; background: #cbd5e1; border-radius: 2px; transition: background 0.4s; }
	li.line.done { background: #172b4d; }
	.sex { display: inline-flex; align-items: center; gap: 2px; background: #fff; border: 1px solid #cbd5e1; border-radius: 999px; padding: 2px; }
	.sex-lbl { font-size: 0.72rem; font-weight: 800; color: #64748b; padding: 0 6px 0 8px; text-transform: uppercase; letter-spacing: 0.06em; }
	.sex button { font: inherit; font-size: 0.78rem; font-weight: 700; border: 0; background: transparent; color: #334155; border-radius: 999px; padding: 3px 10px; cursor: pointer; transition: background 0.3s, color 0.3s; }
	.sex button.on { background: #172b4d; color: #fff; }
	.walker { position: absolute; left: 0; top: 50%; margin-top: -15px; height: 30px; pointer-events: auto; transition: transform 0.9s cubic-bezier(0.45, 0, 0.25, 1); z-index: 1; }
	.walker svg { display: block; overflow: visible; }
	.walker .leg { transform-box: fill-box; transform-origin: top center; }
	.walker.walking .leg.l { animation: step 0.3s ease-in-out infinite alternate; }
	.walker.walking .leg.r { animation: step 0.3s ease-in-out infinite alternate-reverse; }
	.walker.walking svg { animation: bob 0.3s ease-in-out infinite alternate; }
	@keyframes step { from { transform: rotate(18deg); } to { transform: rotate(-18deg); } }
	@keyframes bob { to { transform: translateY(-1.5px); } }
	@media (prefers-reduced-motion: reduce) { .walker { transition: none; } .walker.walking .leg, .walker.walking svg { animation: none; } }
	.focus { font-size: 0.8rem; color: #334155; }
	.focus button { margin-left: 6px; font: inherit; font-size: 0.75rem; border: 1px solid #cbd5e1; background: #fff; border-radius: 999px; padding: 2px 8px; cursor: pointer; }
	@media (max-width: 700px) { .lbl { display: none; } li.now .lbl { display: inline; } }
</style>
