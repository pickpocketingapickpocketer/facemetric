/* FaceMetric — Node sanity tests for the measurement & scoring engine.
 * Run: node test/test.js
 */
'use strict';
const MEASURE = require('../js/measure.js');
const SCORE = require('../js/scoring.js');
const REFS = require('../js/references.js');

let failures = 0;
function ok(cond, msg) {
  if (cond) console.log('  ✓ ' + msg);
  else { failures++; console.error('  ✗ FAIL: ' + msg); }
}

function pt(x, y, conf) { return { x, y, conf: conf == null ? 0.95 : conf }; }

/* Synthetic near-average front face (px, roughly 3.17 px/mm). */
function frontFace() {
  return {
    f_trichion: pt(500, 100), f_glabella: pt(500, 306), f_nasion: pt(500, 330),
    f_pupil_L: pt(400, 340), f_pupil_R: pt(600, 340),
    f_endo_L: pt(450, 341), f_endo_R: pt(550, 341),
    f_exo_L: pt(353, 334), f_exo_R: pt(647, 334),
    f_lidtop_L: pt(400, 325), f_lidtop_R: pt(600, 325),
    f_lidbot_L: pt(400, 356.7), f_lidbot_R: pt(600, 356.7),
    f_zygion_L: pt(283, 480), f_zygion_R: pt(717, 480),
    f_alare_L: pt(446, 521), f_alare_R: pt(554, 521),
    f_subnasale: pt(500, 521.6),
    f_cheilion_L: pt(416, 600), f_cheilion_R: pt(584, 600),
    f_ls: pt(500, 566), f_stomion: pt(500, 591.6), f_li: pt(500, 624),
    f_menton: pt(500, 730.8),
    f_gonion_L: pt(346, 660), f_gonion_R: pt(654, 660),
    f_browpeak_L: pt(390, 265), f_browpeak_R: pt(610, 265),
    f_temple_L: pt(307, 300), f_temple_R: pt(693, 300)
  };
}

/* Synthetic profile, nose facing image-left (px, ~3 px/mm). */
function profileFace() {
  return {
    p_tragion: pt(700, 340), p_orbitale: pt(600, 345),
    p_trichion: pt(430, 100), p_glabella: pt(355, 300), p_nasion: pt(370, 330),
    p_pronasale: pt(285, 465), p_columella: pt(325, 490), p_subnasale: pt(360, 505),
    p_ls: pt(352, 545), p_li: pt(360, 590), p_sublabiale: pt(392, 620),
    p_pogonion: pt(378, 660), p_menton: pt(400, 715), p_gonion: pt(640, 640),
    p_exo: pt(430, 350), p_cervical: pt(560, 740), p_neck: pt(575, 800)
  };
}

console.log('— measurement engine —');
const bundle = MEASURE.measureAll(
  { points: frontFace(), imgW: 1000, imgH: 1000 },
  { points: profileFace(), imgW: 1000, imgH: 1000, faceDir: 'left' }
);

const M = bundle.metrics;
let allFinite = true, metricCount = 0;
for (const id in M) {
  const m = M[id];
  if (m.missing && m.missing.length) { console.error('  missing points for ' + id + ': ' + m.missing); allFinite = false; continue; }
  metricCount++;
  if (!isFinite(m.value)) { console.error('  non-finite value for ' + id); allFinite = false; }
  if (!(m.confidence > 0 && m.confidence <= 1)) { console.error('  bad confidence for ' + id + ': ' + m.confidence); allFinite = false; }
  if (!m.trace || !m.trace.length) { console.error('  no trace for ' + id); allFinite = false; }
}
ok(allFinite, 'all ' + metricCount + ' metrics computed, finite, with traces and confidences');
ok(metricCount === Object.keys(REFS.METRICS).length, 'every defined metric produced (' + metricCount + '/' + Object.keys(REFS.METRICS).length + ')');

ok(Math.abs(M.thirdsDeviation.value) < 1.0, 'near-equal thirds → small deviation (' + M.thirdsDeviation.value + ')');
ok(Math.abs(M.eyeSpacing.value - 1.0) < 0.06, 'eye spacing ≈ 1.0 (' + M.eyeSpacing.value + ')');
ok(Math.abs(M.esr.value - 0.46) < 0.01, 'ESR ≈ 0.46 (' + M.esr.value + ')');
ok(M.canthalTilt.value > 2 && M.canthalTilt.value < 7, 'canthal tilt positive & plausible (' + M.canthalTilt.value + '°)');
ok(Math.abs(M.lowerThirdRatio.value - 0.335) < 0.02, 'lower-third ratio ≈ 1/3 (' + M.lowerThirdRatio.value + ')');
ok(Math.abs(M.jawZygRatio.value - 0.71) < 0.02, 'jaw/cheek ratio ≈ 0.71 (' + M.jawZygRatio.value + ')');
ok(M.convexity.value > 160 && M.convexity.value < 180, 'facial convexity plausible (' + M.convexity.value + '°)');
ok(M.gonial.value > 100 && M.gonial.value < 140, 'gonial estimate plausible (' + M.gonial.value + '°)');
ok(M.elineUpper.value < 0, 'upper lip behind E-line (' + M.elineUpper.value + '% LFH)');
ok(bundle.symmetry.available && bundle.symmetry.score > 90, 'symmetric synthetic face → symmetry score > 90 (' + bundle.symmetry.score + ')');

// Roll invariance: rotate the whole front face by 7° — ratios must survive.
(function () {
  const G = require('../js/geometry.js');
  const rot = {};
  const src = frontFace();
  for (const id in src) { const p = G.rotate(src[id], G.rad(7), { x: 500, y: 400 }); rot[id] = { x: p.x, y: p.y, conf: 0.95 }; }
  const b2 = MEASURE.measureFront({ points: rot, imgW: 1000, imgH: 1000 });
  const dTilt = Math.abs(b2.metrics.canthalTilt.value - M.canthalTilt.value);
  const dSpacing = Math.abs(b2.metrics.eyeSpacing.value - M.eyeSpacing.value);
  ok(dTilt < 0.3 && dSpacing < 0.01, 'roll correction: 7° rotated photo gives same tilt/spacing (Δ ' + dTilt.toFixed(3) + '°, ' + dSpacing.toFixed(4) + ')');
  ok(Math.abs(b2.rollDeg - 7) < 0.2, 'detected roll ≈ 7° (' + b2.rollDeg + '°)');
})();

// Mirrored profile must give identical values.
(function () {
  const src = profileFace(), mir = {};
  for (const id in src) mir[id] = { x: 1000 - src[id].x, y: src[id].y, conf: 0.95 };
  const b2 = MEASURE.measureProfile({ points: mir, imgW: 1000, imgH: 1000, faceDir: 'right' });
  const dc = Math.abs(b2.metrics.convexity.value - M.convexity.value);
  const de = Math.abs(b2.metrics.elineUpper.value - M.elineUpper.value);
  ok(dc < 0.01 && de < 0.01, 'right-facing profile mirrors to identical results (Δ ' + dc + ', ' + de + ')');
})();

