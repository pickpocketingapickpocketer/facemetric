/* FaceMetric — population rating engine (Node-testable).
 *
 * Turns per-metric scores into a percentile and a PSL number that actually
 * mean something, replacing the old "average ~30 scores, then raise to a
 * power" approach that squashed every face into the same bucket.
 *
 * The pipeline, in one paragraph:
 *   Each metric has a population distribution (REFS.POP). Running that
 *   distribution through the metric's own scoring curve tells us how that
 *   metric scores across ordinary faces — its mean and spread. A face's score
 *   is then converted to a z-score against THAT, so "80/100" is interpreted
 *   relative to what 80 is worth on that particular metric. The z-scores are
 *   combined with importance weights, corrected for the fact that facial
 *   metrics correlate with each other, and the result is read as a percentile.
 *   PSL is then just 4 + z, which is the community's own rarity convention
 *   (PSL 4 = 50th percentile, 5 = 84th, 6 = 97.7th, 7 = 99.87th).
 *
 * Everything here is deterministic and closed-form-ish: the population
 * statistics are computed by fixed-grid numerical integration over the normal
 * density, not by random sampling, so results never drift between runs and
 * there are no generated calibration constants to keep in sync.
 */
(function (root) {
  'use strict';
  const isNode = (typeof module !== 'undefined' && module.exports);
  const REFS = isNode ? require('./references.js') : root.FM_REFS;
  const SCORE = isNode ? require('./scoring.js') : root.FM_SCORE;

  function round(v, dp) { const f = Math.pow(10, dp == null ? 1 : dp); return Math.round(v * f) / f; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /* ----------------------------- normal maths ----------------------------- */
  /* Abramowitz & Stegun 7.1.26 — plenty accurate for a percentile display. */
  function erf(x) {
    const s = x < 0 ? -1 : 1; x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
    return s * (1 - poly * Math.exp(-x * x));
  }
  function normCdf(z) { return 0.5 * (1 + erf(z / Math.SQRT2)); }
  /* Acklam's inverse normal CDF (rational approximation, |error| < 1.15e-9). */
  function normInv(p) {
    if (p <= 0) return -Infinity;
    if (p >= 1) return Infinity;
    const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
    const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
    const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    const pl = 0.02425, ph = 1 - pl;
    let q, r;
    if (p < pl) {
      q = Math.sqrt(-2 * Math.log(p));
      return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    if (p > ph) {
      q = Math.sqrt(-2 * Math.log(1 - p));
      return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    q = p - 0.5; r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }

  /* ------------------------- quantile calibration -------------------------
   * calibration.js holds, per reference model and sex, a monotone table of
   * [zRaw, z] pairs measured on a simulated population. Linear interpolation
   * between them, linear extrapolation past the ends (in z space, so the tails
   * stay smooth). If the table is missing we fall back to treating zRaw as
   * already normal, which is the pre-calibration behaviour. */
  let calibCache;
  function calibData() {
    if (calibCache !== undefined) return calibCache;
    if (isNode) {
      // absent during the bootstrap run that generates it
      try { calibCache = require('./calibration.js'); } catch (e) { calibCache = null; }
    } else calibCache = root.FM_CALIB || null;
    return calibCache;
  }
  function calibTable(model, sex) {
    const C = calibData();
    if (!C || !C.tables) return null;
    return C.tables[model + '|' + sex] || C.tables[model + '|neutral'] || null;
  }
  function calibrateZ(zRaw, model, sex) {
    const t = calibTable(model, sex);
    if (!t || t.length < 2) return zRaw;
    if (zRaw <= t[0][0]) {
      const s = (t[1][1] - t[0][1]) / Math.max(1e-9, t[1][0] - t[0][0]);
      return t[0][1] + (zRaw - t[0][0]) * s;
    }
    const n = t.length;
    if (zRaw >= t[n - 1][0]) {
      const s = (t[n - 1][1] - t[n - 2][1]) / Math.max(1e-9, t[n - 1][0] - t[n - 2][0]);
      return t[n - 1][1] + (zRaw - t[n - 1][0]) * s;
    }
    for (let i = 1; i < n; i++) {
      if (zRaw <= t[i][0]) {
        const f = (zRaw - t[i - 1][0]) / Math.max(1e-9, t[i][0] - t[i - 1][0]);
        return t[i - 1][1] + f * (t[i][1] - t[i - 1][1]);
      }
    }
    return zRaw;
  }

  /* The "your worst feature is the one people notice" rule: a metric below the
   * population average counts harder than an equally good one above it. */
  function failoShape(z) {
    const w = REFS.CALIBRATION.failoWeight;
    return z < 0 ? z * w : z;
  }

  /* ------------------- population statistics per metric -------------------
   * Fixed 4.5-sigma grid, Simpson-weighted via the normal density. Returns the
   * mean/sd of the metric's SCORE and of its failo-shaped z, so a live face can
   * be standardised against ordinary faces on that same metric. */
  const statCache = {};
  const GRID_N = 241, GRID_SPAN = 4.5;

  function metricStats(metricId, model, sex) {
    const key = metricId + '|' + model + '|' + sex;
    if (statCache[key]) return statCache[key];
    const def = REFS.METRICS[metricId];
    if (!def) return null;
    const pop = REFS.popFor(def, sex);
    if (!pop) return null;

    let wSum = 0, sSum = 0, s2Sum = 0;
    const samples = [];
    for (let i = 0; i < GRID_N; i++) {
      const t = -GRID_SPAN + (2 * GRID_SPAN * i) / (GRID_N - 1);
      const w = Math.exp(-0.5 * t * t);                 // unnormalised normal density
      const v = pop.mean + pop.sd * t;
      const s = SCORE.scoreValue(def, v, model, sex).score;
      samples.push({ w: w, s: s });
      wSum += w; sSum += w * s; s2Sum += w * s * s;
    }
    const mean = sSum / wSum;
    const sd = Math.sqrt(Math.max(1e-9, s2Sum / wSum - mean * mean));

    // second pass: distribution of the failo-shaped z
    let uSum = 0, u2Sum = 0;
    samples.forEach(function (p) {
      const u = failoShape((p.s - mean) / sd);
      uSum += p.w * u; u2Sum += p.w * u * u;
    });
    const uMean = uSum / wSum;
    const uSd = Math.sqrt(Math.max(1e-9, u2Sum / wSum - uMean * uMean));

    /* Best attainable contribution on this metric: what a perfect 100 is worth
     * once standardised. It is the natural yardstick for how much this metric
     * is allowed to matter in either direction — see softFloor. */
    const uMax = (failoShape((100 - mean) / sd) - uMean) / uSd;

    /* Weighted score CDF, for reporting an honest per-metric percentile — see
     * scorePercentile. Kept sorted so the lookup is a scan over 241 points. */
    const cdf = samples.slice().sort(function (a, b) { return a.s - b.s; });

    const out = { mean: mean, sd: sd, uMean: uMean, uSd: uSd, uMax: uMax, pop: pop, cdf: cdf, cdfW: wSum };
    statCache[key] = out;
    return out;
  }

  /* Where a score actually falls in the population, as a percentile.
   *
   * NOT normCdf(z): a metric's score is a folded distance from the ideal capped
   * at 100, so its distribution piles up against the ceiling and has a long
   * lower tail. Standardising it gives numbers that are fine for ranking but
   * meaningless as probabilities — an eye-spacing measurement 2.7 population SD
   * from the mean came out as z −4.09, which the breakdown panel then displayed
   * as "0th percentile", i.e. rarer than 1 in 20,000. That is the kind of claim
   * that makes the whole page unbelievable, and it was wrong: the honest figure
   * is the share of the population this score actually beats, which the same
   * integration grid already knows. Ties (everyone pinned at 100) get mid-rank
   * treatment, so a perfect score reads as the middle of the top group rather
   * than as the 100th percentile. */
  function scorePercentile(stats, score, z) {
    if (!stats || !stats.cdf) return clamp(normCdf(z) * 100, 0.1, 99.9);
    let below = 0, equal = 0;
    for (const p of stats.cdf) {
      if (p.s < score - 1e-9) below += p.w;
      else if (p.s <= score + 1e-9) equal += p.w;
    }
    return clamp(100 * (below + 0.5 * equal) / stats.cdfW, 0.1, 99.9);
  }

  /* Same treatment for symmetry, which is scored by its own formula. */
  function symmetryStats() {
    const p = REFS.SYMMETRY_POP;
    return { mean: p.mean, sd: p.sd, uMean: 0, uSd: 1, uMax: (100 - p.mean) / p.sd, pop: p, raw: true };
  }

  /* --------------------- one-sided influence limiting ---------------------
   * Metric scores are capped at 100, so each metric's contribution is bounded
   * above at uMax — typically +0.6 to +1.3 — while below it runs unbounded: a
   * single badly-placed landmark can produce −7. Left alone, twenty-eight good
   * measurements and three bad ones average out below the median, which is
   * exactly the bug that scored a professional model as an average face.
   *
   * So the lower tail is compressed to be commensurate with the upper one: a
   * contribution passes through untouched down to −uMax, then bends smoothly
   * toward an asymptote at −limitRatio × uMax. No feature can cost more than
   * ~limitRatio times what its best possible version could earn. The bend is a
   * tanh, so ordering is preserved everywhere — a badly wrong measurement still
   * ranks below a merely weak one, it just cannot outvote the rest of the face.
   */
  function softFloor(u, uMax) {
    const knee = Math.max(uMax, 0.2);
    if (u >= -knee) return u;
    const span = (REFS.CALIBRATION.limitRatio - 1) * knee;
    if (span <= 0) return -knee;
    return -knee - span * Math.tanh((-u - knee) / span);
  }

  /* Standardised, failo-shaped contribution of one metric score. */
  function metricZ(metricId, score, model, sex) {
    const st = metricStats(metricId, model, sex);
    if (!st) return null;
    const z = (score - st.mean) / st.sd;
    return { z: round(z, 3), u: round((failoShape(z) - st.uMean) / st.uSd, 3), stats: st };
  }

  /* Importance-weighted quantile of f(part) over parts. Used for the median
   * and MAD the robust aggregator centres on, so a tier-3 metric counts for
   * more than a tier-1 one when deciding what "typical for this face" means. */
  function weightedQuantile(parts, f, q) {
    const rows = parts.map(function (p) { return { v: f(p), w: p.w }; })
      .sort(function (a, b) { return a.v - b.v; });
    const total = rows.reduce(function (s, r) { return s + r.w; }, 0);
    if (total <= 0) return rows.length ? rows[0].v : 0;
    let acc = 0;
    for (const r of rows) {
      acc += r.w;
      if (acc >= q * total) return r.v;
    }
    return rows[rows.length - 1].v;
  }

  /* ------------------------------ the rating ------------------------------
   * metricScores: output of SCORE.scoreMetrics; symmetry: measure bundle's
   * symmetry block. Returns null only if nothing at all could be measured. */
  function ratePopulation(metricScores, symmetry, model, sex) {
    const C = REFS.CALIBRATION;
    const parts = [], excluded = [], noPopulation = [];
    let wSum = 0, w2Sum = 0, wuSum = 0;

    function addPart(id, label, score, confidence, importance, stats, z, u, suspect) {
      const w = importance * clamp(confidence == null ? 1 : confidence, 0, 1);
      if (w <= 0) return;
      /* Measurements already flagged suspect (more than 4 population SD outside
       * the ideal band) are dropped outright. At that distance a misplaced
       * landmark is far more likely than the anatomy, so the metric is excluded
       * and reported back for checking rather than allowed to sink the result. */
      if (suspect) {
        excluded.push({ id: id, label: label, score: round(score), z: round(z, 2) });
        return;
      }
      const limited = clamp(softFloor(u, stats.uMax), -C.clampZ, C.clampZ);
      wSum += w; w2Sum += w * w; wuSum += w * limited;
      parts.push({
        id: id, label: label, score: round(score), importance: importance,
        confidence: round(confidence, 2), weight: round(w, 2),
        z: round(z, 2), uRaw: round(u, 2), u: round(limited, 2),
        uMax: round(stats.uMax, 2), damped: limited - u > 0.05, suspect: false,
        popMean: round(stats.mean), popSd: round(stats.sd, 1),
        percentile: round(scorePercentile(stats, score, z))
      });
    }

    for (const id in metricScores) {
      const m = metricScores[id];
      if (!m || m.unavailable) continue;
      const imp = REFS.IMPORTANCE[id];
      if (!imp) continue;
      const mz = metricZ(id, m.score, model, sex);
      /* A measured, importance-carrying metric with no population figures for
       * this sex used to be dropped here without a word. That is how the four
       * dimorphic metrics (fWHR, canthal tilt, jaw width, nasolabial) vanished
       * from every `sex: neutral` rating — including two of the eight decisive
       * ones — so a face was rated on its remaining features and nobody could
       * see why. REFS.POP now covers all three sexes; this list exists so the
       * same gap can never again be invisible. */
      if (!mz) {
        noPopulation.push({ id: id, label: m.def ? m.def.label : id, importance: imp, score: round(m.score) });
        continue;
      }
      addPart(id, m.def ? m.def.label : id, m.score, m.confidence, imp, mz.stats, mz.z, mz.u, m.suspect);
    }
    if (symmetry && symmetry.available && REFS.IMPORTANCE.symmetry) {
      const st = symmetryStats();
      const z = (symmetry.score - st.mean) / st.sd;
      addPart('symmetry', 'Facial symmetry', symmetry.score,
        symmetry.confidence == null ? 0.9 : symmetry.confidence,
        REFS.IMPORTANCE.symmetry, st, z, failoShape(z));
    }
    if (!parts.length || wSum <= 0) return null;

    /* Weighted mean of the standardised contributions. Its variance is NOT
     * 1/n: metrics correlate, which is exactly why an average of many of them
     * still separates faces instead of collapsing to the middle. Under a
     * shared-factor model with average correlation rho:
     *     Var(Z) = rho + (1 - rho) * Σw² / (Σw)²
     * The second term shrinks as more independent metrics are measured, so a
     * partial analysis (front only, profile only) is handled exactly and
     * conservatively rather than being silently mis-scaled. */
    const Z = wuSum / wSum;
    const herfindahl = w2Sum / (wSum * wSum);
    const varZ = C.rho + (1 - C.rho) * herfindahl;
    const zRaw = Z / Math.sqrt(varZ);

    /* zRaw is scale-corrected but NOT normally distributed: every metric score
     * is capped at 100, so the aggregate has a hard ceiling and a long lower
     * tail. Reading it straight through a normal CDF would squash the whole
     * top of the scale — which is precisely the bug this rewrite exists to
     * fix. The quantile table in calibration.js (generated by
     * test/calibrate.js from a simulated population) maps zRaw onto a true
     * normal z, so percentiles mean what they say and the upper tiers are
     * actually reachable. */
    const z = calibrateZ(zRaw, model, sex);
    const percentile = clamp(normCdf(z) * 100, 0.01, 99.99);
    const psl = clamp(C.pslAtMedian + C.pslPerSd * z, C.minPsl, C.maxPsl);

    parts.sort(function (a, b) { return b.u * b.weight - a.u * a.weight; });

    return {
      z: round(z, 2),
      zRaw: round(zRaw, 3),
      calibrated: !!calibTable(model, sex),
      percentile: round(percentile, 1),
      psl: round(psl, 1),
      pslRaw: psl,
      effectiveMetrics: parts.length,
      excluded: excluded,
      noPopulation: noPopulation,
      damped: parts.filter(function (p) { return p.damped; })
        .map(function (p) { return { id: p.id, label: p.label, z: p.z, uRaw: p.uRaw, u: p.u }; }),
      independence: round(1 / herfindahl, 1),
      varianceFactor: round(varZ, 3),
      parts: parts,
      strongest: parts.slice(0, 5),
      weakest: parts.slice(-5).reverse(),
      formulaText:
        'Each measurement is converted to a z-score against how that same measurement is distributed in the population, ' +
        'shaped so a below-average feature counts ×' + C.failoWeight + ' (the community "your worst feature is what people see" rule), ' +
        'then combined with importance × confidence weights. Weighted mean z = ' + round(Z, 3) +
        ', corrected for inter-metric correlation (rho = ' + C.rho + ', effective independent measurements ≈ ' + round(1 / herfindahl, 1) + ') ' +
        '→ overall z = ' + round(z, 2) + ' → percentile ' + round(percentile, 1) + '% → PSL = ' + C.pslAtMedian + ' + z = ' + round(psl, 1) + '.',
      calibrationNote:
        'PSL = 4 + z is the community\'s own rarity convention: PSL 4 = 50th percentile, 5 = 84th, 6 = 97.7th, 7 = 99.87th. ' +
        'The percentile is the honest number here — it is a claim about where these measurements sit among ordinary faces, ' +
        'and it is only as good as the population estimates in references.js and the landmarks you confirmed.'
    };
  }

  /* Percentile → plain words, so the UI never has to say "you are a 4.6". */
  function percentileText(p) {
    if (p >= 99) return 'top 1% of the measured distribution';
    if (p >= 97) return 'top 3%';
    if (p >= 90) return 'top 10%';
    if (p >= 84) return 'top 16% — one standard deviation above the median face';
    if (p >= 70) return 'above the median, inside the ordinary range';
    if (p >= 40) return 'around the median face';
    if (p >= 16) return 'below the median, inside the ordinary range';
    if (p >= 3) return 'bottom 16%';
    return 'bottom 3% — check landmark placement before trusting this';
  }

  const API = {
    normCdf: normCdf, normInv: normInv, failoShape: failoShape,
    metricStats: metricStats, metricZ: metricZ, calibrateZ: calibrateZ, scorePercentile: scorePercentile,
    ratePopulation: ratePopulation, percentileText: percentileText,
    _clearCache: function () { for (const k in statCache) delete statCache[k]; }
  };
  if (isNode) module.exports = API;
  else root.FM_RATING = API;
})(typeof window !== 'undefined' ? window : globalThis);
