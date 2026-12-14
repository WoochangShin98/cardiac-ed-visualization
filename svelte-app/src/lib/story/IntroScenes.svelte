<!--
  Opening hook (from Sruti's Hero): four scroll-activated scenes before the title page.
  All of it is illustration; none of the positions or timings encode data.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { reduceMotion } from './story.ts';
	import Scrolly from './Scrolly.svelte';
	import Mascot from './Mascot.svelte';

	const TITLES = ['Meet our two patients', 'Something feels wrong', 'On the way', 'Into the Emergency Department'];

	let scene = $state(0);
	let inView = $state(false);
	let ready = $state(false); // false for the first frame so the mascots can walk in
	let moving = $state(false);
	let sound = $state(false);
	let track: HTMLElement;

	const active = (n: number) => inView && scene === n;
	const pose = $derived(moving ? 'walk' : scene === 0 ? 'wave' : scene === 1 ? 'discomfort' : 'stand');

	// walk for as long as the position transition lasts
	$effect(() => {
		const current = scene;
		if (!ready || reduceMotion() || current === 1) {
			moving = false;
			return;
		}
		moving = true;
		const id = setTimeout(() => (moving = false), current === 3 ? 2200 : 1300);
		return () => clearTimeout(id);
	});

	onMount(() => {
		const raf = requestAnimationFrame(() => requestAnimationFrame(() => (ready = true)));
		const io = new IntersectionObserver(([e]) => (inView = e.isIntersecting), { rootMargin: '-40% 0px -40% 0px' });
		io.observe(track);
		const onHide = () => { if (document.hidden) stopAudio(); };
		document.addEventListener('visibilitychange', onHide);
		return () => {
			cancelAnimationFrame(raf);
			io.disconnect();
			document.removeEventListener('visibilitychange', onHide);
			stopAudio();
			ctx?.close();
		};
	});

	// ---------- sound: synthesised (no audio files), off by default ----------
	let ctx: AudioContext | undefined;
	let out: GainNode | undefined;
	let beatTimer: ReturnType<typeof setInterval> | undefined;
	const played = new Set<number>(); // each cue plays once, so scrolling back does not restart it

	function stopAudio() {
		clearInterval(beatTimer);
		out?.disconnect(); // silences anything already scheduled
		out = undefined;
	}

	function thump(at: number, level: number) {
		if (!ctx || !out) return;
		const osc = ctx.createOscillator();
		const g = ctx.createGain();
		osc.frequency.setValueAtTime(95, at);
		osc.frequency.exponentialRampToValueAtTime(40, at + 0.14);
		g.gain.setValueAtTime(level, at);
		g.gain.exponentialRampToValueAtTime(0.001, at + 0.16);
		osc.connect(g).connect(out);
		osc.start(at);
		osc.stop(at + 0.18);
	}

	function whoosh() {
		if (!ctx || !out) return;
		const len = 1.8, t = ctx.currentTime;
		const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * len), ctx.sampleRate);
		const data = buf.getChannelData(0);
		for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
		const src = ctx.createBufferSource();
		src.buffer = buf;
		const filter = ctx.createBiquadFilter();
		filter.type = 'bandpass';
		filter.frequency.setValueAtTime(250, t);
		filter.frequency.exponentialRampToValueAtTime(1500, t + len / 2);
		filter.frequency.exponentialRampToValueAtTime(300, t + len);
		const g = ctx.createGain();
		g.gain.setValueAtTime(0.001, t);
		g.gain.exponentialRampToValueAtTime(0.35, t + len / 2);
		g.gain.exponentialRampToValueAtTime(0.001, t + len);
		src.connect(filter).connect(g).connect(out);
		src.start(t);
	}

	$effect(() => {
		const current = inView ? scene : -1;
		if (!sound || !ctx || (current !== 1 && current !== 2) || played.has(current)) return;
		played.add(current);
		out = ctx.createGain();
		out.connect(ctx.destination);
		if (current === 1) {
			const beat = () => { const t = ctx!.currentTime; thump(t, 0.6); thump(t + 0.24, 0.4); };
			beat();
			beatTimer = setInterval(beat, 900);
		} else whoosh();
		return stopAudio; // runs as soon as the scene changes, leaves the screen, or sound is turned off
	});

	function toggleSound() {
		sound = !sound;
		if (sound) {
			played.clear();
			ctx ??= new AudioContext();
			ctx.resume();
		}
	}
</script>