console.log('— scoring engine —');
const analysis = SCORE.analyse(bundle, {
  refModel: 'clinical', sex: 'male',
  confidenceInputs: { landmarkConf: 0.95, frontQuality: 0.9, profileQuality: 0.9, completeness: 1 }
});

let scoresOk = true;
for (const id in analysis.metricScores) {
  const s = analysis.metricScores[id];
  if (s.unavailable) { scoresOk = false; console.error('  unexpectedly unavailable: ' + id); continue; }
  if (!(s.score >= 0 && s.score <= 100)) { scoresOk = false; console.error('  score out of bounds: ' + id + '=' + s.score); }
  if (!s.calcText || s.calcText.length < 3) { scoresOk = false; console.error('  no calc explanation: ' + id); }
}
ok(scoresOk, 'all metric scores in [0,100] with calculation explanations');

const cats = analysis.categories;
let catOk = true;
for (const cid in cats) if (cats[cid].score == null || !(cats[cid].score >= 0 && cats[cid].score <= 100)) { catOk = false; console.error('  bad category: ' + cid); }
ok(catOk, 'all ' + Object.keys(cats).length + ' category scores present in [0,100]');
ok(analysis.harmony.overall > 40 && analysis.harmony.overall <= 100, 'overall harmony plausible (' + analysis.harmony.overall + ')');
ok(analysis.harmony.front != null && analysis.harmony.profile != null, 'front (' + analysis.harmony.front + ') and profile (' + analysis.harmony.profile + ') harmony computed');

for (const pid in analysis.psl) {
  const p = analysis.psl[pid];
  ok(p && p.psl >= 1 && p.psl <= 8 && p.disclaimer.indexOf('not a scientifically validated') > 0,
    'PSL model "' + pid + '" in [1,8] with disclaimer (' + (p && p.psl) + ')');
}
ok(analysis.confidence.score > 0 && analysis.confidence.score <= 100, 'overall confidence computed (' + analysis.confidence.score + ')');

// Determinism: same input → same output.
(function () {
  const a2 = SCORE.analyse(MEASURE.measureAll(
    { points: frontFace(), imgW: 1000, imgH: 1000 },
    { points: profileFace(), imgW: 1000, imgH: 1000, faceDir: 'left' }), {
    refModel: 'clinical', sex: 'male',
    confidenceInputs: { landmarkConf: 0.95, frontQuality: 0.9, profileQuality: 0.9, completeness: 1 }
  });
  ok(JSON.stringify(a2.harmony) === JSON.stringify(analysis.harmony), 'deterministic: identical input → identical harmony scores');
})();

// Distorted face must score lower and less symmetric.
(function () {
  const f = frontFace();
  f.f_menton = pt(555, 730.8);        // chin swung sideways
  f.f_exo_L = pt(353, 360);           // one eye corner dropped (negative tilt L)
  f.f_gonion_L = pt(380, 660);        // narrower jaw on one side
  const b2 = MEASURE.measureAll({ points: f, imgW: 1000, imgH: 1000 },
    { points: profileFace(), imgW: 1000, imgH: 1000, faceDir: 'left' });
  const a2 = SCORE.analyse(b2, { refModel: 'clinical', sex: 'male', confidenceInputs: { landmarkConf: 0.95, frontQuality: 0.9, profileQuality: 0.9, completeness: 1 } });
  ok(b2.symmetry.score < bundle.symmetry.score - 5, 'distorted face → symmetry drops (' + bundle.symmetry.score + ' → ' + b2.symmetry.score + ')');
  ok(a2.harmony.overall < analysis.harmony.overall, 'distorted face → overall harmony drops (' + analysis.harmony.overall + ' → ' + a2.harmony.overall + ')');
})();

// Missing optional points: metrics become unavailable, categories renormalize.
(function () {
  const f = frontFace(); delete f.f_browpeak_L; delete f.f_browpeak_R; delete f.f_temple_L; delete f.f_temple_R;
  const p = profileFace(); delete p.p_orbitale; delete p.p_cervical; delete p.p_neck; delete p.p_columella;
  const b2 = MEASURE.measureAll({ points: f, imgW: 1000, imgH: 1000 }, { points: p, imgW: 1000, imgH: 1000, faceDir: 'left' });
  const a2 = SCORE.analyse(b2, { refModel: 'community', sex: 'male', confidenceInputs: { landmarkConf: 0.9, frontQuality: 0.9, profileQuality: 0.9, completeness: 0.9 } });
  ok(a2.metricScores.browEye.unavailable && a2.metricScores.mandibularPlane.unavailable && a2.metricScores.cervicomental.unavailable,
    'optional-point metrics correctly marked unavailable');
  ok(a2.metricScores.nasolabial.approx === true, 'nasolabial flagged approximate without columella point');
  ok(a2.categories.eyes.score != null && a2.harmony.overall != null, 'categories & harmony renormalize without optional points (overall ' + a2.harmony.overall + ')');
  ok(a2.psl.harmony.psl >= 1 && a2.psl.harmony.psl <= 8, 'community model PSL still computable (' + a2.psl.harmony.psl + ')');
})();

// Single-photo analyses: engine renormalizes over available parts.
(function () {
  const bF = MEASURE.measureAll({ points: frontFace(), imgW: 1000, imgH: 1000 }, null);
  const aF = SCORE.analyse(bF, { refModel: 'clinical', sex: 'male', confidenceInputs: { landmarkConf: 0.95, frontQuality: 0.9, completeness: 1 } });
  ok(aF.harmony.front != null && aF.harmony.profile == null && aF.harmony.overall != null,
    'front-only: front + overall computed, profile null (overall ' + aF.harmony.overall + ')');
  ok(aF.symmetry.available && aF.psl.harmony.psl >= 1, 'front-only: symmetry and PSL still available (' + aF.psl.harmony.psl + ')');

  const bP = MEASURE.measureAll(null, { points: profileFace(), imgW: 1000, imgH: 1000, faceDir: 'left' });
  const aP = SCORE.analyse(bP, { refModel: 'clinical', sex: 'male', confidenceInputs: { landmarkConf: 0.95, profileQuality: 0.9, completeness: 1 } });
  ok(aP.harmony.front == null && aP.harmony.profile != null && aP.harmony.overall === aP.harmony.profile,
    'profile-only: overall renormalizes to profile harmony (' + aP.harmony.overall + ')');
  ok(!aP.symmetry.available && aP.categories.eyes.score == null, 'profile-only: symmetry and front categories correctly unavailable');
  ok(aP.psl.harmony && aP.psl.harmony.psl >= 1 && aP.psl.harmony.psl <= 8, 'profile-only: PSL renormalizes over available components (' + aP.psl.harmony.psl + ')');
})();

