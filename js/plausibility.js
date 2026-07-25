/* FaceMetric — landmark plausibility checks.
 *
 * The rating is only ever as good as the points that were confirmed, and the
 * most common way to get a wrong result is not a wrong formula — it is one
 * point in the wrong place. A misplaced columella turns a 100° nasolabial
 * angle into 166°; cheekbone points clicked on the highlight instead of the
 * silhouette shrink the face width, which then inflates the jaw ratio, breaks
 * the fifths, and pushes the face-shape classifier off a diamond and onto an
 * oval. None of that shows up as an error — it shows up as a plausible-looking
 * number that happens to be wrong.
 *
 * So this module checks the geometry the anatomy guarantees. Every check here
 * is an ordering or containment relation that holds on every real face, not a
 * beauty standard: if it fails, a point is in the wrong place, full stop. Each
 * finding names the point to move and what to look for.
 *
 * Coordinates are the NORMALIZED points from measure.js (profile already
 * mirrored to face image-left, so smaller x = further forward, larger y =
 * further down).
 */
(function (root) {
  'use strict';

  function r1(v) { return Math.round(v * 10) / 10; }

  /* A finding. severity 'error' = geometrically impossible, the measurement it
   * feeds is certainly wrong. 'warn' = possible but unusual enough that it is
   * worth a look before trusting the numbers built on it. */
  function issue(severity, points, title, detail, metrics) {
    return {
      severity: severity, points: points, title: title, detail: detail,
      metrics: metrics || []
    };
  }

  /* ------------------------------ profile ------------------------------ */
  function checkProfile(P) {
    const out = [];
    if (!P) return out;
    const has = function () {
      for (let i = 0; i < arguments.length; i++) if (!P[arguments[i]]) return false;
      return true;
    };

    /* The nose tip is the most forward point of the face. Nothing on a human
     * profile is anterior to it. */
    if (P.p_pronasale) {
      ['p_glabella', 'p_nasion', 'p_columella', 'p_subnasale', 'p_ls', 'p_li', 'p_pogonion'].forEach(function (id) {
        if (P[id] && P[id].x < P.p_pronasale.x - 1) {
          out.push(issue('error', ['p_pronasale', id],
            'The nose tip is not the most forward point',
            'Point “' + id.replace('p_', '') + '” sits ' + r1(P.p_pronasale.x - P[id].x) +
            'px further forward than the nose tip. On a profile the tip is always the front-most point — one of these two is on the wrong part of the outline.',
            ['nasofacial', 'nasomental', 'elineUpper', 'elineLower']));
        }
      });
    }

    /* The columella runs from the tip down to subnasale, so its mid-point lies
     * between the two — forward of subnasale and behind the tip. Clicking the
     * nostril shadow instead puts it BEHIND subnasale, which is what turns an
     * ordinary nasolabial angle into a near-straight line. */
    if (has('p_columella', 'p_pronasale', 'p_subnasale')) {
      if (P.p_columella.x > P.p_subnasale.x + 1) {
        out.push(issue('error', ['p_columella'],
          'The under-nose point is behind the nose–lip junction',
          'The columella is the strip of skin between the nostrils, so its mid-point must sit forward of where the nose meets the lip. This one is ' +
          r1(P.p_columella.x - P.p_subnasale.x) + 'px behind it — the usual cause is clicking inside the nostril shadow instead of on the underside outline. ' +
          'Everything downstream of the nasolabial angle is wrong until this moves.',
          ['nasolabial']));
      } else if (P.p_columella.y < P.p_pronasale.y || P.p_columella.y > P.p_subnasale.y) {
        out.push(issue('warn', ['p_columella'],
          'The under-nose point is outside the tip → lip span',
          'It should sit roughly halfway down the underside of the nose, between the tip and the nose–lip junction.',
          ['nasolabial']));
      }
    }

    /* Nasion is the dip: it is set back from the brow ridge above it. */
    if (has('p_glabella', 'p_nasion') && P.p_nasion.x < P.p_glabella.x - 1) {
      out.push(issue('error', ['p_nasion', 'p_glabella'],
        'The nose root is forward of the brow ridge',
        'Nasion is the deepest point of the dip between forehead and nose, so it always sits behind glabella. Check that glabella is on the most projected part of the brow and nasion is in the hollow below it.',
        ['nasofrontal', 'nasofacial', 'chinProjection']));
    }

    /* Chin front is forward of the crease above it. */
    if (has('p_pogonion', 'p_sublabiale') && P.p_pogonion.x > P.p_sublabiale.x + 1) {
      out.push(issue('error', ['p_pogonion', 'p_sublabiale'],
        'The chin front is behind the chin crease',
        'Pogonion is the most projected point of the chin and the mentolabial fold is the recess above it, so pogonion is always the more forward of the two.',
        ['mentolabial', 'chinProjection', 'convexity']));
    }

    /* Top-to-bottom ordering of the outline. */
    const vertical = ['p_trichion', 'p_glabella', 'p_nasion', 'p_pronasale', 'p_subnasale', 'p_ls', 'p_li', 'p_sublabiale', 'p_menton'];
    for (let i = 1; i < vertical.length; i++) {
      const a = vertical[i - 1], b = vertical[i];
      if (P[a] && P[b] && P[b].y < P[a].y - 1) {
        out.push(issue('error', [a, b],
          'Two profile points are in the wrong vertical order',
          '“' + b.replace('p_', '') + '” should sit below “' + a.replace('p_', '') + '” on the face, but it was placed above it.', []));
      }
    }

    /* Jaw corner behind the chin, ear behind the jaw corner. */
    if (has('p_gonion', 'p_menton') && P.p_gonion.x < P.p_menton.x) {
      out.push(issue('error', ['p_gonion'],
        'The jaw corner is forward of the chin bottom',
        'Gonion is the back corner of the jaw, under the ear. It is always further back than menton.',
        ['gonial', 'mandibularPlane']));
    }
    if (has('p_tragion', 'p_gonion') && P.p_tragion.x < P.p_gonion.x) {
      out.push(issue('warn', ['p_tragion', 'p_gonion'],
        'The ear notch is forward of the jaw corner',
        'Tragion sits at the front of the ear canal, normally behind the jaw corner. Check neither is on the neck or the earlobe.',
        ['gonial', 'chinProjection']));
    }
    return out;
  }

  /* ------------------------------- front ------------------------------- */
  function checkFront(P) {
    const out = [];
    if (!P) return out;
    const has = function () {
      for (let i = 0; i < arguments.length; i++) if (!P[arguments[i]]) return false;
      return true;
    };
    const w = function (a, b) { return Math.abs(P[b].x - P[a].x); };

    /* Eye corners: inner corners inside outer corners, on the correct sides. */
    if (has('f_endo_L', 'f_exo_L') && P.f_endo_L.x < P.f_exo_L.x) {
      out.push(issue('error', ['f_endo_L', 'f_exo_L'],
        'Left eye corners are swapped',
        'On the image-left eye the inner corner is the one nearer the nose, so it must sit to the right of the outer corner.',
        ['eyeSpacing', 'canthalTilt', 'esr']));
    }
    if (has('f_endo_R', 'f_exo_R') && P.f_endo_R.x > P.f_exo_R.x) {
      out.push(issue('error', ['f_endo_R', 'f_exo_R'],
        'Right eye corners are swapped',
        'On the image-right eye the inner corner is the one nearer the nose, so it must sit to the left of the outer corner.',
        ['eyeSpacing', 'canthalTilt', 'esr']));
    }

    /* The cheekbones are the widest part of the upper face: wider than the
     * jaw corners, and clearly wider than the eye corners. Clicking the
     * cheekbone highlight instead of the silhouette is the single most
     * damaging front-photo mistake, because bizygomatic width is the
     * denominator of the jaw ratio, the eye-separation ratio, fWHR and every
     * face-shape ratio at once. */
    if (has('f_zygion_L', 'f_zygion_R', 'f_exo_L', 'f_exo_R')) {
      const bizyg = w('f_zygion_L', 'f_zygion_R');
      const outerEye = w('f_exo_L', 'f_exo_R');
      if (bizyg <= outerEye) {
        out.push(issue('error', ['f_zygion_L', 'f_zygion_R'],
          'The cheekbone points are inside the eye corners',
          'Face width at cheekbone level must be wider than the distance between the outer eye corners. These are ' +
          r1(bizyg) + 'px apart versus ' + r1(outerEye) + 'px across the eyes — the cheekbone points are on the face, not on its outline.',
          ['esr', 'fwhr', 'jawZygRatio', 'fifthsDeviation', 'faceShape']));
      } else if (bizyg < outerEye * 1.35) {
        out.push(issue('warn', ['f_zygion_L', 'f_zygion_R'],
          'The face looks unusually narrow at the cheekbones',
          'Cheekbone width is only ' + r1(bizyg / outerEye) + '× the outer-eye span; on most faces it is 1.4–1.6×. ' +
          'Click the silhouette edge — the outermost visible point of the face at cheekbone height — not the highlight on the cheek. ' +
          'Getting this wrong makes the jaw look wider, the eyes look further apart, and pushes the face-shape result toward oval or round.',
          ['esr', 'fwhr', 'jawZygRatio', 'fifthsDeviation', 'faceShape']));
      }
      if (has('f_gonion_L', 'f_gonion_R') && w('f_gonion_L', 'f_gonion_R') > bizyg * 1.02) {
        out.push(issue('warn', ['f_zygion_L', 'f_zygion_R', 'f_gonion_L', 'f_gonion_R'],
          'The jaw is measuring wider than the cheekbones',
          'That happens on genuinely square and triangular faces, but it is far more often a sign the cheekbone points are too far in or the jaw points are on the neck.',
          ['jawZygRatio', 'faceShape']));
      }
    }

    /* The mouth is wider than the nose on essentially every adult face. */
    if (has('f_cheilion_L', 'f_cheilion_R', 'f_alare_L', 'f_alare_R')) {
      const mouth = w('f_cheilion_L', 'f_cheilion_R'), nose = w('f_alare_L', 'f_alare_R');
      if (mouth <= nose) {
        out.push(issue('error', ['f_cheilion_L', 'f_cheilion_R', 'f_alare_L', 'f_alare_R'],
          'The nose is measuring wider than the mouth',
          'Mouth width ' + r1(mouth) + 'px against nose width ' + r1(nose) + 'px. Check the mouth corners are at the true commissures and the nostril points are on the widest part of each ala, not on the shadow outside it.',
          ['mouthNose']));
      } else if (mouth < nose * 1.30) {
        out.push(issue('warn', ['f_cheilion_L', 'f_cheilion_R', 'f_alare_L', 'f_alare_R'],
          'The mouth is unusually narrow relative to the nose',
          'Mouth-to-nose is ' + r1(mouth / nose) + '× where the population average is about 1.5×. Usually one of the two is misplaced: mouth corners clicked inside the commissures, or nostril points clicked on the outside shadow.',
          ['mouthNose']));
      }
    }

    /* The gap between the eyes is about one eye wide — that is the neoclassical
     * canon and real faces cluster tightly around it. A ratio well off 1.0 is
     * occasionally anatomy, but far more often the eye-corner points are inside
     * the visible opening rather than at the true canthi, which shortens both
     * eyes and inflates the gap between them. */
    if (has('f_endo_L', 'f_endo_R', 'f_exo_L', 'f_exo_R')) {
      const icd = w('f_endo_L', 'f_endo_R');
      const eyeW = (w('f_exo_L', 'f_endo_L') + w('f_endo_R', 'f_exo_R')) / 2;
      if (eyeW > 0) {
        const ratio = icd / eyeW;
        if (ratio > 1.18 || ratio < 0.85) {
          /* Say which of the two is off. The ratio alone cannot distinguish
           * "wide-set eyes" from "eyes measured too narrow", but the pupils
           * give an absolute ruler that can — and it turns a vague warning into
           * an instruction. */
          let evidence = '';
          if (P.f_pupil_L && P.f_pupil_R) {
            const ipd = Math.hypot(P.f_pupil_L.x - P.f_pupil_R.x, P.f_pupil_L.y - P.f_pupil_R.y);
            if (ipd > 0) {
              evidence = ' Against the ' + IPD_MM + ' mm the pupil distance implies, each eye measures ' +
                r1(eyeW / ipd * IPD_MM) + ' mm wide (adults 30–32) and the gap between them ' +
                r1(icd / ipd * IPD_MM) + ' mm (adults 31–34), so it is the ' +
                (Math.abs(eyeW / ipd * IPD_MM - 31) > Math.abs(icd / ipd * IPD_MM - 32.5) ? 'eye width that is off, not the gap' : 'gap that is off, not the eye width') + '.';
            }
          }
          out.push(issue('warn', ['f_endo_L', 'f_endo_R', 'f_exo_L', 'f_exo_R'],
            ratio > 1.18 ? 'The eyes measure unusually far apart' : 'The eyes measure unusually close together',
            'The gap between the inner corners is ' + r1(ratio) + '× the average eye width, where the canon and the population both sit near 1.0.' + evidence +
            ' Check all four corners are on the true canthi — the sharp junction where the lids meet, which is slightly further out than the ' +
            'visible pink of the eye. Corners placed inside the opening shorten each eye and widen the gap at the same time.',
            ['eyeSpacing', 'esr', 'noseIcd', 'canthalTilt']));
        }
      }
    }

    /* Vertical ordering down the midline. */
    const vertical = ['f_trichion', 'f_glabella', 'f_nasion', 'f_subnasale', 'f_ls', 'f_stomion', 'f_li', 'f_menton'];
    for (let i = 1; i < vertical.length; i++) {
      const a = vertical[i - 1], b = vertical[i];
      if (P[a] && P[b] && P[b].y < P[a].y - 1) {
        out.push(issue('error', [a, b],
          'Two midline points are in the wrong vertical order',
          '“' + b.replace('f_', '') + '” should sit below “' + a.replace('f_', '') + '” on the face, but it was placed above it.', []));
      }
    }
    return out.concat(checkFrontScale(P));
  }

  /* --------------------------- absolute scale ---------------------------
   * Every check above is an ordering, so all of them pass as long as the points
   * are in the right sequence — even when a feature is measured at half its
   * real size. That is the gap the reported Hernán Drago run fell through: the
   * orderings were all fine, and the ratings sank on four measurements that mm
   * conversion shows were simply mis-placed points.
   *
   *   eye fissure 26.7 mm (adult norm 30–32)  → auto-seeded canthi left inside
   *                                              the opening; eyeSpacing 1.24
   *   upper vermilion 3.1 mm (norm 7–9)       → labiale superius clicked at the
   *                                              lip line; lipRatio 0.34
   *   lower third 65.6 mm (norm 70–75)        → philtrumRatio inflated to 0.26
   *   bigonial 126 mm (norm 100–110)          → gonion points on the masseter
   *
   * The interpupillary distance makes this checkable without asking the user
   * for anything: adult IPD is 63 mm ± 4 with remarkably little variation, so
   * it is the ruler already in every photo. Distances are converted through it
   * and compared with Farkas adult ranges, widened generously (these are warns,
   * and real faces do sit outside anthropometric norms) so that only placement
   * mistakes of the size seen above trip them.
   *
   * Because everything is scaled BY the IPD, this cannot detect an error in the
   * pupils themselves and cannot flag a face that is uniformly small or large —
   * both correct: those are the cases where the ratios are still right. */
  const IPD_MM = 63;
  /* [label, from, to, loMm, hiMm, whatToCheck, metrics] — ranges are Farkas
   * adult means ±≈3 SD, so anatomy alone will not trip them.
   *
   * Eye width is the one deliberately tighter bound (27 mm ≈ −2.6 SD rather
   * than −3). It is not fitted to a case: the auto-detected canthi land inside
   * the true corners far more often than a real fissure comes in under 27 mm,
   * so below that the misplacement is simply the likelier explanation — and
   * these are warnings whose job is to say "check this first", not verdicts. */
  const SCALE_CHECKS = [
    ['Left eye width', 'f_exo_L', 'f_endo_L', 27, 36, 'Both corners belong on the true canthi — the sharp junction where the upper and lower lids meet, which is a little further out than the visible pink. Auto-detected corners often sit inside the opening.', ['eyeSpacing', 'esr', 'eyeAspect', 'canthalTilt', 'fifthsDeviation']],
    ['Right eye width', 'f_exo_R', 'f_endo_R', 27, 36, 'Both corners belong on the true canthi — the sharp junction where the upper and lower lids meet, which is a little further out than the visible pink. Auto-detected corners often sit inside the opening.', ['eyeSpacing', 'esr', 'eyeAspect', 'canthalTilt', 'fifthsDeviation']],
    ['Intercanthal distance', 'f_endo_L', 'f_endo_R', 25, 42, 'The inner corners sit at the tear-duct junction, not on the pink of the caruncle.', ['eyeSpacing', 'noseIcd', 'fifthsDeviation']],
    ['Nose width', 'f_alare_L', 'f_alare_R', 27, 46, 'The alare points mark the widest point of each nostril wing, not the shadow beside it.', ['noseIcd', 'mouthNose']],
    ['Mouth width', 'f_cheilion_L', 'f_cheilion_R', 40, 63, 'The mouth corners are where the upper and lower lip lines meet, with a relaxed, closed mouth.', ['mouthNose']],
    ['Upper vermilion height', 'f_ls', 'f_stomion', 4.5, 14, 'Labiale superius is the top edge of the red of the upper lip (the Cupid’s bow peak line), NOT the lip line where the lips meet — that is stomion, the next point down.', ['lipRatio', 'philtrumRatio', 'lowerThirdRatio', 'midfaceRatio', 'fwhr']],
    ['Lower vermilion height', 'f_stomion', 'f_li', 5.5, 16, 'Labiale inferius is the bottom edge of the red of the lower lip, above the crease.', ['lipRatio']],
    ['Philtrum length', 'f_subnasale', 'f_ls', 10, 26, 'Subnasale is where the columella meets the upper lip on the midline; labiale superius is the top of the red of the lip.', ['philtrumRatio']],
    ['Lower face height', 'f_subnasale', 'f_menton', 55, 88, 'Menton is the lowest point of the chin on the midline, on the bone outline rather than in the shadow under it.', ['philtrumRatio', 'lowerThirdRatio', 'chinHeightRatio']],
    ['Bizygomatic width', 'f_zygion_L', 'f_zygion_R', 118, 160, 'The zygion points sit on the face outline at the widest cheekbone level, not on the highlight of the cheekbone.', ['esr', 'fwhr', 'jawZygRatio', 'fifthsDeviation']],
    ['Bigonial width', 'f_gonion_L', 'f_gonion_R', 85, 125, 'Gonion is the corner of the jaw where the vertical ramus turns into the horizontal jawline — usually just below and in front of the earlobe, and it is easy to place too far out on the masseter or too far down the jawline.', ['jawZygRatio']]
  ];

  function checkFrontScale(P) {
    const out = [];
    if (!P || !P.f_pupil_L || !P.f_pupil_R) return out;
    const d = function (a, b) { return Math.hypot(P[a].x - P[b].x, P[a].y - P[b].y); };
    const ipd = d('f_pupil_L', 'f_pupil_R');
    if (!(ipd > 0)) return out;
    const mm = function (px) { return px / ipd * IPD_MM; };

    SCALE_CHECKS.forEach(function (c) {
      const a = c[1], b = c[2];
      if (!P[a] || !P[b]) return;
      const v = mm(d(a, b));
      if (v >= c[3] && v <= c[4]) return;
      const low = v < c[3];
      out.push(issue('warn', [a, b],
        c[0] + ' measures ' + (low ? 'too small' : 'too large') + ' for the face',
        c[0] + ' works out to ' + r1(v) + ' mm against the ' + IPD_MM + ' mm the distance between the pupils implies, ' +
        'where adults sit between ' + c[3] + ' and ' + c[4] + ' mm. ' +
        (low ? 'That is small enough that the two points are probably too close together. ' : 'That is large enough that the two points are probably too far apart. ') +
        c[5], c[6]));
    });

    /* Same idea, one level up: if several distances are off in the same
     * direction the photo scale is fine and the placement habit is the
     * problem, which is worth saying once rather than eleven times. */
    if (out.length >= 3) {
      out.unshift(issue('warn', [],
        out.length + ' features measure the wrong size for this face',
        'Judged against the ' + IPD_MM + ' mm between the pupils, ' + out.length + ' separate distances come out outside the adult range. ' +
        'One is usually a single slip; this many points at a systematic placement habit — most often clicking just inside the edge of ' +
        'each feature, or accepting auto-detected points without nudging them onto the true corners. Every ratio built on them is ' +
        'wrong in the same direction, so the rating below is measuring the placement, not the face.', []));
    }
    return out;
  }

  /* Run every check. front/profile are the normalized point maps returned by
   * measure.js as `corrected`. */
  function check(frontPoints, profilePoints) {
    const list = checkFront(frontPoints).concat(checkProfile(profilePoints));
    const rank = { error: 0, warn: 1 };
    list.sort(function (a, b) { return rank[a.severity] - rank[b.severity]; });
    return {
      issues: list,
      errors: list.filter(function (i) { return i.severity === 'error'; }).length,
      warnings: list.filter(function (i) { return i.severity === 'warn'; }).length
    };
  }

  const API = { check: check, checkFront: checkFront, checkFrontScale: checkFrontScale, checkProfile: checkProfile };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.FM_PLAUSIBILITY = API;
})(typeof window !== 'undefined' ? window : globalThis);
