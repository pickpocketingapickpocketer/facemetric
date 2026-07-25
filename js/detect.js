/* FaceMetric — automatic landmark detection via MediaPipe Face Landmarker
 * (browser-based, non-generative computer vision; loaded from CDN at runtime).
 * Detection output is only ever a SEED: every point stays user-editable and
 * carries reduced confidence until the user confirms it.
 */
(function (root) {
  'use strict';

  const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

  let landmarkerPromise = null;

  function getLandmarker() {
    if (!landmarkerPromise) {
      landmarkerPromise = (async function () {
        const vision = await import(CDN + '/vision_bundle.mjs');
        const files = await vision.FilesetResolver.forVisionTasks(CDN + '/wasm');
        return vision.FaceLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: MODEL },
          runningMode: 'IMAGE',
          numFaces: 1,
          outputFaceBlendshapes: false
        });
      })();
      landmarkerPromise.catch(function () { landmarkerPromise = null; });
    }
    return landmarkerPromise;
  }

  function meshToPx(lm, w, h) { return { x: lm.x * w, y: lm.y * h }; }

  /* Map the 478-point mesh to our front landmark set. */
  function mapFront(mesh, w, h, defs) {
    const out = {};
    const menton = meshToPx(mesh[152], w, h);
    const top = meshToPx(mesh[10], w, h);
    const faceH = Math.hypot(menton.x - top.x, menton.y - top.y);

    defs.forEach(function (d) {
      if (d.mp == null || !mesh[d.mp]) return;
      let p = meshToPx(mesh[d.mp], w, h);
      if (d.mpAdjust === 'hairline') p = { x: p.x, y: Math.max(0, p.y - 0.10 * faceH) }; // mesh top ≠ hairline
      if (d.mpAdjust === 'stomion' && mesh[14]) p = { x: (p.x + mesh[14].x * w) / 2, y: (p.y + mesh[14].y * h) / 2 };
      out[d.id] = { x: p.x, y: p.y, conf: d.mpAdjust === 'hairline' ? 0.4 : 0.6, source: 'auto', confirmed: false };
    });

    // Guarantee image-side consistency: for every L/R pair, L must be left.
    defs.forEach(function (d) {
      if (d.side === 'L' && d.pair && out[d.id] && out[d.pair] && out[d.id].x > out[d.pair].x) {
        const t = out[d.id]; out[d.id] = out[d.pair]; out[d.pair] = t;
      }
    });
    return out;
  }

  /* Profile seeds from the same mesh. The mesh is trained on frontal faces and
   * is UNRELIABLE at 90°; seeds get low confidence and hybrid review is
   * strongly recommended. Outline-only points (columella, orbitale, cervical,
   * neck) have no mesh equivalent and stay unplaced. */
  const PROFILE_MP = {
    p_trichion: { i: 10, adjust: 'hairline' },
    p_glabella: { i: 9 }, p_nasion: { i: 168 }, p_pronasale: { i: 1 },
    p_subnasale: { i: 2 }, p_ls: { i: 0 }, p_li: { i: 17 },
    p_sublabiale: { i: 18 }, p_pogonion: { i: 199 }, p_menton: { i: 152 }
  };
  const PROFILE_MP_SIDED = { // [facing-left, facing-right] mesh indices
    p_gonion: [288, 58], p_tragion: [454, 234], p_exo: [263, 33]
  };

  function mapProfile(mesh, w, h) {
    const out = {};
    const menton = meshToPx(mesh[152], w, h);
    const top = meshToPx(mesh[10], w, h);
    const faceH = Math.hypot(menton.x - top.x, menton.y - top.y);
    // Face direction: nose tip vs face centroid of border points
    const tip = meshToPx(mesh[1], w, h);
    const cheekL = meshToPx(mesh[234], w, h), cheekR = meshToPx(mesh[454], w, h);
    const cx = (cheekL.x + cheekR.x) / 2;
    const faceDir = tip.x < cx ? 'left' : 'right';

    for (const id in PROFILE_MP) {
      const spec = PROFILE_MP[id];
      if (!mesh[spec.i]) continue;
      let p = meshToPx(mesh[spec.i], w, h);
      if (spec.adjust === 'hairline') p = { x: p.x, y: Math.max(0, p.y - 0.10 * faceH) };
      out[id] = { x: p.x, y: p.y, conf: 0.4, source: 'auto', confirmed: false };
    }
    for (const id in PROFILE_MP_SIDED) {
      const idx = PROFILE_MP_SIDED[id][faceDir === 'left' ? 0 : 1];
      if (!mesh[idx]) continue;
      const p = meshToPx(mesh[idx], w, h);
      out[id] = { x: p.x, y: p.y, conf: 0.35, source: 'auto', confirmed: false };
    }
    return { points: out, faceDir: faceDir };
  }

  async function detect(imgEl, photoType, defs) {
    try {
      const lm = await getLandmarker();
      const res = lm.detect(imgEl);
      if (!res || !res.faceLandmarks || !res.faceLandmarks.length) {
        return { ok: false, reason: 'No face detected in the image. You can still place all points manually.' };
      }
      const mesh = res.faceLandmarks[0];
      const w = imgEl.naturalWidth || imgEl.width, h = imgEl.naturalHeight || imgEl.height;
      if (photoType === 'front') {
        return { ok: true, points: mapFront(mesh, w, h, defs), note: 'Automatic detection is never perfectly accurate — review every point.' };
      }
      const m = mapProfile(mesh, w, h);
      return {
        ok: true, points: m.points, faceDir: m.faceDir,
        note: 'Profile detection from a frontal-face model is a rough seed only (outline points like the columella, under-eye rim and neck must be placed by hand). Review every point carefully.'
      };
    } catch (err) {
      return { ok: false, reason: 'Automatic detection unavailable (' + (err && err.message ? err.message : err) + '). This usually means no internet connection for the CV model — manual mode still works fully.', error: true };
    }
  }

  root.FM_DETECT = { detect: detect, warmUp: getLandmarker };
})(window);