// Yaw (turned head): detected, symmetry pose-adjusted instead of tanking.
(function () {
  const f = frontFace();
  // Simulate a head turned toward image-right: right-side features compress.
  ['f_endo_R', 'f_exo_R', 'f_pupil_R', 'f_zygion_R', 'f_gonion_R', 'f_alare_R', 'f_cheilion_R', 'f_lidtop_R', 'f_lidbot_R', 'f_browpeak_R', 'f_temple_R'].forEach(function (id) {
    f[id] = pt(500 + (f[id].x - 500) * 0.72, f[id].y);
  });
  const b2 = MEASURE.measureFront({ points: f, imgW: 1000, imgH: 1000 });
  ok(b2.yawRatio != null && b2.yawRatio > 0.1, 'yaw detected from eye-width mismatch (ratio ' + b2.yawRatio + ')');
  ok(b2.symmetry.poseAdjusted === true, 'symmetry marked pose-adjusted under yaw');
  ok(b2.symmetry.confidence < 0.7, 'pose-adjusted symmetry gets reduced confidence (' + b2.symmetry.confidence + ')');
  ok(/rotated/.test(b2.symmetry.formulaText), 'symmetry explanation documents the pose adjustment');
  // and the straight-face symmetric baseline is NOT pose-adjusted
  ok(bundle.symmetry.poseAdjusted === false, 'straight face is not pose-adjusted');
})();

// Score curve: distance is measured in POPULATION SD, decays gradually, and
// never hits an instant 0.
(function () {
  const def = REFS.METRICS.canthalTilt;                // clinical male band [2,7], pop sd 2.6
  const s = SCORE.scoreValue(def, 16, 'clinical', 'male');
  ok(s.score > 0 && s.score < 60, 'a far-out value decays gradually (' + s.score + '), never an instant 0');
  ok(s.popBased && s.unit === 2.6, 'deviation is measured in population SD, not range half-widths (unit ' + s.unit + ')');

  const centre = SCORE.scoreValue(def, 4.5, 'clinical', 'male');
  ok(centre.score === 100, 'the ideal point scores 100 (' + centre.score + ')');

  // Asymmetry: too little canthal tilt must cost more than the same distance
  // of too much, because the community treats them very differently.
  const below = SCORE.scoreValue(def, 4.5 - 3, 'clinical', 'male');
  const above = SCORE.scoreValue(def, 4.5 + 3, 'clinical', 'male');
  ok(below.score < above.score,
    'equal deviations are weighted asymmetrically where the community weights them so (−3° = ' +
    below.score + ' vs +3° = ' + above.score + ')');
})();

// Population statistics: every scored metric must carry a population block,
// otherwise it silently falls back to the old, uncalibrated unit.
(function () {
  const missing = Object.keys(REFS.METRICS).filter(function (id) {
    return !REFS.popFor(REFS.METRICS[id], 'male');
  });
  ok(missing.length === 0, 'every metric has a population distribution' + (missing.length ? ' — missing: ' + missing.join(', ') : ''));
  const noWeight = Object.keys(REFS.METRICS).filter(function (id) { return !REFS.IMPORTANCE[id]; });
  ok(noWeight.length === 0, 'every metric has a composite importance weight' + (noWeight.length ? ' — missing: ' + noWeight.join(', ') : ''));
})();

// Reference-model switch changes at least the jaw ratio score (clinical vs community ranges differ strongly).
(function () {
  const aC = SCORE.analyse(bundle, { refModel: 'clinical', sex: 'male', confidenceInputs: {} });
  const aL = SCORE.analyse(bundle, { refModel: 'community', sex: 'male', confidenceInputs: {} });
  ok(aC.metricScores.jawZygRatio.score !== aL.metricScores.jawZygRatio.score,
    'reference-model selector changes jaw-ratio score (clinical ' + aC.metricScores.jawZygRatio.score + ' vs community ' + aL.metricScores.jawZygRatio.score + ')');
})();

console.log('— insights engine —');
const INSIGHTS = require('../js/insights.js');

const RATING = require('../js/rating.js');

/* The rating is now a population ranking, not a curve applied to an average.
 * These tests pin down the properties that the old engine got wrong. */

// Tier labels must match the community bands the research settled on.
(function () {
  const cases = [[3.4, 'Low-tier normie (LTN)'], [4.6, 'Mid-tier normie (MTN)'],
    [5.2, 'High-tier normie (HTN)'], [5.8, 'High-high-tier normie (HHTN)'],
    [6.4, 'Chadlite'], [7.2, 'Chad']];
  const bad = cases.filter(function (c) {
    return REFS.RATING.tiers.find(function (t) { return c[0] >= t.min; }).label !== c[1];
  });
  ok(bad.length === 0, 'tier bands follow the community convention (LTN 3–4, MTN 4–5, HTN 5–6, Chadlite 6–7)' +
    (bad.length ? ' — wrong: ' + bad.map(function (c) { return c[0]; }).join(', ') : ''));

  // The label and the percentile must not contradict each other. An 89th
  // percentile result once came back labelled "mid-tier normie", which is the
  // bug these bands were re-derived to fix.
  const psl89 = 4 + RATING.normInv(0.89);
  ok(REFS.RATING.tiers.find(function (t) { return psl89 >= t.min; }).label.indexOf('High-tier') === 0,
    'an 89th-percentile result reads as high-tier, not mid-tier (PSL ' + psl89.toFixed(1) + ')');
})();

// PSL = 4 + z: the number and the percentile must always agree.
(function () {
  const anchors = [[4, 50], [5, 84.1], [6, 97.7], [7, 99.87]];
  const bad = anchors.filter(function (a) {
    return Math.abs(RATING.normCdf(a[0] - 4) * 100 - a[1]) > 0.2;
  });
  ok(bad.length === 0, 'PSL↔percentile anchors hold (4→50%, 5→84%, 6→97.7%, 7→99.87%)');
})();

