<!--
  3D patient room: Sruti's patient glyph idea, stood up in three dimensions.
  One woman + one man figure per patient group (aggregated cube only, nothing patient-level).
  Purpose: walk through an ED and compare female vs male cardiac patients, condition by condition.
    heart beat speed   = median heart rate at triage   (one beat every 60 / bpm seconds)
    heart colour       = median triage acuity (grouped median, 1 = most urgent): darker red = more urgent
    mouth              = median reported pain (0 = smile ... 10 = deep frown)
    IV bag             = % admitted to the hospital, filled like a phone battery with the % written inside
    pants colour       = median ED stay (light → dark green, same hue as the stay matrix)
    trail behind feet  = median ED stay again, so the top view reads as a bar chart
  Camera: drag to orbit, scroll to zoom, presets (Overview / Faces / Top = stay bar chart),
  click a figure and the camera walks up to that group.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import * as THREE from 'three';
	import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
	import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
	import { ALL, NON_CARDIAC, CARDIAC_ALL, fmt1, pct, getCell, DEFAULT_FILTERS, type Cube } from '#lib/cube.ts';
	import { showTip, hideTip } from '#lib/tooltip.svelte.ts';
	import { reduceMotion } from './story.ts';
	import { startHands, ACTION_LABEL, type HandAction } from './handGestures.ts';

	// tour: scroll step from the story (0 overview … 5 trail, 6 = free exploring); null = free from the start
	let { cube, tour = null }: { cube: Cube; tour?: number | null } = $props();
	const MODES = ['overview', 'heart', 'acuity', 'face', 'admit', 'stay', 'free'] as const;
	type Mode = (typeof MODES)[number];
	const mode = $derived<Mode>(tour == null ? 'free' : MODES[Math.max(0, Math.min(MODES.length - 1, tour))]);
	const free = $derived(mode === 'free');
	const embedded = $derived(tour != null); // inside a StoryScene: fill the sticky panel, no side table

	const label = (g: string) => (g === CARDIAC_ALL ? 'All cardiac' : g === 'MI / ischemia' ? 'Myocardial infarction (MI)' : g);
	const short = (g: string) =>
		g === CARDIAC_ALL ? 'All cardiac' : g.replace(' / ischemia', '').replace(' / symptoms', '').replace('Other cardiovascular', 'Other CV');

	type G = { hr: number | null; acu: number | null; pain: number | null; stay: number | null; adm: number | null };
	/** Grouped (interpolated) median of the acuity levels 1-5, so close groups are not all rounded to "2". */
	const medianAcuity = (counts: number[]) => {
		const tot = counts.reduce((a, b) => a + b, 0);
		if (!tot) return null;
		let cum = 0;
		for (let i = 0; i < counts.length; i++) {
			if (counts[i] && cum + counts[i] >= tot / 2) return i + 1 - 0.5 + (tot / 2 - cum) / counts[i];
			cum += counts[i];
		}
		return null;
	};
	const stats = (g: string, s: string): G => {
		const c = getCell(cube, { ...DEFAULT_FILTERS, group: g, gender: s });
		const counts = ['1', '2', '3', '4', '5'].map((a) => getCell(cube, { ...DEFAULT_FILTERS, group: g, gender: s, acuity: a })?.n ?? 0);
		const d = c?.dispo.map((v) => v ?? 0) ?? [];
		const dt = d.reduce((x, y) => x + y, 0);
		return {
			hr: c?.vitals?.heartrate?.median ?? null,
			acu: medianAcuity(counts),
			pain: c?.pain.median ?? null,
			stay: c?.los.median ?? null,
			adm: dt ? d[0] / dt : null
		};
	};
	const groups = $derived([NON_CARDIAC, CARDIAC_ALL, ...cube.meta.dim_values.group.filter((g) => ![ALL, NON_CARDIAC, CARDIAC_ALL].includes(g))]);
	const data = $derived(groups.map((g) => ({ g, f: stats(g, 'Female'), m: stats(g, 'Male') })));
	const base = $derived(data.find((d) => d.g === NON_CARDIAC)!);

	let chosen = $state<string | null>(null);
	const cur = $derived(data.find((d) => d.g === chosen) ?? null);
	let view = $state<'overview' | 'faces' | 'top' | 'focus'>('overview');
	let host: HTMLDivElement;
	let failed = $state(false);
	// phones: fewer floating labels so the small 3D view stays readable
	let phone = $state(false);
	$effect(() => {
		const mq = window.matchMedia('(max-width: 860px)');
		const on = () => (phone = mq.matches);
		on();
		mq.addEventListener('change', on);
		return () => mq.removeEventListener('change', on);
	});
	let api: {
		view: (v: 'overview' | 'faces' | 'top') => void;
		focus: (i: number) => void;
		mark: () => void;
		walk: (i: number, yaw: number) => void;
		tour: (m: Mode) => void;
		talk: (i: number | null) => void;
	} | null = null;

	// ---------- ER walk-through (doctor's view), driven by hand gestures or the keyboard ----------
	let walkIdx = $state<number | null>(null);
	let yawStep = 0;
	let talking = $state(false);
	let camState = $state<'off' | 'loading' | 'on' | 'error'>('off');
	let camErr = $state('');
	let seen = $state<HandAction | null>(null);
	let lastAct = $state<HandAction | null>(null);
	let video: HTMLVideoElement;
	let stopHands: (() => void) | null = null;

	function act(a: HandAction) {
		lastAct = a;
		const n = data.length;
		if (a === 'exit') {
			walkIdx = null; talking = false; yawStep = 0;
			api?.talk(null);
			api?.view('overview');
			return;
		}
		if (walkIdx == null) {
			const i = data.findIndex((d) => d.g === chosen);
			walkIdx = i >= 0 ? i : 1;
			yawStep = 0;
		} else if (a === 'left') { walkIdx = Math.max(0, walkIdx - 1); yawStep = 0; }
		else if (a === 'right') { walkIdx = Math.min(n - 1, walkIdx + 1); yawStep = 0; }
		else if (a === 'turnLeft') yawStep = Math.max(-2, yawStep - 1);
		else if (a === 'turnRight') yawStep = Math.min(2, yawStep + 1);
		if (a === 'talk') talking = !talking;
		else if (a === 'left' || a === 'right') talking = false;
		chosen = data[walkIdx].g;
		api?.walk(walkIdx, yawStep * 0.6);
		api?.talk(talking ? walkIdx : null);
	}

	async function toggleCam() {
		if (camState === 'on' || camState === 'loading') {
			stopHands?.(); stopHands = null; camState = 'off'; seen = null;
			return;
		}
		camState = 'loading'; camErr = '';
		try {
			stopHands = await startHands(video, act, (x) => (seen = x));
			camState = 'on';
			if (walkIdx == null) enterWalk(); // step into the ER in front of the current group
		} catch (e) {
			stopHands?.(); stopHands = null;
			camState = 'error';
			camErr = (e as Error)?.name === 'NotAllowedError' ? 'Camera permission was blocked. Use the buttons or keys instead.' : 'Could not start the camera. Use the buttons or keys instead.';
		}
	}
	function enterWalk() {
		const i = data.findIndex((d) => d.g === chosen);
		walkIdx = i >= 0 ? i : 1;
		yawStep = 0;
		chosen = data[walkIdx].g;
		api?.walk(walkIdx, 0);
	}
	const leaveWalk = () => { walkIdx = null; talking = false; yawStep = 0; api?.talk(null); };

	$effect(() => {
		chosen;
		api?.mark();
	});
	$effect(() => {
		const m = mode;
		if (m !== 'free') leaveWalk();
		api?.tour(m);
	});

	// visual mappings (same as the 2D glyph)
	const urgentRGB = (acu: number | null) => {
		if (acu == null) return new THREE.Color('#cbd5e1');
		const t = Math.max(0, Math.min(1, (2.6 - acu) / 0.9)); // median acuity 2.6+ -> light pink, 1.7 -> dark red
		const a = [254, 224, 210], b = [165, 15, 21];
		return new THREE.Color(`rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`);
	};
	const urgentCSS = (u: number | null) => '#' + urgentRGB(u).getHexString();
	// pants: median ED stay on the stay-matrix greens (4 h light → 7.5 h dark)
	const STAY_LO = 4, STAY_HI = 7.5;
	const GREENS = ['#f7fcf5', '#c7e9c0', '#74c476', '#238b45', '#00441b'];
	const stayRGB = (h: number | null) => {
		if (h == null) return new THREE.Color('#cbd5e1');
		const t = Math.max(0, Math.min(1, (h - STAY_LO) / (STAY_HI - STAY_LO))) * (GREENS.length - 1);
		const i = Math.min(GREENS.length - 2, Math.floor(t));
		return new THREE.Color(GREENS[i]).lerp(new THREE.Color(GREENS[i + 1]), t - i);
	};
	const stayCSS = (h: number | null) => '#' + stayRGB(h).getHexString();
	const STAY_SCALE = 0.55; // scene units per hour of stay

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
		const camera = new THREE.PerspectiveCamera(36, W() / H(), 0.1, 200);
		const controls = new OrbitControls(camera, renderer.domElement);
		controls.enableDamping = true;
		controls.minDistance = 3;
		controls.maxDistance = 40;
		controls.maxPolarAngle = Math.PI / 2.02;

		scene.add(new THREE.HemisphereLight(0xffffff, 0xdbe4f0, 1.9));
		const sun = new THREE.DirectionalLight(0xffffff, 1.4);
		sun.position.set(5, 12, 10);
		scene.add(sun);

		// layout: groups along x, woman left / man right, trails run back (-z)
		const GW = 2.3, PAIR = 0.6;
		const nG = data.length;
		const xOf = (i: number) => (i - (nG - 1) / 2) * GW;
		const maxStay = 9;
		const backZ = -maxStay * STAY_SCALE - 0.6;

		// floor + hour lines for the trails
		const floor = new THREE.Mesh(
			new THREE.PlaneGeometry(nG * GW + 1, -backZ + 2.4),
			new THREE.MeshStandardMaterial({ color: 0xf1f5f9 })
		);
		floor.rotation.x = -Math.PI / 2;
		floor.position.z = backZ / 2 + 0.6;
		scene.add(floor);
		const tag = (text: string, cls: string) => {
			const d = document.createElement('div');
			d.className = cls;
			d.textContent = text;
			return new CSS2DObject(d);
		};
		const lineMat = new THREE.LineBasicMaterial({ color: 0xcbd5e1 });
		const ticks: CSS2DObject[] = [];
		const leftX = xOf(0) - GW / 2, rightX = xOf(nG - 1) + GW / 2;
		for (const h of [2, 4, 6, 8]) {
			const z = -h * STAY_SCALE - 0.25;
			scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(leftX, 0.01, z), new THREE.Vector3(rightX, 0.01, z)]), lineMat));
			const o = tag(`${h} h`, "tick");
			o.position.set(rightX + 0.5, 0, z);
			scene.add(o);
			ticks.push(o);
		}

		// the ER: back wall with a sign, curtains between the bays
		const wall = new THREE.Mesh(new THREE.PlaneGeometry(nG * GW + 1, 3.2), new THREE.MeshStandardMaterial({ color: 0xe6edf6 }));
		wall.position.set(0, 1.6, backZ - 0.6);
		scene.add(wall);
		const sign = tag('EMERGENCY DEPARTMENT', 'ersign');
		sign.position.set(0, 2.9, backZ - 0.55);
		scene.add(sign);
		const curtainMat = new THREE.MeshStandardMaterial({ color: 0x9cc3e6, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
		const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8 });
		for (let i = 0; i < nG - 1; i++) {
			const cx = xOf(i) + GW / 2;
			const c = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.9), curtainMat);
			c.rotation.y = Math.PI / 2;
			c.position.set(cx, 1.15, -0.9);
			scene.add(c);
			const rail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 2.2), railMat);
			rail.position.set(cx, 2.12, -0.9);
			scene.add(rail);
		}

		// shared geometries
		const legGeo = new THREE.CylinderGeometry(0.075, 0.07, 0.7, 12);
		legGeo.translate(0, 0.35, 0);
		const womanBody = new THREE.CylinderGeometry(0.17, 0.33, 0.82, 20);
		const manBody = new THREE.CapsuleGeometry(0.23, 0.42, 6, 16);
		const headGeo = new THREE.SphereGeometry(0.22, 24, 18);
		const eyeGeo = new THREE.SphereGeometry(0.026, 8, 8);
		const browGeo = new THREE.BoxGeometry(0.07, 0.013, 0.012);
		const heartShape = new THREE.Shape();
		heartShape.moveTo(0, -0.1);
		heartShape.bezierCurveTo(-0.13, -0.02, -0.12, 0.09, -0.05, 0.09);
		heartShape.bezierCurveTo(-0.02, 0.09, 0, 0.07, 0, 0.05);
		heartShape.bezierCurveTo(0, 0.07, 0.02, 0.09, 0.05, 0.09);
		heartShape.bezierCurveTo(0.12, 0.09, 0.13, -0.02, 0, -0.1);
		const heartGeo = new THREE.ExtrudeGeometry(heartShape, { depth: 0.03, bevelEnabled: false });
		const skin = new THREE.MeshStandardMaterial({ color: 0xf1c7a3, roughness: 0.8 });
		const dark = new THREE.MeshStandardMaterial({ color: 0x1e293b });
		const hairF = new THREE.MeshStandardMaterial({ color: 0x4b3621 });
		const hairM = new THREE.MeshStandardMaterial({ color: 0x2b1d12 });
		const trackMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0 });
		const BAG_H = 0.5;
		const poleGeo = new THREE.CylinderGeometry(0.012, 0.012, 2.1, 8);
		const poleMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8 });
		const bagGeo = new THREE.BoxGeometry(0.24, BAG_H, 0.08);
		const bagMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.55, depthWrite: false });
		const bagEdge = new THREE.EdgesGeometry(bagGeo);
		const bagEdgeMat = new THREE.LineBasicMaterial({ color: 0x334155 });
		const bagFillGeo = new THREE.BoxGeometry(0.21, BAG_H - 0.02, 0.06);
		bagFillGeo.translate(0, (BAG_H - 0.02) / 2, 0); // grows up from the bottom of the bag
		const fluidMat = new THREE.MeshBasicMaterial({ color: 0x1d4ed8 });

		type Fig = { root: THREE.Group; chest: THREE.Group; heart: THREE.Mesh; s: G; gi: number; sex: 'f' | 'm'; phase: number; pick: THREE.Object3D[]; val: CSS2DObject; trailEnd: number };
		const figs: Fig[] = [];
		const rings: THREE.Mesh[] = [];

		data.forEach((d, gi) => {
			(['f', 'm'] as const).forEach((sex) => {
				const s = sex === 'f' ? d.f : d.m;
				const root = new THREE.Group();
				root.position.set(xOf(gi) + (sex === 'f' ? -PAIR : PAIR), 0, 0);
				scene.add(root);
				const pick: THREE.Object3D[] = [];
				const add = (m: THREE.Mesh, parent: THREE.Object3D = root) => {
					parent.add(m);
					m.userData = { gi, sex };
					pick.push(m);
					return m;
				};
				// legs
				// pants colour = median ED stay
				const pantsMat = new THREE.MeshStandardMaterial({ color: stayRGB(s.stay), roughness: 0.7 });
				const l1 = add(new THREE.Mesh(legGeo, pantsMat)); l1.position.x = -0.1;
				const l2 = add(new THREE.Mesh(legGeo, pantsMat)); l2.position.x = 0.1;
				// chest
				const chest = new THREE.Group();
				chest.position.y = 1.1;
				root.add(chest);
				// shirt = sex only (pink = female, light blue = male), kept light so the heart colour stands out
				const bodyMat = new THREE.MeshStandardMaterial({ color: sex === 'f' ? 0xf7c6d9 : 0xb7d4f0, roughness: 0.75 });
				add(new THREE.Mesh(sex === 'f' ? womanBody : manBody, bodyMat), chest);
				// heart (beats) on the front of the chest
				// heart colour = median acuity, beat speed = median heart rate
				const hc = urgentRGB(s.acu);
				const heart = add(new THREE.Mesh(heartGeo, new THREE.MeshStandardMaterial({ color: hc, emissive: hc, emissiveIntensity: 0.2 })), chest);
				heart.position.set(0, 0.08, sex === 'f' ? 0.25 : 0.235);
				// head + face
				const head = add(new THREE.Mesh(headGeo, skin));
				head.position.y = 1.78;
				// eyes and brows also follow pain: round eyes + relaxed brows at 0,
				// squinted "-_-" eyes + brows pulled down toward the middle at 10
				const pk = Math.max(0, Math.min(1, (s.pain ?? 0) / 10));
				for (const dir of [-1, 1]) {
					const eye = new THREE.Mesh(eyeGeo, dark);
					eye.position.set(dir * 0.075, 1.82, 0.2);
					eye.scale.set(1 + 0.5 * pk, 1 - 0.75 * pk, 1);
					root.add(eye);
					const brow = new THREE.Mesh(browGeo, dark);
					brow.position.set(dir * 0.078, 1.875 - 0.012 * pk, 0.205);
					brow.rotation.z = dir * 0.55 * pk; // inner ends drop as pain rises
					root.add(brow);
				}
				// mouth: smile (pain 0) -> frown (pain 10)
				const bend = s.pain == null ? 0 : 0.06 - (s.pain / 10) * 0.12;
				const curve = new THREE.QuadraticBezierCurve3(
					new THREE.Vector3(-0.08, 1.71, 0.195),
					new THREE.Vector3(0, 1.71 - bend, 0.225),
					new THREE.Vector3(0.08, 1.71, 0.195)
				);
				root.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.014, 6, false), dark));
				// hair
				if (sex === 'f') {
					const h = new THREE.Mesh(new THREE.SphereGeometry(0.245, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), hairF);
					h.position.set(0, 1.8, -0.03);
					h.rotation.x = -0.35;
					root.add(h);
				} else {
					const h = new THREE.Mesh(new THREE.SphereGeometry(0.232, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.4), hairM);
					h.position.set(0, 1.79, -0.02);
					h.rotation.x = -0.25;
					root.add(h);
				}
				// one IV pole between the pair (T-bar), each patient's bag hangs on their side;
				// the bag's fill = % admitted to the hospital
				const toward = sex === 'f' ? 1 : -1; // direction of the bay centre
				const bx = toward * (PAIR - 0.16);
				if (sex === 'f') {
					const pole = new THREE.Mesh(poleGeo, poleMat);
					pole.position.set(PAIR, 1.05, -0.12);
					root.add(pole);
					const bar = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.02, 0.02), poleMat);
					bar.position.set(PAIR, 2.08, -0.12);
					root.add(bar);
				}
				const bagShell = add(new THREE.Mesh(bagGeo, bagMat));
				bagShell.position.set(bx, 1.78, 0.02);
				const edges = new THREE.LineSegments(bagEdge, bagEdgeMat);
				edges.position.copy(bagShell.position);
				root.add(edges);
				const fill = Math.max(0.02, s.adm ?? 0);
				const bagFill = add(new THREE.Mesh(bagFillGeo, fluidMat));
				bagFill.scale.y = fill;
				bagFill.position.set(bx, 1.78 - BAG_H / 2, 0.02);
				const bp = document.createElement('div');
				bp.className = 'bagpct';
				bp.textContent = s.adm != null ? pct(s.adm) : '–';
				const bpo = new CSS2DObject(bp);
				bpo.position.set(bx, 1.78, 0.08);
				root.add(bpo);
				// stay trail behind the feet
				const track = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, maxStay * STAY_SCALE), trackMat);
				track.position.set(0, 0.01, -(maxStay * STAY_SCALE) / 2 - 0.25);
				root.add(track);
				if (s.stay != null) {
					const len = Math.min(maxStay, s.stay) * STAY_SCALE;
					const trail = add(
						new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, len), new THREE.MeshStandardMaterial({ color: sex === 'f' ? 0x5e3c99 : 0xe66101 }))
					);
					trail.position.set(0, 0.04, -len / 2 - 0.25);
				}
				// value label used by the guided tour (shows what the highlighted cue means, in numbers)
				const vd = document.createElement('div');
				vd.className = 'val ' + sex;
				const val = new CSS2DObject(vd);
				val.visible = false;
				root.add(val);
				const trailEnd = -(s.stay != null ? Math.min(maxStay, s.stay) * STAY_SCALE : 0) - 0.25;
				figs.push({ root, chest, heart, s, gi, sex, phase: Math.random() * 6, pick, val, trailEnd });
			});
			// group label + selection ring
			const o = tag(short(d.g), d.g === NON_CARDIAC ? 'grp base' : 'grp');
			o.position.set(xOf(gi), 0, 0.75);
			scene.add(o);
			const ring = new THREE.Mesh(
				new THREE.RingGeometry(0.95, 1.08, 40),
				new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0, side: THREE.DoubleSide })
			);
			ring.rotation.x = -Math.PI / 2;
			ring.position.set(xOf(gi), 0.02, 0);
			scene.add(ring);
			rings.push(ring);
		});

		// camera moves
		const CENTER = new THREE.Vector3(0, 0.1, -2.2);
		const PRESETS = {
			overview: { pos: new THREE.Vector3(2, 6.5, 12.5), tgt: CENTER },
			faces: { pos: new THREE.Vector3(0, 1.5, 15.5), tgt: new THREE.Vector3(0, 1.1, -1) },
			top: { pos: new THREE.Vector3(0, 17, -1.3), tgt: new THREE.Vector3(0, 0, -1.4) }
		};
		// narrow (phone) views step the camera back so the whole row of bays fits
		const fit = (pos: THREE.Vector3, tgt: THREE.Vector3) => {
			const k = Math.max(1, 1.6 / Math.max(0.3, camera.aspect));
			return pos.clone().sub(tgt).multiplyScalar(k).add(tgt);
		};
		camera.position.copy(fit(PRESETS.overview.pos, PRESETS.overview.tgt));
		controls.target.copy(PRESETS.overview.tgt);
		let fly = 0;
		const flyTo = (pos: THREE.Vector3, tgt: THREE.Vector3) => {
			cancelAnimationFrame(fly);
			const p0 = camera.position.clone(), t0v = controls.target.clone(), t0 = performance.now(), dur = reduceMotion() ? 1 : 900;
			const step = () => {
				const k = Math.min(1, (performance.now() - t0) / dur), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
				camera.position.lerpVectors(p0, pos, e);
				controls.target.lerpVectors(t0v, tgt, e);
				if (k < 1) fly = requestAnimationFrame(step);
			};
			step();
		};

		let heartBoost = 1;
		// animation: hearts beat at the median heart rate
		let raf = 0, visible = false;
		const still = reduceMotion();
		const clock = new THREE.Clock();
		function frame() {
			raf = requestAnimationFrame(frame);
			controls.update();
			if (!visible) return;
			const t = clock.getElapsedTime();
			if (!still)
				for (const f of figs) {
					if (f.s.hr) {
						const ph = ((t * f.s.hr) / 60 + f.phase) % 1;
						const k = 1 + 0.45 * Math.exp(-((ph - 0.08) ** 2) / 0.004) + 0.2 * Math.exp(-((ph - 0.3) ** 2) / 0.004);
						f.heart.scale.setScalar(k * heartBoost);
					}
				}
			rings.forEach((r) => {
				const m = r.material as THREE.MeshBasicMaterial;
				m.opacity += ((r.userData.on ? 0.9 : 0) - m.opacity) * 0.15;
			});
			renderer.render(scene, camera);
			labels.render(scene, camera);
		}
		const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting), { threshold: 0.05 });
		io.observe(host);

		// hover + click
		const ray = new THREE.Raycaster();
		const ptr = new THREE.Vector2();
		const pickables = figs.flatMap((f) => f.pick);
		const pick = (e: PointerEvent) => {
			const r = renderer.domElement.getBoundingClientRect();
			ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
			ray.setFromCamera(ptr, camera);
			return ray.intersectObjects(pickables)[0]?.object;
		};
		const onMove = (e: PointerEvent) => {
			const o = pick(e);
			if (!o) { hideTip(); renderer.domElement.style.cursor = 'grab'; return; }
			renderer.domElement.style.cursor = 'pointer';
			const { gi, sex } = o.userData;
			const d = data[gi], s: G = sex === 'f' ? d.f : d.m;
			showTip(e, [
				`${label(d.g)} · ${sex === 'f' ? 'female' : 'male'}`,
				`♥ Median heart rate ${s.hr ?? '–'} bpm · median acuity ${fmt1(s.acu)}`,
				`Median pain ${s.pain ?? '–'} / 10`,
				`Median ED stay ${fmt1(s.stay)} h · ${s.adm != null ? pct(s.adm) : '–'} admitted`,
				'Click to walk up to this group'
			]);
		};
		let down = { x: 0, y: 0 };
		const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
		const onUp = (e: PointerEvent) => {
			if (!free || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return; // a drag, not a click
			const o = pick(e);
			if (!o) return;
			const gi = o.userData.gi as number;
			leaveWalk();
			chosen = data[gi].g;
			api?.focus(gi);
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
				view = v;
				ticks.forEach((o) => (o.visible = v !== 'faces'));
				flyTo(fit(PRESETS[v].pos, PRESETS[v].tgt), PRESETS[v].tgt);
			},
			focus: (gi) => {
				view = 'focus';
				const x = xOf(gi);
				flyTo(new THREE.Vector3(x + 1.4, 2.4, 5.4), new THREE.Vector3(x, 1.1, -0.8));
			},
			mark: () => rings.forEach((r, i) => (r.userData.on = data[i].g === chosen)),
			walk: (i, yaw) => {
				view = 'focus';
				ticks.forEach((o) => (o.visible = false));
				const x = xOf(i), R = 4.8;
				flyTo(new THREE.Vector3(x + Math.sin(yaw) * R, 1.75, Math.cos(yaw) * R - 0.3), new THREE.Vector3(x, 1.15, -0.3));
			},
			talk: () => {},
			tour: (m) => {
				controls.enabled = m === 'free';
				sign.visible = !(m === 'heart' || m === 'acuity' || m === 'face' || m === 'admit' || m === 'stay');
				heartBoost = m === 'heart' || m === 'acuity' ? 2 : 1;
				ticks.forEach((o) => (o.visible = m === 'free' || m === 'overview'));
				for (const f of figs) {
					const el = f.val.element;
					const s = f.s;
					f.val.visible = m === 'heart' || m === 'acuity' || m === 'face' || m === 'stay';
					el.textContent =
						m === 'heart' ? `♥ ${s.hr ?? '–'} bpm` :
						m === 'acuity' ? `acuity ${fmt1(s.acu)}` :
						m === 'face' ? `pain ${s.pain ?? '–'}` :
						m === 'stay' ? `stay ${fmt1(s.stay)} h` : '';
					if (m === 'stay') f.val.position.set(0, 0.2, 0.35);
					else f.val.position.set(0, m === 'heart' || m === 'acuity' ? 1.45 : 2.2, 0.25);
				}
				// each tour step frames three bays side by side
				const at = (i: number) => xOf(i);
				if (m === 'overview' || m === 'free') flyTo(fit(PRESETS.overview.pos, PRESETS.overview.tgt), PRESETS.overview.tgt);
				else if (m === 'heart') flyTo(new THREE.Vector3(at(4), 1.3, 6.2), new THREE.Vector3(at(4), 1.15, 0)); // MI, heart failure, arrhythmia …
				else if (m === 'acuity') flyTo(new THREE.Vector3(at(2), 1.3, 6.2), new THREE.Vector3(at(2), 1.15, 0));
				else if (m === 'face') flyTo(new THREE.Vector3(at(2), 1.9, 6.6), new THREE.Vector3(at(2), 1.55, 0));
				else if (m === 'admit') flyTo(new THREE.Vector3(at(2), 1.6, 6.8), new THREE.Vector3(at(2), 1.35, 0));
				else if (m === 'stay') flyTo(new THREE.Vector3(at(5), 1.1, 6.8), new THREE.Vector3(at(5), 0.75, 0)); // arrhythmia, other CV, chest pain
				view = 'overview';
			}
		};
		// keyboard fallback for the walk-through
		const onKey = (e: KeyboardEvent) => {
			if (!visible || !free || (e.target as HTMLElement)?.closest?.('input, textarea, select')) return;
			const k = e.key.toLowerCase();
			const map: Record<string, HandAction> = { arrowleft: 'left', arrowright: 'right', a: 'turnLeft', d: 'turnRight', t: 'talk', escape: 'exit' };
			if (map[k]) { e.preventDefault(); act(map[k]); }
		};
		window.addEventListener('keydown', onKey);
		api.mark();
		api.tour(mode);
		frame();

		return () => {
			cancelAnimationFrame(raf);
			cancelAnimationFrame(fly);
			io.disconnect();
			ro.disconnect();
			controls.dispose();
			renderer.dispose();
			hideTip();
			window.removeEventListener('keydown', onKey);
			stopHands?.();
			api = null;
		};
	});

	const pick = (g: string) => {
		leaveWalk();
		chosen = g;
		const i = data.findIndex((d) => d.g === g);
		api?.focus(i);
	};
