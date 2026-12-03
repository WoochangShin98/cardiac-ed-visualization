<!--
  3D "stay city": the ED-stay matrix stood up in three dimensions.
    floor x  = triage acuity 1-4        floor z = patient group (non-cardiac, all cardiac, 5 heart conditions)
    bar height = median ED stay (hours) bar pair = women (purple, left) / men (orange, right)
  Hidden cells (fewer than 11 visits) are drawn as a flat grey tile, never as a zero-height bar.
  Interaction: drag to rotate, scroll / pinch to zoom, hover a bar for exact values,
  click a bar to make that condition the focus group for the whole page,
  buttons to show women / men / both, a gap mode (bar height = women − men) and a camera reset.
  Uses only the aggregated cube (same numbers as StayMatrix).
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import * as THREE from 'three';
	import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
	import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
	import { ALL, NON_CARDIAC, CARDIAC_ALL, fmt1, fmtInt, getCell, DEFAULT_FILTERS, type Cube } from '#lib/cube.ts';
	import { filters } from '#lib/state.svelte.ts';
	import { showTip, hideTip } from '#lib/tooltip.svelte.ts';
	import { reduceMotion } from './story.ts';

	let { cube }: { cube: Cube } = $props();

	const ACU = ['1', '2', '3', '4'];
	const WOMEN = '#5e3c99';
	const MEN = '#e66101';
	const label = (g: string) =>
		g === CARDIAC_ALL ? 'All cardiac' : g.replace(' / ischemia', '').replace(' / symptoms', '').replace('Other cardiovascular', 'Other CV');

	// ---------- data (all genders, so the global gender switch only highlights) ----------
	const groups = $derived([
		NON_CARDIAC,
		CARDIAC_ALL,
		...cube.meta.dim_values.group.filter((g) => ![ALL, NON_CARDIAC, CARDIAC_ALL].includes(g))
	]);
	const cell = (g: string, a: string, s: string) => getCell(cube, { ...DEFAULT_FILTERS, group: g, acuity: a, gender: s });
	const rows = $derived(
		groups.map((g) => ({
			g,
			cells: ACU.map((a) => {
				const f = cell(g, a, 'Female'), m = cell(g, a, 'Male');
				return { a, f: f?.los.median ?? null, m: m?.los.median ?? null, nf: f?.n ?? null, nm: m?.n ?? null };
			})
		}))
	);
	const kLonger = $derived.by(() => {
		const c = rows.slice(2).flatMap((r) => r.cells).filter((c) => c.f != null && c.m != null);
		return { k: c.filter((x) => x.f! > x.m!).length, n: c.length };
	});

	// ---------- UI state ----------
	let show = $state<'both' | 'f' | 'm'>('both');
	let mode = $state<'stay' | 'gap'>('stay');
	let host: HTMLDivElement;
	let failed = $state(false);
	let api: { view: (v: 'angle' | 'front' | 'side' | 'top') => void; sync: () => void } | null = null;
	let view = $state<'angle' | 'front' | 'side' | 'top'>('angle');

	// re-draw when the controls, the gender switch or the focus group change
	$effect(() => {
		show; mode; filters.gender; filters.group;
		api?.sync();
	});

	onMount(() => {
		let renderer: THREE.WebGLRenderer;
		try {
			renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
		} catch {
			failed = true;
			return;
		}
		const W = () => host.clientWidth, H = () => host.clientHeight;
		renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
		renderer.setSize(W(), H());
		host.appendChild(renderer.domElement);
		const labels = new CSS2DRenderer();
		labels.setSize(W(), H());
		labels.domElement.className = 'labels';
		host.appendChild(labels.domElement);

		const scene = new THREE.Scene();
		const camera = new THREE.PerspectiveCamera(38, W() / H(), 0.1, 200);
		const HOME = new THREE.Vector3(10, 16.5, 15);
		camera.position.copy(HOME);
		const controls = new OrbitControls(camera, renderer.domElement);
		controls.enableDamping = true;
		controls.minDistance = 8;
		controls.maxDistance = 40;
		controls.maxPolarAngle = Math.PI / 2.05;
		const CENTER = new THREE.Vector3(0, 1.4, 0);
		controls.target.copy(CENTER);

		scene.add(new THREE.AmbientLight(0xffffff, 1.6));
		const sun = new THREE.DirectionalLight(0xffffff, 1.6);
		sun.position.set(6, 14, 8);
		scene.add(sun);

		// layout
		const CW = 2.4, RD = 1.5; // cell width (x) and row depth (z)
		const nR = rows.length, nC = ACU.length;
		const x0 = -((nC - 1) * CW) / 2, z0 = -((nR - 1) * RD) / 2;
		const HSCALE = 0.55; // scene units per hour
		const xOf = (j: number) => x0 + j * CW, zOf = (i: number) => z0 + i * RD;

		// floor + grid
		const floor = new THREE.Mesh(
			new THREE.PlaneGeometry(nC * CW + 0.6, nR * RD + 0.6),
			new THREE.MeshStandardMaterial({ color: 0xf1f5f9 })
		);
		floor.rotation.x = -Math.PI / 2;
		scene.add(floor);
		const lineMat = new THREE.LineBasicMaterial({ color: 0xcbd5e1 });
		const seg = (a: number[], b: number[]) =>
			scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]), lineMat));
		for (let j = 0; j <= nC; j++) seg([x0 - CW / 2 + j * CW, 0.01, z0 - RD / 2], [x0 - CW / 2 + j * CW, 0.01, z0 + (nR - 0.5) * RD]);
		for (let i = 0; i <= nR; i++) seg([x0 - CW / 2, 0.01, z0 - RD / 2 + i * RD], [x0 + (nC - 0.5) * CW, 0.01, z0 - RD / 2 + i * RD]);

		// back wall with hour lines (redrawn per mode)
		const wall = new THREE.Group();
		scene.add(wall);
		const tag = (text: string, cls: string) => {
			const d = document.createElement('div');
			d.className = cls;
			d.textContent = text;
			return new CSS2DObject(d);
		};
		const backZ = z0 - RD / 2, leftX = x0 - CW / 2, rightX = x0 + (nC - 0.5) * CW;
		function drawWall() {
			wall.clear();
			const ticks = mode === 'stay' ? [2, 4, 6, 8] : [-1, 0, 1];
			for (const t of ticks) {
				const y = mode === 'stay' ? t * HSCALE : GAPY + t * GAPSCALE;
				const l = new THREE.Line(
					new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(leftX, y, backZ), new THREE.Vector3(leftX + nC * CW, y, backZ)]),
					new THREE.LineBasicMaterial({ color: t === 0 && mode === 'gap' ? 0x475569 : 0xe2e8f0 })
				);
				wall.add(l);
				const o = tag(mode === 'stay' ? `${t} h` : `${t > 0 ? '+' : ''}${t} h`, 'tick');
				o.position.set(rightX + 0.45, y, backZ);
				wall.add(o);
			}
		}
		// axis labels
		const acuTags = ACU.map((a, j) => {
			const o = tag(a === '1' ? 'Acuity 1 · most urgent' : `Acuity ${a}`, 'axis');
			o.position.set(xOf(j) - 0.3, 0, z0 + (nR - 0.5) * RD + 1.1);
			scene.add(o);
			return o;
		});
		// labels that would pile on top of each other in a flat view are hidden there
		const showTags = (v: string) => {
			rowTags.forEach((o) => (o.visible = v !== 'front'));
			acuTags.forEach((o) => (o.visible = v !== 'side'));
		};
		const rowTags = rows.map((r, i) => {
			const o = tag(label(r.g), 'row');
			o.position.set(rightX + 0.35, 0, zOf(i));
			scene.add(o);
			return o;
		});

		// bars
		const GAPY = 2.2, GAPSCALE = 1.4; // gap mode: a raised zero line so negative gaps show below it
		const BW = 0.7, BD = 0.9;
		type Bar = { mesh: THREE.Mesh; i: number; j: number; s: 'f' | 'm'; target: number; base: number };
		const bars: Bar[] = [];
		const geo = new THREE.BoxGeometry(BW, 1, BD);
		geo.translate(0, 0.5, 0); // grow from the bottom
		const hiddenMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1 });
		rows.forEach((r, i) =>
			r.cells.forEach((c, j) =>
				(['f', 'm'] as const).forEach((s) => {
					const v = s === 'f' ? c.f : c.m;
					const mesh = new THREE.Mesh(
						v == null ? new THREE.BoxGeometry(BW, 0.04, BD) : geo,
						v == null ? hiddenMat : new THREE.MeshStandardMaterial({ color: s === 'f' ? WOMEN : MEN, transparent: true })
					);
					mesh.position.set(xOf(j) + (s === 'f' ? -0.42 : 0.42), v == null ? 0.02 : 0, zOf(i));
					mesh.userData = { i, j, s };
					if (v != null) mesh.scale.y = 0.001;
					scene.add(mesh);
					bars.push({ mesh, i, j, s, target: 0, base: 0 });
				})
			)
		);

		// zero line for the gap mode: a see-through glass plane at "no difference"
		const zero = new THREE.Mesh(
			new THREE.PlaneGeometry(nC * CW + 0.6, nR * RD + 0.6),
			new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false })
		);
		zero.rotation.x = -Math.PI / 2;
		zero.position.y = GAPY;
		scene.add(zero);

		function targets() {
			zero.visible = mode === 'gap';
			for (const b of bars) {
				const c = rows[b.i].cells[b.j];
				const v = b.s === 'f' ? c.f : c.m;
				if (v == null) continue;
				if (mode === 'stay') {
					b.base = 0;
					b.target = v * HSCALE;
				} else {
					// gap mode: one bar per cell (women − men) on the side of whoever stays longer
					const gap = c.f != null && c.m != null ? c.f - c.m : null;
					const mine = gap != null && (gap >= 0 ? b.s === 'f' : b.s === 'm');
					b.base = GAPY;
					b.target = mine ? Math.max(0.02, Math.abs(gap!) * GAPSCALE) : 0.001;
				}
				b.mesh.visible = mode === 'stay' || b.target > 0.01;
				const mat = b.mesh.material as THREE.MeshStandardMaterial;
				const dimG = show !== 'both' && show !== b.s;
				const dimF = filters.gender === 'Female' ? b.s === 'm' : filters.gender === 'Male' ? b.s === 'f' : false;
				const focus = filters.group !== CARDIAC_ALL && rows[b.i].g !== filters.group && rows[b.i].g !== NON_CARDIAC;
				mat.opacity = dimG || dimF || focus ? 0.04 : 0.95;
				mat.depthWrite = mat.opacity > 0.5;
			}
			rowTags.forEach((o, i) => o.element.classList.toggle('sel', rows[i].g === filters.group));
		}

		// animation (bars grow toward their target)
		let raf = 0, visible = false;
		const speed = reduceMotion() ? 1 : 0.12;
		function frame() {
			raf = requestAnimationFrame(frame);
			controls.update();
			if (!visible) return;
			for (const b of bars) {
				if (!b.target) continue;
				const m = b.mesh;
				const gapDown = mode === 'gap' && b.s === 'm'; // men-longer gaps hang below the zero line
				const tgtY = mode === 'gap' ? (gapDown ? b.base - b.target : b.base) : 0;
				m.scale.y += (b.target - m.scale.y) * speed;
				m.position.y += (tgtY - m.position.y) * speed;
			}
			renderer.render(scene, camera);
			labels.render(scene, camera);
		}
		const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting), { threshold: 0.05 });
		io.observe(host);

		// hover + click
		const ray = new THREE.Raycaster();
		const ptr = new THREE.Vector2();
		let hovered: THREE.Mesh | null = null;
		const pick = (e: PointerEvent) => {
			const r = renderer.domElement.getBoundingClientRect();
			ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
			ray.setFromCamera(ptr, camera);
			return ray.intersectObjects(bars.map((b) => b.mesh))[0]?.object as THREE.Mesh | undefined;
		};
		const onMove = (e: PointerEvent) => {
			const o = pick(e);
			if (hovered && hovered !== o) (hovered.material as THREE.MeshStandardMaterial).emissive?.setHex(0);
			hovered = o ?? null;
			if (!o) { hideTip(); renderer.domElement.style.cursor = 'grab'; return; }
			(o.material as THREE.MeshStandardMaterial).emissive?.setHex(0x333333);
			renderer.domElement.style.cursor = 'pointer';
			const { i, j } = o.userData;
			const c = rows[i].cells[j];
			showTip(e, [
				`${label(rows[i].g)} · acuity ${c.a}`,
				`Women: ${c.f != null ? fmt1(c.f) + ' h' : 'hidden'}${c.nf ? ` (n ≈ ${fmtInt(c.nf)})` : ''}`,
				`Men: ${c.m != null ? fmt1(c.m) + ' h' : 'hidden'}${c.nm ? ` (n ≈ ${fmtInt(c.nm)})` : ''}`,
				c.f != null && c.m != null ? `Women − men: ${c.f - c.m >= 0 ? '+' : ''}${fmt1(c.f - c.m)} h` : '',
				rows[i].g !== NON_CARDIAC ? 'Click to follow this group' : ''
			]);
		};
		let down = { x: 0, y: 0 };
		const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });

		const onUp = (e: PointerEvent) => {
			if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) { view = 'angle'; showTags('angle'); return; } // a drag leaves the preset view
			const o = pick(e);
			if (!o) return;
			const g = rows[o.userData.i].g;
			if (g === NON_CARDIAC) return;
			filters.group = filters.group === g ? CARDIAC_ALL : g;
		};
		renderer.domElement.addEventListener('pointermove', onMove);
		renderer.domElement.addEventListener('pointerleave', hideTip);
		renderer.domElement.addEventListener('pointerdown', onDown);
		renderer.domElement.addEventListener('pointerup', onUp);

		const ro = new ResizeObserver(() => {
			camera.aspect = W() / H();
			camera.updateProjectionMatrix();
			renderer.setSize(W(), H());
			labels.setSize(W(), H());
		});
		ro.observe(host);

		api = {
			view: (v) => {
				const to = {
					angle: HOME,
					front: new THREE.Vector3(0, 4, 17.5), // look down the rows: compare acuity levels
					side: new THREE.Vector3(18, 4, 0), // look across: compare conditions
					top: new THREE.Vector3(0.01, 24, 0.5)
				}[v];
				showTags(v);
				const from = camera.position.clone(), t0 = performance.now(), dur = reduceMotion() ? 1 : 700;
				const step = () => {
					const k = Math.min(1, (performance.now() - t0) / dur), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
					camera.position.lerpVectors(from, to, e);
					controls.target.copy(CENTER);
					if (k < 1) requestAnimationFrame(step);
				};
				step();
			},
			sync: () => { drawWall(); targets(); }
		};
		api.sync();
		frame();

		return () => {
			cancelAnimationFrame(raf);
			io.disconnect();
			ro.disconnect();
			controls.dispose();
			renderer.dispose();
			hideTip();
			api = null;
		};
	});