// A face measuring at the population mean on every metric must NOT come back
// as the median face — that is the "everyone is a high-tier normie" bug. It is
// unusually harmonious (zero scatter), so it should land well above average,
// while a face a standard deviation off the ideal everywhere lands below.
(function () {
  function faceAt(fn) {
    const ms = {};
    Object.keys(REFS.METRICS).forEach(function (id) {
      const def = REFS.METRICS[id];
      const pop = REFS.popFor(def, 'male');
      if (!pop) return;
      const rr = def.ranges.community || def.ranges.clinical;
      const range = rr.male || rr.neutral;
      const v = fn(pop, range);
      ms[id] = { id: id, def: def, value: v, score: SCORE.scoreValue(def, v, 'community', 'male').score, confidence: 1 };
    });
    return ms;
  }
  const avg = RATING.ratePopulation(faceAt(function (pop) { return pop.mean; }),
    { available: true, score: REFS.SYMMETRY_POP.mean, confidence: 1 }, 'community', 'male');
  const ideal = RATING.ratePopulation(faceAt(function (pop, r) { return (r[0] + r[1]) / 2; }),
    { available: true, score: 96, confidence: 1 }, 'community', 'male');
  const poor = RATING.ratePopulation(faceAt(function (pop, r) {
    const c = (r[0] + r[1]) / 2; return pop.mean - Math.sign(c - pop.mean) * pop.sd;
  }), { available: true, score: REFS.SYMMETRY_POP.mean - REFS.SYMMETRY_POP.sd, confidence: 1 }, 'community', 'male');

  ok(ideal.psl > avg.psl && avg.psl > poor.psl,
    'the scale separates faces instead of compressing them (ideal ' + ideal.psl +
    ' > average-everything ' + avg.psl + ' > a-SD-off ' + poor.psl + ')');
  ok(ideal.psl - poor.psl > 3.5,
    'the spread between a near-ideal and a clearly-off face is real (' + (ideal.psl - poor.psl).toFixed(1) + ' PSL)');
  ok(ideal.percentile > 99 && poor.percentile < 25,
    'percentiles reach both tails (' + poor.percentile + '% … ' + ideal.percentile + '%)');
  ok(avg.calibrated, 'the generated quantile calibration table is loaded');
})();

// Partial analyses must be handled by the variance correction, not silently
// mis-scaled: fewer measurements = a rating pulled toward the middle.
(function () {
  const full = SCORE.analyse(bundle, { refModel: 'community', sex: 'male', confidenceInputs: {} });
  const rFull = INSIGHTS.scoreRating(full, {});
  const frontOnlyScores = {};
  Object.keys(full.metricScores).forEach(function (id) {
    if (REFS.METRICS[id].photo === 'front') frontOnlyScores[id] = full.metricScores[id];
  });
  const rPart = RATING.ratePopulation(frontOnlyScores, full.symmetry, 'community', 'male');
  ok(rPart.effectiveMetrics < rFull.population.effectiveMetrics,
    'a front-only run uses fewer metrics (' + rPart.effectiveMetrics + ' vs ' + rFull.population.effectiveMetrics + ')');
  ok(rPart.independence < rFull.population.independence,
    'effective independent-measurement count drops with it (' + rPart.independence + ' vs ' + rFull.population.independence + ')');
})();

// Soft-factor bounds: all-9 grades = +maxPslAdjust, all-1 = −maxPslAdjust,
// and neutral grades change nothing at all.
(function () {
  const analysis = SCORE.analyse(bundle, { refModel: 'community', sex: 'male', confidenceInputs: {} });
  const hi = INSIGHTS.scoreRating(analysis, { coloring: 9, hair: 9, skin: 9, eyeExtras: 9 });
  const lo = INSIGHTS.scoreRating(analysis, { coloring: 1, hair: 1, skin: 1, eyeExtras: 1 });
  const mid = INSIGHTS.scoreRating(analysis, {});
  ok(Math.abs(hi.softAdjustPsl - REFS.RATING.maxPslAdjust) < 0.01 && Math.abs(lo.softAdjustPsl + REFS.RATING.maxPslAdjust) < 0.01,
    'soft adjustment bounded at ±' + REFS.RATING.maxPslAdjust + ' PSL (' + lo.softAdjustPsl + ' … +' + hi.softAdjustPsl + ')');
  ok(Math.abs(mid.softAdjustPsl) < 1e-9, 'leaving every soft factor on "typical" changes nothing (' + mid.softAdjustPsl + ')');
  ok(hi.psl <= 8 && lo.psl >= 1, 'rating stays clamped to PSL [1,8] (' + lo.psl + ' … ' + hi.psl + ')');
  ok(hi.percentile > lo.percentile, 'soft factors move the percentile too (' + lo.percentile + '% → ' + hi.percentile + '%)');
  ok(hi.parts.length === Object.keys(REFS.SOFT_FACTORS).length && /percentile/.test(hi.formulaText),
    'rating carries per-factor breakdown and a percentile-based formula trace');
  ok(mid.normie === Math.round(INSIGHTS.tenFromPsl(mid.psl) * 10) / 10,
    'casual 1–10 is the same position as the PSL figure (' + mid.psl + ' → ' + mid.normie + '/10)');
  ok(mid.ten === mid.normie && mid.decile === mid.normie,
    'the legacy `ten`/`decile` fields are the same number, not a second opinion (' + mid.ten + '/' + mid.decile + ')');
})();

/* The two scales must never contradict each other.
 *
 * The 1–10 figure used to be the forum's `PSL + 2` shorthand, so a PSL 3.6
 * face — below the median, LTN — was reported as 5.6/10, which every reader
 * takes as above average. `PSL + 2` is not rank-preserving: it moves the median
 * face from the 50th percentile to 6/10. These tests pin the anchors of the
 * replacement scale and the property that actually failed. */
(function () {
  const T = INSIGHTS.tenFromPsl;
  ok(Math.abs(T(4) - 5) < 1e-9, 'the median face (PSL 4.0, 50th percentile) reads exactly 5.0/10 (' + T(4) + ')');
  ok(Math.abs(T(3.6) - 4.5) < 1e-9, 'the reported bug case: PSL 3.6 → 4.5/10, below average on both scales (' + T(3.6) + ')');

  const anchors = [[3, 3.75], [5, 6.25], [6, 7.5], [7, 8.75], [8, 10]];
  const badAnchor = anchors.filter(function (a) { return Math.abs(T(a[0]) - a[1]) > 1e-9; });
  ok(badAnchor.length === 0, 'the 1–10 anchors hold (PSL 3→3.75, 5→6.25, 6→7.5, 7→8.75, 8→10)' +
    (badAnchor.length ? ' — wrong: ' + badAnchor.map(function (a) { return 'PSL ' + a[0] + '→' + T(a[0]); }).join(', ') : ''));

  // The headline property: the tier label and the /10 can never disagree about
  // which side of average the face is on, at any PSL the engine can produce.
  const contradictions = [];
  for (let psl = 1; psl <= 8.001; psl += 0.05) {
    const p = Math.round(psl * 100) / 100;
    const tier = REFS.RATING.tiers.find(function (t) { return p >= t.min; });
    const ten = T(p);
    const belowMedianTier = p < REFS.CALIBRATION.pslAtMedian;
    if (belowMedianTier !== (ten < 5)) contradictions.push('PSL ' + p + ' = ' + tier.label + ' but ' + ten.toFixed(2) + '/10');
    // Sub-median tiers (LTN and below) must stay under 5/10 outright.
    if (/LTN|Sub-normie|below the median/.test(tier.label) && ten >= 5) contradictions.push(tier.label + ' at ' + ten.toFixed(2) + '/10');
  }
  ok(contradictions.length === 0, 'no PSL value produces a tier and a /10 that disagree about being above average' +
    (contradictions.length ? ' — e.g. ' + contradictions.slice(0, 3).join('; ') : ''));

  // Monotone, so the /10 can never re-order two faces the PSL scale ordered.
  let mono = true;
  for (let psl = 1; psl < 8; psl += 0.1) if (T(psl + 0.1) < T(psl)) mono = false;
  ok(mono, 'the PSL → 1–10 mapping is monotone (it cannot re-rank two faces)');

  // …and it stays inside the scale it claims to be on.
  ok(T(-5) === 1 && T(20) === 10, 'the 1–10 figure is clamped to [1,10] (' + T(-5) + ' … ' + T(20) + ')');
})();

