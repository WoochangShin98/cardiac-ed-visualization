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

	// a tiny patient walks along the bar and its position follows the scroll continuously,
	// so the bar doubles as a progress indicator (the navy fill behind it = how far the reader is)
	let ol: HTMLOListElement;
	let dots: HTMLSpanElement[] = $state([]);
	let progress = $state(0); // 0 = start of stage 1, 1 = start of stage 2, ...
	let walking = $state(false);
	let wt: ReturnType<typeof setTimeout>;
	let centers = $state<number[]>([]);
	function measure() {
		if (!ol) return;
		const o = ol.getBoundingClientRect().left;
		centers = dots.map((d) => (d ? d.getBoundingClientRect().left - o + d.offsetWidth / 2 : 0));
	}
	function onScroll() {
		const vh = window.innerHeight;
		const els = stages.map((s) => document.getElementById(s.id));
		let p = 0;
		els.forEach((el, i) => {
			if (!el) return;
			const r = el.getBoundingClientRect();
			const f = Math.max(0, Math.min(1, (vh * 0.5 - r.top) / Math.max(1, r.height)));
			if (r.top < vh * 0.5) p = i + (i < els.length - 1 ? f : 0);
		});
		if (Math.abs(p - progress) > 0.002) {
			walking = true;
			clearTimeout(wt);
			wt = setTimeout(() => (walking = false), 300);
		}
		progress = p;
	}
	$effect(() => {
		dots.length;
		measure(); onScroll();
		const ro = new ResizeObserver(measure);
		ro.observe(ol);
		window.addEventListener('scroll', onScroll, { passive: true });
		return () => { ro.disconnect(); window.removeEventListener('scroll', onScroll); };
	});
	const px = $derived.by(() => {
		if (!centers.length) return 0;
		const i = Math.min(centers.length - 1, Math.floor(progress));
		const f = progress - i;
		return i < centers.length - 1 ? centers[i] + (centers[i + 1] - centers[i]) * f : centers[i];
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
	<div class="here" title="How far through the story you are">
		<span class="hb"><span class="hf" style:width={`${Math.round(Math.min(1, progress / Math.max(1, stages.length - 1)) * 100)}%`}></span></span>
		<b>{Math.round(Math.min(1, progress / Math.max(1, stages.length - 1)) * 100)}%</b> · {STATION[Math.min(stages.length - 1, Math.round(progress))] ?? ''}
	</div>
	<ol bind:this={ol}>
		{#if centers.length}<li class="fill" aria-hidden="true" style:left={`${centers[0]}px`} style:width={`${Math.max(0, px - centers[0])}px`}></li>{/if}
		<li class="walker" class:walking aria-hidden="true" style:transform={`translateX(${px - 7}px)`}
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
		padding: 4px 20px; background: rgba(244, 246, 250, 0.96); backdrop-filter: blur(6px);
		border-bottom: 1px solid #e2e8f0;
	}
	ol { position: relative; list-style: none; margin: 0 auto; padding: 0 0 0 20px; display: flex; align-items: center; gap: 6px; flex: 1; max-width: 900px; }
	li a { display: flex; align-items: center; gap: 7px; text-decoration: none; color: #64748b; font-size: 0.8rem; font-weight: 700; white-space: nowrap; }
	.dot {
		width: 22px; height: 22px; border-radius: 50%; position: relative; z-index: 2; display: inline-flex; align-items: center; justify-content: center;
		border: 2px solid #cbd5e1; background: #fff; font-size: 0.75rem; transition: all 0.4s;
	}
	li.done a, li.now a { color: #172b4d; }
	li a .lbl { position: relative; z-index: 4; background: rgb(244, 246, 250); padding: 0 6px 0 2px; border-radius: 4px; }
	li.done .dot { background: #172b4d; border-color: #172b4d; color: #fff; }
	li.now .dot { background: #ffcc33; border-color: #172b4d; color: #172b4d; box-shadow: 0 0 0 3px #ffe9a6; }
	li.line { flex: 1; height: 3px; min-width: 12px; background: #cbd5e1; border-radius: 2px; transition: background 0.4s; }
	li.line.done { background: #cbd5e1; }
	.fill { position: absolute; top: 50%; height: 3px; margin-top: -1.5px; background: #172b4d; border-radius: 2px; z-index: 1; pointer-events: none; }
	.sex { display: inline-flex; align-items: center; gap: 2px; background: #fff; border: 1px solid #cbd5e1; border-radius: 999px; padding: 2px; }
	.sex-lbl { font-size: 0.72rem; font-weight: 800; color: #64748b; padding: 0 6px 0 8px; text-transform: uppercase; letter-spacing: 0.06em; }
	.sex button { font: inherit; font-size: 0.78rem; font-weight: 700; border: 0; background: transparent; color: #334155; border-radius: 999px; padding: 3px 10px; cursor: pointer; transition: background 0.3s, color 0.3s; }
	.sex button.on { background: #172b4d; color: #fff; }
	.walker { position: absolute; left: 0; top: 50%; height: 30px; pointer-events: auto; transition: transform 0.12s linear; z-index: 2; margin-top: -17px; }
	.walker svg { display: block; overflow: visible; }
	.walker .leg { transform-box: fill-box; transform-origin: top center; }
	.walker.walking .leg.l { animation: step 0.3s ease-in-out infinite alternate; }
	.walker.walking .leg.r { animation: step 0.3s ease-in-out infinite alternate-reverse; }
	.walker.walking svg { animation: bob 0.3s ease-in-out infinite alternate; }
	@keyframes step { from { transform: rotate(18deg); } to { transform: rotate(-18deg); } }
	@keyframes bob { to { transform: translateY(-1.5px); } }
	@media (prefers-reduced-motion: reduce) { .walker { transition: none; } .walker.walking .leg, .walker.walking svg { animation: none; } }
	.here { display: inline-flex; align-items: center; gap: 6px; font-size: 0.72rem; color: #475569; white-space: nowrap; min-width: 190px; }
	.here b { color: #172b4d; }
	.hb { width: 46px; height: 6px; border-radius: 3px; background: #e2e8f0; overflow: hidden; display: inline-block; }
	.hf { display: block; height: 100%; background: #172b4d; transition: width 0.15s linear; }
	@media (max-width: 900px) { .here { display: none; } }
	.focus { font-size: 0.8rem; color: #334155; }
	.focus button { margin-left: 6px; font: inherit; font-size: 0.75rem; border: 1px solid #cbd5e1; background: #fff; border-radius: 999px; padding: 2px 8px; cursor: pointer; }
	@media (max-width: 700px) { .lbl { display: none; } li.now .lbl { display: inline; } }
</style>