<section class="hook" aria-label="Opening animation">
	<div class="track" bind:this={track}>
		<div class="stage" data-scene={scene} class:ready class:live={inView}>
			<button class="sound" type="button" aria-pressed={sound} onclick={toggleSound}>
				{sound ? '🔊 Sound on' : '🔇 Sound off'}
			</button>

			<div class="titles" aria-live="polite">
				{#if scene === 0}<p class="eyebrow">Cardiac Patients in the Emergency Department</p>{/if}
				<h2>{TITLES[scene]}</h2>
			</div>

			<div class="ground" aria-hidden="true"></div>

			<!-- emergency department: far away during the ride, front and centre on arrival -->
			<svg class="er" viewBox="0 0 300 220" role="img" aria-label="Emergency department entrance">
				<rect x="10" y="40" width="280" height="180" rx="8" fill="#fff" stroke="#9fb0c7" stroke-width="3" />
				<rect x="55" y="10" width="190" height="48" rx="8" fill="#b91c1c" />
				<text x="150" y="31" text-anchor="middle">EMERGENCY</text>
				<text x="150" y="49" text-anchor="middle">DEPARTMENT</text>
				<rect x="95" y="100" width="110" height="120" fill="#bfdbfe" stroke="#64748b" stroke-width="3" />
				<line x1="150" y1="100" x2="150" y2="220" stroke="#64748b" stroke-width="3" />
				{#each [30, 232] as x}<rect {x} y="90" width="40" height="34" rx="4" fill="#dbeafe" />{/each}
			</svg>

			<div class="ambulance" aria-hidden="true">
				<svg viewBox="0 0 300 160">
					<rect class="light a" x="70" y="4" width="26" height="14" rx="5" fill="#dc2626" />
					<rect class="light b" x="100" y="4" width="26" height="14" rx="5" fill="#2563eb" />
					<path d="M10 18 H200 L246 56 Q288 62 290 92 V128 H10 Z" fill="#fff" stroke="#64748b" stroke-width="3" />
					<rect x="10" y="100" width="280" height="12" fill="#b91c1c" />
					<path d="M204 34 L236 60 H204 Z" fill="#bfdbfe" />
					<rect x="28" y="36" width="70" height="56" rx="10" fill="#dbeafe" />
					<rect x="112" y="36" width="70" height="56" rx="10" fill="#dbeafe" />
					{#each [66, 232] as x}
						<g class="wheel">
							<circle cx={x} cy="130" r="24" fill="#172033" />
							<circle cx={x} cy="130" r="10" fill="#cbd5e1" />
							<line x1={x - 10} y1="130" x2={x + 10} y2="130" stroke="#475569" stroke-width="3" />
						</g>
					{/each}
				</svg>
				<div class="seat one"><Mascot kind="f" head decorative /></div>
				<div class="seat two"><Mascot kind="m" head decorative /></div>
			</div>

			{#each ['f', 'm'] as const as kind}
				<div class="person {kind}">
					{#if scene === 0}<span class="hi">Hi!</span>{/if}
					{#if active(1)}<span class="pulse" aria-hidden="true"></span>{/if}
					<Mascot {kind} {pose} />
					<span class="name">{kind === 'f' ? 'Female' : 'Male'}</span>
				</div>
			{/each}

			<a class="skip" href="#title">Skip intro ↓</a>
		</div>

		<div class="steps">
			<Scrolly bind:value={scene}>
				{#each TITLES as t}<div class="step" aria-label={t}></div>{/each}
			</Scrolly>
		</div>
	</div>
</section>

<style>
	.track { position: relative; }
	.stage {
		--mascot-w: clamp(78px, min(14vw, 24vh), 190px);
		position: sticky; top: 0; height: 100vh; height: 100svh; overflow: hidden;
		background: linear-gradient(#f8fbff, #eaf1fb);
	}
	/* the steps scroll over the pinned stage */
	.steps { position: relative; margin-top: -100vh; margin-top: -100svh; pointer-events: none; }
	.step { height: 100vh; height: 100svh; }

	.titles { position: absolute; top: max(64px, 10%); left: 16px; right: 16px; text-align: center; }
	.titles h2 { margin: 6px 0 0; font-size: clamp(1.6rem, 4vw, 3rem); letter-spacing: -0.025em; line-height: 1.15; }
	.eyebrow { margin: 0; font-size: 0.78rem; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: #2563eb; }
	.ground { position: absolute; left: 0; right: 0; bottom: 0; height: 18%; background: #dde4ef; border-top: 2px solid #c4cedd; }

	.sound { position: absolute; top: 14px; right: 14px; z-index: 5; min-height: 40px; padding: 8px 14px; font: inherit; font-size: 0.85rem; font-weight: 700; border: 1px solid #cbd5e1; border-radius: 999px; background: #fff; cursor: pointer; }
	.skip { position: absolute; left: 50%; bottom: 3%; translate: -50% 0; white-space: nowrap; font-size: 0.85rem; font-weight: 700; color: #334155; }
	.sound:focus-visible, .skip:focus-visible { outline: 3px solid #2563eb; outline-offset: 3px; }

	/* mascots: position depends only on the scene, so scrolling back restores it */
	.person { position: absolute; bottom: 12%; translate: -50% 0; display: flex; flex-direction: column; align-items: center; }
	.person.f { left: -15%; }
	.person.m { left: 115%; }
	.ready .person { transition: left 1.3s ease-in-out, scale 1.2s ease-in, opacity 0.6s; }
	.ready[data-scene='0'] .f, .ready[data-scene='1'] .f { left: 34%; }
	.ready[data-scene='0'] .m, .ready[data-scene='1'] .m { left: 66%; }
	.stage[data-scene='2'] .person { opacity: 0; visibility: hidden; }
	.stage[data-scene='2'] .f { left: 20%; }
	.stage[data-scene='2'] .m { left: 80%; }
	/* arrival: both walk to the same door, then step inside */
	.stage[data-scene='3'] .f { left: 46%; }
	.stage[data-scene='3'] .m { left: 54%; }
	.stage[data-scene='3'] .person { scale: 0.55; transform-origin: bottom; animation: enter 0.5s 1.7s forwards; }
	.ready[data-scene='3'] .person { transition: left 1.6s ease-in-out, scale 1.6s ease-in, opacity 0.3s; }
	.name { margin-top: 4px; font-size: 0.85rem; font-weight: 800; }
	.f .name { color: #5e3c99; }
	.m .name { color: #b34d00; }
	.hi { position: absolute; bottom: 100%; margin-bottom: 8px; padding: 6px 14px; border-radius: 14px; background: #fff; font-weight: 800; box-shadow: 0 4px 14px rgba(23, 43, 77, 0.12); }
	.ready .hi { animation: appear 0.3s 1.3s both; }
	.pulse { position: absolute; left: 50%; top: 48%; width: 34px; height: 34px; margin: -17px; border: 3px solid #dc2626; border-radius: 50%; animation: pulse 0.9s ease-out infinite; z-index: 1; pointer-events: none; }

	.er { position: absolute; bottom: 18%; left: 88%; width: min(84vw, 62vh, 520px); translate: -50% 0; scale: 0.3; transform-origin: bottom; opacity: 0; transition: left 1.3s, scale 1.3s, opacity 0.6s; }
	.er text { fill: #fff; font-size: 17px; font-weight: 800; letter-spacing: 0.08em; }
	.stage[data-scene='2'] .er { opacity: 1; }
	.stage[data-scene='3'] .er { opacity: 1; left: 50%; scale: 1; }

	.ambulance { position: absolute; bottom: 14%; left: 0; width: clamp(200px, 36vw, 380px); translate: -110% 0; visibility: hidden; }
	.ambulance > svg { display: block; width: 100%; overflow: visible; }
	.stage[data-scene='2'] .ambulance { visibility: visible; left: 46%; translate: -50% 0; transition: left 2.4s ease-out, translate 2.4s ease-out; }
	.seat { position: absolute; top: 22.5%; width: 23.4%; --mascot-w: 100%; }
	.seat.one { left: 9.3%; }
	.seat.two { left: 37.3%; }
	.wheel { transform-box: fill-box; transform-origin: center; }
	.stage.live[data-scene='2'] .wheel { animation: spin 0.6s linear 4; }
	.stage.live[data-scene='2'] .light { animation: flash 0.8s steps(1) infinite; }
	.stage.live[data-scene='2'] .light.b { animation-delay: -0.4s; }

	@keyframes enter { to { opacity: 0; } }
	@keyframes appear { from { opacity: 0; scale: 0.6; } }
	@keyframes pulse { from { opacity: 0.9; scale: 0.5; } to { opacity: 0; scale: 2.2; } }
	@keyframes spin { to { rotate: 360deg; } }
	@keyframes flash { 50% { opacity: 0.25; } }

	@media (prefers-reduced-motion: reduce) {
		.person, .er, .ambulance, .ready .person { transition: none !important; }
		.hi, .wheel, .light, .pulse { animation: none !important; }
		.pulse { opacity: 0.6; }
		/* no walking: show the two already at the door */
		.stage[data-scene='3'] .person { scale: 0.7; animation: none; }
		.stage[data-scene='3'] .f { left: 38%; }
		.stage[data-scene='3'] .m { left: 62%; }
	}
</style>