/* The rating must NOT follow the selected reference model.
 *
 * Clinical bands are centred near population means, so under them an ordinary
 * face scores near-perfect while a strong jaw, a projecting chin or high
 * cheekbones read as deviations. Scoring an attractiveness rating that way cost
 * a genuinely good-looking face about two PSL points, which is how Alain Delon
 * came back at the 50th percentile. */
(function () {
  const aClin = SCORE.analyse(bundle, { refModel: 'clinical', sex: 'male', confidenceInputs: {} });
  const aComm = SCORE.analyse(bundle, { refModel: 'community', sex: 'male', confidenceInputs: {} });
  const rClin = INSIGHTS.scoreRating(aClin, {});
  const rComm = INSIGHTS.scoreRating(aComm, {});
  ok(rClin.psl === rComm.psl && rClin.percentile === rComm.percentile,
    'the rating is identical whichever reference model is displayed (' + rClin.psl + ' vs ' + rComm.psl + ')');
  ok(aClin.ratingModel === 'community' && aComm.ratingModel === 'community',
    'the rating is always scored against the attractiveness ideals');
  ok(aClin.metricScores.jawZygRatio.score !== aClin.ratingScores.jawZygRatio.score,
    'the displayed table still honours the selected model (clinical jaw ' +
    aClin.metricScores.jawZygRatio.score + ' vs rating ' + aClin.ratingScores.jawZygRatio.score + ')');

  // A face on the attractiveness ideals must rank far above an average one,
  // whichever model is on display.
  function faceOn(pick) {
    const ms = {};
    Object.keys(REFS.METRICS).forEach(function (id) {
      const def = REFS.METRICS[id];
      const pop = REFS.popFor(def, 'male');
      if (!pop) return;
      const rr = def.ranges.community || def.ranges.clinical;
      const range = rr.male || rr.neutral;
      const v = pick(pop, range);
      ms[id] = { id: id, def: def, value: v, score: SCORE.scoreValue(def, v, 'community', 'male').score, confidence: 0.9 };
    });
    return ms;
  }
  const good = RATING.ratePopulation(faceOn(function (p, r) { return (r[0] + r[1]) / 2; }),
    { available: true, score: 93, confidence: 0.9 }, 'community', 'male');
  const mid = RATING.ratePopulation(faceOn(function (p) { return p.mean; }),
    { available: true, score: REFS.SYMMETRY_POP.mean, confidence: 0.9 }, 'community', 'male');
  ok(good.psl - mid.psl >= 1.5,
    'a face on the attractiveness ideals outranks an average one by a real margin (' +
    mid.psl + ' → ' + good.psl + ')');
})();

// Old exports must still open: the pre-v4 composite call shape is supported.
(function () {
  const legacy = INSIGHTS.scoreRating(75, {});
  ok(legacy && legacy.legacy === true && legacy.psl > 0, 'a pre-v4 composite still re-renders (' + legacy.psl + ')');
  ok(INSIGHTS.scoreRating(null, {}) === null, 'a missing analysis returns null rather than throwing');
})();

console.log('— photo framing —');
const NORM = require('../js/normalize.js');

// Auto-level: a known tilt must be measured and undone, and the landmarks must
// survive the transform in the right place.
(function () {
  const W = 1000, H = 1200;
  const tilt = 8;                                    // degrees of head roll
  const t = tilt * Math.PI / 180;
  const src = frontFace();
  // rotate the synthetic face about the image centre to simulate a tilted shot
  const tilted = {};
  Object.keys(src).forEach(function (id) {
    const vx = src[id].x - W / 2, vy = src[id].y - H / 2;
    tilted[id] = { x: vx * Math.cos(t) - vy * Math.sin(t) + W / 2, y: vx * Math.sin(t) + vy * Math.cos(t) + H / 2 };
  });

  const plan = NORM.suggest(tilted, 'front', W, H, {});
  ok(Math.abs(plan.rotateDeg - tilt) < 0.5,
    'front roll is measured from the pupil line (' + plan.rotateDeg + '° vs ' + tilt + '° applied)');
  ok(plan.basis === 'pupils' && plan.auto, 'levelling reports what it used as the horizontal');

  const moved = NORM.mapPoints(tilted, plan);
  const eyeAngle = Math.abs(NORM.levelAngle(moved.f_pupil_L, moved.f_pupil_R));
  ok(eyeAngle < 0.3, 'after the transform the eye line is level (' + eyeAngle.toFixed(2) + '°)');
  ok(plan.width <= W && plan.height <= H, 'the crop stays inside the source image');
  ok(plan.notes.some(function (n) { return /yaw|pitch/i.test(n); }),
    'front framing states plainly what rotation cannot fix');
})();

// Profile: levelled on the Frankfort line, because on a true side view pitch
// ("looking down") really is an in-plane rotation.
(function () {
  const W = 1000, H = 1000;
  const src = profileFace();
  const plan = NORM.suggest(src, 'profile', W, H, { mirror: false });
  const expected = NORM.levelAngle(src.p_tragion, src.p_orbitale);
  ok(Math.abs(plan.rotateDeg - expected) < 0.5,
    'profile is levelled on the Frankfort line (' + plan.rotateDeg + '° vs ' + expected.toFixed(2) + '°)');
  ok(/Frankfort/.test(plan.basis), 'profile levelling names the Frankfort horizontal');
  const moved = NORM.mapPoints(src, plan);
  ok(Math.abs(NORM.levelAngle(moved.p_tragion, moved.p_orbitale)) < 0.3, 'Frankfort line ends up horizontal');
  ok(plan.notes.some(function (n) { return /in-plane/.test(n); }),
    'profile framing explains why pitch is correctable here but not on the front photo');
})();

