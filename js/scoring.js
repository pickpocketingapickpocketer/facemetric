/* FaceMetric — transparent scoring engine (Node-testable).
 * Converts measured values into 0–100 metric scores, weighted category
 * scores, harmony scores and the experimental PSL-style 1–8 estimate.
 * Every number is deterministic and carries a full calculation trace.
 *
 * Metric score curve (documented in the UI):
 *   the reference range is the IDEAL band; inside it scores 100
 *   d = (distance outside the band) / (population SD) × asymmetry weight
 *   score = 100 × exp(−½·(d/2)²)     — 1 SD out ≈ 88, 2 SD ≈ 61, 3 SD ≈ 33
 * Measuring in population SDs is what makes metrics comparable: two metrics
 * both "0.05 outside the band" are not equally unusual unless their spreads
 * happen to match. The final ranking against other faces happens in rating.js.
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

  /* Distance outside the ideal band, measured in POPULATION standard
   * deviations — the unit that makes metrics comparable to each other. A value
   * inside the band scores 100; outside, the score falls on a gaussian whose
   * width is SPREAD population SDs (1 SD out ≈ 88, 2 SD ≈ 61, 3 SD ≈ 33).
   *
   * Two deliberate departures from the old curve:
   *  - The reference range is treated as the IDEAL band, not as "the normal
   *    range". Sitting in it is genuinely good, so it scores 100 rather than
   *    85–100, and how good it is gets decided later by comparing against the
   *    population rather than by how central you sit in a convention.
   *  - The two sides of the band can be weighted differently (def.pop.asym).
   *    Previously a chin slightly ahead of the ideal was punished exactly as
   *    hard as a recessed one, and a jaw wider than the "ideal" band counted
   *    as a flaw. That is not how anyone actually reads a face. */
  const SPREAD = 2.0;
  /* Fraction of the ideal band's half-width that scores a flat 100.
   *
   * This is deliberately small. A wide flat top was the hidden reason the old
   * engine could not tell a good face from a great one: for most metrics the
   * published "ideal band" is wide enough to contain the median face, so the
   * majority of people scored a perfect 100 on the majority of measurements
   * and there was simply no headroom left to separate the top of the
   * distribution. Scoring distance from the ideal POINT, with only a small
   * dead zone around it, restores that resolution. */
  const CORE_FRAC = 0.25;

  function scoreValue(def, value, model, sex) {
    const range = rangeFor(def, model, sex);
    const lo = Math.min(range[0], range[1]), hi = Math.max(range[0], range[1]);
    const c = (lo + hi) / 2, halfWidth = (hi - lo) / 2;
    const pop = REFS.popFor ? REFS.popFor(def, sex) : null;
    // Fall back to the old half-width unit only if a metric has no population
    // block yet, so an un-migrated metric degrades gracefully instead of
    // silently scoring 100 for everything.
    const unit = pop ? pop.sd : Math.max(halfWidth, 1e-6);

    const dev = value - c;
    const raw = Math.max(0, Math.abs(dev) - CORE_FRAC * halfWidth) / unit;
    const side = value < lo ? 'below' : value > hi ? 'above' : 'in';
    const devSide = dev < 0 ? 'below' : dev > 0 ? 'above' : 'in';

    const asym = pop && pop.asym;
    const mult = devSide === 'below' ? (asym ? asym.below : 1) : devSide === 'above' ? (asym ? asym.above : 1) : 1;
    const d = raw * mult;

    const score = 100 * Math.exp(-0.5 * Math.pow(d / SPREAD, 2));
    let band;
    if (side === 'in') band = 'Within the selected reference range';
    else if (d <= 1) band = 'Just outside the selected range';
    else if (d <= 2) band = 'Moderate measurable deviation';
    else band = 'Large measurable deviation';
    return {
      score: round(score), d: round(d, 2), rawSd: round(raw, 2), side: side,
      asymMult: mult, unit: round(unit, 4), popBased: !!pop,
      range: range, center: round(c, 3), band: band
    };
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
      const suspect = s.d > 4;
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
    const pop = REFS.popFor ? REFS.popFor(def, sex) : null;
    lines.push('Reference model: ' + model + ' / ' + sex + ' → ideal band [' + s.range[0] + ', ' + s.range[1] + '] ' + def.unit);
    if (pop) lines.push('Population for this measurement: mean ' + pop.mean + ' ' + def.unit + ', SD ' + pop.sd + ' — this is the unit distance is measured in.');
    if (s.side === 'in') {
      lines.push('Measured ' + m.value + ' ' + def.unit + ' sits inside the ideal band → distance 0.');
    } else {
      const edge = s.side === 'below' ? s.range[0] : s.range[1];
      lines.push('Measured ' + m.value + ' is ' + s.side + ' the band edge ' + edge + ' by ' + s.rawSd + ' population SD.');
      if (s.asymMult !== 1) {
        lines.push('Asymmetric weighting ×' + s.asymMult + ' applied: deviating ' + s.side + ' the ideal on this feature is treated as ' +
          (s.asymMult > 1 ? 'more' : 'less') + ' consequential than the other direction → effective distance d = ' + s.d + ' SD.');
      } else {
        lines.push('d = ' + s.d + ' SD (symmetric — neither direction is favoured on this feature).');
      }
    }
    lines.push('Score = 100 × exp(−½·(d / 2)²) = ' + s.score + '  (in band = 100, 1 SD out ≈ 88, 2 SD ≈ 61, 3 SD ≈ 33)');
    lines.push('Measurement confidence: ' + Math.round(m.confidence * 100) + '%' + (m.approx ? ' (photographic approximation)' : ''));
    if (s.d > 4) lines.push('SUSPECT: more than 4 population SD outside the ideal band. Values this extreme are usually a misplaced landmark rather than anatomy — confidence was reduced (×0.6) so this metric cannot dominate. Verify the points involved before trusting it.');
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
    /* The reference model the RATING is always scored against.
     *
     * The clinical bands describe normal anatomy: they are centred close to
     * population means, so under them an ordinary face scores near-perfect and
     * a strong jaw, a projecting chin or high cheekbones register as
     * deviations. That is the right frame for "is this within normal
     * anatomical variation" and exactly the wrong frame for "how attractive is
     * this", which is what PSL claims to be. Scoring the rating on the clinical
     * model cost a genuinely good-looking face about two PSL points.
     *
     * So the selected reference model now controls the descriptive measurement
     * table only. The percentile and PSL are always computed against the
     * community (attractiveness) ideals, and the UI says so. */
    RATING_MODEL: 'community',

    analyse: function (measuredBundle, options) {
      const model = options.refModel || 'clinical';
      const sex = options.sex || 'neutral';
      const metricScores = scoreMetrics(measuredBundle.metrics, model, sex);
      // Scores re-computed against the attractiveness ideals, for the rating.
      const ratingScores = model === API.RATING_MODEL
        ? metricScores
        : scoreMetrics(measuredBundle.metrics, API.RATING_MODEL, sex);
      const categories = scoreCategories(metricScores);
      const harmony = scoreHarmony(metricScores, categories, measuredBundle.symmetry);
      const psl = {};
      for (const id in REFS.PSL_MODELS) psl[id] = scorePSL(id, harmony, categories);
      return {
        refModel: model, sex: sex,
        metricScores: metricScores, categories: categories, harmony: harmony,
        ratingScores: ratingScores, ratingModel: API.RATING_MODEL,
        symmetry: measuredBundle.symmetry, psl: psl,
        confidence: overallConfidence(options.confidenceInputs || {})
      };
    }
  };

  if (isNode) module.exports = API;
  else root.FM_SCORE = API;
})(typeof window !== 'undefined' ? window : globalThis);
