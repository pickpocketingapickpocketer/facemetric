/* FaceMetric — photo framing: auto-level, auto-crop, optional mirror.
 *
 * WHAT ROTATION CAN AND CANNOT FIX — this is the whole design rationale, and
 * it is different for the two photos:
 *
 *   FRONT view. Rotating the image corrects ROLL (head tipped toward a
 *   shoulder) exactly, because roll happens in the image plane. It cannot fix
 *   yaw (head turned left/right) or pitch (chin up/down): those rotate the head
 *   around axes across the camera's line of sight, so they foreshorten the
 *   face. No 2-D rotation recovers a foreshortened width. Those photos have to
 *   be retaken, and the app says so rather than pretending otherwise.
 *
 *   SIDE profile. Here the useful case is the opposite way round. In a true
 *   90° profile the camera looks along the head's left-right axis — which is
 *   exactly the axis PITCH turns around. So "I was looking down" shows up in a
 *   profile shot as an in-plane rotation, and rotating the image really does
 *   put the head back on the level. That is why the profile is levelled on the
 *   Frankfort line (ear canal → under-eye rim), the same horizontal clinical
 *   photography uses. What a profile rotation cannot fix is yaw: if the head
 *   was turned toward or away from the camera it was never a true profile, and
 *   the far side of the face is foreshortened.
 *
 * Note on scoring: measure.js ALREADY levels the landmarks mathematically
 * before measuring (pupil line for front, Frankfort for profile), so framing a
 * photo here does not inflate or deflate anyone's score. What it buys is
 * accuracy and comfort: the CV model detects upright, tightly framed faces far
 * more reliably, points are easier to place by eye, and every overlay drawn
 * later sits on a level face.
 *
 * Everything in this file is pure geometry so it can be unit-tested in Node;
 * the only browser-dependent function is render().
 */