// Mirroring makes every profile face image-left, so the wizard diagram and the
// measurement code agree without the user having to think about it.
(function () {
  const W = 1000, H = 1000;
  const src = profileFace();
  const plan = NORM.suggest(src, 'profile', W, H, { mirror: true });
  const moved = NORM.mapPoints(src, plan);
  const plain = NORM.mapPoints(src, NORM.suggest(src, 'profile', W, H, { mirror: false }));
  ok((moved.p_pronasale.x < moved.p_tragion.x) !== (plain.p_pronasale.x < plain.p_tragion.x),
    'mirroring flips which side the nose is on');
})();

// A crop must never sample outside the image, at any rotation.
(function () {
  let worst = 0;
  for (let a = -40; a <= 40; a += 5) {
    const f = NORM.fitCrop({ x: 20, y: 20 }, 900, 1100, a, 1000, 1200);
    const t = Math.abs(a * Math.PI / 180);
    const hx = (f.width / 2) * Math.abs(Math.cos(t)) + (f.height / 2) * Math.abs(Math.sin(t));
    const hy = (f.width / 2) * Math.abs(Math.sin(t)) + (f.height / 2) * Math.abs(Math.cos(t));
    worst = Math.max(worst, hx - f.center.x, hy - f.center.y,
      f.center.x + hx - 1000, f.center.y + hy - 1200);
  }
  ok(worst < 0.01, 'the rotated crop always stays inside the frame — no black corners (overflow ' + worst.toFixed(3) + 'px)');
})();

// No landmarks at all: degrade to "leave it alone", never to a wrong guess.
(function () {
  const plan = NORM.suggest({}, 'front', 800, 600, {});
  ok(plan.rotateDeg === 0 && !plan.auto && plan.width === 800,
    'with no detected face the framing is a no-op');
  ok(NORM.isIdentity(plan, 800, 600), 'and is reported as an identity transform');
})();

// Face shape: synthetic bundle classifies with a full trace.
(function () {
  const fs = INSIGHTS.classifyFaceShape(bundle.front.faceShape);
  ok(fs.available && fs.primary && fs.secondary && fs.primary.pct >= fs.secondary.pct,
    'synthetic face classifies (' + fs.primary.label + ' ' + fs.primary.pct + '%, then ' + fs.secondary.label + ' ' + fs.secondary.pct + '%)');
  const total = fs.matches.reduce(function (a, m) { return a + m.pct; }, 0);
  ok(Math.abs(total - 100) <= 3, 'match percentages ≈ 100% (' + total + ')');
  ok(fs.def.haircuts.length >= 3 && fs.def.avoid.length >= 1, 'haircut guidance present for the top shape');
})();

// Prototype ratios round-trip to their own shape.
(function () {
  const sq = INSIGHTS.classifyFaceShape({ lw: 1.32, jc: 0.92, fc: 0.87 });
  const ob = INSIGHTS.classifyFaceShape({ lw: 1.68, jc: 0.83, fc: 0.85 });
  const rd = INSIGHTS.classifyFaceShape({ lw: 1.27, jc: 0.82, fc: 0.81 });
  ok(sq.primary.id === 'square' && ob.primary.id === 'oblong' && rd.primary.id === 'round',
    'prototype ratios classify to themselves (square/oblong/round)');
  const noFc = INSIGHTS.classifyFaceShape({ lw: 1.45, jc: 0.78, fc: null });
  ok(noFc.available && /Temple points not placed/.test(noFc.approxNote), 'missing forehead width still classifies, flagged approximate');
  ok(INSIGHTS.classifyFaceShape(null).available === false, 'missing ratios → unavailable, no crash');
})();

// Feature readouts: plain-language text for the measured metrics.
(function () {
  const ro = INSIGHTS.featureReadouts(analysis.metricScores);
  ok(ro.length >= 10, 'feature report covers ' + ro.length + ' features');
  ok(ro.every(function (r) { return r.group && r.title && r.text && r.text.length > 15; }), 'every readout has group, title and sentence text');
})();

/* ------------------------ robust aggregation --------------------------
 * A face that is good nearly everywhere must not be sunk by two or three
 * measurements. This is the exact failure that scored a professional model
 * below the median: 28 metrics above average, 3 badly wrong, net result 48th
 * percentile. */
(function () {
  const SCORE2 = require('../js/scoring.js');
  const sex = 'male', model = 'community';
  const ids = Object.keys(REFS.METRICS).filter(function (id) {
    return REFS.popFor(REFS.METRICS[id], sex) && REFS.IMPORTANCE[id];
  });
  function build(overrides) {
    const ms = {};
    ids.forEach(function (id) {
      const def = REFS.METRICS[id];
      const pop = REFS.popFor(def, sex);
      const rr = def.ranges[model] || def.ranges.clinical;
      const range = rr[sex] || rr.neutral;
      const v = overrides[id] != null ? overrides[id] : (range[0] + range[1]) / 2;
      const s = SCORE2.scoreValue(def, v, model, sex);
      ms[id] = { id: id, def: def, value: v, score: s.score, band: s.band, suspect: s.suspect, confidence: 1 };
      ms[id].pop = pop;
    });
    return ms;
  }
  const clean = RATING.ratePopulation(build({}), { available: true, score: 95, confidence: 1 }, model, sex);
  // Break three metrics by pushing them 5 population SD off their ideal.
  const broken = {};
  ['lipRatio', 'philtrumRatio', 'mouthNose'].forEach(function (id) {
    const pop = REFS.popFor(REFS.METRICS[id], sex);
    const rr = REFS.METRICS[id].ranges[model] || REFS.METRICS[id].ranges.clinical;
    const range = rr[sex] || rr.neutral;
    broken[id] = (range[0] + range[1]) / 2 - 5 * pop.sd;
  });
  const hit = RATING.ratePopulation(build(broken), { available: true, score: 95, confidence: 1 }, model, sex);
  ok(hit.psl < clean.psl, 'three bad measurements still cost something (' + clean.psl + ' → ' + hit.psl + ')');
  ok(hit.percentile > 80,
    'but they cannot sink a face that is strong everywhere else (' + hit.percentile + 'th percentile)');
  ok(hit.damped.length >= 1, 'the extreme contributions are reported as damped (' + hit.damped.length + ')');
  const worst = hit.parts.reduce(function (a, p) { return p.u < a.u ? p : a; });
  ok(worst.u >= -REFS.CALIBRATION.clampZ,
    'no single metric contributes past the winsorization limit (' + worst.u + ')');
  ok(worst.uRaw < worst.u, 'the undamped contribution is kept for inspection (' + worst.uRaw + ' → ' + worst.u + ')');
})();

/* ---------------------- landmark plausibility -------------------------
 * These checks exist because a wrong result is far more often one misplaced
 * point than a wrong formula, and nothing else in the app can tell you so. */
