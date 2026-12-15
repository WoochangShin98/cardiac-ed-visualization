# Cardiac Patients in the Emergency Department

**Website:** https://woochangshin98.github.io/cardiac-ed-visualization/

**CSCI 5609: Visualization · University of Minnesota Twin Cities · Fall 2026**
**Team The Outliers:** Woochang Shin, Sruti Paladugu, Ananya Nair

An interactive, scrollytelling website built on **MIMIC-IV-ED** (Beth Israel Deaconess Medical Center, 2011–2019).

> **Key question:** How does a cardiac patient's journey through the emergency department (ED) differ from everyone else's?

---

## What the website shows

An animated intro (two patients, chest pain, the ambulance ride, arrival at the ED) leads into the title page. The story then follows the patient through three ED stages, summarises them, and ends in a 3D ER that you can walk through with hand gestures.

| Part | Question | Visualization |
|---|---|---|
| Intro | Who are we following? | **Scroll-driven animation** of a female and a male patient arriving at the ED (optional sound). |
| 1 · Triage | How do gender and reported pain relate to triage acuity? | **Linked Sankey + dumbbell chart.** The Sankey runs group → gender → pain, and its columns can be reordered. Click a node or ribbon to see the acuity 1–5 shares for that slice: one dot for cardiac, one for non-cardiac. A pain bar chart then switches from female to male as you scroll. |
| 2 · ED stay | Who stays longer? | **Stay matrix.** Rows are heart conditions and columns are acuity levels. Each cell is split ♀ / ♂. Colour shows median stay first, then the female − male gap, and key cells are outlined. A **dumbbell chart** follows, comparing female vs. male stay by condition. A **condition map** plots median stay against admission rate. |
| 3 · Disposition | Admitted or sent home? | **Box plots** of stay by acuity for admitted vs. discharged patients, with axes fitted to the data. |
| Summary | What did the journey show? | Three cards, one per stage, with the key numbers. |
| Finale · Step into the ER | See the whole ER at once | **3D patient glyphs** (Three.js). Each bay holds one female and one male figure per group. You can walk the ER from the doctor's point of view using **webcam hand gestures** (see below). |
| 4 · Explore | Your turn | **Linked dashboard.** A sticky filter bar (group, acuity, disposition, gender) drives four views that update together. |

### 3D patient glyphs

| Visual cue | Data |
|---|---|
| Heart beat speed | Median heart rate at triage |
| Chest breathing speed | Median respiratory rate |
| Mouth (smile → frown) | Mean reported pain (0–10) |
| Body colour (light → dark red) | Share triaged urgent (acuity 1–2) |
| Trail behind the feet | Median ED stay (purple = female, orange = male) |

### Camera-based interaction

| Gesture | Action | Keyboard |
|---|---|---|
| ✋ Open palm | Talk to the patients in front of you | `T` |
| 👈 / 👉 Point left / right | Walk to the next bay | `←` / `→` |
| ✌️ Victory | Turn left | `A` |
| 👍 Thumbs up | Turn right | `D` |
| ✊ Fist | Step back to the overview | `Esc` |

- Hand tracking uses **MediaPipe Gesture Recognizer** and runs entirely in the browser. Webcam video is never uploaded or stored.
- You can also drag to orbit, scroll to zoom, and use the camera presets: **Overview**, **Faces**, and **Top** (the trails become a bar chart of stay).
- Without a camera, the on-screen buttons and keyboard keys do the same things.

### Other interactions

- A global **Gender** switch (All / Women / Men) re-runs every story chart.
- A slim progress bar shows how far through the journey you are. A small walking patient follows your scroll.
- Each stage has key-term definitions and highlighted key messages.
- Hover any mark for exact values and sample sizes.

**Colours** are colourblind-safe: sequential scales use a single hue, and female/male use purple/orange throughout.

---

## Repository structure

```text
.
├── src/                                  # Python data pipeline (run locally with MIMIC access)
│   ├── config.py                         # Paths (MIMIC_ED_DIR, MIMIC_HOSP_DIR) and cardiac categories
│   ├── profile_cardiac_demographics.py   # Step 1: cardiac cohort
│   ├── create_non_cardiac_cohort.py      # Step 2: non-cardiac comparison cohort
│   ├── prepare_q1_visualization_data.py  # Step 3: one encounter-level table (local only)
│   ├── build_web_aggregates.py           # Step 4: aggregated JSON for the website
│   └── make_synthetic_data.py            # Fake data for testing without MIMIC
├── svelte-app/                           # The website (SvelteKit + Svelte 5)
│   ├── src/routes/+page.svelte           # Page: intro, title, three stages, summary, 3D ER, explorer
│   ├── src/lib/story/                    # Scrollytelling scenes and charts
│   │   ├── IntroScenes.svelte, Mascot.svelte      # Opening animation
│   │   ├── SankeyDumbbell.svelte, MorphChart.svelte  # Stage 1
│   │   ├── StayMatrix.svelte, GenderDumbbell.svelte, ConditionMap.svelte  # Stage 2
│   │   ├── SplitChart.svelte             # Stage 3
│   │   ├── PatientRoom3D.svelte          # 3D ER (Three.js)
│   │   └── handGestures.ts               # Webcam gestures (MediaPipe)
│   ├── src/lib/components/               # Explorer charts and filter bar
│   └── static/data/ed_cube.json          # Aggregated data used by the site (no patient-level rows)
├── .github/workflows/                    # Builds and deploys the site to GitHub Pages
└── README.md
```