(function (root) {
  'use strict';
  const isNode = (typeof module !== 'undefined' && module.exports);

  function round(v, dp) { const f = Math.pow(10, dp == null ? 1 : dp); return Math.round(v * f) / f; }
  function deg(rad) { return rad * 180 / Math.PI; }
  function rad(d) { return d * Math.PI / 180; }

  /* ------------------------------ the plan -------------------------------
   * A plan is the complete description of the framing transform:
   *   rotateDeg  clockwise-positive rotation applied to the image
   *   center     the point of the SOURCE image that lands in the middle
   *   width/height  output size in source pixels
   *   mirror     flip horizontally (used to make every profile face left)
   */
  function identityPlan(imgW, imgH) {
    return {
      rotateDeg: 0, center: { x: imgW / 2, y: imgH / 2 },
      width: imgW, height: imgH, mirror: false,
      basis: 'none', confidence: 0, notes: [], auto: false
    };
  }

  /* Level angle from a reference line that should be horizontal on a
   * correctly-held head. Returns the rotation that makes it so. */
  function levelAngle(a, b) {
    if (!a || !b) return null;
    // measure left-to-right so the sign is stable regardless of point order
    const p = a.x <= b.x ? a : b, q = a.x <= b.x ? b : a;
    return deg(Math.atan2(q.y - p.y, q.x - p.x));
  }

  /* Shrink and re-centre a crop rectangle so that, once rotated, it still lies
   * entirely inside the source image — otherwise the corners come back black.
   * The rotated rectangle's axis-aligned extent is the standard
   * (w/2)|cos| + (h/2)|sin| pair. */
  function fitCrop(center, width, height, rotateDeg, imgW, imgH) {
    const t = rad(rotateDeg);
    const c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t));
    let w = width, h = height;
    for (let i = 0; i < 40; i++) {
      const hx = (w / 2) * c + (h / 2) * s;
      const hy = (w / 2) * s + (h / 2) * c;
      if (hx * 2 <= imgW && hy * 2 <= imgH) break;
      const k = Math.min(imgW / (hx * 2), imgH / (hy * 2));
      w *= k; h *= k;
    }
    const hx = (w / 2) * c + (h / 2) * s;
    const hy = (w / 2) * s + (h / 2) * c;
    const cx = Math.min(Math.max(center.x, hx), imgW - hx);
    const cy = Math.min(Math.max(center.y, hy), imgH - hy);
    return { center: { x: cx, y: cy }, width: w, height: h };
  }

  /* ------------------------- suggestion from points -----------------------
   * points: the detector's seeds in source pixels. Missing points are normal
   * (profile seeds especially), so every step degrades to "no suggestion"
   * rather than to a wrong one. tightness 0..1 = how close the crop sits.
   */
  function suggest(points, type, imgW, imgH, opts) {
    opts = opts || {};
    const plan = identityPlan(imgW, imgH);
    const P = points || {};
    const notes = [];
    const tightness = opts.tightness == null ? 0.5 : opts.tightness;

    let angle = null, basis = 'none', conf = 0;
    if (type === 'front') {
      // Roll: the pupil line, falling back to the outer eye corners.
      angle = levelAngle(P.f_pupil_L, P.f_pupil_R);
      if (angle != null) { basis = 'pupils'; conf = 0.9; }
      else {
        angle = levelAngle(P.f_exo_L, P.f_exo_R);
        if (angle != null) { basis = 'eye corners'; conf = 0.75; }
      }
      if (angle != null) {
        notes.push('Levelled on the ' + basis + ', which corrects head roll exactly.');
        notes.push('Rotation cannot correct a turned (yaw) or tilted-up/down (pitch) front photo — those foreshorten the face and need a re-shoot.');
      }
    } else {
      // Pitch: the Frankfort horizontal. The under-eye rim is rarely seeded on
      // a profile, so the ear-to-outer-eye-corner line stands in for it —
      // close to horizontal on a level head, and the user can nudge it.
      angle = levelAngle(P.p_tragion, P.p_orbitale);
      if (angle != null) { basis = 'Frankfort line (ear canal → under-eye rim)'; conf = 0.9; }
      else {
        angle = levelAngle(P.p_tragion, P.p_exo);
        if (angle != null) {
          basis = 'ear canal → outer eye corner';
          conf = 0.6;
          notes.push('The under-eye point was not detected, so the ear-to-eye-corner line stands in for the Frankfort horizontal. Check the result and nudge it if the head still looks tipped.');
        }
      }
      if (angle != null) {
        notes.push('On a true side view, looking up or down IS an in-plane rotation, so levelling here genuinely straightens the head.');
        notes.push('It cannot fix a head turned toward or away from the camera — that was never a true profile, and the face is foreshortened.');
      }
    }

    if (angle == null) {
      plan.notes = ['No face landmarks were available to measure the angle from. Straighten and crop by hand, or continue with the photo as it is.'];
      return plan;
    }

    // Ignore trivial tilts: re-encoding the image is not worth a fraction of a
    // degree, and it would only add resampling blur.
    if (Math.abs(angle) < 0.6) {
      notes.unshift('Already level (' + round(angle, 1) + '°), so no rotation was applied.');
      angle = 0;
    }

    /* Crop: frame on the face box the seeds describe. */
    const box = faceBox(P, type);
    let center = { x: imgW / 2, y: imgH / 2 }, height = imgH, width = imgW;
    if (box) {
      // 1.55× the face height at the loosest, 1.15× at the tightest
      const margin = 1.55 - 0.4 * tightness;
      height = box.height * margin;
      width = height * (type === 'front' ? 0.78 : 0.86);
      // Sit the eyes a little above the middle, the way portraits are framed.
      center = { x: box.center.x, y: box.center.y + height * 0.04 };
      notes.push('Cropped around the detected face so it fills the frame — this alone measurably improves landmark detection and hand placement.');
    } else {
      notes.push('Face bounds could not be measured, so the crop was left alone.');
    }

    const fitted = fitCrop(center, width, height, angle, imgW, imgH);
    plan.rotateDeg = round(angle, 2);
    plan.center = { x: round(fitted.center.x, 1), y: round(fitted.center.y, 1) };
    plan.width = Math.round(fitted.width);
    plan.height = Math.round(fitted.height);
    plan.mirror = !!opts.mirror;
    plan.basis = basis;
    plan.confidence = conf;
    plan.notes = notes;
    plan.auto = true;
    plan.measuredTiltDeg = round(angle, 2);
    return plan;
  }

  /* Bounding box of the face from whichever seeds exist. */
  function faceBox(P, type) {
    const ids = type === 'front'
      ? ['f_trichion', 'f_menton', 'f_zygion_L', 'f_zygion_R', 'f_exo_L', 'f_exo_R', 'f_gonion_L', 'f_gonion_R', 'f_subnasale']
      : ['p_trichion', 'p_menton', 'p_tragion', 'p_pronasale', 'p_pogonion', 'p_glabella', 'p_gonion'];
    const pts = ids.map(function (id) { return P[id]; }).filter(Boolean);
    if (pts.length < 3) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    pts.forEach(function (p) {
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    });
    // The hairline seed is not the top of the head; allow for the skull above.
    const h = y1 - y0;
    y0 -= h * 0.18;
    return {
      center: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 },
      width: x1 - x0, height: (y1 - y0)
    };
  }

  /* ------------------------- applying the transform ----------------------- */
  /* Forward-map a source point into the framed image's coordinates, so the
   * detector seeds already computed can be carried across instead of thrown
   * away. Mirror is applied first, then rotation, matching render(). */
  function mapPoint(p, plan) {
    const t = rad(-plan.rotateDeg);
    let vx = p.x - plan.center.x, vy = p.y - plan.center.y;
    if (plan.mirror) vx = -vx;
    const cos = Math.cos(t), sin = Math.sin(t);
    return {
      x: vx * cos - vy * sin + plan.width / 2,
      y: vx * sin + vy * cos + plan.height / 2
    };
  }
  function mapPoints(points, plan) {
    const out = {};
    for (const id in points) {
      const q = mapPoint(points[id], plan);
      out[id] = Object.assign({}, points[id], { x: q.x, y: q.y });
    }
    return out;
  }

  function isIdentity(plan, imgW, imgH) {
    return !plan || (plan.rotateDeg === 0 && !plan.mirror &&
      Math.round(plan.width) >= imgW && Math.round(plan.height) >= imgH);
  }

  /* Browser-only: rasterise the plan. Returns a canvas the app can use exactly
   * like the original <img>. */
  function render(img, plan) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(plan.width));
    canvas.height = Math.max(1, Math.round(plan.height));
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rad(-plan.rotateDeg));
    if (plan.mirror) ctx.scale(-1, 1);
    ctx.translate(-plan.center.x, -plan.center.y);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
    return canvas;
  }

  /* One-line summary for the UI. */
  function describe(plan, imgW, imgH) {
    if (!plan || !plan.auto) return 'Original photo, unchanged.';
    const bits = [];
    if (plan.rotateDeg) bits.push('rotated ' + (plan.rotateDeg > 0 ? '' : '') + round(-plan.rotateDeg, 1) + '°');
    const cropPct = Math.round(100 * (plan.width * plan.height) / (imgW * imgH));
    if (cropPct < 96) bits.push('cropped to ' + cropPct + '% of the frame');
    if (plan.mirror) bits.push('mirrored to face left');
    return bits.length ? bits.join(' · ') : 'Already well framed — nothing changed.';
  }

  const API = {
    identityPlan: identityPlan, suggest: suggest, faceBox: faceBox,
    levelAngle: levelAngle, fitCrop: fitCrop,
    mapPoint: mapPoint, mapPoints: mapPoints, isIdentity: isIdentity,
    render: render, describe: describe
  };
  if (isNode) module.exports = API;
  else root.FM_NORMALIZE = API;
})(typeof window !== 'undefined' ? window : globalThis);
