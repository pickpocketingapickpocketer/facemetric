# FaceMetric

A fully client-side facial-proportion analysis tool. Upload a front and a true side-profile
photo, place (or auto-detect and correct) anatomical landmark points, confirm them, and get
transparent, deterministic scores: a **population percentile** and the PSL number derived from
it, overall/front/profile harmony, symmetry, nine category scores, **face-shape classification
with haircut guidance**, and a plain-language **feature report**. Every number traces back to
the exact points you confirmed.

Created by [Viktor](https://github.com/pickpocketingapickpocketer).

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

1. **Guidelines** — a modern visual introduction to facial geometry, measurement limits,
   privacy, and the three-step method. Four transparent mosaic-dot frames step from profile
   to front-on while you scroll. The presentation lives in `css/landing.css` +
   `js/landing.js`, scoped under `.lp`; the generated image sequence lives in
   `assets/landing/` and swaps discretely with no morph or crossfade.
2. **Photos** — upload front + profile for the complete analysis, or just one for a partial
   analysis (scores renormalize over the available parts; the results flag what's missing).
   Each photo is auto-**straightened and cropped** on arrival (see *Framing* below), gets
   automated quality checks (face size, blur, exposure) and a foldaway shooting checklist;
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
7. **Details** — optionally add context for the four appearance factors geometry cannot see
   (coloring and contrast, hair, skin quality, eye-area extras). The interface explains that
   “Typical” is a safe neutral default and that these choices never change the measured ratios.
8. **Results** — a beginner-readable summary followed by an interactive measurement atlas.
   Every available ratio or angle is a button with an in-range/close/review state. Selecting
   one highlights the exact landmarks on the relevant photo, plots the value against the
   selected reference band, explains what the measurement means, and exposes the full trace
   and source on demand. PSL terminology gets its own plain-language scale explanation;
   weighting tables, confidence math, and raw calculations are retained under Advanced.

## Architecture

| File | Role |
|---|---|
| `js/landmarks.js` | Landmark definitions (names, instructions, MediaPipe seed indices, template coords) |
| `js/references.js` | Metric definitions, clinical + community reference ranges, weights, PSL models, sources |
| `js/geometry.js` | Pure 2-D geometry (distances, angles, similarity fit, roll correction) |
| `js/measure.js` | Deterministic measurement engine (front, profile, symmetry) |
| `js/plausibility.js` | Landmark sanity checks — the orderings every real face obeys |
| `js/scoring.js` | Score curve, categories, harmony blends, PSL mapping, confidence |
| `js/insights.js` | Unified rating (geometry base + bounded soft factors, stated as PSL and as a median-anchored 1–10), face-shape classifier, feature readouts |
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
  disagree on converting PSL to 1–10, so FaceMetric calculates one result — the position of
  the measurements in the population — and states it on both scales from that one number,
  instead of maintaining a second rating curve.
- The casual 1–10 figure is **not** the forum's `PSL + 2` shorthand. That shorthand is not
  rank-preserving: it puts the median face (PSL 4.0, the 50th percentile by definition) at
  6/10, so a below-median face used to be reported as "PSL 3.6, LTN" and "5.6/10" on the same
  card — below average and above average simultaneously. The 1–10 scale is now anchored on the
  same distribution as PSL: `ten = 5.0 + 1.25 × z`. 5.0/10 is the median face, 6.25 is the top
  16%, 7.5 the top 2%, 10/10 sits at +4 SD. Both scales are affine in the same *z*, so the
  tier label and the /10 cannot contradict each other, and each tier owns a fixed 1–10 window
  (LTN 3.75–5.0, MTN 5.0–6.25, HTN 6.25–7.5, chadlite 7.5+).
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

## Framing: what straightening a photo can and cannot fix

Every uploaded photo is levelled and cropped before anything is measured (`js/normalize.js`).
The two photos are **not** equivalent here, and the app says so on screen:

- **Front view.** Rotating the image corrects **roll** (head tipped toward a shoulder) exactly,
  because roll happens in the image plane. It cannot correct **yaw** (turned) or **pitch**
  (chin up or down): those turn the head around axes across the camera's line of sight, so the
  face is foreshortened and no 2-D rotation recovers it. Those photos need re-taking.
- **Side profile.** The useful case is the opposite. In a true 90° profile the camera looks
  along the head's left–right axis, which is exactly the axis **pitch** turns around, so
  "I was looking down" appears as an in-plane rotation and rotating the image really does put
  the head back on the level. The profile is levelled on the **Frankfort horizontal**
  (ear canal → under-eye rim), the same reference clinical photography uses. What it cannot fix
  is yaw: if the head was turned toward or away from the camera, it was never a true profile.

Framing is a precision and comfort feature, not a scoring one: `measure.js` already levels the
landmarks mathematically before measuring, so straightening the pixels does not move anyone's
score. What it buys is much more reliable landmark detection, easier placement by eye, and
overlays that sit on a level face. Auto-crop never resamples repeatedly: every adjustment
re-renders from the untouched original.

## How the rating is calibrated

The previous version averaged ~30 metric scores and pushed the result through
`1 + 7·(composite/100)^2.5`. That had two compounding problems: reference ranges are *ideal*
bands rather than population bands (so being "in range" scored 85–100 and most faces were in
range on most metrics), and averaging 30 weakly-related numbers is a central-limit machine that
collapses the spread. Every face came out in the same narrow band, and the tier table
compounded it by labelling PSL 4.5 "high-tier normie" — a full tier below the forum convention.

The rebuild works backwards from the community's own rarity convention. Looksmax rarity threads
put PSL 4 at the 50th percentile, 5 at 84.15%, 6 at 97.25% and 7 at 99.87%; those are exactly
Φ(0), Φ(1), Φ(2), Φ(3), so the scale is simply **PSL = 4 + z**. The engine therefore estimates
where a face sits in the population and reports that position:

1. **Population distributions** (`REFS.POP` in `references.js`) give every metric a mean and SD
   for ordinary adult faces, so deviation is measured in population SDs rather than in
   arbitrary range half-widths. Metrics become comparable to each other.
2. **Asymmetric ideal bands.** `pop.asym` weights the two sides of the ideal differently, so a
   chin slightly ahead of the meridian, a jaw wider than the "ideal" band or a strongly positive
   canthal tilt are no longer punished as hard as their recessed opposites.
3. **Per-metric z-scores** (`rating.js`). Running each metric's population distribution through
   its own scoring curve, by fixed-grid numerical integration, gives the mean and spread of that
   metric's score across ordinary faces; a live score is standardised against that.
4. **Failo weighting.** A below-average metric counts ×1.35, the community's "your worst feature
   is what people see" rule.
5. **Correlation-corrected aggregation.** Facial metrics are not independent, so the weighted
   mean is scaled by `√(rho + (1 − rho)·Σw²/(Σw)²)`. This is also what makes partial analyses
   (front only, profile only) come out right instead of silently mis-scaled.
5. **One-sided influence limiting.** Because scores are capped at 100, the best possible value of
   a metric is worth about +0.6 to +1.3 standardised, while a badly-placed landmark can produce
   −7. Left alone, twenty-eight good measurements and three bad ones average out below the
   median — which is exactly how a professional model's face once came back at the 48th
   percentile. Each contribution therefore passes through untouched down to −`uMax`, then bends
   smoothly (tanh) toward an asymptote at −`limitRatio × uMax`: no feature can cost more than
   ~2.5× what its best possible version could earn. Ordering is preserved everywhere, so a wrong
   measurement still ranks below a merely weak one — it just cannot outvote the rest of the face.
   Anything already flagged suspect (>4 population SD outside the ideal band) is dropped from the
   rating entirely and reported for checking.
6. **Quantile calibration** (`js/calibration.js`, generated). Per-metric scores are capped at
   100, which gives the aggregate a hard ceiling and a long lower tail, so reading it straight
   through a normal CDF would squash the whole top of the scale. A generated quantile table maps
   the raw aggregate onto a true normal z.

Tier bands follow the forum convention of one tier per PSL point with the normie range split:
LTN 3–4, MTN 4–5, HTN 5–6 (HHTN from 5.5), Chadlite 6–7, Chad 7+. An earlier table started HTN
at 5.5, which labelled an 89th-percentile face "mid-tier normie" while the same page reported it
as the top 12%.

## Landmark plausibility

A wrong result is far more often one misplaced point than a wrong formula, and a misplaced point
never announces itself — it produces a plausible-looking number that happens to be wrong. A
columella clicked in the nostril shadow turns a 105° nasolabial angle into 166°; cheekbone points
clicked on the highlight instead of the silhouette shrink the face width, which then inflates the
jaw ratio, breaks the fifths, and pushes the face-shape classifier off a diamond onto an oval.

`js/plausibility.js` checks the relations anatomy guarantees — which point is furthest forward,
what sits above what, which widths must exceed which — and reports failures **above** the
headline, naming the point to move and the measurements it breaks. Nothing there is a beauty
standard: if a check fails, a point is in the wrong place.

### Absolute scale, not just ordering

Ordering checks all pass while a feature is measured at half its real size, and that gap is how a
reported run lost about a full PSL point to misplaced landmarks with only one vague warning. The
**interpupillary distance is a 63 mm ruler present in every photo** (adult IPD varies remarkably
little), so every distance can be converted to millimetres and compared with Farkas adult ranges.
On the reported run that turns a shrug into instructions:

| measured | implied mm | adult range | what it actually was |
|---|---|---|---|
| eye fissure | 26.7 | 30–32 | auto-seeded canthi left inside the opening → `eyeSpacing` 1.24 |
| upper vermilion | 3.1 | 7–9 | labiale superius clicked at the lip line → `lipRatio` 0.34 |
| bigonial width | 126 | 100–110 | gonion points out on the masseter |

Because everything is scaled *by* the IPD, the checks are immune to photo zoom and cannot flag a
face for simply being large or small — the cases where the ratios are still right. They are
warnings, not verdicts: they say "check this before believing the number".

### Population coverage

`REFS.POP` needs figures for male, female **and** neutral. `popFor()` returns null for a missing
sex, and the rating used to drop those metrics without a word — so with the default `sex: neutral`,
fWHR, canthal tilt, jaw width and nasolabial were absent from every rating, including two of the
eight importance-3 metrics and the two features the community weights hardest. A face whose
strength *was* its jaw and eye tilt got rated on everything except its strengths (measured cost on
the reported case: 0.8 PSL). The neutral figures are now the pooled two-sex distribution,
`mean = (m+f)/2`, `sd = √(sd² + ((m−f)/2)²)`; a test fails if any metric with an importance weight
lacks figures for any sex, and `rating.population.noPopulation` reports anything unratable on the
page instead of in silence.

### Per-metric percentiles are ranks, not z-scores

A metric's score is a folded distance from the ideal capped at 100, so its distribution piles
against that ceiling. Reading `normCdf(z)` of it displayed an eye-spacing measurement 2.7
population SD from the mean as the **0th percentile** — a 1-in-20,000 claim for something nearer
1-in-100, on a panel whose whole job is to be checkable. The breakdown now reports the share of the
population the score actually beats, integrated on the same grid the statistics come from, with
mid-rank treatment for the mass pinned at 100.

## A formula bug worth recording

`noseProjection` computed a "modified Goode ratio" as the tip's perpendicular offset from the
nasion→subnasale line. Goode's own ratio is measured from the **alar crease**, which sits well
behind subnasale, so substituting subnasale rakes the reference line forward and under-reports
projection by roughly 0.14 — about three population SD, on every face measured. It made ordinary
noses read as severely under-projected and was one of the largest single sources of error in the
rating. It is replaced by the **nasofacial angle** (facial plane vs nasal dorsum, normal 30–40°),
which measures the same thing from four unambiguous extremes of the outline and has published
norms that match how it is actually computed.

Regenerate the tables after changing any population figure, ideal band, importance weight or
scoring constant:

```
node test/calibrate.js --emit      # rewrites js/calibration.js
node test/calibrate.js             # prints the distribution check
```

The check simulates a population and should reproduce the community anchors:

```
  percentile →  PSL        community anchor
    15.9%  →  3.05        target 3
      50%  →  4.02        target 4
    84.1%  →  5.05        target 5
    97.7%  →  6.01        target 6
   99.87%  →  7.18        target 7
```

The percentile is the honest output; PSL is a restatement of it (`PSL = 4 + z`), and the casual
1–10 figure is the same statement once more (`ten = 5.0 + 1.25 × z`, so 5.0/10 is the median
face). All three are only as good as the population estimates in `references.js` and the
landmarks you confirmed, both of which the UI exposes.

## Tests

```
node test/test.js        # measurement, scoring, rating, framing geometry
node test/e2e.js         # drives the real UI headlessly (Playwright)
node test/shots.js       # renders the flow screens to /tmp/fm-shots for design review
node test/calibrate.js   # rating calibration check
```
