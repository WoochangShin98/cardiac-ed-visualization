<!--
  ONE key-terms bar for the whole story, pinned just under the progress bar.
  It watches which stage section is in the middle of the screen and swaps its content to that stage's terms
  (same idea as the progress stepper), so there is never a second bar sliding up from below.
  Short text is always visible; the full definition appears on hover / focus.
  Put it right after the JourneyStepper, inside the story wrapper.
-->
<script lang="ts">
	type Term = { t: string; s: string; d: string };
	let { sets }: { sets: { id: string; label: string; terms: Term[] }[] } = $props();

	let active = $state(0);
	let open = $state<number | null>(null);
	const cur = $derived(sets[active]);

	$effect(() => {
		const els = sets.map((s) => document.getElementById(s.id));
		const obs = new IntersectionObserver(
			(entries) => {
				for (const e of entries) {
					if (e.isIntersecting) {
						const i = els.indexOf(e.target as HTMLElement);
						if (i >= 0 && i !== active) { active = i; open = null; }
					}
				}
			},
			{ rootMargin: '-45% 0px -50% 0px' }
		);
		els.forEach((el) => el && obs.observe(el));
		return () => obs.disconnect();
	});
</script>

<div class="pin" role="region" aria-label={`Key terms: ${cur.label}`} aria-live="polite">
	{#key active}
		<div class="inner">
			<span class="tl">{cur.label} · key terms</span>
			{#each cur.terms as k, i}
				<button class="chip" class:open={open === i}
					onmouseenter={() => (open = i)} onmouseleave={() => (open = null)}
					onfocus={() => (open = i)} onblur={() => (open = null)}>
					<b>{k.t}</b><span class="short">{k.s}</span>
					<span class="full" role="tooltip">{k.d}</span>
				</button>
			{/each}
		</div>
	{/key}
</div>

<style>
	.pin {
		position: sticky; top: var(--stepper-h, 44px); z-index: 25; height: var(--terms-h, 46px);
		background: rgba(255, 255, 255, 0.96); backdrop-filter: blur(6px);
		border-bottom: 1px solid #e2e8f0; box-shadow: 0 6px 16px rgba(23, 43, 77, 0.06);
	}
	/* one line, always the same height, so nothing below jumps when the terms change */
	.inner {
		max-width: 1400px; height: 100%; margin: 0 auto; padding: 0 28px;
		display: flex; flex-wrap: nowrap; align-items: center; gap: 8px;
		animation: swap 0.35s ease-out;
	}
	@keyframes swap { from { opacity: 0; transform: translateY(-4px); } }
	.tl { font-size: 0.7rem; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; color: #b45309; margin-right: 4px; white-space: nowrap; }
	.chip {
		position: relative; font: inherit; text-align: left; cursor: help; white-space: nowrap;
		display: inline-flex; align-items: baseline; gap: 6px;
		background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 999px; padding: 4px 12px;
		font-size: 0.8rem; color: #475569;
	}
	.chip b { color: #172b4d; }
	.chip:hover, .chip.open { border-color: #2563eb; background: #eef4ff; }
	.full {
		position: absolute; left: 0; top: calc(100% + 6px); width: 300px; z-index: 40; white-space: normal;
		background: #172b4d; color: #fff; border-radius: 10px; padding: 9px 12px;
		font-size: 0.8rem; line-height: 1.45; box-shadow: 0 10px 24px rgba(0, 0, 0, 0.18);
		opacity: 0; transform: translateY(-4px); pointer-events: none; transition: opacity 0.15s, transform 0.15s;
	}
	.chip.open .full { opacity: 1; transform: none; }
	/* narrower screens: keep only the term names on one line; the definition is still on hover */
	@media (max-width: 1280px) { .chip .short { display: none; } }
	@media (max-width: 700px) { .tl { display: none; } .inner { padding: 0 12px; gap: 6px; } }
</style>