</script>

<div class="card" class:embedded class:freemode={free}>
	<div class="head">
		<div>
			<div class="title">Walk the ER: a female and a male patient for each heart condition</div>
			<div class="legend">
				<span class:hl={mode === 'heart'}><b>♥ Heart beat</b> = median heart rate</span>
				<span class:hl={mode === 'acuity'}><b>♥ Heart colour</b> = median acuity (darker = more urgent) <i class="ramp"></i></span>
				<span class:hl={mode === 'face'}><b>Face</b> = median pain (smile &amp; round eyes 0 → frown &amp; squint 10)</span>
				<span class:hl={mode === 'admit'}><b>IV bag</b> = % admitted (fills like a battery) <i class="k" style:background="#1d4ed8"></i></span>
				<span class:hl={mode === 'stay'}><b>Pants colour</b> = median ED stay <i class="ramp green"></i> {STAY_LO} → {STAY_HI}+ h</span>
				<span><b>Shirt</b> = sex only <i class="k" style:background="#f7c6d9"></i>female <i class="k" style:background="#b7d4f0"></i>male</span>
				<span><b>Trail behind</b> = ED stay again (top view = bar chart) <i class="k" style:background="#5e3c99"></i>female <i class="k" style:background="#e66101"></i>male</span>
			</div>
		</div>
		{#if free}
		<div class="seg" role="group" aria-label="Camera">
			{#each [['overview', 'Overview'], ['faces', 'Faces'], ['top', 'Top: stay']] as [v, l]}
				<button class:on={view === v} onclick={() => { leaveWalk(); api?.view(v as 'overview' | 'faces' | 'top'); }}>{l}</button>
			{/each}
		</div>
		{/if}
	</div>

	<div class="layout" class:tourmode={!free}>
		<div class="stage3d" class:quiet={phone && mode !== 'admit'} bind:this={host}>
			{#if failed}<p class="fallback">3D is not available in this browser.</p>{/if}
			{#if walkIdx != null}
				<div class="doc">🩺 Doctor's view · in front of <b>{short(data[walkIdx].g)}</b>{#if lastAct} · last: {ACTION_LABEL[lastAct]}{/if}</div>
			{/if}
 			{#if walkIdx != null && talking}
				{@const d = data[walkIdx]}
				<div class="bubble" role="status">
					<div class="bt">💬 {label(d.g)}</div>
					{#each [['♀ Female', d.f], ['♂ Male', d.m]] as [who, x]}
						{@const g = x as G}
						<div><b>{who}:</b> "My pain is {g.pain ?? '–'}/10 and my heart beats {g.hr ?? '–'} bpm. I was triaged at acuity {fmt1(g.acu)}, stayed {fmt1(g.stay)} h, and {g.adm != null ? pct(g.adm) : '–'} of us were admitted."</div>
					{/each}
				</div>
			{/if}
			<div class="cambox" class:show={camState === 'on' || camState === 'loading'}>
				<video bind:this={video} class="cam" muted playsinline aria-label="Your webcam (processed on this computer only)"></video>
				<div class="seen">{camState === 'loading' ? 'Starting camera…' : seen ? ACTION_LABEL[seen] : 'Show a gesture'}</div>
			</div>
			{#if free}<div class="hint" aria-hidden="true">Drag to walk around · scroll to zoom · hover a patient · click to walk up to a group</div>{/if}
		</div>

		{#if free && !embedded}
		<aside class="detail">
			<div class="chips" role="group" aria-label="Pick a group">
				{#each data as d}
					<button class:on={chosen === d.g} onclick={() => pick(d.g)}>{short(d.g)}</button>
				{/each}
			</div>
			{#if cur}
				<div class="dh">{label(cur.g)} <span>vs non-cardiac</span></div>
				<table>
					<thead><tr><th></th><th>Female</th><th>Male</th><th class="b">Non-c. F / M</th></tr></thead>
					<tbody>
						<tr><th>♥ Heart rate</th><td>{cur.f.hr ?? '–'}</td><td>{cur.m.hr ?? '–'}</td><td class="b">{base.f.hr ?? '–'} / {base.m.hr ?? '–'}</td></tr>
						<tr><th>Median acuity</th>
							<td><i class="sw" style:background={urgentCSS(cur.f.acu)}></i>{fmt1(cur.f.acu)}</td>
							<td><i class="sw" style:background={urgentCSS(cur.m.acu)}></i>{fmt1(cur.m.acu)}</td>
							<td class="b">{fmt1(base.f.acu)} / {fmt1(base.m.acu)}</td></tr>
						<tr><th>Median pain</th><td>{cur.f.pain ?? '–'}</td><td>{cur.m.pain ?? '–'}</td><td class="b">{base.f.pain ?? '–'} / {base.m.pain ?? '–'}</td></tr>
						<tr><th>ED stay (h)</th><td><i class="sw" style:background={stayCSS(cur.f.stay)}></i>{fmt1(cur.f.stay)}</td><td><i class="sw" style:background={stayCSS(cur.m.stay)}></i>{fmt1(cur.m.stay)}</td><td class="b">{fmt1(base.f.stay)} / {fmt1(base.m.stay)}</td></tr>
						<tr><th>Admitted</th><td>{cur.f.adm != null ? pct(cur.f.adm) : '–'}</td><td>{cur.m.adm != null ? pct(cur.m.adm) : '–'}</td><td class="b">{base.f.adm != null ? pct(base.f.adm) : '–'} / {base.m.adm != null ? pct(base.m.adm) : '–'}</td></tr>
					</tbody>
				</table>
				<button class="back" onclick={() => { leaveWalk(); chosen = null; api?.view('overview'); }}>← Back to overview</button>
			{:else}
				<p class="pickme">Pick a group (or click a patient) and the camera walks up to it. Try <b>Myocardial infarction</b>: the man's IV bag is fuller (more admitted), while the woman reports more pain.</p>
				<p class="pickme">Switch to <b>Top: stay</b> and the trails become a bar chart of ED stay.</p>
			{/if}
		</aside>
		{/if}
	</div>
	{#if free}
		<div class="walkbar">
		<button class="cambtn" class:on={camState === 'on'} onclick={toggleCam}>
			{camState === 'on' ? '■ Stop camera' : camState === 'loading' ? 'Starting…' : '📷 Walk the ER with hand gestures'}
		</button>
		<div class="gest">
			<span>✋ talk</span><span>👈 👉 move</span><span>✌️ turn left</span><span>👍 turn right</span><span>✊ step back</span>
		</div>
		<div class="pad" role="group" aria-label="Walk without a camera">
			<button onclick={() => act('left')} title="Move left (←)">◀</button>
			<button onclick={() => act('turnLeft')} title="Turn left (A)">⟲</button>
			<button onclick={() => act('talk')} title="Talk (T)">💬</button>
			<button onclick={() => act('turnRight')} title="Turn right (D)">⟳</button>
			<button onclick={() => act('right')} title="Move right (→)">▶</button>
			<button onclick={() => act('exit')} title="Step back (Esc)">✕</button>
		</div>
		<div class="note">{camErr || 'No camera? Use ← → to move, A / D to turn, T to talk, Esc to step back. Video stays on your computer.'}</div>
	</div>
	{/if}

</div>

<style>
	.card { background: #fff; border: 1px solid #e6ebf3; border-radius: 20px; padding: 20px 22px 16px; box-shadow: 0 10px 30px rgba(23, 43, 77, 0.06); }
	.head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
	.title { font-size: 1.1rem; font-weight: 700; }
	.legend { display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: 0.78rem; color: #475569; margin-top: 6px; max-width: 860px; }
	.legend b { color: #172b4d; }
	.ramp.green { background: linear-gradient(90deg, #f7fcf5, #c7e9c0, #74c476, #238b45, #00441b) !important; }
	.ramp { display: inline-block; width: 46px; height: 9px; border-radius: 3px; vertical-align: -1px; margin-left: 4px; background: linear-gradient(90deg, rgb(254, 224, 210), rgb(165, 15, 21)); }
	.k { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin: 0 3px 0 6px; vertical-align: -1px; }
	.seg { display: inline-flex; border: 1px solid #cbd5e1; border-radius: 999px; overflow: hidden; }
	.seg button { font: inherit; font-size: 0.78rem; font-weight: 700; border: 0; background: #fff; color: #334155; padding: 6px 13px; cursor: pointer; }
	.seg button.on { background: #172b4d; color: #fff; }
	.layout { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 14px; margin-top: 10px; }
	.stage3d { position: relative; height: min(56vh, 480px); min-height: 340px; border-radius: 14px; background: linear-gradient(#eef3f9, #fff); overflow: hidden; touch-action: none; }
	.stage3d :global(canvas) { display: block; cursor: grab; }
	.stage3d :global(.labels) { position: absolute; inset: 0; pointer-events: none; }
	.stage3d :global(.tick) { font-size: 11px; color: #64748b; white-space: nowrap; }
	.stage3d :global(.grp) { font-size: 12px; font-weight: 800; color: #172b4d; white-space: nowrap; background: rgba(255, 255, 255, 0.85); padding: 1px 6px; border-radius: 6px; }
	.stage3d :global(.grp.base) { color: #64748b; }
	.hint { position: absolute; left: 12px; bottom: 10px; font-size: 0.72rem; color: #64748b; background: rgba(255, 255, 255, 0.85); padding: 3px 8px; border-radius: 999px; pointer-events: none; }
	.fallback { padding: 24px; color: #64748b; }
	.stage3d :global(.ersign) { font-size: 13px; font-weight: 900; letter-spacing: 0.12em; color: #fff; background: #b91c1c; padding: 4px 12px; border-radius: 6px; white-space: nowrap; }
	.bubble { position: absolute; z-index: 5; left: 12px; bottom: 36px; max-width: min(440px, calc(100% - 24px)); font-size: 0.8rem; line-height: 1.5; color: #172b4d; background: #fff; border: 2px solid #172b4d; border-radius: 14px; padding: 8px 12px; box-shadow: 0 6px 18px rgba(23, 43, 77, 0.18); }
	.bubble .bt { font-weight: 800; margin-bottom: 2px; }
	.doc { position: absolute; z-index: 5; left: 12px; top: 10px; font-size: 0.78rem; color: #172b4d; background: rgba(255, 255, 255, 0.92); border: 1px solid #cbd5e1; padding: 4px 10px; border-radius: 999px; }
	.cambox { position: absolute; z-index: 5; right: 10px; top: 10px; width: 168px; display: none; border-radius: 10px; overflow: hidden; border: 2px solid #172b4d; background: #000; }
	.cambox.show { display: block; }
	.cam { display: block; width: 100%; transform: scaleX(-1); }
	.seen { font-size: 0.72rem; font-weight: 700; color: #fff; background: #172b4d; padding: 3px 8px; text-align: center; }
	.walkbar { margin-top: 10px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; font-size: 0.78rem; color: #475569; }
	.cambtn { font: inherit; font-size: 0.82rem; font-weight: 800; border: 0; background: #2563eb; color: #fff; border-radius: 999px; padding: 7px 14px; cursor: pointer; }
	.cambtn.on { background: #b91c1c; }
	.gest { display: flex; flex-wrap: wrap; gap: 4px 10px; }
	.gest span { background: #f1f5f9; border-radius: 6px; padding: 2px 7px; }
	.pad { display: inline-flex; gap: 4px; }
	.pad button { font: inherit; font-size: 0.85rem; width: 32px; height: 30px; border: 1px solid #cbd5e1; background: #fff; border-radius: 8px; cursor: pointer; }
	.note { flex-basis: 100%; color: #64748b; }
	.detail { font-size: 0.84rem; color: #334155; }
	.chips { display: flex; flex-wrap: wrap; gap: 6px; }
	.chips button { font: inherit; font-size: 0.76rem; font-weight: 700; border: 1px solid #cbd5e1; background: #fff; color: #334155; border-radius: 999px; padding: 4px 10px; cursor: pointer; }
	.chips button.on { background: #2563eb; border-color: #2563eb; color: #fff; }
	.dh { font-weight: 800; font-size: 1rem; margin: 14px 0 6px; color: #172b4d; }
	.dh span { font-weight: 600; font-size: 0.8rem; color: #64748b; }
	table { width: 100%; border-collapse: collapse; font-size: 0.8rem; }
	th, td { text-align: left; padding: 5px 4px; border-bottom: 1px solid #eef2f7; white-space: nowrap; }
	thead th { font-size: 0.72rem; color: #64748b; }
	td.b { color: #94a3b8; }
	.sw { display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 4px; vertical-align: -1px; }
	.back { margin-top: 10px; font: inherit; font-size: 0.78rem; font-weight: 700; border: 1px solid #cbd5e1; background: #fff; border-radius: 999px; padding: 5px 12px; cursor: pointer; }
	.pickme { margin: 12px 0 0; line-height: 1.55; }
	@media (max-width: 900px) { .layout { grid-template-columns: 1fr; } }
	.stage3d.quiet :global(.bagpct) { display: none; }
	@media (max-width: 860px) {
		/* phone: keep the 3D view big; during the tour show only the legend line being explained */
		.card.embedded.freemode .legend { display: none; }
		.card.embedded { height: auto; }
		.card.embedded .layout .stage3d { height: 340px; min-height: 0; flex: none; }
		.card.embedded .layout { flex: none; }
		.card.embedded .walkbar .note { display: none; }
		.card.embedded .seg button { padding: 4px 9px; font-size: 0.72rem; }
		.card.embedded .layout { margin-top: 6px; }
		.stage3d :global(.grp) { font-size: 9.5px; padding: 0 3px; }
		.stage3d :global(.val) { font-size: 10px; padding: 1px 4px; }
		.stage3d :global(.tick) { display: none; }
		.stage3d :global(.ersign) { font-size: 9px; padding: 2px 6px; }
		.hint { display: none; }
		.card.embedded .title { font-size: 0.9rem; }
		.card.embedded .legend { font-size: 0.7rem; gap: 2px 8px; }
		.card.embedded:not(.freemode) .legend span:not(.hl) { display: none; }
		.walkbar { font-size: 0.7rem; }
		.gest { display: none; }
		.cambox { width: 110px; }
	}
	.layout.tourmode { grid-template-columns: 1fr; }
	.card.embedded { border: 0; box-shadow: none; padding: 0; height: 100%; display: flex; flex-direction: column; border-radius: 0; }
	.card.embedded .layout { flex: 1; min-height: 0; grid-template-columns: 1fr; }
	.card.embedded .stage3d { height: 100%; min-height: 0; }
	.card.embedded .walkbar { margin-top: 8px; gap: 6px 10px; }
	.card.embedded .note { font-size: 0.72rem; }
	.legend span { padding: 1px 6px; border-radius: 6px; transition: background 0.3s; }
	.legend span.hl { background: #ffe9a6; box-shadow: 0 0 0 2px #ffcc33; }
	.stage3d :global(.bagpct) { font-size: 10px; font-weight: 900; color: #0f172a; background: rgba(255, 255, 255, 0.85); padding: 0 3px; border-radius: 4px; white-space: nowrap; }
	.stage3d :global(.val) { font-size: 12px; font-weight: 800; white-space: nowrap; padding: 2px 7px; border-radius: 999px; background: #fff; border: 2px solid; }
	.stage3d :global(.val.f) { color: #5e3c99; border-color: #5e3c99; }
	.stage3d :global(.val.m) { color: #b34d00; border-color: #e66101; }
</style>
