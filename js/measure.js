/* FaceMetric — deterministic measurement engine (Node-testable).
 * Input: confirmed landmark maps in ORIGINAL image pixel coordinates.
 * Output: per-metric {value, confidence, trace[], approx, missing[]} plus a
 * symmetry analysis. All ratios are scale-independent; nothing here invents
 * 3-D skeletal data — everything derives from the 2-D points provided.
 */
(function (root) {
  'use strict';
  const G = (typeof module !== 'undefined' && module.exports) ? require('./geometry.js') : root.FM_GEOM;

  const r2 = function (v) { return G.round(v, 2); };
  const r1 = function (v) { return G.round(v, 1); };

  function pget(points, id) { return points[id] || null; }

  function confOf(raw, ids, penalty) {
    let c = 1;
    ids.forEach(function (id) {
      const p = raw[id];
      c = Math.min(c, (p && p.conf != null) ? p.conf : 0.9);
    });
    return Math.max(0.3, c * (penalty || 1));
  }

  /* Build one metric result or a "missing" stub. */
  function metric(id, needIds, raw, pts, fn, opts) {
    opts = opts || {};
    const missing = needIds.filter(function (n) { return !pts[n]; });
    if (missing.length) return { id: id, missing: missing, trace: [], approx: !!opts.approx, confidence: 0 };
    const out = fn();
    out.id = id;
    out.missing = [];
    out.approx = !!(opts.approx || out.approx);
    out.confidence = r2(confOf(raw, needIds, (out.approx ? 0.85 : 1) * (opts.confPenalty || 1)));
    return out;
  }

  /* ------------------------------ FRONT ------------------------------ */
  function measureFront(input) {
    const raw = input.points;                       // {id:{x,y,conf}}
    const rc = G.rollCorrect(raw, 'f_pupil_L', 'f_pupil_R');
    const P = rc.points;
    const rollDeg = rc.rollDeg;
    const res = {};
    const vd = function (a, b) { return Math.abs(P[b].y - P[a].y); };  // vertical dist
    const hd = function (a, b) { return Math.abs(P[b].x - P[a].x); };  // horizontal dist

    const ipd = (P.f_pupil_L && P.f_pupil_R) ? G.dist(P.f_pupil_L, P.f_pupil_R) : null;

    res.thirdsDeviation = metric('thirdsDeviation', ['f_trichion', 'f_glabella', 'f_subnasale', 'f_menton'], raw, P, function () {
      const t1 = vd('f_trichion', 'f_glabella'), t2 = vd('f_glabella', 'f_subnasale'), t3 = vd('f_subnasale', 'f_menton');
      const tot = t1 + t2 + t3;
      const sh = [t1 / tot, t2 / tot, t3 / tot].map(function (s) { return s * 100; });
      const dev = sh.reduce(function (a, s) { return a + Math.abs(s - 100 / 3); }, 0) / 3;
      return {
        value: r2(dev),
        trace: [
          'Upper third (hairline→brow): ' + r1(t1) + 'px = ' + r1(sh[0]) + '% of face height',
          'Middle third (brow→nose base): ' + r1(t2) + 'px = ' + r1(sh[1]) + '%',
          'Lower third (nose base→chin): ' + r1(t3) + 'px = ' + r1(sh[2]) + '%',
          'Mean |share − 33.3%| = ' + r2(dev) + ' percentage points'
        ],
        extra: { shares: sh.map(r1) }
      };
    }, { approx: true }); // hairline placement is inherently uncertain

    res.lowerThirdRatio = metric('lowerThirdRatio', ['f_subnasale', 'f_stomion', 'f_menton'], raw, P, function () {
      const a = vd('f_subnasale', 'f_stomion'), b = vd('f_subnasale', 'f_menton');
      return { value: r2(a / b), trace: ['Subnasale→stomion: ' + r1(a) + 'px', 'Subnasale→menton: ' + r1(b) + 'px', 'Ratio = ' + r2(a / b) + ' (classical ideal 0.333)'] };
    });

    res.chinHeightRatio = metric('chinHeightRatio', ['f_stomion', 'f_menton', 'f_subnasale'], raw, P, function () {
      const a = vd('f_stomion', 'f_menton'), b = vd('f_subnasale', 'f_menton');
      return { value: r2(a / b), trace: ['Stomion→menton: ' + r1(a) + 'px', 'Subnasale→menton: ' + r1(b) + 'px', 'Ratio = ' + r2(a / b) + ' (classical ideal 0.667)'] };
    });

    res.fwhr = metric('fwhr', ['f_zygion_L', 'f_zygion_R', 'f_glabella', 'f_ls'], raw, P, function () {
      const w = G.dist(P.f_zygion_L, P.f_zygion_R), h = vd('f_glabella', 'f_ls');
      return { value: r2(w / h), trace: ['Bizygomatic width: ' + r1(w) + 'px', 'Brow→upper-lip height: ' + r1(h) + 'px', 'fWHR = ' + r2(w / h)] };
    });

    res.fifthsDeviation = metric('fifthsDeviation', ['f_zygion_L', 'f_exo_L', 'f_endo_L', 'f_endo_R', 'f_exo_R', 'f_zygion_R'], raw, P, function () {
      const xs = ['f_zygion_L', 'f_exo_L', 'f_endo_L', 'f_endo_R', 'f_exo_R', 'f_zygion_R'].map(function (id) { return P[id].x; });
      const segs = []; for (let i = 0; i < 5; i++) segs.push(Math.abs(xs[i + 1] - xs[i]));
      const tot = segs.reduce(function (a, b) { return a + b; }, 0);
      const sh = segs.map(function (s) { return 100 * s / tot; });
      const dev = sh.reduce(function (a, s) { return a + Math.abs(s - 20); }, 0) / 5;
      const names = ['Edge→outer corner (L)', 'Eye width (L)', 'Between eyes', 'Eye width (R)', 'Outer corner→edge (R)'];
      return {
        value: r2(dev),
        trace: names.map(function (n, i) { return n + ': ' + r1(segs[i]) + 'px = ' + r1(sh[i]) + '%'; })
          .concat(['Mean |share − 20%| = ' + r2(dev) + ' percentage points', 'Face edge approximated by the zygion points.']),
        extra: { shares: sh.map(r1) }
      };
    }, { approx: true });

    res.eyeSpacing = metric('eyeSpacing', ['f_endo_L', 'f_endo_R', 'f_exo_L', 'f_exo_R'], raw, P, function () {
      const icd = G.dist(P.f_endo_L, P.f_endo_R);
      const wl = G.dist(P.f_endo_L, P.f_exo_L), wr = G.dist(P.f_endo_R, P.f_exo_R);
      const v = icd / ((wl + wr) / 2);
      return { value: r2(v), trace: ['Intercanthal distance: ' + r1(icd) + 'px', 'Eye width L: ' + r1(wl) + 'px, R: ' + r1(wr) + 'px (mean ' + r1((wl + wr) / 2) + ')', 'Ratio = ' + r2(v) + ' (ideal ≈ 1.0)'] };
    });

    res.esr = metric('esr', ['f_pupil_L', 'f_pupil_R', 'f_zygion_L', 'f_zygion_R'], raw, P, function () {
      const w = G.dist(P.f_zygion_L, P.f_zygion_R);
      return { value: r2(ipd / w), trace: ['Interpupillary distance: ' + r1(ipd) + 'px', 'Bizygomatic width: ' + r1(w) + 'px', 'ESR = ' + r2(ipd / w)] };
    });

    res.canthalTilt = metric('canthalTilt', ['f_endo_L', 'f_exo_L', 'f_endo_R', 'f_exo_R'], raw, P, function () {
      // Positive = outer corner higher than inner (y is down in image coords).
      const tL = G.deg(Math.atan2(P.f_endo_L.y - P.f_exo_L.y, Math.abs(P.f_endo_L.x - P.f_exo_L.x)));
      const tR = G.deg(Math.atan2(P.f_endo_R.y - P.f_exo_R.y, Math.abs(P.f_exo_R.x - P.f_endo_R.x)));
      const v = (tL + tR) / 2;
      return { value: r2(v), trace: ['Left-eye tilt: ' + r2(tL) + '°', 'Right-eye tilt: ' + r2(tR) + '°', 'Mean canthal tilt = ' + r2(v) + '° (positive = outer corner higher)', 'Measured after roll-correcting the photo by ' + r2(rollDeg) + '°.'], extra: { left: r2(tL), right: r2(tR) } };
    });

    res.eyeAspect = metric('eyeAspect', ['f_lidtop_L', 'f_lidbot_L', 'f_lidtop_R', 'f_lidbot_R', 'f_endo_L', 'f_exo_L', 'f_endo_R', 'f_exo_R'], raw, P, function () {
      const hL = vd('f_lidtop_L', 'f_lidbot_L'), hR = vd('f_lidtop_R', 'f_lidbot_R');
      const wL = G.dist(P.f_endo_L, P.f_exo_L), wR = G.dist(P.f_endo_R, P.f_exo_R);
      const v = (hL / wL + hR / wR) / 2;
      return { value: r2(v), trace: ['Eye opening height L: ' + r1(hL) + 'px / width ' + r1(wL) + 'px = ' + r2(hL / wL), 'Eye opening height R: ' + r1(hR) + 'px / width ' + r1(wR) + 'px = ' + r2(hR / wR), 'Mean aspect ratio = ' + r2(v)] };
    });

    res.midfaceRatio = metric('midfaceRatio', ['f_pupil_L', 'f_pupil_R', 'f_ls'], raw, P, function () {
      const py = (P.f_pupil_L.y + P.f_pupil_R.y) / 2;
      const h = Math.abs(P.f_ls.y - py);
      return { value: r2(h / ipd), trace: ['Pupil line → upper lip: ' + r1(h) + 'px', 'Interpupillary distance: ' + r1(ipd) + 'px', 'Midface ratio = ' + r2(h / ipd)] };
    });

    res.noseIcd = metric('noseIcd', ['f_alare_L', 'f_alare_R', 'f_endo_L', 'f_endo_R'], raw, P, function () {
      const nw = G.dist(P.f_alare_L, P.f_alare_R), icd = G.dist(P.f_endo_L, P.f_endo_R);
      return { value: r2(nw / icd), trace: ['Nose (alar) width: ' + r1(nw) + 'px', 'Intercanthal distance: ' + r1(icd) + 'px', 'Ratio = ' + r2(nw / icd)] };
    });

    res.mouthNose = metric('mouthNose', ['f_cheilion_L', 'f_cheilion_R', 'f_alare_L', 'f_alare_R'], raw, P, function () {
      const mw = G.dist(P.f_cheilion_L, P.f_cheilion_R), nw = G.dist(P.f_alare_L, P.f_alare_R);
      return { value: r2(mw / nw), trace: ['Mouth width: ' + r1(mw) + 'px', 'Nose width: ' + r1(nw) + 'px', 'Ratio = ' + r2(mw / nw)] };
    });

    res.jawZygRatio = metric('jawZygRatio', ['f_gonion_L', 'f_gonion_R', 'f_zygion_L', 'f_zygion_R'], raw, P, function () {
      const j = G.dist(P.f_gonion_L, P.f_gonion_R), z = G.dist(P.f_zygion_L, P.f_zygion_R);
      return { value: r2(j / z), trace: ['Bigonial (jaw) width: ' + r1(j) + 'px', 'Bizygomatic (cheekbone) width: ' + r1(z) + 'px', 'Ratio = ' + r2(j / z)] };
    });

    res.philtrumRatio = metric('philtrumRatio', ['f_subnasale', 'f_ls', 'f_menton'], raw, P, function () {
      const a = vd('f_subnasale', 'f_ls'), b = vd('f_subnasale', 'f_menton');
      return { value: r2(a / b), trace: ['Philtrum (subnasale→upper lip): ' + r1(a) + 'px', 'Lower-face height: ' + r1(b) + 'px', 'Ratio = ' + r2(a / b)] };
    });

    res.lipRatio = metric('lipRatio', ['f_ls', 'f_stomion', 'f_li'], raw, P, function () {
      const u = vd('f_ls', 'f_stomion'), l = vd('f_stomion', 'f_li');
      return { value: r2(u / l), trace: ['Upper vermilion height: ' + r1(u) + 'px', 'Lower vermilion height: ' + r1(l) + 'px', 'Ratio = ' + r2(u / l) + ' (classical ideal ≈ 0.62, i.e. 1:1.6)'] };
    });

    res.browEye = metric('browEye', ['f_browpeak_L', 'f_browpeak_R', 'f_pupil_L', 'f_pupil_R'], raw, P, function () {
      const dL = P.f_pupil_L.y - P.f_browpeak_L.y, dR = P.f_pupil_R.y - P.f_browpeak_R.y;
      const v = ((dL + dR) / 2) / ipd;
      return { value: r2(v), trace: ['Brow→pupil L: ' + r1(dL) + 'px, R: ' + r1(dR) + 'px', 'Mean ÷ IPD (' + r1(ipd) + 'px) = ' + r2(v)] };
    }, { approx: true });

    res.templeWidth = metric('templeWidth', ['f_temple_L', 'f_temple_R', 'f_zygion_L', 'f_zygion_R'], raw, P, function () {
      const t = G.dist(P.f_temple_L, P.f_temple_R), z = G.dist(P.f_zygion_L, P.f_zygion_R);
      return { value: r2(t / z), trace: ['Bitemporal width: ' + r1(t) + 'px', 'Bizygomatic width: ' + r1(z) + 'px', 'Ratio = ' + r2(t / z)] };
    }, { approx: true });

    /* Pose estimate: roll is corrected exactly (eye line); yaw (head turned
     * left/right) cannot be corrected from one 2-D photo, only detected. A
     * turned head makes one eye look narrower and shifts midpoints — which
     * mimics asymmetry. Proxy: relative difference of the two eye widths. */
    let yawRatio = null;
    if (P.f_endo_L && P.f_exo_L && P.f_endo_R && P.f_exo_R) {
      const wL = G.dist(P.f_endo_L, P.f_exo_L), wR = G.dist(P.f_endo_R, P.f_exo_R);
      yawRatio = G.round((wL - wR) / ((wL + wR) / 2), 3);
    }

    /* Face-shape ratios (classified in insights.js): hairline→chin length vs
     * cheekbone / jaw / forehead widths. Forehead is optional (temple points). */
    let faceShape = null;
    if (P.f_trichion && P.f_menton && P.f_zygion_L && P.f_zygion_R && P.f_gonion_L && P.f_gonion_R) {
      const len = vd('f_trichion', 'f_menton');
      const cheek = G.dist(P.f_zygion_L, P.f_zygion_R);
      const jaw = G.dist(P.f_gonion_L, P.f_gonion_R);
      const forehead = (P.f_temple_L && P.f_temple_R) ? G.dist(P.f_temple_L, P.f_temple_R) : null;
      faceShape = {
        lw: G.round(len / cheek, 3), jc: G.round(jaw / cheek, 3),
        fc: forehead != null ? G.round(forehead / cheek, 3) : null,
        px: { length: r1(len), cheek: r1(cheek), jaw: r1(jaw), forehead: forehead != null ? r1(forehead) : null }
      };
    }

    return {
      metrics: res, rollDeg: r2(rollDeg), yawRatio: yawRatio, corrected: P,
      faceShape: faceShape,
      symmetry: measureSymmetry(raw, P, ipd, yawRatio)
    };
  }

  /* ---------------------------- SYMMETRY ----------------------------- */
  const SYM_PAIRS = [
    ['f_endo_L', 'f_endo_R', 'inner eye corners'],
    ['f_exo_L', 'f_exo_R', 'outer eye corners'],
    ['f_pupil_L', 'f_pupil_R', 'pupils'],
    ['f_alare_L', 'f_alare_R', 'nostril edges'],
    ['f_cheilion_L', 'f_cheilion_R', 'mouth corners'],
    ['f_zygion_L', 'f_zygion_R', 'cheekbones'],
    ['f_gonion_L', 'f_gonion_R', 'jaw corners'],
    ['f_browpeak_L', 'f_browpeak_R', 'eyebrow peaks']
  ];
  const SYM_MIDS = [['f_nasion', 'nose root'], ['f_subnasale', 'nose base'], ['f_ls', 'upper lip'], ['f_stomion', 'lip line'], ['f_menton', 'chin']];

  function measureSymmetry(raw, P, ipd, yawRatio) {
    if (!ipd) return { available: false };
    // Head-rotation (yaw) beyond ~10% eye-width difference: lateral and
    // midline components are dominated by pose, not anatomy. Half-weight them
    // and mark the result pose-adjusted / low-confidence instead of reporting
    // fake asymmetry.
    const poseAdjusted = yawRatio != null && Math.abs(yawRatio) > 0.10;
    const latW = poseAdjusted ? 0.5 : 1;
    // Centerline: vertical line through the mean x of available pair midpoints.
    let cx = 0, n = 0;
    SYM_PAIRS.forEach(function (pr) {
      if (P[pr[0]] && P[pr[1]]) { cx += (P[pr[0]].x + P[pr[1]].x) / 2; n++; }
    });
    if (!n) return { available: false };
    cx /= n;

    const comps = [];
    SYM_PAIRS.forEach(function (pr) {
      const a = P[pr[0]], b = P[pr[1]];
      if (!a || !b) return;
      const lat = latW * Math.abs((b.x - cx) - (cx - a.x)) / ipd;  // width asymmetry
      const ver = Math.abs(a.y - b.y) / ipd;                       // height mismatch
      comps.push({ label: pr[2] + ' — lateral', v: lat });
      comps.push({ label: pr[2] + ' — vertical', v: ver });
    });
    SYM_MIDS.forEach(function (m) {
      if (!P[m[0]]) return;
      comps.push({ label: m[1] + ' — midline drift', v: latW * Math.abs(P[m[0]].x - cx) / ipd });
    });

    const rms = Math.sqrt(comps.reduce(function (a, c) { return a + c.v * c.v; }, 0) / comps.length);
    const score = Math.max(0, Math.min(100, 100 - 500 * rms));
    comps.sort(function (a, b) { return b.v - a.v; });
    const baseConf = confOf(raw, SYM_PAIRS.flatMap(function (p) { return [p[0], p[1]]; }).filter(function (id) { return raw[id]; }));
    return {
      available: true,
      score: r1(score),
      rms: G.round(rms, 4),
      centerlineX: r1(cx),
      poseAdjusted: poseAdjusted,
      yawRatio: yawRatio,
      components: comps.map(function (c) { return { label: c.label, pctIpd: r2(c.v * 100) }; }),
      formulaText: 'score = 100 − 500 × RMS(asymmetry components), each component normalized by interpupillary distance. 0 asymmetry → 100; RMS of 3% of IPD → 85.' +
        (poseAdjusted ? ' NOTE: the head appears rotated (yaw proxy: eye widths differ by ' + Math.round(Math.abs(yawRatio) * 100) + '%). Lateral/midline components were half-weighted because they are dominated by pose, not anatomy — treat this symmetry score as low-confidence and re-shoot a straighter photo for a real reading.' : ''),
      confidence: r2(poseAdjusted ? baseConf * 0.6 : baseConf)
    };
  }

  /* ----------------------------- PROFILE ----------------------------- */
  function measureProfile(input) {
    const rawIn = input.points;
    const imgW = input.imgW || 0;
    // Normalize so the nose points toward image-LEFT.
    const raw = {};
    for (const id in rawIn) {
      raw[id] = (input.faceDir === 'right')
        ? { x: imgW - rawIn[id].x, y: rawIn[id].y, conf: rawIn[id].conf }
        : { x: rawIn[id].x, y: rawIn[id].y, conf: rawIn[id].conf };
    }
    // Frankfort correction: rotate so tragion→orbitale is horizontal.
    let P = raw, fhSource = 'none', fhRollDeg = 0;
    if (raw.p_tragion && raw.p_orbitale) {
      const rc = G.rollCorrect(raw, 'p_orbitale', 'p_tragion');
      P = rc.points; fhRollDeg = rc.rollDeg; fhSource = 'frankfort';
    }
    const fhPenalty = fhSource === 'frankfort' ? 1 : 0.8;
    const res = {};
    const VERT_A = { x: 0, y: 0 }, VERT_B = { x: 0, y: 1 };

    const snme = (P.p_subnasale && P.p_menton) ? Math.abs(P.p_menton.y - P.p_subnasale.y) : null;

    res.pThirdsDeviation = metric('pThirdsDeviation', ['p_trichion', 'p_glabella', 'p_subnasale', 'p_menton'], raw, P, function () {
      const t1 = Math.abs(P.p_glabella.y - P.p_trichion.y), t2 = Math.abs(P.p_subnasale.y - P.p_glabella.y), t3 = Math.abs(P.p_menton.y - P.p_subnasale.y);
      const tot = t1 + t2 + t3;
      const sh = [t1, t2, t3].map(function (t) { return 100 * t / tot; });
      const dev = sh.reduce(function (a, s) { return a + Math.abs(s - 100 / 3); }, 0) / 3;
      return { value: r2(dev), trace: ['Upper: ' + r1(sh[0]) + '%, middle: ' + r1(sh[1]) + '%, lower: ' + r1(sh[2]) + '%', 'Mean |share − 33.3%| = ' + r2(dev) + ' points'], extra: { shares: sh.map(r1) } };
    }, { approx: true });

    res.convexity = metric('convexity', ['p_glabella', 'p_subnasale', 'p_pogonion'], raw, P, function () {
      const a = G.angleAt(P.p_glabella, P.p_subnasale, P.p_pogonion);
      return { value: r1(a), trace: ['Interior angle glabella–subnasale–pogonion = ' + r1(a) + '°', '<165° reads convex (chin recessed relative to forehead), >175° concave.'] };
    });

    res.nasofrontal = metric('nasofrontal', ['p_glabella', 'p_nasion', 'p_pronasale'], raw, P, function () {
      const a = G.angleAt(P.p_glabella, P.p_nasion, P.p_pronasale);
      return { value: r1(a), trace: ['Interior angle glabella–nasion–pronasale = ' + r1(a) + '°'] };
    });

    res.nasolabial = metric('nasolabial', ['p_subnasale', 'p_ls'].concat(P.p_columella ? ['p_columella'] : ['p_pronasale']), raw, P, function () {
      const top = P.p_columella || P.p_pronasale;
      const a = G.angleAt(top, P.p_subnasale, P.p_ls);
      const t = ['Interior angle ' + (P.p_columella ? 'columella' : 'nose tip (columella point not placed — approximation)') + '–subnasale–upper lip = ' + r1(a) + '°'];
      return { value: r1(a), trace: t, approx: !P.p_columella };
    });

    res.nasomental = metric('nasomental', ['p_nasion', 'p_pronasale', 'p_pogonion'], raw, P, function () {
      const a = G.angleAt(P.p_nasion, P.p_pronasale, P.p_pogonion);
      return { value: r1(a), trace: ['Angle at nose tip between nasal-bridge line and tip→chin line = ' + r1(a) + '°'] };
    });

    function elineMetric(id, lipId, lipName) {
      return metric(id, ['p_pronasale', 'p_pogonion', lipId, 'p_subnasale', 'p_menton', 'p_gonion'], raw, P, function () {
        let d = G.signedDistToLine(P[lipId], P.p_pronasale, P.p_pogonion);
        // Fix sign so that "behind the E-line" (toward the face) is negative,
        // using the gonion — always well behind the line — as the reference.
        const gref = G.signedDistToLine(P.p_gonion, P.p_pronasale, P.p_pogonion);
        if (gref > 0) d = -d;
        const v = 100 * d / snme;
        return {
          value: r1(v),
          trace: [lipName + ' distance from E-line (nose tip→chin): ' + r1(Math.abs(d)) + 'px ' + (d < 0 ? 'behind' : 'in front of') + ' the line',
            'Lower-face height (subnasale→menton): ' + r1(snme) + 'px',
            'Normalized: ' + r1(v) + '% of lower-face height (≈' + r1(v * 0.66) + 'mm if lower face ≈66mm)']
        };
      });
    }
    res.elineUpper = elineMetric('elineUpper', 'p_ls', 'Upper lip');
    res.elineLower = elineMetric('elineLower', 'p_li', 'Lower lip');

    res.mentolabial = metric('mentolabial', ['p_li', 'p_sublabiale', 'p_pogonion'], raw, P, function () {
      const a = G.angleAt(P.p_li, P.p_sublabiale, P.p_pogonion);
      return { value: r1(a), trace: ['Interior angle lower lip–chin crease–chin front = ' + r1(a) + '°'] };
    });

    res.gonial = metric('gonial', ['p_tragion', 'p_gonion', 'p_menton'], raw, P, function () {
      const a = G.angleAt(P.p_tragion, P.p_gonion, P.p_menton);
      return { value: r1(a), trace: ['Interior angle tragion–gonion–menton = ' + r1(a) + '°', 'Photographic estimate: the tragion ray approximates the ramus direction.'], approx: true };
    });

    res.mandibularPlane = metric('mandibularPlane', ['p_gonion', 'p_menton', 'p_tragion', 'p_orbitale'], raw, P, function () {
      const a = G.lineAngle(P.p_gonion, P.p_menton, P.p_tragion, P.p_orbitale);
      return { value: r1(a), trace: ['Angle between jaw base (gonion→menton) and Frankfort line (tragion→orbitale) = ' + r1(a) + '°'], approx: true };
    });

    res.foreheadSlope = metric('foreheadSlope', ['p_glabella', 'p_trichion'], raw, P, function () {
      const a = G.lineAngle(P.p_glabella, P.p_trichion, VERT_A, VERT_B);
      return { value: r1(a), trace: ['Forehead line (brow ridge→hairline) vs vertical = ' + r1(a) + '°', fhSource === 'frankfort' ? 'Vertical defined perpendicular to the Frankfort line.' : 'Frankfort line unavailable (no under-eye point) — image vertical assumed; low confidence.'], approx: true };
    }, { confPenalty: fhPenalty });

    res.nasofacial = metric('nasofacial', ['p_glabella', 'p_pogonion', 'p_nasion', 'p_pronasale'], raw, P, function () {
      const a = G.lineAngle(P.p_glabella, P.p_pogonion, P.p_nasion, P.p_pronasale);
      return {
        value: r1(a),
        trace: ['Facial plane: brow ridge → chin front',
          'Nasal dorsum: nose root → tip',
          'Angle between the two lines = ' + r1(a) + '°',
          'Normal range is 30–40°; below reads as a flat/under-projected nose, above as a prominent one.']
      };
    });

    res.chinProjection = metric('chinProjection', ['p_nasion', 'p_pogonion', 'p_subnasale', 'p_menton'], raw, P, function () {
      // Forward = toward image-left (nose direction) after normalization.
      const off = P.p_nasion.x - P.p_pogonion.x; // >0 → chin ahead of nasion vertical
      const v = 100 * off / snme;
      return {
        value: r1(v),
        trace: ['Chin front is ' + r1(Math.abs(off)) + 'px ' + (off >= 0 ? 'ahead of' : 'behind') + ' the vertical through the nose root',
          'Normalized by lower-face height (' + r1(snme) + 'px): ' + r1(v) + '%',
          fhSource === 'frankfort' ? 'Vertical = perpendicular to Frankfort line.' : 'No under-eye point: image vertical assumed (lower confidence).'],
        approx: fhSource !== 'frankfort'
      };
    }, { confPenalty: fhPenalty });

    res.cervicomental = metric('cervicomental', ['p_menton', 'p_cervical', 'p_neck'], raw, P, function () {
      const a = G.angleAt(P.p_menton, P.p_cervical, P.p_neck);
      return { value: r1(a), trace: ['Interior angle chin bottom–neck junction–throat = ' + r1(a) + '°'] };
    });

    return { metrics: res, fhSource: fhSource, fhRollDeg: r2(fhRollDeg), corrected: P };
  }

  const API = {
    measureFront: measureFront,
    measureProfile: measureProfile,
    measureAll: function (front, profile) {
      const f = front ? measureFront(front) : null;
      const p = profile ? measureProfile(profile) : null;
      const metrics = {};
      if (f) Object.assign(metrics, f.metrics);
      if (p) Object.assign(metrics, p.metrics);
      return { metrics: metrics, symmetry: f ? f.symmetry : { available: false }, front: f, profile: p };
    }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.FM_MEASURE = API;
})(typeof window !== 'undefined' ? window : globalThis);
