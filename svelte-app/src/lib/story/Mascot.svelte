<!--
  Reusable patient mascot. One drawing for both cohorts, so style and proportions always match.
  A mascot identifies a cohort; it is not an individual patient.
  Colours match the female (purple) / male (orange) ends of the stay-gap scale.
  Size it from the parent with the CSS variable --mascot-w.
-->
<script lang="ts">
	let {
		kind,
		pose = 'stand',
		head = false,
		decorative = false
	}: {
		kind: 'f' | 'm';
		pose?: 'stand' | 'walk' | 'wave' | 'discomfort';
		head?: boolean; // head-and-shoulders crop (ambulance windows, small cohort icons)
		decorative?: boolean;
	} = $props();

	const f = $derived(kind === 'f');
	const top = $derived(f ? '#5e3c99' : '#e66101');
	const hair = $derived(f ? '#4a2f22' : '#2b1d16');
	const skin = '#f0c29e';
</script>

<svg
	class="mascot {pose}"
	class:head
	viewBox={head ? '20 6 80 80' : '0 0 120 200'}
	role={decorative ? undefined : 'img'}
	aria-hidden={decorative ? 'true' : undefined}
	aria-label={decorative ? undefined : `${f ? 'Female' : 'Male'} patient mascot`}
>
	<!-- hair behind the head -->
	{#if f}<path d="M32 44 Q30 10 60 10 Q90 10 88 44 L90 74 Q76 82 72 66 L48 66 Q44 82 30 74 Z" fill={hair} />{/if}

	<!-- legs and shoes -->
	<g class="leg l"><rect x="45" y="134" width="13" height="52" rx="6" fill="#34435e" /><ellipse cx="49" cy="188" rx="12" ry="6" fill="#172033" /></g>
	<g class="leg r"><rect x="62" y="134" width="13" height="52" rx="6" fill="#34435e" /><ellipse cx="71" cy="188" rx="12" ry="6" fill="#172033" /></g>

	<!-- body -->
	<rect x="38" y="76" width="44" height="66" rx="18" fill={top} />

	<!-- arms: the right arm waves, the left arm goes to the chest -->
	{#if pose === 'discomfort'}
		<path d="M45 88 Q22 112 56 104" fill="none" stroke={top} stroke-width="12" stroke-linecap="round" />
		<circle cx="58" cy="103" r="7" fill={skin} />
	{:else}
		<g class="arm l"><path d="M44 88 Q30 104 30 124" fill="none" stroke={top} stroke-width="12" stroke-linecap="round" /><circle cx="30" cy="128" r="7" fill={skin} /></g>
	{/if}
	{#if pose === 'wave'}
		<g class="arm wave-arm"><path d="M76 88 Q96 84 98 60" fill="none" stroke={top} stroke-width="12" stroke-linecap="round" /><circle cx="98" cy="54" r="8" fill={skin} /></g>
	{:else}
		<g class="arm r"><path d="M76 88 Q90 104 90 124" fill="none" stroke={top} stroke-width="12" stroke-linecap="round" /><circle cx="90" cy="128" r="7" fill={skin} /></g>
	{/if}

	<!-- head -->
	<circle cx="60" cy="46" r="27" fill={skin} />
	{#if f}
		<path d="M33 46 Q32 17 60 17 Q88 17 87 46 Q72 42 64 28 Q54 42 33 46 Z" fill={hair} />
	{:else}
		<path d="M33 42 Q32 17 60 17 Q88 17 87 42 Q80 30 68 31 Q48 34 33 42 Z" fill={hair} />
	{/if}

	<!-- face -->
	<circle cx="50" cy="48" r="3" fill="#172033" />
	<circle cx="70" cy="48" r="3" fill="#172033" />
	{#if pose === 'discomfort'}
		<path d="M44 42 L54 38 M76 42 L66 38" stroke="#172033" stroke-width="2.4" stroke-linecap="round" />
		<path d="M52 63 Q60 56 68 63" fill="none" stroke="#172033" stroke-width="2.6" stroke-linecap="round" />
	{:else}
		<path d="M50 59 Q60 68 70 59" fill="none" stroke="#172033" stroke-width="2.6" stroke-linecap="round" />
	{/if}
</svg>

<style>
	.mascot { display: block; width: var(--mascot-w, 100px); height: auto; overflow: visible; }
	.head { overflow: hidden; }
	g { transform-box: view-box; }
	.wave .wave-arm { transform-origin: 76px 88px; animation: wave 0.6s ease-in-out 1.4s 4 alternate; }
	.walk .leg.l { transform-origin: 51px 136px; animation: swing 0.5s ease-in-out infinite alternate; }
	.walk .leg.r { transform-origin: 69px 136px; animation: swing 0.5s ease-in-out infinite alternate-reverse; }
	.walk .arm.l { transform-origin: 44px 88px; animation: swing 0.5s ease-in-out infinite alternate-reverse; }
	.walk .arm.r { transform-origin: 76px 88px; animation: swing 0.5s ease-in-out infinite alternate; }
	@keyframes wave { to { transform: rotate(-24deg); } }
	@keyframes swing { from { transform: rotate(-16deg); } to { transform: rotate(16deg); } }
	@media (prefers-reduced-motion: reduce) { g { animation: none !important; } }
</style>
