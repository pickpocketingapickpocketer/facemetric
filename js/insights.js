/* FaceMetric — insights engine (Node-testable).
 * Three jobs on top of the raw scoring:
 *   1. Unified rating: geometry composite → PSL 1–8 via the documented strict
 *      curve, then self-graded soft factors (hair, skin, coloring, eye-area
 *      extras) shift it by at most ±1 PSL. The 1–10 display is the same
 *      population position expressed on a scale anchored at 5.0 = median (see
 *      REFS.RATING), so the two scales can never contradict each other.
 *   2. Face-shape classification from front width/length ratios against
 *      prototype shapes, with haircut guidance per shape.
 *   3. Plain-language feature readouts derived from the measured values.
 * Everything deterministic, everything traced.
 */
(function (root) {
  'use strict';
  const isNode = (typeof module !== 'undefined' && module.exports);
  const REFS = isNode ? require('./references.js') : root.FM_REFS;
  const RATING = isNode ? require('./rating.js') : root.FM_RATING;

  function round(v, dp) { const f = Math.pow(10, dp == null ? 1 : dp); return Math.round(v * f) / f; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /* --------------------------- unified rating --------------------------
   * The rating is now produced by the population engine in rating.js: measured
   * geometry → percentile among ordinary faces → PSL = 4 + z. The soft factors
   * (hair, skin, coloring, eye-area detail) then shift that by at most ±1 PSL,
   * which on this scale is exactly one standard deviation — a big, bounded,
   * honest amount rather than a fudge factor. */

  /* Legacy helper kept so old exported analyses still open: the pre-v4 curve
   * that mapped a 0–100 composite onto PSL. Not used for new results. */
  function geometryPslFromComposite(composite) {
    const c = clamp(composite, 0, 100);
    return clamp(REFS.PSL_MIN + REFS.PSL_SPAN * Math.pow(c / 100, REFS.PSL_EXPONENT), REFS.PSL_MIN, REFS.PSL_MAX);
  }
  function baseFromComposite(composite) {
    return tenFromPsl(geometryPslFromComposite(composite));
  }

  /* The casual 1–10 scale. Both displays are affine functions of the SAME
   * population position, so they cannot disagree: 5.0/10 is the median face
   * (PSL 4.0) and one PSL point is worth REFS.RATING.tenPerSd points of the
   * 1–10 scale. This replaces the forum's `PSL + 2` shorthand, which put the
   * median face at 6/10 and so reported below-median faces as above-average.
   * `unclamped` skips the 1–10 clamp for the delta arithmetic in the trace. */
  function tenFromPsl(psl, unclamped) {
    const R = REFS.RATING;
    const t = R.tenAtMedian + R.tenPerSd * (psl - REFS.CALIBRATION.pslAtMedian);
    return unclamped ? t : clamp(t, 1, 10);
  }

  /* analysis: the SCORE.analyse() result. softGrades: {factorId: 1..9}, all
   * missing/5 = "typical", which changes nothing. */
  function scoreRating(analysis, softGrades) {
    if (analysis == null) return null;
    // Legacy call shape scoreRating(compositeNumber, grades) — still supported
    // so previously exported analyses can be re-rendered. Checked before the
    // truthiness test, because composite 0 is a legitimate value.
    if (typeof analysis === 'number') return legacyRating(analysis, softGrades);
    // Always rank against the attractiveness ideals, never against the
    // clinical "normal anatomy" bands — see SCORE.RATING_MODEL.
    const ratingModel = analysis.ratingModel || 'community';
    const pop = RATING.ratePopulation(
      analysis.ratingScores || analysis.metricScores, analysis.symmetry,
      ratingModel, analysis.sex || 'neutral');
    if (!pop) return null;

    softGrades = softGrades || {};
    const parts = [];
    let pslAdjust = 0;
    for (const fid in REFS.SOFT_FACTORS) {
      const def = REFS.SOFT_FACTORS[fid];
      const g = clamp(softGrades[fid] == null ? 5 : softGrades[fid], 1, 9);
      const delta = REFS.RATING.maxPslAdjust * def.weight * (g - 5) / 4;
      pslAdjust += delta;
      parts.push({ id: fid, label: def.label, grade: g, weight: def.weight, delta: round(delta, 2) });
    }

    const geometryPsl = pop.pslRaw;
    const C = REFS.CALIBRATION;
    const psl = round(clamp(geometryPsl + pslAdjust, C.minPsl, C.maxPsl), 1);
    const percentile = round(clamp(RATING.normCdf(psl - C.pslAtMedian) * 100, 0.01, 99.99), 1);
    const normie = round(tenFromPsl(psl), 1);
    const tier = REFS.RATING.tiers.find(function (t) { return psl >= t.min; });

    return {
      /* headline */
      psl: psl,
      percentile: percentile,
      percentileText: RATING.percentileText(percentile),
      normie: normie,
      z: round(psl - C.pslAtMedian, 2),
      tier: tier.label, tierNote: tier.note,

      /* geometry-only stage, before the self-graded soft factors */
      geometryPsl: round(geometryPsl, 2),
      geometryPercentile: pop.percentile,
      geometryZ: pop.z,
      softAdjustPsl: round(pslAdjust, 2),
      parts: parts,

      /* the population breakdown, for the "show me why" panels */
      population: pop,
      composite: pop.percentile,   // the 0–100 number now MEANS the percentile
      effectiveMetrics: pop.effectiveMetrics,
      independence: pop.independence,

      /* the 1–10 statement of the same position (`ten`/`decile` are the older
       * field names for it — all three are now one number, never a second
       * opinion) */
      ten: normie,
      base: round(tenFromPsl(geometryPsl, true), 2),
      softAdjust: round(pslAdjust * REFS.RATING.tenPerSd, 2),
      decile: normie,

      formulaText: pop.formulaText +
        ' Soft factors (hair, skin, coloring, eye area) = Σ(±' + REFS.RATING.maxPslAdjust +
        ' PSL × weight × (grade − 5)/4) = ' + (pslAdjust >= 0 ? '+' : '') + round(pslAdjust, 2) +
        ' PSL. Final PSL = ' + psl + ' → ' + percentile + 'th percentile → ' + normie +
        '/10 on the casual scale (' + REFS.RATING.tenAtMedian + ' = the median face, ' +
        REFS.RATING.tenPerSd + ' per standard deviation — the same position as the PSL figure, ' +
        'not the forum’s PSL + 2 shorthand, which would place the median face at 6/10).',
      calibrationNote: pop.calibrationNote,
      disclaimer: 'Experimental community-style estimate. The percentile is a real, checkable claim about where these measurements fall — but it ranks 2-D geometry only, against estimated population figures, and no scientifically validated PSL formula or universal attractiveness score exists.'
    };
  }

  function legacyRating(composite, softGrades) {
    softGrades = softGrades || {};
    const geometryPsl = geometryPslFromComposite(composite);
    const parts = [];
    let pslAdjust = 0;
    for (const fid in REFS.SOFT_FACTORS) {
      const def = REFS.SOFT_FACTORS[fid];
      const g = clamp(softGrades[fid] == null ? 5 : softGrades[fid], 1, 9);
      const delta = REFS.RATING.maxPslAdjust * def.weight * (g - 5) / 4;
      pslAdjust += delta;
      parts.push({ id: fid, label: def.label, grade: g, weight: def.weight, delta: round(delta, 2) });
    }
    const psl = round(clamp(geometryPsl + pslAdjust, REFS.PSL_MIN, REFS.PSL_MAX), 1);
    const tier = REFS.RATING.tiers.find(function (t) { return psl >= t.min; });
    return {
      legacy: true, composite: round(composite), psl: psl,
      geometryPsl: round(geometryPsl, 2), softAdjustPsl: round(pslAdjust, 2),
      percentile: round(clamp(RATING.normCdf(psl - 4) * 100, 0.01, 99.99), 1),
      // Old exports are re-rendered with the CURRENT 1–10 definition on purpose:
      // reproducing the old PSL + 2 number would show a below-median face as
      // above average, which is the bug this path also has to stop repeating.
      normie: round(tenFromPsl(psl), 1),
      ten: round(tenFromPsl(psl), 1),
      decile: round(tenFromPsl(psl), 1),
      tier: tier.label, tierNote: tier.note, parts: parts,
      formulaText: 'Legacy pre-v4 curve (re-rendered from an old export).',
      disclaimer: 'Re-rendered from a pre-v4 export using the old curve.'
    };
  }
  // Backwards-compatible API name.
  const scoreDecile = scoreRating;

  /* ---------------------------- face shape ---------------------------- */
  /* ratios: {lw, jc, fc} — fc may be null (temple points optional). */
  function classifyFaceShape(ratios) {
    if (!ratios || ratios.lw == null || ratios.jc == null) return { available: false, reason: 'Needs hairline, chin, cheekbone and jaw-corner points on the front photo.' };
    const SC = REFS.FACE_SHAPE_SCALES;
    const haveFc = ratios.fc != null;
    const matches = [];
    for (const id in REFS.FACE_SHAPES) {
      const s = REFS.FACE_SHAPES[id];
      let d2 = Math.pow((ratios.lw - s.proto.lw) / SC.lw, 2) + Math.pow((ratios.jc - s.proto.jc) / SC.jc, 2);
      let n = 2;
      if (haveFc) { d2 += Math.pow((ratios.fc - s.proto.fc) / SC.fc, 2); n = 3; }
      const sim = Math.exp(-d2 / (2 * n)); // dimension-normalized soft similarity
      matches.push({ id: id, label: s.label, sim: sim, d: Math.sqrt(d2 / n) });
    }
    matches.sort(function (a, b) { return a.d - b.d; });

    /* The share each prototype gets. Softmax over the RMS distance with a
     * temperature, NOT a straight normalization of `sim`: seven prototypes
     * normalized flat came out 19% / 18% / 17% even when one was clearly
     * nearest, which reads as "the tool has no idea" rather than as a result.
     * The temperature is the distance over which a prototype stops competing;
     * a genuine match now lands in the 35–60% range and a real tie still shows
     * as one. */
    const T = REFS.FACE_SHAPE_TEMP;
    matches.forEach(function (m) { m.wgt = Math.exp(-(m.d * m.d) / (2 * T * T)); });
    const total = matches.reduce(function (a, m) { return a + m.wgt; }, 0) || 1;
    matches.forEach(function (m) { m.pct = Math.round(100 * m.wgt / total); delete m.wgt; });
    const top = matches[0], second = matches[1];
    const blend = second.pct >= top.pct - 8; // near-tie → report a blend
    return {
      available: true,
      ratios: { lw: round(ratios.lw, 2), jc: round(ratios.jc, 2), fc: haveFc ? round(ratios.fc, 2) : null },
      primary: top, secondary: second, blend: blend, matches: matches,
      def: REFS.FACE_SHAPES[top.id],
      secondaryDef: REFS.FACE_SHAPES[second.id],
      approxNote: (haveFc ? '' : 'Temple points not placed — forehead width was left out of the classification (lower confidence). ') +
        'Shape ratios use hairline→chin length vs cheekbone, jaw and forehead widths. Real faces are blends; treat near-ties as “between shapes”.',
      trace: [
        'Face length ÷ cheekbone width (L/W) = ' + round(ratios.lw, 3),
        'Jaw width ÷ cheekbone width = ' + round(ratios.jc, 3),
        haveFc ? 'Forehead width ÷ cheekbone width = ' + round(ratios.fc, 3) : 'Forehead width unavailable (optional temple points not placed)',
        'Nearest prototypes: ' + matches.slice(0, 3).map(function (m) { return m.label + ' ' + m.pct + '%'; }).join(', ')
      ]
    };
  }

  /* ------------------------- feature readouts -------------------------- */
  function band(v, stops) {
    // stops: [[max, text], ...] ascending; last entry = fallback
    for (let i = 0; i < stops.length - 1; i++) if (v < stops[i][0]) return stops[i][1];
    return stops[stops.length - 1][1];
  }

  /* metricScores from SCORE.analyse; returns [{group, title, value, text}] */
  function featureReadouts(ms) {
    const out = [];
    function add(id, group, title, fn) {
      const m = ms[id];
      if (!m || m.unavailable) return;
      out.push({ group: group, title: title, value: m.value + ' ' + m.unit, text: fn(m.value), score: m.score });
    }
    add('canthalTilt', 'Eyes', 'Canthal tilt', function (v) {
      return band(v, [[-1, 'Negative tilt — outer corners sit below the inner corners.'], [1.5, 'Neutral tilt — eye axis is close to horizontal.'], [4.5, 'Mildly positive tilt — the classic attractive range in both clinical and community references.'], [8.5, 'Clearly positive (“hunter-eye”) tilt — the community-favoured look.'], [999, 'Strongly upturned outer corners — above the typical positive range.']]);
    });
    add('eyeSpacing', 'Eyes', 'Eye set', function (v) {
      return band(v, [[0.92, 'Close-set eyes relative to eye width.'], [1.08, 'Ideally spaced — the gap between the eyes is about one eye width.'], [999, 'Wide-set eyes relative to eye width.']]);
    });
    add('eyeAspect', 'Eyes', 'Eye openness', function (v) {
      return band(v, [[0.26, 'Narrow, deep-set opening — the community “hunter eyes” zone.'], [0.34, 'Average palpebral opening.'], [999, 'Rounder, more open eye shape.']]);
    });
    add('fwhr', 'Midface', 'Facial width-to-height', function (v) {
      return band(v, [[1.8, 'Longer, narrower midface than average.'], [2.0, 'Balanced, compact midface — within the favoured band.'], [999, 'Notably wide, compact midface — high fWHR.']]);
    });
    add('midfaceRatio', 'Midface', 'Midface compactness', function (v) {
      return band(v, [[0.95, 'Compact (short) midface relative to eye spacing.'], [1.06, 'Ideal midface proportion (≈1.0).'], [999, 'Long midface relative to eye spacing.']]);
    });
    add('jawZygRatio', 'Jaw', 'Jaw width', function (v) {
      return band(v, [[0.72, 'Tapered jaw, clearly narrower than the cheekbones.'], [0.82, 'Average jaw-to-cheekbone proportion.'], [0.92, 'Wide, square jaw — the community-favoured masculine band.'], [999, 'Jaw nearly as wide as (or wider than) the cheekbones.']]);
    });
    add('gonial', 'Jaw', 'Gonial angle', function (v) {
      return band(v, [[115, 'Very sharp jaw angle — strong ramus definition (rare).'], [128, 'Well-defined jaw angle in the favoured range.'], [135, 'Average jaw-angle definition.'], [999, 'Steep/open jaw angle — softer jawline transition.']]);
    });
    add('convexity', 'Profile', 'Profile type', function (v) {
      return band(v, [[165, 'Convex profile — the chin sits back relative to the forehead line.'], [175, 'Straight, balanced profile — the orthodontic ideal.'], [999, 'Concave profile — chin/lower face projects forward strongly.']]);
    });
    add('chinProjection', 'Chin', 'Chin projection', function (v) {
      return band(v, [[-7, 'Recessed chin relative to the vertical through the nose root.'], [2, 'Well-projected chin, on or near the ideal vertical.'], [999, 'Prominent chin, ahead of the reference vertical.']]);
    });
    add('nasolabial', 'Nose', 'Nose–lip angle', function (v) {
      return band(v, [[97, 'Acute nasolabial angle — downward-set nose base (community male guides favour this end).'], [113, 'Balanced nasolabial angle.'], [999, 'Open nasolabial angle — upturned nose base.']]);
    });
    add('nasofacial', 'Nose', 'Nose projection', function (v) {
      return band(v, [[30, 'Flat nasofacial angle — the nose sits close to the facial plane.'], [36, 'Ideal projection — the nose stands away from the face by the classical amount.'], [40, 'Prominent but still within the normal range.'], [999, 'Strongly projected nose relative to the facial plane.']]);
    });
    add('lipRatio', 'Lips', 'Lip balance', function (v) {
      return band(v, [[0.5, 'Upper lip is thin relative to the lower lip.'], [0.8, 'Classic 1:1.6 upper/lower balance.'], [999, 'Full upper lip relative to the lower lip.']]);
    });
    add('philtrumRatio', 'Lips', 'Philtrum length', function (v) {
      return band(v, [[0.17, 'Short philtrum — the community-favoured compact upper lip zone.'], [0.24, 'Average philtrum length.'], [999, 'Long philtrum relative to the lower face.']]);
    });
    add('foreheadSlope', 'Upper face', 'Forehead angle', function (v) {
      return band(v, [[4, 'Upright, vertical forehead.'], [18, 'Typical backwards forehead slope.'], [999, 'Strongly sloped forehead.']]);
    });
    return out;
  }

  const API = { scoreRating: scoreRating, scoreDecile: scoreDecile, geometryPslFromComposite: geometryPslFromComposite, baseFromComposite: baseFromComposite, tenFromPsl: tenFromPsl, classifyFaceShape: classifyFaceShape, featureReadouts: featureReadouts, rating: RATING };
  if (isNode) module.exports = API;
  else root.FM_INSIGHTS = API;
})(typeof window !== 'undefined' ? window : globalThis);