---

## Run the website locally

You do not need MIMIC access for this. The aggregated data file is already in the repository.

Requirements: [Node.js](https://nodejs.org) (LTS) and Git.

```powershell
git clone https://github.com/WoochangShin98/cardiac-ed-visualization.git
cd cardiac-ed-visualization\svelte-app
npm install
npm run dev
```

Open **http://localhost:5173**. Press `Ctrl+C` to stop.

For the hand-gesture walk-through, allow camera access when the browser asks. The camera works on `localhost` and on the HTTPS site. The first start downloads the gesture model, so it can take a few seconds.

**Deployment:** every push to `main` is built by GitHub Actions and published to GitHub Pages.

---

## Rebuild the data from MIMIC-IV-ED

Only users with credentialed PhysioNet access to MIMIC-IV-ED can run these steps.

### 1. Set up Python and point to the MIMIC files

The `ed` folder must contain `edstays.csv.gz`, `triage.csv.gz` and `diagnosis.csv.gz`.

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install pandas numpy
$env:MIMIC_ED_DIR = "C:\path\to\mimic-iv-ed-2.2\ed"
$env:MIMIC_HOSP_DIR = "C:\path\to\mimic-iv\hosp"   # optional, adds age
```

### 2. Run the pipeline from the repository root

```powershell
python src/profile_cardiac_demographics.py
python src/create_non_cardiac_cohort.py
python src/prepare_q1_visualization_data.py
python src/build_web_aggregates.py              # -> svelte-app/static/data/ed_cube.json
```

### Without MIMIC access

```powershell
python src/make_synthetic_data.py
python src/build_web_aggregates.py --input data/synthetic_q1_ed_experience.csv
```

This writes **fake** numbers into `ed_cube.json`. Never commit that version. Restore the real file with `git restore svelte-app/static/data/ed_cube.json`.

---

## Privacy and data use

MIMIC-IV-ED is a credentialed dataset governed by the PhysioNet Credentialed Health Data Use Agreement.

- This repository contains **no raw MIMIC files and no patient-level data**. `.gitignore` blocks `data/*` and `*.csv`.
- The website loads **only** `ed_cube.json`, which holds group-level summaries (counts, quantiles, histograms).
- Groups with fewer than **11** visits are hidden. They appear as hatched cells or are marked "hidden".
- **All counts are rounded to the nearest 10**, so hidden values cannot be recovered by subtraction.
- Raw or patient-level MIMIC data was never uploaded to online AI tools.
- **Webcam video is processed only in the viewer's browser.** It is never sent, recorded or stored.

---

## Definitions and limitations

| Term | Meaning |
|---|---|
| Cardiac visit | ED stay with ≥ 1 diagnosis title matching heart-related keywords |
| Condition group | MI / ischemia, heart failure, arrhythmia, other cardiovascular, chest pain / symptoms. A visit matching several groups is assigned to the most specific one, in that order. |
| Acuity | Triage level, 1 (most urgent) to 5 |
| Pain | Patient-reported score at triage, 0–10 |
| ED stay | Hours from ED arrival to departure |
| Disposition | Admitted, sent home, or other (transfer, left without being seen, …) |

- The cardiac definition is **keyword-based and exploratory**, not clinically validated. Chest pain does not confirm heart disease.
- MIMIC-IV-ED records only arrival and departure, so **waiting time to see a provider cannot be measured**. The site shows total ED stay instead.
- Gender is the sex recorded in MIMIC (female / male).
- The 3D figures and mascots stand for groups of visits, not individual patients.
- All results are descriptive associations, not causes.

---

## Acknowledgements

- **Data:** Johnson, A., Bulgarelli, L., Pollard, T., Celi, L. A., Mark, R., & Horng, S. MIMIC-IV-ED (version 2.2). PhysioNet. https://doi.org/10.13026/5ntk-km72
- **Libraries:** [SvelteKit](https://svelte.dev), [Three.js](https://threejs.org), [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/gesture_recognizer), [LayerChart](https://layerchart.com)
- All illustrations (patients, ambulance, ED, 3D figures) were drawn in code by the team.

---

*Created for CSCI 5609: Visualization, University of Minnesota Twin Cities. For exploratory visualization only, not clinical decision-making.*
