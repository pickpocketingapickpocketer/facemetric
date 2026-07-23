# FaceMetric

A fully client-side facial-proportion analysis tool. Upload a front and a true side-profile
photo, place (or auto-detect and correct) anatomical landmark points, confirm them, and get
transparent, deterministic scores: overall/front/profile harmony, symmetry, nine category
scores, an experimental **PSL 1–8 rating** (measured geometry sets a strict base, self-graded
soft factors — hair, skin, coloring/contrast, eye-area extras — shift it by at most one
PSL point total, and the optional 1–10 equivalent is derived from the same score),
**face-shape classification with
haircut guidance**, and a plain-language **feature report** — every number traceable to the
exact points you confirmed.

Created by [Viktor](https://github.com/pickpocketingapickpocketer).

## Live website

Use FaceMetric at:

https://pickpocketingapickpocketer.github.io/facemetric/

The site is hosted by GitHub Pages. All photo processing still happens locally in the
visitor's browser; photos are not uploaded to GitHub or any application server.

## Run it

Open `index.html` in a browser. Manual mode works fully offline; **Automatic** and **Hybrid**
modes load the MediaPipe Face Landmarker model from a CDN once (your photos never leave the
machine — all processing is local).

Recommended: serve the folder to avoid any file:// quirks:

```
cd ~/Desktop/facemetric && python3 -m http.server 8080
# → http://localhost:8080
```

## Workflow

1. **Guidelines** — how to shoot suitable photos (distance, lighting, expression, no filters).
2. **Photos** — upload front + profile for the complete analysis, or just one for a partial
   analysis (scores renormalize over the available parts; the results flag what's missing).
   Automated quality checks (resolution, blur, exposure) plus an honesty checklist per photo;
   both feed the analysis-confidence score. Optional extra photos (opposite profile, 3/4,
   smile, basal) can be attached as visual reference.
3. **Mode** — Automatic / **Hybrid (recommended)** / Manual, plus reference model
   (clinical vs community) and sex-typical range set.
4. **Front points** (30, incl. optional) and **5. Profile points** (17) — guided one at a
   time with plain-language instructions, schematic diagram highlight, common mistakes,
   template-based position prediction, zoom/pan, magnifier, sub-pixel keyboard nudging,
   undo/redo, per-point confirmation.
6. **Review** — both landmark maps with centerline/thirds/fifths/E-line/angle overlays,
   missing-point and plausibility warnings. Nothing is calculated until you confirm.
7. **Details** — grade the four soft factors geometry can't see (coloring & contrast,
   hair, skin quality, eye-area extras) on labelled bands; "Typical" everywhere is neutral.
8. **Results** — one PSL rating card (plus a proportional 1–10 equivalent) with a full build-up
   table, face shape + haircut guidance, feature report, category scores; every metric row
   expands into the full calculation (raw distances → formula → reference range → deviation
   → score → confidence). Edit points or soft grades afterwards and recalculate; changed
   scores are highlighted.

## Architecture

| File | Role |
|---|---|
| `js/landmarks.js` | Landmark definitions (names, instructions, MediaPipe seed indices, template coords) |
| `js/references.js` | Metric definitions, clinical + community reference ranges, weights, PSL models, sources |
| `js/geometry.js` | Pure 2-D geometry (distances, angles, similarity fit, roll correction) |
| `js/measure.js` | Deterministic measurement engine (front, profile, symmetry) |
| `js/scoring.js` | Score curve, categories, harmony blends, PSL mapping, confidence |
| `js/insights.js` | Unified PSL rating (geometry base + bounded soft factors + proportional 1–10 equivalent), face-shape classifier, feature readouts |
| `js/quality.js` | Image-quality statistics + shooting checklists |
| `js/detect.js` | MediaPipe Face Landmarker integration (auto seeds) |
| `js/editor.js` | Precision canvas point editor |
| `js/app.js` | Workflow state machine, wizard, review, results dashboard, export |

`geometry/measure/scoring/references/landmarks` are UMD-style and Node-testable.

## Tests

```
node test/test.js    # measurement + scoring engine (synthetic faces, invariances)
NODE_PATH=... node test/e2e.js   # full browser workflow via Playwright (see file header)
```

## Honesty notes

- The PSL-style output is labeled what it is: *an experimental community-style estimate,
  not a scientifically validated attractiveness score*. There is no single official PSL
  formula; the three selectable models document their weights in full. Forum sources also
  disagree on converting PSL to 1–10, so FaceMetric calculates one PSL result and derives
  its secondary 1–10 display proportionally (`PSL × 1.25`) instead of maintaining a second
  rating curve.
- Clinical ranges cite their conventions (Farkas, Ricketts, Powell & Humphreys,
  Legan & Burstone / Arnett, González-Ulloa, Goode); community ranges cite Looksmax
  guide threads. The two disagree in places (e.g. jaw width) — that disagreement is
  surfaced, not averaged away.
- Photo-only approximations (hairline, Frankfort plane without the orbitale point,
  gonial angle via tragion) are flagged per metric and reduce its confidence.
- Pose handling: head roll (tilt) is corrected exactly by rotating the geometry to the
  eye line. Head yaw (a turned face) cannot be corrected from one 2-D photo — it is
  detected via the eye-width mismatch, warned about at review and on the results page,
  and the symmetry score is computed pose-adjusted (lateral components half-weighted,
  confidence reduced) instead of reporting pose as fake asymmetry.
- Nothing 3-D/skeletal is invented from 2-D photos; anything needing cephalometric
  imaging is reported as out of scope.
