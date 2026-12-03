# Cardiac Patients in the Emergency Department

**Website:** https://woochangshin98.github.io/cardiac-ed-visualization/

**CSCI 5609: Visualization · University of Minnesota Twin Cities · Fall 2026**
**Team The Outliers:** Woochang Shin, Sruti Paladugu, Ananya Nair

An interactive, scrollytelling website built on **MIMIC-IV-ED** (Beth Israel Deaconess Medical Center, 2011–2019).

> **Key question:** How does a cardiac patient's journey through the emergency department (ED) differ from everyone else's?

---

## What the website shows

The site follows one patient through three ED stages, then hands over to free exploration.

| Stage | Question | Visualization |
|---|---|---|
| 1 · Triage | How gender and reported pain affect triage acuity | **Linked Sankey + spider chart.** The Sankey runs group → gender → reported pain; the spider chart shows triage acuity 1–5. Click any node or ribbon to redraw the spider chart for that slice. An animated pain distribution then shifts from women to men. |
| 2 · ED stay | Who stays longer? | **Stay matrix.** Rows are heart conditions, columns are acuity levels, and each cell is split into women and men. Color shows median stay first, then the women − men gap. |
| 3 · Disposition | Admitted or sent home? | **Linked views.** Stay length for admitted vs. discharged patients, plus a condition map (median stay × admission rate) that shows women and men as separate marks. Click a condition to follow it. |
| 4 · Explore | Your turn | **Linked dashboard.** A sticky filter bar (group, acuity, disposition, gender) drives four views that update together. |

**Interactions**

- A global **Gender** switch (All / Women / Men) re-runs every chart.
- A key-terms bar stays pinned at the top and changes with each stage.
- A walking patient leads into each stage.
- Hover any mark for exact values and sample sizes.

**Colors** are colorblind-safe: sequential scales use a single hue, and diverging scales run from purple to orange.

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
├── svelte-app/                           # The website (SvelteKit)
│   ├── src/routes/+page.svelte           # Page: hero, three stages, explorer
│   ├── src/lib/story/                    # Scrollytelling scenes and charts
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

---

## Definitions and limitations

| Term | Meaning |
|---|---|
| Cardiac visit | ED stay with ≥ 1 diagnosis title matching heart-related keywords |
| Condition group | MI / ischemia, heart failure, arrhythmia, other cardiovascular, chest pain / symptoms. A visit matching several groups is assigned to the most specific one (in that order). |
| Acuity | Triage level, 1 (most urgent) to 5 |
| Pain | Patient-reported score at triage, 0–10 |
| ED stay | Hours from ED arrival to departure |
| Disposition | Admitted, sent home, or other (transfer, left without being seen, …) |

- The cardiac definition is **keyword-based and exploratory**, not clinically validated. Chest pain does not confirm heart disease.
- MIMIC-IV-ED records only arrival and departure, so **waiting time to see a provider cannot be measured**. The site shows total ED stay instead.
- Gender is the sex recorded in MIMIC (female / male).
- All results are descriptive associations, not causes.

---

*Created for CSCI 5609: Visualization, University of Minnesota Twin Cities. For exploratory visualization only, not clinical decision-making.*