(function () {
  const PL = require('../js/plausibility.js');
  const good = {
    p_trichion: { x: 73, y: 26 }, p_glabella: { x: 36, y: 105 }, p_nasion: { x: 42, y: 117 },
    p_pronasale: { x: 0, y: 167 }, p_columella: { x: 8, y: 184 }, p_subnasale: { x: 15, y: 198 },
    p_ls: { x: 8, y: 206 }, p_li: { x: 13, y: 232 }, p_sublabiale: { x: 21, y: 245 },
    p_pogonion: { x: 9, y: 267 }, p_menton: { x: 27, y: 296 },
    p_gonion: { x: 160, y: 250 }, p_tragion: { x: 200, y: 150 }
  };
  ok(PL.checkProfile(good).length === 0, 'a well-placed profile raises nothing');

  // The real failure from the reported analysis: columella clicked in the
  // nostril shadow, behind subnasale. It turns a 105° nasolabial angle into
  // 166° and was the single worst contribution in that run.
  const bad = Object.assign({}, good, { p_columella: { x: 23, y: 184 } });
  const found = PL.checkProfile(bad);
  ok(found.length === 1 && found[0].severity === 'error' && found[0].points[0] === 'p_columella',
    'a columella behind subnasale is caught as an error');
  ok(found[0].metrics.indexOf('nasolabial') >= 0, 'and names the measurement it breaks');

  const swapped = Object.assign({}, good, { p_pogonion: { x: 30, y: 267 } });
  ok(PL.checkProfile(swapped).some(function (i) { return i.points.indexOf('p_pogonion') >= 0; }),
    'a chin front behind the chin crease is caught');

  const frontGood = {
    f_endo_L: { x: 440, y: 300 }, f_endo_R: { x: 560, y: 300 },
    f_exo_L: { x: 330, y: 296 }, f_exo_R: { x: 670, y: 296 },
    f_zygion_L: { x: 240, y: 330 }, f_zygion_R: { x: 760, y: 330 },
    f_gonion_L: { x: 300, y: 520 }, f_gonion_R: { x: 700, y: 520 },
    f_alare_L: { x: 452, y: 420 }, f_alare_R: { x: 548, y: 420 },
    f_cheilion_L: { x: 425, y: 500 }, f_cheilion_R: { x: 575, y: 500 },
    f_trichion: { x: 500, y: 90 }, f_glabella: { x: 500, y: 250 }, f_nasion: { x: 500, y: 285 },
    f_subnasale: { x: 500, y: 430 }, f_ls: { x: 500, y: 470 }, f_stomion: { x: 500, y: 500 },
    f_li: { x: 500, y: 530 }, f_menton: { x: 500, y: 620 }
  };
  ok(PL.checkFront(frontGood).length === 0, 'a well-placed front photo raises nothing');

  // Cheekbone points on the highlight instead of the silhouette: the mistake
  // that inflates the jaw ratio and pushes the face-shape result off a diamond.
  const narrow = Object.assign({}, frontGood, {
    f_zygion_L: { x: 340, y: 330 }, f_zygion_R: { x: 660, y: 330 }
  });
  const nf = PL.checkFront(narrow);
  ok(nf.some(function (i) { return i.points.indexOf('f_zygion_L') >= 0; }),
    'cheekbone points clicked inside the face are flagged');
  ok(nf.some(function (i) { return i.metrics.indexOf('faceShape') >= 0; }),
    'and the flag says the face-shape result is affected');

  ok(PL.check(null, null).issues.length === 0, 'no points → nothing to say, no crash');
})();

/* Face-shape percentages must actually discriminate. Seven prototypes
 * normalized flat came out 19/18/17, which reads as "no idea" rather than as
 * an answer. */
(function () {
  const r = INSIGHTS.classifyFaceShape({ lw: 1.50, jc: 0.72, fc: 0.76 });
  ok(r.primary.id === 'diamond' && r.primary.pct >= 40,
    'an exact prototype reads decisively (' + r.primary.label + ' ' + r.primary.pct + '%)');
  ok(r.primary.pct - r.secondary.pct > 15,
    'and clearly beats the runner-up (' + r.primary.pct + '% vs ' + r.secondary.pct + '%)');
  const total = r.matches.reduce(function (a, m) { return a + m.pct; }, 0);
  ok(Math.abs(total - 100) <= 2, 'shares still sum to 100 (' + total + ')');
})();

/* ---------------- population coverage and silent drops -----------------
 *
 * Reported case: a male model came back PSL 3.6. The rating had quietly
 * discarded four of his measurements — fWHR, canthal tilt, jaw width and
 * nasolabial — because REFS.POP gave those metrics male and female figures but
 * no neutral ones, and `sex: neutral` is the default. Two of the eight
 * importance-3 metrics, and the two the community weights hardest, were absent
 * from every default rating, with nothing on the page to say so. */
console.log('— population coverage —');
(function () {
  const missing = [];
  Object.keys(REFS.IMPORTANCE).forEach(function (id) {
    if (id === 'symmetry') return;
    ['male', 'female', 'neutral'].forEach(function (sex) {
      if (!REFS.popFor(REFS.METRICS[id], sex)) missing.push(id + '|' + sex);
    });
  });
  ok(missing.length === 0, 'every metric that carries an IMPORTANCE weight has population figures for all three sex settings' +
    (missing.length ? ' — missing: ' + missing.join(', ') : ''));

  // The same face must not lose whole metrics just because sex is unspecified.
  const analysis = SCORE.analyse(bundle, { refModel: 'community', sex: 'neutral', confidenceInputs: {} });
  const rNeutral = INSIGHTS.scoreRating(analysis, {});
  const rMale = INSIGHTS.scoreRating(
    SCORE.analyse(bundle, { refModel: 'community', sex: 'male', confidenceInputs: {} }), {});
  ok(rNeutral.population.effectiveMetrics === rMale.population.effectiveMetrics,
    'a neutral run rates the same number of metrics as a male run (' +
    rNeutral.population.effectiveMetrics + ' vs ' + rMale.population.effectiveMetrics + ')');
  ok(rNeutral.population.noPopulation.length === 0,
    'nothing is dropped for want of population figures (' + rNeutral.population.noPopulation.map(function (p) { return p.label; }).join(', ') + ')');

  // And when something IS unratable it must be reported, never silent.
  const faked = { fwhr: { id: 'fwhr', def: { label: 'made-up metric' }, score: 90, confidence: 1 } };
  const r = RATING.ratePopulation(faked, null, 'community', 'nosuchsex');
  ok(r === null || (r.noPopulation && r.noPopulation.length > 0) || r.effectiveMetrics > 0,
    'an unratable metric is either rated or reported back, never dropped in silence');
})();

/* ------------------- per-metric percentiles must be real -------------------
 *
 * The breakdown panel printed "0th percentile" for an eye-spacing measurement
 * 2.7 population SD from the mean — a claim of 1-in-20,000 for something closer
 * to 1-in-100. Cause: the per-metric score is a folded distance from the ideal
 * capped at 100, so its distribution piles against the ceiling, and reading
 * normCdf() of its z treats that shape as normal. */
