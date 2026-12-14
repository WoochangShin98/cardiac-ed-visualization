/**
 * Webcam hand-gesture control (MediaPipe Gesture Recognizer, runs fully in the browser:
 * video frames never leave the viewer's computer).
 *
 *   open palm / wave      -> 'talk'   (hear from the patients in front of you)
 *   point left / right    -> 'left' / 'right'  (walk to the next group)
 *   victory (two fingers) -> 'turnLeft'        (walk around the group)
 *   thumbs up             -> 'turnRight'
 *   closed fist           -> 'exit'   (step back to the overview)
 *
 * A gesture must be held for a few frames before it fires, then there is a short cool-down,
 * so one movement of the hand gives one step.
 */
export type HandAction = 'talk' | 'left' | 'right' | 'turnLeft' | 'turnRight' | 'exit';

const VERSION = '0.10.14';
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';

// In the raw (un-mirrored) webcam image the viewer's left hand side appears on the image's right.
const RAW_RIGHT_IS_VIEWER_LEFT = true;

type P = { x: number; y: number };
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);

/** Index finger out, the other three folded, pointing sideways. */
function pointing(lm: P[]): 'left' | 'right' | null {
	const w = lm[0];
	const out = (tip: number, pip: number) => dist(lm[tip], w) > dist(lm[pip], w) * 1.12;
	if (!out(8, 6) || out(12, 10) || out(16, 14) || out(20, 18)) return null;
	const dx = lm[8].x - lm[5].x, dy = lm[8].y - lm[5].y;
	if (Math.abs(dx) < Math.abs(dy) * 1.2 || Math.abs(dx) < 0.05) return null;
	const imageRight = dx > 0;
	return imageRight === RAW_RIGHT_IS_VIEWER_LEFT ? 'left' : 'right';
}

const NAMED: Record<string, HandAction> = {
	Open_Palm: 'talk',
	Victory: 'turnLeft',
	Thumb_Up: 'turnRight',
	Closed_Fist: 'exit'
};

export const ACTION_LABEL: Record<HandAction, string> = {
	talk: '✋ Talk',
	left: '👈 Move left',
	right: '👉 Move right',
	turnLeft: '✌️ Turn left',
	turnRight: '👍 Turn right',
	exit: '✊ Step back'
};

export async function startHands(
	video: HTMLVideoElement,
	onAction: (a: HandAction) => void,
	onSeen: (a: HandAction | null) => void
): Promise<() => void> {
	const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, facingMode: 'user' }, audio: false });
	video.srcObject = stream;
	video.muted = true;
	video.playsInline = true;
	await video.play();

	const { FilesetResolver, GestureRecognizer } = await import('@mediapipe/tasks-vision');
	const files = await FilesetResolver.forVisionTasks(WASM);
	let rec: InstanceType<typeof GestureRecognizer>;
	try {
		rec = await GestureRecognizer.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' }, runningMode: 'VIDEO', numHands: 1 });
	} catch {
		rec = await GestureRecognizer.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' }, runningMode: 'VIDEO', numHands: 1 });
	}

	let raf = 0, stopped = false, last = -1;
	let cand: HandAction | null = null, held = 0, coolUntil = 0;
	const HOLD = 5, COOL = 1100;

	const loop = () => {
		if (stopped) return;
		raf = requestAnimationFrame(loop);
		if (video.readyState < 2 || video.currentTime === last) return;
		last = video.currentTime;
		const now = performance.now();
		const r = rec.recognizeForVideo(video, now);
		let act: HandAction | null = null;
		const lm = r.landmarks?.[0];
		if (lm) {
			act = pointing(lm);
			if (!act) {
				const g = r.gestures?.[0]?.[0];
				if (g && g.score > 0.6) act = NAMED[g.categoryName] ?? null;
			}
		}
		onSeen(act);
		if (act && act === cand) held++;
		else { cand = act; held = act ? 1 : 0; }
		if (cand && held >= HOLD && now > coolUntil) {
			onAction(cand);
			coolUntil = now + COOL;
			held = 0;
		}
	};
	loop();

	return () => {
		stopped = true;
		cancelAnimationFrame(raf);
		stream.getTracks().forEach((t) => t.stop());
		video.srcObject = null;
		rec.close();
	};
}
