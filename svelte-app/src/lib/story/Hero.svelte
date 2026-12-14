<!-- Scene 1: full-screen hook with count-up numbers. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { Tween } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import { fmtInt } from '#lib/cube.ts';
	import { reduceMotion } from './story.ts';

	let { total, cardiac }: { total: number; cardiac: number } = $props();

	const t = new Tween(0, { duration: reduceMotion() ? 0 : 1600, easing: cubicOut });
	onMount(() => {
		t.target = 1;
	});
</script>

<header class="hero" id="title">
	<div class="glow" aria-hidden="true"></div>
	<div class="inner">
		<div class="eyebrow">CSCI 5609 · The Outliers · Woochang Shin, Sruti Paladugu, Ananya Nair</div>
		<h1>Visualizing cardiac patients' journeys through the Emergency Department</h1>
		<p class="lede">
				Using MIMIC-IV-ED (Beth Israel Deaconess Medical Center, 2011–2019), we follow one patient from
				arrival to disposition to illustrate what a cardiac patient’s experience in the ED can look like.
		</p>
			<p class="definition"><b>Cardiac Patient:</b> Someone with at least one heart-related ED diagnosis. The cardiac group includes five conditions: myocardial infarction, heart failure, arrhythmia, other cardiovascular conditions, and chest pain.</p>
		<div class="metrics">
				<div class="metric"><span>All ED visits</span><strong>{fmtInt(total * t.current)}</strong></div>
				<div class="metric"><span>Cardiac Patient ED Visits</span><strong>{fmtInt(cardiac * t.current)}</strong></div>
		</div>
		<div class="actions">
			<a class="scroll" href="#story">Scroll to begin the story ↓</a>
		</div>
	</div>
</header>

<style>
	.hero {
		position: relative; overflow: hidden; min-height: 100vh; display: flex; align-items: center;
		background: radial-gradient(1200px 600px at 85% 10%, #22407a 0%, #142849 45%, #0d1b33 100%);
		color: #fff;
	}
	.glow {
		position: absolute; right: -10%; bottom: -30%; width: 70vw; height: 70vw; border-radius: 50%;
		background: radial-gradient(circle, rgba(232, 121, 69, 0.18), transparent 60%);
	}
	.inner { position: relative; max-width: 1180px; margin: 0 auto; padding: 80px 28px; }
	.eyebrow { font-size: 0.78rem; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: #9cc0ff; }
	h1 { margin: 18px 0 0; max-width: 940px; font-size: clamp(2.2rem, 5vw, 4rem); line-height: 1.06; letter-spacing: -0.035em; }
	.lede { max-width: 720px; margin: 22px 0 0; font-size: 1.12rem; line-height: 1.7; color: #d3def0; }
	.definition { max-width: 720px; margin: 12px 0 0; font-size: 0.98rem; line-height: 1.6; color: #aebfdc; }
	.definition b { color: #ffcc33; }
	.metrics { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-top: 44px; }
	.metric { padding: 18px 20px; border-radius: 16px; background: rgba(255, 255, 255, 0.07); border: 1px solid rgba(255, 255, 255, 0.1); }
	.metric span { display: block; font-size: 0.8rem; color: #b6c4dc; }
	.metric strong { display: block; margin-top: 6px; font-size: clamp(1.5rem, 2.6vw, 2.2rem); font-variant-numeric: tabular-nums; }
	.actions { display: flex; gap: 18px; align-items: center; margin-top: 46px; flex-wrap: wrap; }
	.scroll { color: #fff; font-weight: 700; text-decoration: none; padding: 12px 20px; border-radius: 999px; background: #2563eb; animation: bob 2.2s ease-in-out infinite; }
	@keyframes bob { 50% { transform: translateY(4px); } }
	@media (max-width: 700px) { .metrics { grid-template-columns: repeat(2, 1fr); } }
	@media (prefers-reduced-motion: reduce) { .scroll { animation: none; } }
</style>