</script>

<div class="card">
	<div class="head">
		<div>
			<div class="title">{mode === 'stay' ? 'Median ED stay in 3D: condition × acuity × gender' : 'Gender gap in 3D: who stays longer?'}</div>
			<div class="sub">
				{#if mode === 'stay'}
					Bar height = median stay. <span class="k" style:background={WOMEN}></span>women ·
					<span class="k" style:background={MEN}></span>men. Grey tile = too few visits to show.
				{:else}
					One bar per cell: <span class="k" style:background={WOMEN}></span>up = women stay longer ·
					<span class="k" style:background={MEN}></span>down = men stay longer. Height = size of the gap.
				{/if}
			</div>
		</div>
		<div class="ctrls" role="group" aria-label="3D view controls">
			<div class="seg">
				<button class:on={mode === 'stay'} onclick={() => (mode = 'stay')}>Stay</button>
				<button class:on={mode === 'gap'} onclick={() => (mode = 'gap')}>Gap</button>
			</div>
			<div class="seg">
				<button class:on={show === 'both'} onclick={() => (show = 'both')}>Both</button>
				<button class:on={show === 'f'} onclick={() => (show = 'f')}>Women</button>
				<button class:on={show === 'm'} onclick={() => (show = 'm')}>Men</button>
			</div>
			<div class="seg" aria-label="Camera">
				{#each [['angle', '3D'], ['front', 'Front'], ['side', 'Side'], ['top', 'Top']] as [v, l]}
					<button class:on={view === v} onclick={() => { view = v as typeof view; api?.view(view); }}>{l}</button>
				{/each}
			</div>
		</div>
	</div>

	<div class="stage3d" bind:this={host}>
		{#if failed}<p class="fallback">3D is not available in this browser. The 2D matrix above shows the same numbers.</p>{/if}
		<div class="hint" aria-hidden="true">Drag to rotate · scroll to zoom · hover a bar · click a bar to isolate that condition, then try Front</div>
	</div>

	<p class="foot">
		Women stay longer than men in <b>{kLonger.k} of {kLonger.n}</b> heart-condition × acuity cells.
		Same data as the 2D matrix; the 3D view lets you compare heights across rows and columns at once.
	</p>
</div>

<style>
	.card { background: #fff; border: 1px solid #e6ebf3; border-radius: 20px; padding: 20px 22px 16px; box-shadow: 0 10px 30px rgba(23, 43, 77, 0.06); }
	.head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
	.title { font-size: 1.1rem; font-weight: 700; }
	.sub { font-size: 0.8rem; color: #64748b; margin-top: 4px; }
	.k { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin: 0 3px 0 4px; vertical-align: -1px; }
	.ctrls { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
	.seg { display: inline-flex; border: 1px solid #cbd5e1; border-radius: 999px; overflow: hidden; }
	.seg button, .reset { font: inherit; font-size: 0.78rem; font-weight: 700; border: 0; background: #fff; color: #334155; padding: 5px 12px; cursor: pointer; }
	.seg button.on { background: #172b4d; color: #fff; }
	.reset { border: 1px solid #cbd5e1; border-radius: 999px; }
	.stage3d { position: relative; height: min(68vh, 620px); min-height: 380px; margin-top: 10px; border-radius: 14px; background: linear-gradient(#f8fafc, #fff); overflow: hidden; touch-action: none; }
	.stage3d :global(canvas) { display: block; cursor: grab; }
	.stage3d :global(.labels) { position: absolute; inset: 0; pointer-events: none; }
	.stage3d :global(.tick) { font-size: 11px; color: #64748b; }
	.stage3d :global(.axis) { font-size: 12px; font-weight: 800; color: #334155; white-space: nowrap; }
	.stage3d :global(.row) { font-size: 12px; font-weight: 800; color: #334155; white-space: nowrap; transform-origin: left; }
	.stage3d :global(.row.sel) { color: #2563eb; text-decoration: underline; }
	.hint { position: absolute; left: 12px; bottom: 10px; font-size: 0.72rem; color: #64748b; background: rgba(255, 255, 255, 0.85); padding: 3px 8px; border-radius: 999px; pointer-events: none; }
	.fallback { padding: 24px; color: #64748b; }
	.foot { margin: 10px 0 0; font-size: 0.82rem; color: #334155; }
</style>
