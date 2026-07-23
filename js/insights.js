/* FaceMetric — insights engine (Node-testable).
 * Three jobs on top of the raw scoring:
 *   1. Unified rating: geometry composite → PSL 1–8 via the documented strict
 *      curve, then self-graded soft factors (hair, skin, coloring, eye-area
 *      extras) shift it by at most ±1 PSL. The optional 1–10 display is derived
 *      from that same result (PSL × 1.25), so the app never shows two competing
 *      PSL values for one face.
 *   2. Face-shape classification from front width/length ratios against
 *      prototype shapes, with haircut guidance per shape.
 *   3. Plain-language feature readouts derived from the measured values.
 * Everything deterministic, everything traced.
 */
(function (root) {
  'use strict';
  const isNode = (typeof module !== 'undefined' && module.exports);
  const REFS = isNode ? require('./references.js') : root.FM_REFS;

  function round(v, dp) { const f = Math.pow(10, dp == null ? 1 : dp); return Math.round(v * f) / f; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /* --------------------------- unified rating -------------------------- */
  function geometryPslFromComposite(composite) {
    const c = clamp(composite, 0, 100);
    return clamp(REFS.PSL_MIN + REFS.PSL_SPAN * Math.pow(c / 100, REFS.PSL_EXPONENT), REFS.PSL_MIN, REFS.PSL_MAX);
  }

  /* Backwards-compatible helper: returns the 1–10 equivalent of the same PSL
   * curve instead of maintaining a second, contradictory anchor curve. */
  function baseFromComposite(composite) {
    return geometryPslFromComposite(composite) * REFS.RATING.pslToTen;
  }

  /* softGrades: {factorId: grade 0..10}; missing factor = 5 (typical). */
  function scoreRating(composite, softGrades) {
    if (composite == null) return null;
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
    const ten = round(clamp(psl * REFS.RATING.pslToTen, 1, 10), 1);
    const tier = REFS.RATING.tiers.find(function (t) { return psl >= t.min; });
    return {
      composite: round(composite),
      geometryPsl: round(geometryPsl, 2),
      softAdjustPsl: round(pslAdjust, 2),
      psl: psl,
      ten: ten,
      // Legacy field names retained so older exported-analysis readers do not break.
      base: round(geometryPsl * REFS.RATING.pslToTen, 2),
      softAdjust: round(pslAdjust * REFS.RATING.pslToTen, 2),
      decile: ten,
      tier: tier.label, tierNote: tier.note, parts: parts,
      formulaText: 'geometry PSL = ' + REFS.PSL_MIN + ' + ' + REFS.PSL_SPAN +
        ' × (composite ' + round(composite) + '/100)^' + REFS.PSL_EXPONENT + ' = ' + round(geometryPsl, 2) +
        ' ; soft adjustment = Σ(±' + REFS.RATING.maxPslAdjust + ' PSL × weight × (grade − 5)/4) = ' +
        (pslAdjust >= 0 ? '+' : '') + round(pslAdjust, 2) +
        ' ; final PSL = clamp(geometry PSL + adjustment, 1, 8) = ' + psl +
        ' ; 1–10 equivalent = PSL × ' + REFS.RATING.pslToTen + ' = ' + ten,
      disclaimer: 'Experimental community-style estimate. It uses documented measurements and a strict, transparent calibration, but no scientifically validated PSL formula or universal attractiveness score exists.'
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
    matches.sort(function (a, b) { return b.sim - a.sim; });
    const total = matches.reduce(function (a, m) { return a + m.sim; }, 0);
    matches.forEach(function (m) { m.pct = Math.round(100 * m.sim / total); });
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
    add('noseProjection', 'Nose', 'Nose projection', function (v) {
      return band(v, [[0.52, 'Low nasal projection for its length.'], [0.63, 'Ideal projection (Goode ratio range).'], [999, 'Strong nasal projection for its length.']]);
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

  const API = { scoreRating: scoreRating, scoreDecile: scoreDecile, geometryPslFromComposite: geometryPslFromComposite, baseFromComposite: baseFromComposite, classifyFaceShape: classifyFaceShape, featureReadouts: featureReadouts };
  if (isNode) module.exports = API;
  else root.FM_INSIGHTS = API;
})(typeof window !== 'undefined' ? window : globalThis);
