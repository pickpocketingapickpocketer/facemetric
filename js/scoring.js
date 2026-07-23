/* FaceMetric — transparent scoring engine (Node-testable).
 * Converts measured values into 0–100 metric scores, weighted category
 * scores, harmony scores and the experimental PSL-style 1–8 estimate.
 * Every number is deterministic and carries a full calculation trace.
 *
 * Metric score curve (documented in the UI):
 *   c  = centre of the selected reference range, hw = half-width
 *   d  = |value − c| / hw           (deviation in range-half-widths)
 *   d ≤ 1  →  score = 100 − 15·d²        (edge of range = 85)
 *   d > 1  →  score = max(0, 85 − 28·(d−1))
 * The out-of-range slope is deliberately gradual: reference ranges are
 * conventions, not cliffs, and a hard zero would let one metric dominate a
 * whole weighted category.
 * For 'deviation'-type metrics (0 is perfect): d = value / tolerance.
 */
(function (root) {
  'use strict';
  const isNode = (typeof module !== 'undefined' && module.exports);
  const REFS = isNode ? require('./references.js') : root.FM_REFS;

  function round(v, dp) { const f = Math.pow(10, dp == null ? 1 : dp); return Math.round(v * f) / f; }

  function rangeFor(def, model, sex) {
    const m = def.ranges[model] || def.ranges.clinical;
    return m[sex] || m.neutral;
  }

  function scoreValue(def, value, model, sex) {
    const range = rangeFor(def, model, sex);
    let d, c, hw;
    if (def.kind === 'deviation') {
      c = 0; hw = range[1];
      d = hw > 0 ? Math.abs(value) / hw : 0;
    } else {
      c = (range[0] + range[1]) / 2;
      hw = (range[1] - range[0]) / 2;
      d = hw > 0 ? Math.abs(value - c) / hw : 0;
    }
    const score = d <= 1 ? 100 - 15 * d * d : Math.max(0, 85 - 28 * (d - 1));
    let band;
    if (d <= 1) band = 'Within the selected reference range';
    else if (d <= 1.5) band = 'Slightly outside the selected range';
    else if (d <= 2.5) band = 'Moderate measurable deviation';
    else band = 'Large measurable deviation';
    return { score: round(score), d: round(d, 2), range: range, center: round(c, 3), band: band };
  }

  /* measured: {metricId: {value, confidence, trace, missing, approx}} */
  function scoreMetrics(measured, model, sex) {
    const out = {};
    for (const id in REFS.METRICS) {
      const def = REFS.METRICS[id];
      const m = measured[id];
      if (!m || m.missing === undefined) { out[id] = { id: id, unavailable: true, def: def }; continue; }
      if (m.missing.length) {
        out[id] = { id: id, unavailable: true, missingPoints: m.missing, def: def };
        continue;
      }
      const s = scoreValue(def, m.value, model, sex);
      // Deviations beyond 3 range-half-widths are anatomically implausible far
      // more often than they are real — a misplaced landmark is the usual
      // cause. Flag them and reduce their weight so one bad point cannot
      // silently zero out a whole category (documented in the calc trace).
      const suspect = s.d > 3;
      out[id] = {
        id: id, def: def, value: m.value, unit: def.unit,
        score: s.score, deviation: s.d, band: s.band, suspect: suspect,
        range: s.range, center: s.center,
        confidence: suspect ? round(m.confidence * 0.6, 2) : m.confidence, approx: m.approx,
        trace: m.trace, extra: m.extra || null,
        calcText: buildCalcText(def, m, s, model, sex)
      };
    }
    return out;
  }

  function buildCalcText(def, m, s, model, sex) {
    const lines = [];
    lines.push('Reference model: ' + model + ' / ' + sex + ' → range [' + s.range[0] + ', ' + s.range[1] + '] ' + def.unit);
    if (def.kind === 'deviation') {
      lines.push('Deviation-type metric: 0 is ideal, tolerance = ' + s.range[1] + '.');
      lines.push('d = |' + m.value + '| ÷ ' + s.range[1] + ' = ' + s.d);
    } else {
      lines.push('Range centre c = ' + s.center + ', half-width = ' + round((s.range[1] - s.range[0]) / 2, 3));
      lines.push('d = |' + m.value + ' − ' + s.center + '| ÷ half-width = ' + s.d);
    }
    lines.push(s.d <= 1
      ? 'Score = 100 − 15·d² = ' + s.score
      : 'Score = max(0, 85 − 28·(d − 1)) = ' + s.score);
    lines.push('Measurement confidence: ' + Math.round(m.confidence * 100) + '%' + (m.approx ? ' (photographic approximation)' : ''));
    if (s.d > 3) lines.push('SUSPECT: deviation exceeds 3 range-half-widths. Values this extreme usually mean a misplaced landmark, not anatomy — confidence was reduced (×0.6) so this metric cannot dominate its category. Verify the points involved before trusting it.');
    return lines;
  }

  /* Weighted category score; weights multiplied by measurement confidence so
   * shaky points cannot dominate. */
  function scoreCategories(metricScores) {
    const cats = {};
    for (const cid in REFS.CATEGORIES) {
      const cdef = REFS.CATEGORIES[cid];
      let num = 0, den = 0;
      const parts = [];
      for (const mid in cdef.members) {
        const w = cdef.members[mid];
        const ms = metricScores[mid];
        if (!ms || ms.unavailable) { parts.push({ metric: mid, weight: w, unavailable: true }); continue; }
        const ew = w * ms.confidence;
        num += ew * ms.score; den += ew;
        parts.push({ metric: mid, weight: w, confidence: ms.confidence, effWeight: round(ew, 2), score: ms.score, contribution: round(ew * ms.score / 100, 2) });
      }
      cats[cid] = {
        id: cid, label: cdef.label,
        score: den > 0 ? round(num / den) : null,
        confidence: den > 0 ? round(den / Object.keys(cdef.members).reduce(function (a, k) { return a + cdef.members[k]; }, 0), 2) : 0,
        parts: parts,
        formulaText: 'Category score = Σ(weight × confidence × metric score) ÷ Σ(weight × confidence), over available metrics.'
      };
    }
    return cats;
  }

  function scoreHarmony(metricScores, categories, symmetry) {
    const H = REFS.HARMONY;
    // Front harmony only exists if at least one front-photo metric was measured
    // (categories mix photos, so a profile-only run must not fake a front score).
    const hasFront = Object.keys(metricScores).some(function (id) {
      return REFS.METRICS[id] && REFS.METRICS[id].photo === 'front' && !metricScores[id].unavailable;
    });
    let fNum = 0, fDen = 0; const fParts = [];
    if (hasFront) {
      for (const cid in H.frontCategories) {
        const c = categories[cid];
        if (!c || c.score == null) continue;
        const w = H.frontCategories[cid];
        fNum += w * c.score; fDen += w;
        fParts.push({ category: cid, weight: w, score: c.score });
      }
    }
    const front = fDen > 0 ? round(fNum / fDen) : null;

    let pNum = 0, pDen = 0; const pParts = [];
    for (const mid in H.profileMetrics) {
      const ms = metricScores[mid];
      if (!ms || ms.unavailable) continue;
      const w = H.profileMetrics[mid] * ms.confidence;
      pNum += w * ms.score; pDen += w;
      pParts.push({ metric: mid, weight: H.profileMetrics[mid], confidence: ms.confidence, score: ms.score });
    }
    const profile = pDen > 0 ? round(pNum / pDen) : null;

    const symScore = (symmetry && symmetry.available) ? symmetry.score : null;
    let oNum = 0, oDen = 0;
    if (front != null) { oNum += H.overall.front * front; oDen += H.overall.front; }
    if (profile != null) { oNum += H.overall.profile * profile; oDen += H.overall.profile; }
    if (symScore != null) { oNum += H.overall.symmetry * symScore; oDen += H.overall.symmetry; }
    const overall = oDen > 0 ? round(oNum / oDen) : null;

    return {
      front: front, profile: profile, symmetry: symScore, overall: overall,
      frontParts: fParts, profileParts: pParts,
      formulaText: 'Overall = ' + (H.overall.front * 100) + '% front harmony + ' + (H.overall.profile * 100) + '% profile harmony + ' + (H.overall.symmetry * 100) + '% symmetry (renormalized over available parts).'
    };
  }

  function scorePSL(modelId, harmony, categories) {
    const model = REFS.PSL_MODELS[modelId];
    if (!model) return null;
    const pool = {
      overall: harmony.overall, profile: harmony.profile, symmetry: harmony.symmetry,
      eyes: categories.eyes && categories.eyes.score,
      jaw: categories.jaw && categories.jaw.score,
      chin: categories.chin && categories.chin.score,
      midface: categories.midface && categories.midface.score,
      mouth: categories.mouth && categories.mouth.score
    };
    let num = 0, den = 0; const parts = [];
    for (const k in model.weights) {
      const v = pool[k];
      if (v == null) continue;
      num += model.weights[k] * v; den += model.weights[k];
      parts.push({ component: k, weight: model.weights[k], score: v, contribution: round(model.weights[k] * v, 1) });
    }
    if (den === 0) return null;
    const composite = num / den;
    const psl = Math.min(REFS.PSL_MAX, REFS.PSL_MIN + REFS.PSL_SPAN * Math.pow(composite / 100, REFS.PSL_EXPONENT));
    return {
      modelId: modelId, label: model.label, describe: model.describe,
      composite: round(composite), psl: round(psl, 1), scaleMax: REFS.PSL_MAX, parts: parts,
      formulaText: 'composite = Σ(weight × component score) ÷ Σ(weight) = ' + round(composite) +
        ' ; PSL = ' + REFS.PSL_MIN + ' + ' + REFS.PSL_SPAN + ' × (composite/100)^' + REFS.PSL_EXPONENT + ' = ' + round(psl, 1) +
        '  (classic 1–8 scale; the exponent anchors a typical in-range measurement profile near 4)',
      disclaimer: 'Experimental community-style estimate. This is not a scientifically validated attractiveness score.'
    };
  }

  /* Overall analysis confidence: landmark confidence × image quality ×
   * completeness. All inputs 0..1. */
  function overallConfidence(opts) {
    const parts = [];
    function add(label, v) { if (v != null) { parts.push({ label: label, value: round(v, 2) }); } }
    add('Landmark placement confidence', opts.landmarkConf);
    add('Front image quality', opts.frontQuality);
    add('Profile image quality', opts.profileQuality);
    add('Required-landmark completeness', opts.completeness);
    if (!parts.length) return { score: 0, parts: [] };
    const prod = parts.reduce(function (a, p) { return a * p.value; }, 1);
    const score = Math.round(100 * Math.pow(prod, 1 / parts.length)); // geometric mean
    return { score: score, parts: parts, formulaText: 'Confidence = geometric mean of the listed factors × 100.' };
  }

  const API = {
    scoreValue: scoreValue, scoreMetrics: scoreMetrics, scoreCategories: scoreCategories,
    scoreHarmony: scoreHarmony, scorePSL: scorePSL, overallConfidence: overallConfidence,
    analyse: function (measuredBundle, options) {
      const model = options.refModel || 'clinical';
      const sex = options.sex || 'neutral';
      const metricScores = scoreMetrics(measuredBundle.metrics, model, sex);
      const categories = scoreCategories(metricScores);
      const harmony = scoreHarmony(metricScores, categories, measuredBundle.symmetry);
      const psl = {};
      for (const id in REFS.PSL_MODELS) psl[id] = scorePSL(id, harmony, categories);
      return {
        refModel: model, sex: sex,
        metricScores: metricScores, categories: categories, harmony: harmony,
        symmetry: measuredBundle.symmetry, psl: psl,
        confidence: overallConfidence(options.confidenceInputs || {})
      };
    }
  };

  if (isNode) module.exports = API;
  else root.FM_SCORE = API;
})(typeof window !== 'undefined' ? window : globalThis);