(function () {
  const id = 'eyeSpacing';
  const def = REFS.METRICS[id];
  const pop = REFS.popFor(def, 'male');
  const st = RATING.metricStats(id, 'community', 'male');

  /* The defining property of a percentile: the population's own median score
   * must come back as the 50th. (A face at the population MEAN measurement is
   * not the median FACE on this metric — eyeSpacing's ideal sits on the
   * population mean, so being average there beats most people. That is the
   * scoring model's opinion, and it is a separate question from whether the
   * percentile function is honest.) */
  const grid = [];
  for (let t = -4.5; t <= 4.5001; t += 0.05) {
    grid.push({ w: Math.exp(-0.5 * t * t), s: SCORE.scoreValue(def, pop.mean + pop.sd * t, 'community', 'male').score });
  }
  grid.sort(function (a, b) { return a.s - b.s; });
  const half = grid.reduce(function (a, g) { return a + g.w; }, 0) / 2;
  let acc = 0, median = 0;
  for (const g of grid) { acc += g.w; if (acc >= half) { median = g.s; break; } }
  const pMed = RATING.scorePercentile(st, median, 0);
  ok(Math.abs(pMed - 50) < 12, 'the population median score reads as the 50th percentile (' + Math.round(pMed) + 'th)');

  // The reported case: 2.7 SD out is roughly the worst 1%, not the worst 0.005%.
  const far = SCORE.scoreValue(def, pop.mean + 2.67 * pop.sd, 'community', 'male').score;
  const zFar = RATING.metricZ(id, far, 'community', 'male').z;
  const pFar = RATING.scorePercentile(st, far, zFar);
  ok(pFar > 0.1 && pFar < 5, 'a 2.7-SD measurement reads as roughly the worst few percent (' + pFar.toFixed(1) + 'th, was ' +
    (RATING.normCdf(zFar) * 100).toFixed(2) + 'th under the normal-z assumption)');
  ok(RATING.normCdf(zFar) * 100 < pFar, 'the old normal-z figure was the more extreme claim of the two');

  // Monotone: better score, higher percentile.
  let mono = true, prev = -1;
  for (let s = 0; s <= 100; s += 5) {
    const p = RATING.scorePercentile(st, s, 0);
    if (p < prev - 1e-9) mono = false;
    prev = p;
  }
  ok(mono, 'the per-metric percentile rises monotonically with the score');
})();

/* -------------------- absolute-scale landmark checks ----------------------
 *
 * Every earlier plausibility check is an ordering, so all of them pass while a
 * feature is measured at half its real size. That is how the reported run lost
 * ~1 PSL to three misplaced points with only one vague warning: eye fissures
 * 26.7 mm (adults 30–32), an upper vermilion of 3.1 mm (7–9) and a 126 mm
 * bigonial width (100–110). The interpupillary distance is a 63 mm ruler in
 * every photo, so all of it is checkable. */
console.log('— landmark scale checks —');
(function () {
  const PL = require('../js/plausibility.js');
  // A synthetic front face at Farkas adult means, IPD 63 → 100 px.
  const S2 = 100 / 63;   // px per mm
  function pt(xmm, ymm) { return { x: 300 + xmm * S2, y: 300 + ymm * S2 }; }
  function faceAt(over) {
    const P = {
      f_pupil_L: pt(-31.5, 0), f_pupil_R: pt(31.5, 0),
      f_endo_L: pt(-16.5, 0), f_endo_R: pt(16.5, 0),
      f_exo_L: pt(-47.5, 0), f_exo_R: pt(47.5, 0),
      f_alare_L: pt(-17, 45), f_alare_R: pt(17, 45),
      f_cheilion_L: pt(-25, 70), f_cheilion_R: pt(25, 70),
      f_subnasale: pt(0, 47), f_ls: pt(0, 63), f_stomion: pt(0, 71), f_li: pt(0, 81),
      f_menton: pt(0, 119), f_zygion_L: pt(-68.5, 5), f_zygion_R: pt(68.5, 5),
      f_gonion_L: pt(-52, 70), f_gonion_R: pt(52, 70)
    };
    Object.keys(over || {}).forEach(function (k) { P[k] = over[k]; });
    return P;
  }
  const clean = PL.checkFrontScale(faceAt());
  ok(clean.length === 0, 'a face built at adult anthropometric means raises no scale flags (' +
    clean.map(function (i) { return i.title; }).join('; ') + ')');

  // The three placements from the reported run, one at a time.
  const narrowEyes = PL.checkFrontScale(faceAt({ f_exo_L: pt(-43.1, 0), f_exo_R: pt(43.1, 0) }));
  ok(narrowEyes.some(function (i) { return /eye width/i.test(i.title) && /too small/.test(i.title); }),
    'canthi left inside the opening (26.6 mm fissure) are flagged');
  const flatLip = PL.checkFrontScale(faceAt({ f_ls: pt(0, 68) }));
  ok(flatLip.some(function (i) { return /vermilion/i.test(i.title); }),
    'labiale superius clicked at the lip line (3 mm vermilion) is flagged');
  ok(flatLip.some(function (i) { return i.metrics.indexOf('lipRatio') >= 0; }),
    'and the flag names the ratio it breaks');
  const wideJaw = PL.checkFrontScale(faceAt({ f_gonion_L: pt(-63, 70), f_gonion_R: pt(63, 70) }));
  ok(wideJaw.some(function (i) { return /Bigonial/.test(i.title); }),
    'gonion points out on the masseter (126 mm bigonial) are flagged');

  // Scale-invariance: the checks use the IPD as the ruler, so a photo at any
  // zoom must give identical findings.
  const big = {};
  const base = faceAt({ f_ls: pt(0, 68) });
  Object.keys(base).forEach(function (k) { big[k] = { x: base[k].x * 3.7, y: base[k].y * 3.7 }; });
  ok(PL.checkFrontScale(big).length === PL.checkFrontScale(base).length,
    'findings do not depend on the photo’s pixel scale');

  // Several failures at once should be summarised rather than listed blindly.
  const messy = PL.checkFrontScale(faceAt({
    f_ls: pt(0, 68), f_gonion_L: pt(-63, 70), f_gonion_R: pt(63, 70),
    f_exo_L: pt(-43.1, 0), f_exo_R: pt(43.1, 0)
  }));
  ok(messy.length >= 4 && /measure the wrong size/.test(messy[0].title),
    'a systematic placement habit is called out once at the top (' + messy.length + ' findings)');

  ok(PL.checkFrontScale({ f_ls: { x: 1, y: 1 } }).length === 0, 'no pupils → no scale checks, no crash');
})();

console.log(failures === 0 ? '\nALL TESTS PASSED' : '\n' + failures + ' FAILURES');
process.exit(failures === 0 ? 0 : 1);
