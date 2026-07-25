/* FaceMetric — automated image-quality checks (resolution, blur, exposure).
 * Deterministic pixel statistics only; combined with the user's shooting
 * checklist to form the photo-quality factor used in analysis confidence.
 */
(function (root) {
  'use strict';

  /* Accepts an <img> or a <canvas>: once a photo has been auto-framed, the
   * working image is a canvas, and quality must be judged on what is actually
   * measured rather than on the discarded original. */
  function srcW(img) { return img.naturalWidth || img.width; }
  function srcH(img) { return img.naturalHeight || img.height; }

  function analyzeImage(img, opts) {
    opts = opts || {};
    const maxSide = 512;
    const k = Math.min(1, maxSide / Math.max(srcW(img), srcH(img)));
    const w = Math.max(2, Math.round(srcW(img) * k));
    const h = Math.max(2, Math.round(srcH(img) * k));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;

    // grayscale
    const g = new Float32Array(w * h);
    let mean = 0;
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      const v = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      g[p] = v; mean += v;
    }
    mean /= g.length;
    let varSum = 0;
    for (let p = 0; p < g.length; p++) { const d = g[p] - mean; varSum += d * d; }
    const contrast = Math.sqrt(varSum / g.length);

    // Laplacian variance (blur detector)
    let lapMean = 0, lapN = 0;
    const lap = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        const v = 4 * g[p] - g[p - 1] - g[p + 1] - g[p - w] - g[p + w];
        lap[p] = v; lapMean += v; lapN++;
      }
    }
    lapMean /= lapN;
    let lapVar = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const d = lap[y * w + x] - lapMean; lapVar += d * d; }
    lapVar /= lapN;

    const warnings = [];
    let score = 1.0;
    const minDim = Math.min(srcW(img), srcH(img));
    /* What actually limits precision is how many pixels the FACE occupies, not
     * how many the photo does. Once a photo has been cropped to the face, the
     * same face detail sits in a much smaller frame, so whole-frame thresholds
     * would report a resolution problem the crop did not cause. */
    const lo = opts.faceCrop ? 300 : 500, mid = opts.faceCrop ? 560 : 900;
    if (minDim < lo) {
      warnings.push(opts.faceCrop
        ? 'The face occupies only ' + minDim + 'px — landmark precision will suffer badly. Take the photo closer, or from a higher-resolution camera.'
        : 'Very low resolution (' + srcW(img) + '×' + srcH(img) + ') — landmark precision will suffer badly.');
      score -= 0.35;
    } else if (minDim < mid) {
      warnings.push(opts.faceCrop
        ? 'The face occupies ' + minDim + 'px, which limits how precisely points can be placed. Filling more of the frame with your face helps more than any other single thing.'
        : 'Modest resolution (' + srcW(img) + '×' + srcH(img) + ') — zoom precision is limited; ≥1000px on the short side is recommended.');
      score -= 0.12;
    }
    if (lapVar < 25) { warnings.push('Image appears blurry (low edge sharpness). Re-take with better focus/lighting if possible.'); score -= 0.30; }
    else if (lapVar < 60) { warnings.push('Image sharpness is mediocre — edges are soft.'); score -= 0.10; }
    if (mean < 60) { warnings.push('Image is quite dark — shadowed landmarks are hard to place.'); score -= 0.15; }
    if (mean > 205) { warnings.push('Image is very bright / possibly overexposed.'); score -= 0.15; }
    if (contrast < 28) { warnings.push('Low contrast — outline points (jaw, chin) may be ambiguous.'); score -= 0.10; }

    return {
      score: Math.max(0.2, Math.round(score * 100) / 100),
      warnings: warnings,
      stats: { width: srcW(img), height: srcH(img), brightness: Math.round(mean), contrast: Math.round(contrast), sharpness: Math.round(lapVar) }
    };
  }

  /* Shooting checklist definitions shown per photo type. */
  const CHECKLISTS = {
    front: [
      'Head fully level and facing the camera straight on (no rotation, no tilt)',
      'Completely neutral expression, mouth gently closed, no smiling',
      'Hair pulled back off the forehead, ears and jawline',
      'Even, diffuse lighting — no strong side shadows',
      'Camera at eye level, at least 1–1.5 m away (arm-length selfies distort proportions)',
      'No filters, beauty modes, or edited images'
    ],
    profile: [
      'True 90° side view — the far eyebrow and eyelashes must NOT be visible',
      'Head level: looking at the horizon, not up or down',
      'Completely neutral expression, lips gently closed',
      'Hair off the face, ear fully visible',
      'Camera at eye level, at least 1–1.5 m away',
      'No filters, beauty modes, or edited images'
    ]
  };

  function combinedQuality(autoScore, checkedCount, totalCount) {
    const checklist = totalCount ? 0.5 + 0.5 * (checkedCount / totalCount) : 1;
    return Math.round(100 * Math.min(1, 0.5 * autoScore + 0.5 * checklist)) / 100;
  }

  const API = { analyzeImage: analyzeImage, CHECKLISTS: CHECKLISTS, combinedQuality: combinedQuality };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.FM_QUALITY = API;
})(typeof window !== 'undefined' ? window : globalThis);
