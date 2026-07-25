/* FaceMetric — application state machine, guided wizard, review & results. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const LM = window.FM_LANDMARKS, REFS = window.FM_REFS, GEO = window.FM_GEOM;
  const MEASURE = window.FM_MEASURE, SCORE = window.FM_SCORE, QUALITY = window.FM_QUALITY;
  const INSIGHTS = window.FM_INSIGHTS, NORM = window.FM_NORMALIZE, RATE = window.FM_RATING;
  const PLAUSIBILITY = window.FM_PLAUSIBILITY;

  const S = {
    step: 'welcome',
    mode: 'hybrid',
    sex: 'neutral',
    refModel: 'clinical',
    pslModel: 'harmony',
    photos: { front: null, profile: null },   // {img,url,w,h,quality,checks:Set}
    extras: [],
    faceDir: 'left',
    landmarks: { front: {}, profile: {} },    // {id:{x,y,conf,source,confirmed}}
    autoSeeds: { front: {}, profile: {} },
    detectionNote: { front: '', profile: '' },
    phase: 'front',
    wizardIdx: 0,
    editor: null,
    lastResults: null,
    prevResults: null,
    softFactors: null            // {factorId: grade} once the details step is done
  };

  /* ------------------------------ navigation ------------------------------ */
  const SCREENS = { welcome: 'scr-welcome', upload: 'scr-upload', mode: 'scr-mode', front: 'scr-landmark', profile: 'scr-landmark', review: 'scr-review', details: 'scr-details', results: 'scr-results' };
  const STEP_ORDER = ['welcome', 'upload', 'mode', 'front', 'profile', 'review', 'details', 'results'];
  /* The eight internal screens collapse into four phases the user can name. */
  const PHASE_OF = {
    welcome: null, upload: 'photos', mode: 'photos',
    front: 'points', profile: 'points',
    review: 'check', details: 'check', results: 'result'
  };
  const PHASE_ORDER = ['photos', 'points', 'check', 'result'];

  function showStep(step) {
    S.step = step;
    for (const k of ['scr-welcome', 'scr-upload', 'scr-mode', 'scr-landmark', 'scr-review', 'scr-details', 'scr-results']) $(k).hidden = true;
    $(SCREENS[step]).hidden = false;
    // the welcome screen is the landing essay: it drops the app chrome and
    // needs its canvas re-measured whenever it comes back into view
    document.body.classList.toggle('on-landing', step === 'welcome');
    if (step === 'welcome' && window.FM_LANDING) window.FM_LANDING.refresh();
    const phase = PHASE_OF[step];
    const pIdx = PHASE_ORDER.indexOf(phase);
    document.querySelectorAll('#stepNav span').forEach((el) => {
      const i = PHASE_ORDER.indexOf(el.dataset.phase);
      el.classList.toggle('active', el.dataset.phase === phase);
      el.classList.toggle('done', pIdx >= 0 && i < pIdx);
    });
    window.scrollTo(0, 0);
  }

  /* -------------------------------- upload -------------------------------- */
  function renderChecklist(type) {
    const host = $('check-' + type);
    const items = QUALITY.CHECKLISTS[type];
    const done = S.photos[type] ? S.photos[type].checks.size : 0;
    host.innerHTML = '<details class="checklist-box"' + (done ? ' open' : '') + '>' +
      '<summary><span>Shooting checklist</span><b data-count>' + done + ' of ' + items.length + '</b></summary>' +
      '<p class="dim">Ticking these honestly raises the confidence score. It never changes a measurement.</p>' +
      items.map((t, i) => '<label><input type="checkbox" data-type="' + type + '" data-i="' + i + '">' + t + '</label>').join('') +
      '</details>';
    host.querySelectorAll('input').forEach((cb) => {
      cb.addEventListener('change', () => {
        const set = S.photos[type].checks;
        cb.checked ? set.add(+cb.dataset.i) : set.delete(+cb.dataset.i);
        const counter = host.querySelector('[data-count]');
        if (counter) counter.textContent = set.size + ' of ' + items.length;
      });
    });
  }

  function handleFile(type, file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      S.photos[type] = {
        img: img, url: url, w: img.naturalWidth, h: img.naturalHeight,
        // The upload is kept untouched: every framing change re-renders from
        // the original, so repeated adjustments never compound resampling.
        original: { img: img, w: img.naturalWidth, h: img.naturalHeight },
        quality: QUALITY.analyzeImage(img), checks: new Set(),
        plan: null, frame: null, framingSeeds: null, detectedDir: null
      };
      S.landmarks[type] = {};
      S.autoSeeds[type] = {};
      drawThumb(type);
      renderQualityReport(type);
      renderChecklist(type);
      if (type === 'profile') $('facedirRow').hidden = false;
      updateContinueButton();
      prepareFraming(type);
    };
    img.src = url;
  }

  function updateContinueButton() {
    const btn = $('btnToMode');
    btn.disabled = !(S.photos.front || S.photos.profile);
    btn.textContent = (S.photos.front && S.photos.profile) ? 'Continue →'
      : 'Continue with ' + (S.photos.front ? 'the front photo' : 'the profile') + ' only →';
  }

  function drawThumb(type) {
    const p = S.photos[type];
    const cv = $('thumb-' + type);
    const k = Math.min(1, 460 / p.w, 260 / p.h);
    cv.width = Math.max(1, Math.round(p.w * k));
    cv.height = Math.max(1, Math.round(p.h * k));
    cv.getContext('2d').drawImage(p.img, 0, 0, cv.width, cv.height);
    cv.hidden = false;
    const drop = cv.parentElement;
    drop.classList.add('has-image');
    drop.querySelector('.drop-hint').style.display = 'none';
  }

  function renderQualityReport(type) {
    const q = S.photos[type].quality;
    const host = $('qreport-' + type);
    const pct = Math.round(q.score * 100);
    const chips = [
      '<span class="qchip"><b>' + q.stats.width + '×' + q.stats.height + '</b></span>',
      '<span class="qchip ' + (pct >= 80 ? 'ok' : 'warn') + '">image quality <b>' + pct + '%</b></span>'
    ];
    let html = '<div class="qchips">' + chips.join('') + '</div>';
    q.warnings.forEach((w) => { html += '<div class="qwarn">' + htmlText(w) + '</div>'; });
    host.innerHTML = html;
  }

  /* ------------------------------- framing --------------------------------
   * Auto-level and auto-crop each photo before anything is measured. See
   * js/normalize.js for what rotation can and cannot fix; the panel repeats it
   * in plain language rather than quietly "improving" the user's photo. */
  async function prepareFraming(type) {
    const host = $('framing-' + type);
    const photo = S.photos[type];
    host.hidden = false;
    host.innerHTML = '<div class="framing-head"><strong>Straighten and frame</strong>' +
      '<span class="framing-sum">finding the face…</span></div>';

    let seeds = null;
    try {
      const r = await window.FM_DETECT.detect(photo.original.img, type, LM.forPhoto(type));
      if (r.ok) {
        seeds = r.points;
        if (type === 'profile' && r.faceDir) photo.detectedDir = r.faceDir;
      }
    } catch (e) { /* offline / model unavailable: the manual controls still work */ }

    if (S.photos[type] !== photo) return;      // a newer upload replaced this one
    photo.framingSeeds = seeds;
    const base = NORM.suggest(seeds, type, photo.original.w, photo.original.h, {
      mirror: type === 'profile' && (photo.detectedDir || S.faceDir) === 'right',
      tightness: 0.5
    });
    photo.frame = {
      rotateDeg: base.rotateDeg, tightness: 0.5,
      mirror: !!base.mirror, on: !!base.auto
    };
    rebuildPlan(type);
    applyFraming(type);
    renderFramingPanel(type);
  }

  function rebuildPlan(type) {
    const photo = S.photos[type], o = photo.original, f = photo.frame;
    const plan = NORM.suggest(photo.framingSeeds, type, o.w, o.h,
      { mirror: f.mirror, tightness: f.tightness });
    plan.rotateDeg = f.rotateDeg;              // the slider wins over the suggestion
    plan.mirror = f.mirror;
    const fitted = NORM.fitCrop(plan.center, plan.width, plan.height, plan.rotateDeg, o.w, o.h);
    plan.center = fitted.center;
    plan.width = Math.round(fitted.width);
    plan.height = Math.round(fitted.height);
    photo.plan = plan;
  }

  function applyFraming(type) {
    const photo = S.photos[type], o = photo.original, f = photo.frame;
    const use = f && f.on && photo.plan && (photo.plan.auto || f.rotateDeg !== 0 || f.mirror);
    if (use && !NORM.isIdentity(photo.plan, o.w, o.h)) {
      const cv = NORM.render(o.img, photo.plan);
      photo.img = cv; photo.w = cv.width; photo.h = cv.height; photo.framed = true;
    } else {
      photo.img = o.img; photo.w = o.w; photo.h = o.h; photo.framed = false;
    }
    // The framed image is what gets measured, so judge quality on it, and drop
    // any landmarks that were placed against the previous framing.
    photo.quality = QUALITY.analyzeImage(photo.img, { faceCrop: photo.framed });
    S.landmarks[type] = {};
    S.autoSeeds[type] = {};

    if (type === 'profile') {
      // Mirroring makes the nose face image-left, which is the direction the
      // wizard diagram and the profile maths both assume.
      const dir = (photo.framed && photo.plan.mirror) ? 'left' : (photo.detectedDir || S.faceDir);
      S.faceDir = dir;
      const radio = document.querySelector('input[name=facedir][value=' + dir + ']');
      if (radio) radio.checked = true;
    }
    drawThumb(type);
    renderQualityReport(type);
  }

  function renderFramingPanel(type) {
    const photo = S.photos[type], host = $('framing-' + type);
    const o = photo.original, f = photo.frame, plan = photo.plan;
    const canAuto = plan && plan.auto;
    const sum = f.on ? NORM.describe(plan, o.w, o.h) : 'Measuring the original photo, unchanged.';

    host.innerHTML =
      '<div class="framing-head"><strong>Straighten and frame</strong>' +
      '<span class="framing-sum">' + htmlText(sum) + '</span></div>' +
      '<div class="framing-body">' +
        '<div class="framing-compare">' +
          '<figure><canvas data-fr="before"></canvas><figcaption>As uploaded</figcaption></figure>' +
          '<figure class="after"><canvas data-fr="after"></canvas><figcaption>What gets measured</figcaption></figure>' +
        '</div>' +
        '<div class="framing-controls">' +
          '<div class="framing-row"><label for="fr-rot-' + type + '">Level</label>' +
            '<input type="range" id="fr-rot-' + type + '" min="-25" max="25" step="0.25" value="' + (-f.rotateDeg) + '" ' +
            'aria-label="Rotate the photo, in degrees">' +
            '<output data-fr="rotout">' + (-f.rotateDeg).toFixed(2) + '°</output></div>' +
          '<div class="framing-row"><label for="fr-tig-' + type + '">Crop</label>' +
            '<input type="range" id="fr-tig-' + type + '" min="0" max="1" step="0.05" value="' + f.tightness + '" ' +
            (canAuto ? '' : 'disabled ') + 'aria-label="How tightly to crop around the face">' +
            '<output data-fr="tigout">' + (f.tightness < 0.34 ? 'loose' : f.tightness > 0.66 ? 'tight' : 'standard') + '</output></div>' +
          '<div class="framing-toggles">' +
            '<label><input type="checkbox" data-fr="on"' + (f.on ? ' checked' : '') + '> Use the straightened version</label>' +
            (type === 'profile' ? '<label><input type="checkbox" data-fr="mirror"' + (f.mirror ? ' checked' : '') +
              '> Mirror so the nose faces left</label>' : '') +
          '</div>' +
        '</div>' +
        (plan.notes.length ? '<ul class="framing-why">' +
          plan.notes.map((n) => '<li>' + htmlText(n) + '</li>').join('') + '</ul>' : '') +
      '</div>';

    drawFramingPreviews(type);

    const rot = host.querySelector('#fr-rot-' + type);
    const tig = host.querySelector('#fr-tig-' + type);
    const onBox = host.querySelector('[data-fr=on]');
    const mirrorBox = host.querySelector('[data-fr=mirror]');

    function refresh(full) {
      rebuildPlan(type);
      applyFraming(type);
      host.querySelector('.framing-sum').textContent =
        photo.frame.on ? NORM.describe(photo.plan, o.w, o.h) : 'Measuring the original photo, unchanged.';
      drawFramingPreviews(type);
      if (full) renderFramingPanel(type);
    }
    rot.addEventListener('input', () => {
      photo.frame.rotateDeg = -Number(rot.value);
      photo.frame.on = true;
      if (onBox) onBox.checked = true;
      host.querySelector('[data-fr=rotout]').textContent = Number(rot.value).toFixed(2) + '°';
      refresh(false);
    });
    tig.addEventListener('input', () => {
      photo.frame.tightness = Number(tig.value);
      host.querySelector('[data-fr=tigout]').textContent =
        photo.frame.tightness < 0.34 ? 'loose' : photo.frame.tightness > 0.66 ? 'tight' : 'standard';
      refresh(false);
    });
    onBox.addEventListener('change', () => { photo.frame.on = onBox.checked; refresh(false); });
    if (mirrorBox) mirrorBox.addEventListener('change', () => {
      photo.frame.mirror = mirrorBox.checked; photo.frame.on = true; refresh(true);
    });
  }

  function drawFramingPreviews(type) {
    const photo = S.photos[type], host = $('framing-' + type);
    const before = host.querySelector('[data-fr=before]');
    const after = host.querySelector('[data-fr=after]');
    if (!before || !after) return;
    fitPreview(before, photo.original.img, photo.original.w, photo.original.h, false);
    fitPreview(after, photo.img, photo.w, photo.h, true);
  }

  function fitPreview(canvas, src, w, h, guide) {
    const cw = 320, ch = 160;
    canvas.width = cw; canvas.height = ch;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, cw, ch);
    const k = Math.min(cw / w, ch / h);
    const dw = w * k, dh = h * k;
    ctx.drawImage(src, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
    if (guide) {
      // A true horizontal, so "is the head level now?" is answerable by eye.
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, ch / 2); ctx.lineTo(cw, ch / 2); ctx.stroke();
      ctx.restore();
    }
  }

  /* --------------------------- detection & modes --------------------------- */
  function firstPhase() { return S.photos.front ? 'front' : 'profile'; }

  async function selectMode(mode) {
    S.mode = mode;
    S.sex = $('selSex').value;
    S.refModel = $('selRefModel').value;
    S.faceDir = document.querySelector('input[name=facedir]:checked').value;

    if (mode === 'manual') { startPhase(firstPhase()); return; }

    const load = $('detectLoading'), status = $('detectStatus');
    load.hidden = false;
    status.textContent = 'Loading MediaPipe Face Landmarker…';
    try {
      let rf = { ok: true }, rp = { ok: true };
      if (S.photos.front) {
        status.textContent = 'Detecting landmarks on the front photo…';
        rf = await window.FM_DETECT.detect(S.photos.front.img, 'front', LM.FRONT);
        if (rf.ok) {
          S.landmarks.front = rf.points;
          S.autoSeeds.front = JSON.parse(JSON.stringify(rf.points));
          S.detectionNote.front = rf.note || '';
        } else S.detectionNote.front = rf.reason;
      }
      if (S.photos.profile) {
        status.textContent = 'Detecting landmarks on the profile photo…';
        rp = await window.FM_DETECT.detect(S.photos.profile.img, 'profile', LM.PROFILE);
        if (rp.ok) {
          S.landmarks.profile = rp.points;
          S.autoSeeds.profile = JSON.parse(JSON.stringify(rp.points));
          S.detectionNote.profile = rp.note || '';
          if (rp.faceDir) {
            S.faceDir = rp.faceDir;
            document.querySelector('input[name=facedir][value=' + rp.faceDir + ']').checked = true;
          }
        } else S.detectionNote.profile = rp.reason;
      }

      load.hidden = true;
      const failed = [];
      if (!rf.ok) failed.push('front');
      if (!rp.ok) failed.push('profile');
      if (failed.length) {
        alert('Automatic detection issue (' + failed.join(', ') + '):\n\n' +
          (rf.ok ? '' : '• ' + rf.reason + '\n') + (rp.ok ? '' : '• ' + rp.reason + '\n') +
          '\nMissing points can simply be placed manually in the editor.');
      }
      startPhase(firstPhase());
    } catch (e) {
      load.hidden = true;
      alert('Automatic detection failed (' + e.message + '). Continuing in manual mode.');
      S.mode = 'manual';
      startPhase(firstPhase());
    }
  }

  /* --------------------------- editor management --------------------------- */
  function ensureEditor() {
    if (S.editor) return S.editor;
    S.editor = new window.FM_EDITOR.PointEditor({
      canvas: $('editorCanvas'),
      magCanvas: $('magCanvas'),
      photoType: 'front',
      defs: LM.FRONT,
      points: S.landmarks.front,
      onChange: () => { refreshWizardState(); },
      onPlace: (id) => { onPlaced(id); },
      onSelect: () => {}
    });
    return S.editor;
  }

  function setEditorContext(phase) {
    const ed = ensureEditor();
    const defs = LM.forPhoto(phase);
    ed.photoType = phase;
    ed.defs = defs;
    ed.defsById = {};
    defs.forEach((d) => { ed.defsById[d.id] = d; });
    ed.points = S.landmarks[phase];
    ed.undoStack.length = 0; ed.redoStack.length = 0;
    ed.selectedId = null; ed.currentId = null; ed.ghost = null;
    ed.setImage(S.photos[phase].img);
    ed.drawMagnifierAt({ x: S.photos[phase].w / 2, y: S.photos[phase].h / 2 });
    $('editorTitle').textContent = phase === 'front' ? 'Front photo' : 'Side profile (' + (S.faceDir === 'left' ? 'facing left' : 'facing right') + ')';
    const regionSel = $('tbRegion');
    regionSel.innerHTML = '<option value="">a group…</option>' +
      Object.keys(REGIONS[phase]).map((r) => '<option value="' + r + '">' + r + '</option>').join('');
  }

  const REGIONS = {
    front: {
      'Eyes': ['f_endo_L', 'f_endo_R', 'f_exo_L', 'f_exo_R', 'f_pupil_L', 'f_pupil_R', 'f_lidtop_L', 'f_lidtop_R', 'f_lidbot_L', 'f_lidbot_R', 'f_browpeak_L', 'f_browpeak_R'],
      'Nose': ['f_alare_L', 'f_alare_R', 'f_subnasale', 'f_nasion'],
      'Mouth': ['f_cheilion_L', 'f_cheilion_R', 'f_ls', 'f_stomion', 'f_li'],
      'Face outline': ['f_trichion', 'f_glabella', 'f_zygion_L', 'f_zygion_R', 'f_gonion_L', 'f_gonion_R', 'f_menton', 'f_temple_L', 'f_temple_R']
    },
    profile: {
      'Nose': ['p_nasion', 'p_pronasale', 'p_columella', 'p_subnasale'],
      'Lips & chin': ['p_ls', 'p_li', 'p_sublabiale', 'p_pogonion', 'p_menton'],
      'Jaw & ear': ['p_gonion', 'p_tragion', 'p_exo', 'p_orbitale'],
      'Forehead & neck': ['p_trichion', 'p_glabella', 'p_cervical', 'p_neck']
    }
  };

  function resetPointTo(id) {
    const ed = S.editor;
    const seed = S.autoSeeds[S.phase][id];
    if (seed) {
      ed.applyMove(id, { x: seed.x, y: seed.y }, seed.conf, 'auto');
      S.landmarks[S.phase][id].confirmed = false;
    } else if (S.landmarks[S.phase][id]) {
      const d = ed.defsById[id];
      if (d && d.required) {
        // required, no seed: remove so the user re-places it deliberately
        ed.undoStack.push({ id, from: { x: S.landmarks[S.phase][id].x, y: S.landmarks[S.phase][id].y }, to: null });
        delete S.landmarks[S.phase][id];
        ed.draw();
      } else ed.deletePoint(id);
    }
    refreshWizardState();
  }

  /* ------------------------------ wizard core ------------------------------ */
  function defsFor(phase) { return LM.forPhoto(phase); }

  function startPhase(phase, opts) {
    opts = opts || {};
    S.phase = phase;
    S.resumeEdit = !!opts.resume;
    showStep(phase);
    setEditorContext(phase);
    S.wizardIdx = 0;
    $('pointList').hidden = true;
    if (S.mode === 'auto' && !opts.resume) {
      renderAutoCard();
    } else if (opts.resume) {
      renderResumeCard();
    } else {
      gotoLandmark(firstUnfinishedIdx(phase));
    }
    // The click-to-place model is not discoverable from a black canvas, so
    // say it once, on the first photo only.
    $('canvasCoach').hidden = !!S.coachSeen;
    setTimeout(() => S.editor.fit(), 30);
  }

  function firstUnfinishedIdx(phase) {
    const defs = defsFor(phase), pts = S.landmarks[phase];
    for (let i = 0; i < defs.length; i++) {
      const p = pts[defs[i].id];
      if (!p || !p.confirmed) return i;
    }
    return 0;
  }

  function tplToImage(def, phase) {
    // Predict a location for this landmark from already-placed points via a
    // least-squares similarity fit template→image.
    const defs = defsFor(phase), pts = S.landmarks[phase];
    const src = [], dst = [];
    defs.forEach((d) => {
      const p = pts[d.id];
      if (!p || d.id === def.id) return;
      let tx = d.tpl[0];
      if (phase === 'profile' && S.faceDir === 'right') tx = 1 - tx;
      src.push({ x: tx, y: d.tpl[1] });
      dst.push({ x: p.x, y: p.y });
    });
    if (src.length < 3) return null;
    const t = GEO.fitSimilarity(src, dst);
    if (!t) return null;
    let tx = def.tpl[0];
    if (phase === 'profile' && S.faceDir === 'right') tx = 1 - tx;
    return GEO.applySimilarity(t, { x: tx, y: def.tpl[1] });
  }

  function gotoLandmark(idx) {
    const defs = defsFor(S.phase);
    if (idx >= defs.length) { finishWizard(); return; }
    S.wizardIdx = Math.max(0, idx);
    const def = defs[S.wizardIdx];
    const pts = S.landmarks[S.phase];
    const ed = S.editor;

    $('wzDone').hidden = true;
    $('wizardPanel').classList.remove('is-free', 'is-done');
    $('wzProgress').innerHTML =
      '<span>' + (def.required ? 'Required point' : 'Optional point') + '</span>' +
      '<span class="wz-count">' + (S.wizardIdx + 1) + ' of ' + defs.length + ' · ' +
      placedCount(S.phase) + ' placed</span>';
    renderTrack(defs, S.wizardIdx);
    $('wzName').textContent = def.name;
    $('wzTech').textContent = def.tech + (def.required ? '' : ' (optional — Skip if unsure)');
    $('wzInstruction').textContent = def.instruction;
    $('wzDetail').textContent = def.detail;
    $('wzMistakes').textContent = def.mistakes;
    $('wzUsedBy').innerHTML = (def.usedBy || []).map((u) => {
      const md = REFS.METRICS[u];
      return '<span>' + (md ? md.label : u) + '</span>';
    }).join('') || '<span>reference geometry</span>';

    // diagram highlight
    const isFront = S.phase === 'front';
    $('diagFront').style.display = isFront ? '' : 'none';   // .hidden is unreliable on SVG elements
    $('diagProfile').style.display = isFront ? 'none' : '';
    const dot = $(isFront ? 'diagDotF' : 'diagDotP');
    let tx = def.tpl[0];
    if (!isFront && S.faceDir === 'right') tx = tx; // schematic always faces left
    dot.setAttribute('cx', (tx * 100).toFixed(1));
    dot.setAttribute('cy', (def.tpl[1] * 120).toFixed(1));

    $('wzSkip').hidden = !!def.required;
    const p = pts[def.id];
    $('wzAccept').disabled = !p;
    $('wzAccept').textContent = p && !p.confirmed ? 'Accept ✓' : (p ? 'Accepted — next →' : 'Accept ✓');

    ed.currentId = def.id;
    ed.placeMode = true;
    ed.selectedId = p ? def.id : null;
    ed.ghost = null;

    if (p) {
      ed.zoomTo(def.id, 5);
      ed.drawMagnifierAt(p);
    } else {
      const guess = tplToImage(def, S.phase);
      if (guess) {
        ed.ghost = guess;
        ed.centerRegion(guess, 2.2);
      } else ed.fit();
    }
    ed.draw();
    renderPointList();
  }

  /* Segmented progress: one tick per landmark, so "how much is left" is
   * answerable at a glance instead of by reading a counter. */
  function renderTrack(defs, idx) {
    const pts = S.landmarks[S.phase];
    $('wzTrack').innerHTML = defs.map((d, i) => {
      const p = pts[d.id];
      const cls = i === idx ? 'now' : (p && p.confirmed ? 'done' : '');
      return '<i class="' + cls + '"></i>';
    }).join('');
  }

  function placedCount(phase) {
    const defs = defsFor(phase);
    return defs.filter((d) => S.landmarks[phase][d.id]).length;
  }

  function onPlaced(id) {
    const defs = defsFor(S.phase);
    const def = defs[S.wizardIdx];
    if (def && def.id === id) {
      // In guided flow a fresh click places the point: confirm + advance.
      S.landmarks[S.phase][id].confirmed = true;
      refreshWizardState();
      setTimeout(() => gotoLandmark(S.wizardIdx + 1), 120);
    } else refreshWizardState();
  }

  function acceptCurrent() {
    const defs = defsFor(S.phase);
    const def = defs[S.wizardIdx];
    const p = S.landmarks[S.phase][def.id];
    if (!p) return;
    p.confirmed = true;
    p.conf = Math.max(p.conf || 0, p.source === 'auto' ? 0.9 : 0.95);
    gotoLandmark(S.wizardIdx + 1);
  }

  function refreshWizardState() {
    const defs = defsFor(S.phase);
    const def = defs[S.wizardIdx];
    if (def) {
      const p = S.landmarks[S.phase][def.id];
      $('wzAccept').disabled = !p;
    }
    renderPointList();
  }

  function finishWizard() {
    const missing = requiredMissing(S.phase);
    $('wizardPanel').classList.add('is-done');
    $('wizardPanel').classList.remove('is-free');
    renderTrack(defsFor(S.phase), -1);
    $('wzProgress').innerHTML = '<span>' + (missing.length ? 'Almost there' : 'Photo complete') +
      '</span><span class="wz-count">' + placedCount(S.phase) + ' points placed</span>';
    $('wzName').textContent = S.phase === 'front' ? 'Front photo done' : 'Profile done';
    $('wzTech').textContent = '';
    $('wzInstruction').textContent = missing.length
      ? 'Still missing required points: ' + missing.map((id) => LM.defsById(S.phase)[id].name).join(', ') + '. Click them in the list below to place them.'
      : 'All required points are placed. You can still fine-tune any point (click it in the list), or continue.';
    $('wzDetail').textContent = '';
    $('wzMistakes').textContent = '—';
    $('wzUsedBy').innerHTML = '';
    S.editor.currentId = null;
    S.editor.placeMode = false;
    S.editor.ghost = null;
    S.editor.fit();
    $('wzDone').hidden = false;
    $('wzContinue').disabled = missing.length > 0;
    $('wzContinue').textContent = (S.phase === 'front' && S.photos.profile) ? 'Continue to profile →' : 'Continue to review →';
    $('pointList').hidden = false;
    renderPointList();
  }

  function renderAutoCard() {
    $('wizardPanel').classList.add('is-free');
    $('wizardPanel').classList.remove('is-done');
    $('wzTrack').innerHTML = '';
    $('wzProgress').innerHTML = '<span>Free editing</span><span class="wz-count">' +
      placedCount(S.phase) + ' points detected</span>';
    $('wzName').textContent = (S.phase === 'front' ? 'Front' : 'Profile') + ' — free editing';
    $('wzTech').textContent = 'Detection is never perfectly accurate.';
    $('wzInstruction').textContent = 'Drag any point to correct it. Missing points appear in the list below — click one to place it. Use “Step through points” for a zoomed one-by-one review (recommended).';
    $('wzDetail').textContent = S.detectionNote[S.phase] || '';
    $('wzMistakes').textContent = '—';
    $('wzUsedBy').innerHTML = '';
    $('wzSkip').hidden = true;
    $('wzAccept').disabled = false;
    $('wzAccept').textContent = 'Step through points';
    S.editor.placeMode = false;
    $('wzDone').hidden = false;
    const missing = requiredMissing(S.phase);
    $('wzContinue').disabled = missing.length > 0;
    $('wzContinue').textContent = 'Mark all reviewed & continue →';
    $('pointList').hidden = false;
    renderPointList();
  }

  function renderResumeCard() {
    $('wizardPanel').classList.add('is-free');
    $('wizardPanel').classList.remove('is-done');
    renderTrack(defsFor(S.phase), -1);
    $('wzProgress').innerHTML = '<span>Adjusting after results</span><span class="wz-count">' +
      placedCount(S.phase) + ' points</span>';
    $('wzName').textContent = 'Adjust points';
    $('wzTech').textContent = '';
    $('wzInstruction').textContent = 'Drag points or click one in the list for a zoomed view. When done, continue to recalculate.';
    $('wzDetail').textContent = 'Scores will be recalculated from the updated positions and the changes highlighted.';
    $('wzMistakes').textContent = '—';
    $('wzUsedBy').innerHTML = '';
    $('wzSkip').hidden = true;
    $('wzAccept').disabled = true; $('wzAccept').textContent = 'Accept ✓';
    S.editor.placeMode = false;
    $('wzDone').hidden = false;
    $('wzContinue').disabled = requiredMissing(S.phase).length > 0;
    $('wzContinue').textContent = 'Continue to review →';
    $('pointList').hidden = false;
    renderPointList();
  }

  function requiredMissing(phase) {
    if (!S.photos[phase]) return []; // absent photo → nothing required from it
    return defsFor(phase).filter((d) => d.required && !S.landmarks[phase][d.id]).map((d) => d.id);
  }

  function renderPointList() {
    const host = $('pointList');
    if (host.hidden) return;
    const defs = defsFor(S.phase), pts = S.landmarks[S.phase];
    host.innerHTML = defs.map((d, i) => {
      const p = pts[d.id];
      const st = !p ? (d.required ? '<span class="st-missing">missing</span>' : '<span class="dim">not placed</span>')
        : (p.confirmed ? '<span class="st-ok">✓ confirmed</span>' : '<span class="st-unconfirmed">unconfirmed</span>');
      return '<button data-i="' + i + '"><span>' + d.name + '</span>' + st + '</button>';
    }).join('');
    host.querySelectorAll('button').forEach((b) => {
      b.addEventListener('click', () => { gotoLandmark(+b.dataset.i); $('pointList').hidden = false; });
    });
  }

  function nextPhaseOrReview() {
    if (S.resumeEdit) { openReview(); return; }
    if (S.phase === 'front' && S.photos.profile) {
      if (S.mode === 'auto') markAllConfirmed('front');
      startPhase('profile');
    } else {
      if (S.mode === 'auto') markAllConfirmed(S.phase);
      openReview();
    }
  }

  function markAllConfirmed(phase) {
    for (const id in S.landmarks[phase]) {
      const p = S.landmarks[phase][id];
      p.confirmed = true;
      p.conf = Math.max(p.conf || 0, p.source === 'auto' ? 0.85 : 0.95);
    }
  }

  /* -------------------------------- review -------------------------------- */
  function openReview() {
    showStep('review');
    [['reviewFront', 'front', 'btnEditFront'], ['reviewProfile', 'profile', 'btnEditProfile']].forEach(([cid, phase, bid]) => {
      const has = !!S.photos[phase];
      $(cid).parentElement.style.display = has ? '' : 'none';
      $(bid).style.display = has ? '' : 'none';
      if (has) drawOverlay($(cid), phase, { lines: true });
    });
    renderReviewWarnings();
  }

  function drawOverlay(canvas, phase, opts) {
    const photo = S.photos[phase];
    if (!photo) return;
    const maxW = 640;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const k = Math.min(1, maxW / photo.w);
    canvas.width = Math.round(photo.w * k * dpr);
    canvas.height = Math.round(photo.h * k * dpr);
    canvas.style.width = '100%';
    canvas.style.height = 'auto';
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    const cw = photo.w * k, chh = photo.h * k;
    ctx.drawImage(photo.img, 0, 0, cw, chh);
    // A slight wash so guide lines and points read over bright skin.
    ctx.fillStyle = 'rgba(6, 20, 23, 0.18)';
    ctx.fillRect(0, 0, cw, chh);
    const pts = S.landmarks[phase];
    const p2 = (id) => pts[id] ? { x: pts[id].x * k, y: pts[id].y * k } : null;
    const canvasWidth = cw, canvasHeight = chh;

    ctx.lineWidth = 1.6;
    ctx.shadowColor = 'rgba(4,14,18,0.65)';
    ctx.shadowBlur = 3;
    // reference lines
    if (opts.lines) {
      ctx.strokeStyle = 'rgba(255,206,110,0.85)';
      ctx.setLineDash([6, 5]);
      if (phase === 'front') {
        // centerline: average of available pair midpoints
        const pairs = [['f_endo_L', 'f_endo_R'], ['f_exo_L', 'f_exo_R'], ['f_pupil_L', 'f_pupil_R'], ['f_cheilion_L', 'f_cheilion_R'], ['f_zygion_L', 'f_zygion_R'], ['f_gonion_L', 'f_gonion_R']];
        let cx = 0, n = 0;
        pairs.forEach((pr) => { const a = p2(pr[0]), b = p2(pr[1]); if (a && b) { cx += (a.x + b.x) / 2; n++; } });
        if (n) { cx /= n; line(ctx, cx, 0, cx, canvasHeight); }
        // thirds horizontals
        ['f_trichion', 'f_glabella', 'f_subnasale', 'f_menton'].forEach((id) => {
          const p = p2(id); if (p) line(ctx, 0, p.y, canvasWidth, p.y);
        });
        // fifths verticals
        ctx.strokeStyle = 'rgba(120,215,255,0.8)';
        ['f_zygion_L', 'f_exo_L', 'f_endo_L', 'f_endo_R', 'f_exo_R', 'f_zygion_R'].forEach((id) => {
          const p = p2(id); if (p) line(ctx, p.x, Math.max(0, p.y - 60), p.x, Math.min(canvasHeight, p.y + 60));
        });
      } else {
        // E-line
        const prn = p2('p_pronasale'), pog = p2('p_pogonion');
        if (prn && pog) {
          const dx = pog.x - prn.x, dy = pog.y - prn.y;
          ctx.strokeStyle = 'rgba(255,206,110,0.95)';
          line(ctx, prn.x - dx * 0.35, prn.y - dy * 0.35, pog.x + dx * 0.3, pog.y + dy * 0.3);
        }
        // convexity rays
        const g = p2('p_glabella'), sn = p2('p_subnasale');
        if (g && sn && pog) {
          ctx.strokeStyle = 'rgba(126,235,160,0.9)';
          line(ctx, sn.x, sn.y, g.x, g.y);
          line(ctx, sn.x, sn.y, pog.x, pog.y);
          arcBetween(ctx, sn, g, pog, 26);
        }
        // Frankfort
        const tr = p2('p_tragion'), orb = p2('p_orbitale');
        if (tr && orb) { ctx.strokeStyle = 'rgba(200,214,228,0.85)'; line(ctx, tr.x, tr.y, orb.x, orb.y); }
        // gonial rays
        const go = p2('p_gonion'), me = p2('p_menton');
        if (tr && go && me) {
          ctx.strokeStyle = 'rgba(255,168,96,0.9)';
          line(ctx, go.x, go.y, tr.x, tr.y); line(ctx, go.x, go.y, me.x, me.y);
          arcBetween(ctx, go, tr, me, 22);
        }
      }
      ctx.setLineDash([]);
    }
    // points
    for (const id in pts) {
      const d = LM.defsById(phase)[id];
      const p = { x: pts[id].x * k, y: pts[id].y * k };
      ctx.beginPath(); ctx.arc(p.x, p.y, 4.4, 0, Math.PI * 2);
      ctx.fillStyle = window.FM_EDITOR.COLORS[d && d.side ? d.side : 'M'];
      ctx.globalAlpha = pts[id].confirmed ? 1 : 0.55;
      ctx.fill(); ctx.globalAlpha = 1;
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = pts[id].confirmed ? 'rgba(4,14,18,0.75)' : '#ffffff';
      ctx.setLineDash(pts[id].confirmed ? [] : [2, 2]);
      ctx.stroke(); ctx.setLineDash([]);
    }
  }
  function line(ctx, x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
  function arcBetween(ctx, v, a, b, r) {
    const a1 = Math.atan2(a.y - v.y, a.x - v.x), a2 = Math.atan2(b.y - v.y, b.x - v.x);
    ctx.beginPath(); ctx.arc(v.x, v.y, r, a1, a2, ((a2 - a1 + Math.PI * 2) % (Math.PI * 2)) > Math.PI);
    ctx.stroke();
  }

  function collectReviewIssues() {
    const issues = [];
    if (!S.photos.front) issues.push({ level: 'warn', text: 'No front photo — partial analysis: front metrics and symmetry are unavailable; the overall score is renormalized over the profile only.' });
    if (!S.photos.profile) issues.push({ level: 'warn', text: 'No profile photo — partial analysis: profile metrics (convexity, E-line, gonial angle…) are unavailable; the overall score is renormalized over front + symmetry only.' });
    ['front', 'profile'].forEach((phase) => {
      if (!S.photos[phase]) return;
      const label = phase === 'front' ? 'Front' : 'Profile';
      requiredMissing(phase).forEach((id) => {
        issues.push({ level: 'bad', text: label + ': required point “' + LM.defsById(phase)[id].name + '” is missing.' });
      });
      const pts = S.landmarks[phase];
      let unconf = 0, lowconf = 0;
      for (const id in pts) {
        if (!pts[id].confirmed) unconf++;
        if ((pts[id].conf || 0) < 0.7) lowconf++;
      }
      if (unconf) issues.push({ level: 'warn', text: label + ': ' + unconf + ' point(s) were never individually confirmed — their confidence is reduced.' });
      if (lowconf) issues.push({ level: 'warn', text: label + ': ' + lowconf + ' low-confidence point(s) (auto-detected, unreviewed).' });
      (S.photos[phase].quality.warnings || []).forEach((w) => issues.push({ level: 'warn', text: label + ' image: ' + w }));
      const unchecked = QUALITY.CHECKLISTS[phase].length - S.photos[phase].checks.size;
      if (unchecked > 0) issues.push({ level: 'warn', text: label + ': ' + unchecked + ' shooting-checklist item(s) unticked — confidence reduced accordingly.' });
    });

    // plausibility heuristics (suspected misplacements)
    const f = S.landmarks.front;
    const d = (a, b) => (f[a] && f[b]) ? Math.hypot(f[a].x - f[b].x, f[a].y - f[b].y) : null;
    const ipd = d('f_pupil_L', 'f_pupil_R');
    if (ipd) {
      // Pose checks: roll is corrected automatically but hurts precision; yaw
      // (turned head) cannot be corrected from a single 2-D photo at all.
      const roll = GEO.deg(Math.atan2(f.f_pupil_R.y - f.f_pupil_L.y, f.f_pupil_R.x - f.f_pupil_L.x));
      if (Math.abs(roll) > 3) issues.push({ level: 'warn', text: 'Front: head tilt (roll) of ' + roll.toFixed(1) + '° detected. Measurements are automatically rotated to compensate, but strong tilt still reduces landmark precision.' });
      if (f.f_endo_L && f.f_exo_L && f.f_endo_R && f.f_exo_R) {
        const wL = d('f_endo_L', 'f_exo_L'), wR = d('f_endo_R', 'f_exo_R');
        const yaw = (wL - wR) / ((wL + wR) / 2);
        if (Math.abs(yaw) > 0.10) issues.push({ level: 'warn', text: 'Front: the ' + (yaw > 0 ? 'image-right' : 'image-left') + ' eye measures ' + Math.round(Math.abs(yaw) * 100) + '% narrower — the head is probably rotated (yaw). This distorts width ratios and fakes asymmetry; symmetry will be computed pose-adjusted and low-confidence. A straighter photo gives a much more reliable result.' });
      }
      if (f.f_exo_L && f.f_endo_L) {
        const tilt = Math.abs(GEO.deg(Math.atan2(f.f_endo_L.y - f.f_exo_L.y, f.f_endo_L.x - f.f_exo_L.x)));
        if (tilt > 20 && tilt < 160) issues.push({ level: 'warn', text: 'Front: left eye corners form an implausible angle — check endocanthion/exocanthion placement.' });
      }
      [['f_pupil_L', 'f_pupil_R', 'pupils'], ['f_exo_L', 'f_exo_R', 'outer eye corners'], ['f_gonion_L', 'f_gonion_R', 'jaw corners']].forEach((pr) => {
        if (f[pr[0]] && f[pr[1]] && Math.abs(f[pr[0]].y - f[pr[1]].y) > 0.18 * ipd) {
          issues.push({ level: 'warn', text: 'Front: ' + pr[2] + ' differ a lot in height — either real asymmetry, head tilt, or a misplaced point.' });
        }
      });
      if (f.f_menton && f.f_gonion_L && f.f_menton.y < f.f_gonion_L.y) issues.push({ level: 'warn', text: 'Front: chin point is above the jaw corner — check menton placement.' });
    }
    const p = S.landmarks.profile;
    if (p.p_pronasale && p.p_tragion) {
      const noseLeft = S.faceDir === 'left';
      if ((noseLeft && p.p_pronasale.x > p.p_tragion.x) || (!noseLeft && p.p_pronasale.x < p.p_tragion.x)) {
        issues.push({ level: 'bad', text: 'Profile: nose tip and ear positions contradict the selected facing direction (“nose points ' + S.faceDir + '”). Fix the direction on the upload screen or the points.' });
      }
    }
    if (p.p_menton && p.p_gonion && p.p_menton.y < p.p_gonion.y) issues.push({ level: 'warn', text: 'Profile: chin bottom is above the jaw corner — check placement.' });
    if (p.p_tragion && p.p_orbitale) {
      // Frankfort plausibility: tragion and orbitale are near-level on a
      // correctly held head. A big tilt here rotates the whole reference
      // frame and silently wrecks every vertical-reference metric (chin
      // projection, forehead slope, mandibular plane).
      const fhDeg = GEO.deg(Math.atan2(p.p_tragion.y - p.p_orbitale.y, Math.abs(p.p_tragion.x - p.p_orbitale.x)));
      if (Math.abs(fhDeg) > 15) {
        issues.push({ level: 'warn', text: 'Profile: the Frankfort line (ear point → under-eye point) is tilted ' + Math.abs(fhDeg).toFixed(1) + '° from horizontal. These two points sit at nearly the same height on a level head, so either the head is strongly pitched or one point is misplaced (orbitale belongs on the bony under-eye rim, roughly level with the ear canal — not down on the cheek). This tilt rotates the reference vertical and can zero out chin projection, forehead slope and mandibular plane. Check both points before trusting profile scores.' });
      }
    }
    if (S.photos.profile && !p.p_orbitale) issues.push({ level: 'warn', text: 'Profile: optional under-eye (orbitale) point not placed — the Frankfort horizontal cannot be constructed, so vertical-reference angles (chin projection, forehead slope) get reduced confidence.' });
    if (S.photos.profile && !p.p_columella) issues.push({ level: 'warn', text: 'Profile: optional columella point not placed — the nasolabial angle uses the nose tip instead (approximation).' });
    return issues;
  }

  function renderReviewWarnings() {
    const issues = collectReviewIssues();
    const host = $('reviewWarnings');
    if (!issues.length) {
      host.innerHTML = '<div class="warn-item okk">✓ No warnings. Landmark map looks complete and plausible.</div>';
    } else {
      host.innerHTML = '<h2>Warnings (' + issues.length + ')</h2>' + issues.map((i) =>
        '<div class="warn-item ' + (i.level === 'bad' ? 'bad' : '') + '">' + i.text + '</div>').join('');
    }
    $('btnConfirmCalc').disabled = issues.some((i) => i.level === 'bad');
  }

  /* ------------------------------- analysis ------------------------------- */
  function landmarksForMeasure(phase) {
    const out = {};
    const pts = S.landmarks[phase];
    for (const id in pts) out[id] = { x: pts[id].x, y: pts[id].y, conf: pts[id].confirmed ? pts[id].conf : Math.min(pts[id].conf || 0.6, 0.6) };
    return out;
  }

  function runAnalysis() {
    const fQ = S.photos.front ? QUALITY.combinedQuality(S.photos.front.quality.score, S.photos.front.checks.size, QUALITY.CHECKLISTS.front.length) : null;
    const pQ = S.photos.profile ? QUALITY.combinedQuality(S.photos.profile.quality.score, S.photos.profile.checks.size, QUALITY.CHECKLISTS.profile.length) : null;
    let confSum = 0, confN = 0, reqTotal = 0;
    ['front', 'profile'].forEach((ph) => {
      if (!S.photos[ph]) return;
      const pts = landmarksForMeasure(ph);
      for (const id in pts) { confSum += pts[id].conf; confN++; }
      reqTotal += defsFor(ph).filter((d) => d.required).length;
    });
    const reqPlaced = reqTotal - requiredMissing('front').length - requiredMissing('profile').length;

    const bundle = MEASURE.measureAll(
      S.photos.front ? { points: landmarksForMeasure('front'), imgW: S.photos.front.w, imgH: S.photos.front.h } : null,
      S.photos.profile ? { points: landmarksForMeasure('profile'), imgW: S.photos.profile.w, imgH: S.photos.profile.h, faceDir: S.faceDir } : null
    );
    const analysis = SCORE.analyse(bundle, {
      refModel: S.refModel, sex: S.sex,
      confidenceInputs: {
        landmarkConf: confN ? confSum / confN : 0.5,
        frontQuality: fQ, profileQuality: pQ,
        completeness: reqTotal ? reqPlaced / reqTotal : 0
      }
    });
    /* Run the geometry the anatomy guarantees over the confirmed points. A
     * single misplaced landmark is the most common reason a result is wrong,
     * and it never announces itself — it just produces a plausible number. */
    const plausibility = PLAUSIBILITY.check(
      bundle.front && bundle.front.corrected,
      bundle.profile && bundle.profile.corrected
    );
    S.prevResults = S.lastResults;
    S.lastResults = { bundle, analysis, plausibility, when: new Date().toISOString(), quality: { front: fQ, profile: pQ } };
  }

  /* ------------------------------- details --------------------------------
   * Soft-factor grading: the traits landmark geometry cannot see. Grades feed
   * the unified PSL rating; everything left on "Typical" changes nothing. */
  function renderDetails() {
    const host = $('detailsRoot');
    if (!S.softFactors) {
      S.softFactors = {};
      for (const fid in REFS.SOFT_FACTORS) S.softFactors[fid] = 5;
    }
    let html =
      '<div class="details-heading"><p>Optional context</p><h1>What geometry cannot see</h1></div>' +
      '<p class="lead">The landmark analysis measures shape and proportion. It cannot measure hair, skin, coloring, or fine eye-area detail. These optional choices only affect the separate community-style estimate; they never change your actual ratios.</p>' +
      '<div class="callout"><strong>No expertise needed.</strong> If you are unsure, leave every row on <b>Typical</b>. That is the neutral choice and changes nothing.</div>';
    for (const fid in REFS.SOFT_FACTORS) {
      const def = REFS.SOFT_FACTORS[fid];
      html += '<div class="soft-card" data-factor="' + fid + '">' +
        '<div class="soft-head"><h2>' + def.label + '</h2><span class="soft-weight">' + Math.round(def.weight * 100) + '% of optional adjustment</span></div>' +
        '<p class="dim">' + def.describe + '</p>' +
        '<div class="soft-opts">' +
        def.options.map((o) =>
          '<button class="soft-opt' + (S.softFactors[fid] === o.grade ? ' sel' : '') + '" data-grade="' + o.grade + '">' +
          '<b>' + o.label + '</b><small>' + o.desc + '</small></button>').join('') +
        '</div></div>';
    }
    html += '<div class="soft-preview" id="softPreview"></div>' +
      '<div class="nav-row">' +
      '<button class="btn" id="btnDetailsNeutral">Use neutral defaults</button>' +
      '<button class="btn primary big" id="btnShowResults">Continue to visual results →</button></div>';
    host.innerHTML = html;

    function updatePreview() {
      const psl = S.lastResults.analysis.psl[S.pslModel];
      const dec = INSIGHTS.scoreRating(S.lastResults.analysis, S.softFactors);
      $('softPreview').innerHTML = dec
        ? '<span>Optional adjustment</span><strong>' + (dec.softAdjustPsl >= 0 ? '+' : '') + dec.softAdjustPsl.toFixed(2) +
          '</strong><p>Geometry-only estimate ' + dec.geometryPsl.toFixed(2) + ' → community-style estimate ' + dec.psl.toFixed(1) + '/8</p>'
        : '';
    }
    host.querySelectorAll('.soft-card').forEach((card) => {
      card.querySelectorAll('.soft-opt').forEach((btn) => {
        btn.addEventListener('click', () => {
          S.softFactors[card.dataset.factor] = +btn.dataset.grade;
          card.querySelectorAll('.soft-opt').forEach((b) => b.classList.toggle('sel', b === btn));
          updatePreview();
        });
      });
    });
    $('btnDetailsNeutral').addEventListener('click', () => {
      for (const fid in REFS.SOFT_FACTORS) S.softFactors[fid] = 5;
      showStep('results'); renderResults();
    });
    $('btnShowResults').addEventListener('click', () => { showStep('results'); renderResults(); });
    updatePreview();
  }

  /* ------------------------------- results -------------------------------- */
  function scoreClass(v) { return v >= 80 ? 'score-good' : v >= 60 ? 'score-mid' : 'score-low'; }
  function bandClass(b) { return b.indexOf('Within') === 0 ? 'band-in' : (b.indexOf('Slightly') === 0 ? 'band-near' : 'band-out'); }
  function fmtDelta(cur, prev, dp) {
    if (prev == null || cur == null) return '';
    const d = Math.round((cur - prev) * Math.pow(10, dp || 0)) / Math.pow(10, dp || 0);
    if (Math.abs(d) < (dp ? 0.05 : 0.5)) return '<div class="delta dim">unchanged</div>';
    return '<div class="delta ' + (d > 0 ? 'up' : 'down') + '">' + (d > 0 ? '▲ +' : '▼ ') + d + ' vs previous</div>';
  }
  /* One-line description of a PSL value. Reads the tier table rather than
   * carrying its own bands — an earlier hard-coded copy of them had drifted a
   * full tier away from REFS.RATING.tiers (it called 5.0 "chadlite" while the
   * table called it HTN), so the same number was described two ways on one
   * page. Anything that names a tier must come from the table. */
  function pslTier(v) {
    const t = REFS.RATING.tiers.find((tr) => v >= tr.min) || REFS.RATING.tiers[REFS.RATING.tiers.length - 1];
    return t.label + ' — ' + t.note;
  }
  /* The 1–10 window a tier occupies. Derived from the tier table and the same
   * PSL→1–10 mapping the headline uses, so the claim "the scales agree" on the
   * results page is generated from the code that makes it true, not typed in. */
  function tierTenBand(psl) {
    const tiers = REFS.RATING.tiers;   // ordered high → low
    const i = tiers.findIndex((t) => psl >= t.min);
    const lo = INSIGHTS.tenFromPsl(tiers[i === -1 ? tiers.length - 1 : i].min);
    const hi = i <= 0 ? 10 : INSIGHTS.tenFromPsl(tiers[i - 1].min);
    const fmt = (v) => (Math.round(v * 100) / 100).toString();
    return i === 0 ? fmt(lo) + '+' : fmt(lo) + '–' + fmt(hi);
  }

  /* The results page is a visual measurement atlas, not only a score dump.
   * Each metric maps to the exact landmarks and line segments that explain it.
   * The same map powers the focused photo overlay and the plain-language list
   * of points used in the calculation. */
  const METRIC_VISUALS = {
    thirdsDeviation: { segments: [['f_trichion', 'f_glabella'], ['f_glabella', 'f_subnasale'], ['f_subnasale', 'f_menton']] },
    lowerThirdRatio: { segments: [['f_subnasale', 'f_stomion'], ['f_subnasale', 'f_menton']] },
    chinHeightRatio: { segments: [['f_stomion', 'f_menton'], ['f_subnasale', 'f_menton']] },
    fwhr: { segments: [['f_zygion_L', 'f_zygion_R'], ['f_glabella', 'f_ls']] },
    fifthsDeviation: { segments: [['f_zygion_L', 'f_exo_L'], ['f_exo_L', 'f_endo_L'], ['f_endo_L', 'f_endo_R'], ['f_endo_R', 'f_exo_R'], ['f_exo_R', 'f_zygion_R']] },
    eyeSpacing: { segments: [['f_endo_L', 'f_endo_R'], ['f_endo_L', 'f_exo_L'], ['f_endo_R', 'f_exo_R']] },
    esr: { segments: [['f_pupil_L', 'f_pupil_R'], ['f_zygion_L', 'f_zygion_R']] },
    canthalTilt: { segments: [['f_endo_L', 'f_exo_L'], ['f_endo_R', 'f_exo_R']] },
    eyeAspect: { segments: [['f_lidtop_L', 'f_lidbot_L'], ['f_endo_L', 'f_exo_L'], ['f_lidtop_R', 'f_lidbot_R'], ['f_endo_R', 'f_exo_R']] },
    midfaceRatio: { segments: [['f_pupil_L', 'f_pupil_R'], ['f_nasion', 'f_ls']] },
    noseIcd: { segments: [['f_alare_L', 'f_alare_R'], ['f_endo_L', 'f_endo_R']] },
    mouthNose: { segments: [['f_cheilion_L', 'f_cheilion_R'], ['f_alare_L', 'f_alare_R']] },
    jawZygRatio: { segments: [['f_gonion_L', 'f_gonion_R'], ['f_zygion_L', 'f_zygion_R']] },
    philtrumRatio: { segments: [['f_subnasale', 'f_ls'], ['f_subnasale', 'f_menton']] },
    lipRatio: { segments: [['f_ls', 'f_stomion'], ['f_stomion', 'f_li']] },
    browEye: { segments: [['f_browpeak_L', 'f_pupil_L'], ['f_browpeak_R', 'f_pupil_R']] },
    templeWidth: { segments: [['f_temple_L', 'f_temple_R'], ['f_zygion_L', 'f_zygion_R']] },
    pThirdsDeviation: { segments: [['p_trichion', 'p_glabella'], ['p_glabella', 'p_subnasale'], ['p_subnasale', 'p_menton']] },
    convexity: { rays: [['p_subnasale', 'p_glabella', 'p_pogonion']] },
    nasofrontal: { rays: [['p_nasion', 'p_glabella', 'p_pronasale']] },
    nasolabial: { rays: [['p_subnasale', 'p_columella', 'p_ls']], fallbackRays: [['p_subnasale', 'p_pronasale', 'p_ls']] },
    nasomental: { rays: [['p_pronasale', 'p_nasion', 'p_pogonion']] },
    elineUpper: { segments: [['p_pronasale', 'p_pogonion']], points: ['p_ls'] },
    elineLower: { segments: [['p_pronasale', 'p_pogonion']], points: ['p_li'] },
    mentolabial: { rays: [['p_sublabiale', 'p_li', 'p_pogonion']] },
    gonial: { rays: [['p_gonion', 'p_tragion', 'p_menton']] },
    mandibularPlane: { segments: [['p_gonion', 'p_menton'], ['p_tragion', 'p_orbitale']] },
    foreheadSlope: { segments: [['p_glabella', 'p_trichion'], ['p_tragion', 'p_orbitale']] },
    nasofacial: { segments: [['p_glabella', 'p_pogonion'], ['p_nasion', 'p_pronasale']] },
    chinProjection: { segments: [['p_nasion', 'p_pogonion'], ['p_subnasale', 'p_menton']] },
    cervicomental: { rays: [['p_cervical', 'p_menton', 'p_neck']] }
  };

  /* ---------------------------- results headline --------------------------
   * One result, stated as a position among other faces. The percentile leads
   * because it is the only number here that carries a checkable meaning; PSL
   * and the 1–10 equivalent are restatements of it, and are labelled as such. */
  function verdictHtml(dec, prevDec) {
    if (!dec) {
      return '<div class="verdict"><div><h2 style="margin-top:0">Not enough measurements</h2>' +
        '<p class="verdict-lede">Too few landmarks were available to place this face against the population. ' +
        'The individual measurements below still work.</p></div></div>';
    }
    const p = dec.percentile;
    const ordinal = p >= 50 ? 'top ' + fmtPct(100 - p) + '%' : 'bottom ' + fmtPct(p) + '%';
    return '<div class="verdict">' +
      '<div>' +
        '<div class="verdict-figure"><span class="pct">' + fmtPct(p) + '<sup>th</sup></span>' +
          '<span class="dim">percentile</span></div>' +
        '<p class="verdict-lede">These measurements sit in the <strong>' + ordinal + '</strong> of the ' +
          'population this tool models, which is ' + htmlText(dec.percentileText) + '.</p>' +
        '<span class="verdict-tier"><span class="psl">PSL ' + dec.psl.toFixed(1) + '</span> · ' +
          htmlText(dec.tier) + '</span>' +
        (prevDec ? fmtDelta(dec.psl, prevDec.psl, 1) : '') +
      '</div>' +
      '<div class="bell">' + bellSvg(p) +
        '<p class="bell-caption">Where these measurements fall among the faces this tool models.</p>' +
      '</div>' +
    '</div>';
  }
  function fmtPct(v) {
    if (v >= 99.5 || v <= 0.5) return (Math.round(v * 100) / 100).toString();
    if (v >= 99 || v <= 1) return (Math.round(v * 10) / 10).toString();
    return Math.round(v).toString();
  }

  /* The normal curve the PSL scale is defined against, with the user's
   * position marked. A bare number cannot show "how rare is this"; the shape
   * can, and it is the one chart on the page that earns its space. */
  function bellSvg(percentile) {
    const W = 420, Hh = 132, pad = 8, base = Hh - 24;
    const z = RATE.normInv(Math.min(0.999, Math.max(0.001, percentile / 100)));
    const zMin = -3.4, zMax = 3.4;
    const xOf = (zz) => pad + (zz - zMin) / (zMax - zMin) * (W - pad * 2);
    const yOf = (zz) => base - Math.exp(-0.5 * zz * zz) * (base - pad);
    let d = '', fill = '';
    for (let i = 0; i <= 160; i++) {
      const zz = zMin + (zMax - zMin) * i / 160;
      d += (i ? 'L' : 'M') + xOf(zz).toFixed(1) + ' ' + yOf(zz).toFixed(1) + ' ';
    }
    for (let i = 0; i <= 160; i++) {
      const zz = zMin + (Math.min(z, zMax) - zMin) * i / 160;
      fill += (i ? 'L' : 'M') + xOf(zz).toFixed(1) + ' ' + yOf(zz).toFixed(1) + ' ';
    }
    fill += 'L' + xOf(Math.min(z, zMax)).toFixed(1) + ' ' + base + ' L' + xOf(zMin) + ' ' + base + ' Z';
    const ticks = [[-2, 'PSL 2'], [-1, '3'], [0, '4'], [1, '5'], [2, '6'], [3, '7']];
    const zx = xOf(Math.max(zMin, Math.min(z, zMax)));
    return '<svg viewBox="0 0 ' + W + ' ' + Hh + '" role="img" aria-label="Your position on the population distribution: ' +
      fmtPct(percentile) + 'th percentile">' +
      '<path class="fill-you" d="' + fill + '"/>' +
      '<path class="curve" d="' + d + '"/>' +
      '<line class="you" x1="' + zx.toFixed(1) + '" y1="' + (yOf(Math.min(z, zMax))).toFixed(1) +
        '" x2="' + zx.toFixed(1) + '" y2="' + base + '"/>' +
      '<circle cx="' + zx.toFixed(1) + '" cy="' + yOf(Math.min(z, zMax)).toFixed(1) +
        '" r="3.5" fill="var(--accent)"/>' +
      '<line class="tickline" x1="' + pad + '" y1="' + base + '" x2="' + (W - pad) + '" y2="' + base + '"/>' +
      ticks.map((t) => '<text x="' + xOf(t[0]).toFixed(1) + '" y="' + (base + 13) +
        '" text-anchor="middle">' + t[1] + '</text>').join('') +
      '<text class="you-label" x="' + zx.toFixed(1) + '" y="' +
        Math.max(10, yOf(Math.min(z, zMax)) - 7).toFixed(1) + '" text-anchor="middle">you</text>' +
      '</svg>';
  }

  /* Landmark problems, above everything else on the page.
   *
   * These are not opinions about the face — every check is a relation that
   * holds on all real anatomy, so a finding here means a point is in the wrong
   * place and the measurements built on it are wrong too. That has to be said
   * before the headline number, not buried under it, because otherwise people
   * argue with a rating whose real problem is one click. */
  /* Things a landmark can break that are not entries in REFS.METRICS. */
  const EXTRA_AFFECTED = { faceShape: 'Face-shape classification', frankfort: 'Frankfort horizontal' };

  function plausibilityHtml(pl, dec) {
    const excluded = (dec && dec.population && dec.population.excluded) || [];
    if ((!pl || !pl.issues.length) && !excluded.length) return '';
    const issues = pl ? pl.issues : [];
    const nameOf = (pid) => {
      const d = LM.defsById(pid.charAt(0) === 'f' ? 'front' : 'profile')[pid];
      return d ? d.name : pid;
    };
    const items = issues.map((i) =>
      '<li class="flag ' + i.severity + '"><b>' + htmlText(i.title) + '</b>' +
      (i.points.length ? '<span class="flag-pts">' + i.points.map((p) => htmlText(nameOf(p))).join(' · ') + '</span>' : '') +
      '<p>' + htmlText(i.detail) + '</p>' +
      (i.metrics.length ? '<p class="dim">Affects: ' + i.metrics
        .map((m) => htmlText(REFS.METRICS[m] ? REFS.METRICS[m].label : EXTRA_AFFECTED[m] || m)).join(', ') + '</p>' : '') +
      '</li>').join('');
    const errs = pl ? pl.errors : 0;
    const head = errs
      ? errs + ' point' + (errs > 1 ? 's are' : ' is') + ' in a place a real face cannot be'
      : 'Some points are worth a second look';
    return '<section class="flags-panel' + (errs ? ' has-error' : '') + '">' +
      '<h2>' + head + '</h2>' +
      '<p class="dim">Two kinds of check, neither about how the face looks: the orderings every human face ' +
      'obeys (which point is furthest forward, what sits above what), and the size each feature works out to ' +
      'in millimetres once the distance between your pupils is used as a ruler. Both ask only whether the ' +
      'measurements describe your face at all. Fix these in the editor and run the analysis again.</p>' +
      (items ? '<ul class="flag-list">' + items + '</ul>' : '') +
      (excluded.length ? '<p class="dim">Left out of the rating entirely because the value was too far ' +
        'from anything anatomically plausible: <b>' + excluded.map((e) => htmlText(e.label)).join(', ') +
        '</b>. The rest of the analysis ran without ' + (excluded.length > 1 ? 'them' : 'it') + '.</p>' : '') +
      '<button class="btn small" id="btnFixPoints">Back to the points</button>' +
      '</section>';
  }

  /* Why the headline came out where it did. Without this the rating is just an
   * assertion — this is the panel that lets you disagree with it specifically,
   * and it is also the fastest way to spot a landmark that has gone wrong. */
  function breakdownHtml(dec) {
    if (!dec || !dec.population || !dec.population.parts.length) return '';
    const pop = dec.population;
    const rows = (list) => list.map((p) => {
      const pct = Math.max(0, Math.min(100, p.percentile));
      return '<div class="zrow' + (p.z < 0 ? ' neg' : '') + '">' +
        '<div><b>' + htmlText(p.label) + '</b>' +
        (p.suspect ? '<span class="zflag">check this landmark</span>' : '') +
        '<div class="zbar"><i style="width:' + pct.toFixed(0) + '%"></i></div></div>' +
        '<span class="zpct">' + Math.round(pct) + '<small>th</small></span>' +
        '</div>';
    }).join('');
    const suspects = pop.parts.filter((p) => p.suspect);
    const noPop = pop.noPopulation || [];
    return '<section class="res-section"><h2>What moved this result</h2>' +
      /* A measured metric that the rating could not use is the one failure mode
       * that leaves no trace in the numbers — it just quietly stops counting.
       * It has to be visible on the page, not only in the console. */
      (noPop.length ? '<div class="callout bad"><strong>' + noPop.length + ' measured feature' +
        (noPop.length > 1 ? 's were' : ' was') + ' left out of the rating.</strong> ' +
        noPop.map((p) => htmlText(p.label)).join(', ') + ' — no population figures for the selected sex setting, ' +
        'so the ranking below is missing ' + (noPop.length > 1 ? 'them' : 'it') + ' entirely. This is a gap in the ' +
        'reference tables, not something about your face; please report it.</div>' : '') +
      '<p class="dim">Each measurement is placed against the population on its own, before any ' +
      'weighting. A percentile near 50 means that feature is unremarkable, not that it is bad. ' +
      'Ranked by how much each one actually shifted the headline.</p>' +
      (suspects.length ? '<div class="callout warn"><strong>' + suspects.length +
        ' measurement' + (suspects.length > 1 ? 's are' : ' is') + ' extreme enough to be suspect.</strong> ' +
        'Values this far out are usually a misplaced landmark rather than anatomy, and a single ' +
        'bad one drags the whole rating down. Worth re-checking before you believe the number: ' +
        suspects.map((p) => htmlText(p.label)).join(', ') + '.</div>' : '') +
      '<div class="spread">' +
      '<div><h3>Lifting the result</h3>' + rows(pop.strongest) + '</div>' +
      '<div><h3>Holding it back</h3>' + rows(pop.weakest) + '</div>' +
      '</div>' +
      '<p class="dim" style="margin-top:0.8rem">Ranked against the community ideals, which is what ' +
      'a PSL number means. The measurement table below uses whichever reference model you have ' +
      'selected, so the two can legitimately disagree: clinical bands describe normal anatomy, ' +
      'not attractiveness.</p>' +
      '</section>';
  }

  function readCard(value, label, desc, low) {
    return '<div class="read' + (low ? ' is-low' : '') + '"><div class="v">' + value + '</div>' +
      '<div class="l">' + label + '</div><div class="d">' + desc + '</div></div>';
  }

  function metricTone(m) {
    if (!m || m.unavailable) return 'unavailable';
    if (m.band.indexOf('Within') === 0) return 'good';
    if (m.band.indexOf('Slightly') === 0) return 'near';
    return 'review';
  }

  function metricToneLabel(tone) {
    if (tone === 'good') return 'In range';
    if (tone === 'near') return 'Close';
    if (tone === 'review') return 'Review';
    return 'Unavailable';
  }

  function htmlText(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function metricPlainMeaning(m) {
    const tone = metricTone(m);
    if (tone === 'good') return 'Your value sits inside the selected reference band. Here, “good” only means close to this convention—not objectively better than another face.';
    if (tone === 'near') return 'Your value sits just outside the selected band. Small changes in camera angle or landmark placement can easily move a near-boundary result.';
    if (tone === 'review') return 'Your value is outside the selected reference band. This describes a measurable difference, not a flaw. Check the highlighted landmarks before treating it as anatomy.';
    return 'This measurement could not be calculated from the landmarks currently available.';
  }

  function metricRangeStyle(m) {
    const lo = m.range[0], hi = m.range[1];
    const span = Math.max(Math.abs(hi - lo), Math.abs(m.center || 0) * 0.2, 0.01);
    const min = m.def.kind === 'deviation' ? 0 : lo - span * 0.9;
    const max = m.def.kind === 'deviation' ? Math.max(hi * 2.5, m.value * 1.12, 0.01) : hi + span * 0.9;
    const pct = (v) => Math.max(1, Math.min(99, 100 * (v - min) / (max - min)));
    return {
      start: pct(lo).toFixed(1),
      end: pct(hi).toFixed(1),
      value: pct(m.value).toFixed(1),
      min: Math.round(min * 100) / 100,
      max: Math.round(max * 100) / 100
    };
  }

  function visualPointIds(metricId, phase) {
    const visual = METRIC_VISUALS[metricId] || {};
    const pts = S.landmarks[phase] || {};
    const rays = (visual.rays || []).every((ray) => ray.every((id) => pts[id]))
      ? (visual.rays || [])
      : (visual.fallbackRays || []);
    const ids = [];
    (visual.segments || []).forEach((seg) => seg.forEach((id) => ids.push(id)));
    rays.forEach((ray) => ray.forEach((id) => ids.push(id)));
    (visual.points || []).forEach((id) => ids.push(id));
    return Array.from(new Set(ids)).filter((id) => pts[id]);
  }

  /* Measurement drawing helpers.
   *
   * The old overlay drew hairline strokes and floating letters directly onto
   * the photo, so it disappeared over pale skin and collided with itself. Every
   * mark now goes down twice — a dark casing first, the bright core on top — so
   * it stays legible over any part of any photo, and labels sit in solid chips
   * rather than floating as bare text. */
  function dualStroke(ctx, path, color, width, dash) {
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.setLineDash(dash || []);
    ctx.strokeStyle = 'rgba(4, 14, 18, 0.55)';
    ctx.lineWidth = width + 2.5;
    path();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    path();
    ctx.restore();
  }

  function tickedSegment(ctx, a, b, color, width) {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.max(Math.hypot(dx, dy), 1);
    const cap = Math.min(14, Math.max(7, len * 0.06));
    const nx = -dy / len * cap, ny = dx / len * cap;
    dualStroke(ctx, () => {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.moveTo(a.x - nx, a.y - ny); ctx.lineTo(a.x + nx, a.y + ny);
      ctx.moveTo(b.x - nx, b.y - ny); ctx.lineTo(b.x + nx, b.y + ny);
      ctx.stroke();
    }, color, width);
  }

  /* A rounded chip with text. Used for the measured value and for point keys,
   * so nothing on the overlay depends on the photo behind it being dark. */
  function chip(ctx, x, y, text, opts) {
    opts = opts || {};
    const size = opts.size || 13;
    ctx.save();
    ctx.font = (opts.weight || 600) + ' ' + size + 'px "DM Sans", system-ui, sans-serif';
    const w = ctx.measureText(text).width + size * 0.9;
    const h = size * 1.65;
    let left = x - w / 2, top = y - h / 2;
    left = Math.max(2, Math.min(left, ctx.canvas.width - w - 2));
    top = Math.max(2, Math.min(top, ctx.canvas.height - h - 2));
    const r = h / 2;
    ctx.beginPath();
    ctx.moveTo(left + r, top);
    ctx.arcTo(left + w, top, left + w, top + h, r);
    ctx.arcTo(left + w, top + h, left, top + h, r);
    ctx.arcTo(left, top + h, left, top, r);
    ctx.arcTo(left, top, left + w, top, r);
    ctx.closePath();
    ctx.fillStyle = opts.bg || 'rgba(8, 20, 26, 0.88)';
    ctx.fill();
    if (opts.border) { ctx.strokeStyle = opts.border; ctx.lineWidth = 1.5; ctx.stroke(); }
    ctx.fillStyle = opts.fg || '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, left + w / 2, top + h / 2 + 0.5);
    ctx.restore();
  }

  const VIS_LINE = '#4fd8dd', VIS_ARC = '#ffc46b', VIS_PT = '#ff8a63';

  function drawMetricVisual(canvas, metricId) {
    const def = REFS.METRICS[metricId];
    const phase = def.photo;
    const photo = S.photos[phase];
    if (!canvas || !photo) return;

    const m = S.lastResults && S.lastResults.analysis.metricScores[metricId];
    const maxW = 760;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const k = Math.min(1, maxW / photo.w);
    canvas.width = Math.round(photo.w * k * dpr);
    canvas.height = Math.round(photo.h * k * dpr);
    canvas.style.width = Math.round(photo.w * k) + 'px';
    canvas.style.height = 'auto';
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    const cw = photo.w * k, chh = photo.h * k;
    const pts = S.landmarks[phase];
    const p2 = (id) => pts[id] ? { x: pts[id].x * k, y: pts[id].y * k } : null;
    const visual = METRIC_VISUALS[metricId] || {};
    const rays = (visual.rays || []).every((ray) => ray.every((id) => pts[id]))
      ? (visual.rays || [])
      : (visual.fallbackRays || []);

    ctx.filter = 'brightness(0.62) saturate(0.5)';
    ctx.drawImage(photo.img, 0, 0, cw, chh);
    ctx.filter = 'none';
    // Vignette rather than a flat wash: keeps the centre of the face readable
    // while pushing the edges back behind the measurement marks.
    const vg = ctx.createRadialGradient(cw / 2, chh * 0.45, Math.min(cw, chh) * 0.2,
      cw / 2, chh * 0.45, Math.max(cw, chh) * 0.75);
    vg.addColorStop(0, 'rgba(6, 20, 23, 0.05)');
    vg.addColorStop(1, 'rgba(6, 20, 23, 0.42)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, cw, chh);

    const width = Math.max(2, 2.6 * k);
    (visual.segments || []).forEach((seg) => {
      const a = p2(seg[0]), b = p2(seg[1]);
      if (a && b) tickedSegment(ctx, a, b, VIS_LINE, width);
    });
    rays.forEach((ray) => {
      const v = p2(ray[0]), a = p2(ray[1]), b = p2(ray[2]);
      if (!v || !a || !b) return;
      dualStroke(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y); ctx.lineTo(v.x, v.y); ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }, VIS_LINE, width);
      const r = Math.max(26, Math.min(60, 38 * k));
      dualStroke(ctx, () => {
        ctx.beginPath();
        arcPath(ctx, v, a, b, r);
        ctx.stroke();
      }, VIS_ARC, width);
    });

    // The measured value, placed on the geometry it belongs to, so the picture
    // answers "what number is this?" without looking away.
    if (m && !m.unavailable) {
      const anchor = valueAnchor(visual, rays, p2, cw, chh);
      chip(ctx, anchor.x, anchor.y, m.value + ' ' + m.unit,
        { size: Math.max(12, 14 * k), bg: 'rgba(8, 20, 26, 0.9)', border: VIS_LINE });
    }

    const ids = visualPointIds(metricId, phase);
    ids.forEach((id, index) => {
      const p = p2(id);
      if (!p) return;
      const r = Math.max(7, 8.5 * k);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = VIS_PT;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(4, 14, 18, 0.8)';
      ctx.stroke();
      ctx.save();
      ctx.font = '700 ' + Math.round(r * 1.15) + 'px "DM Sans", system-ui, sans-serif';
      ctx.fillStyle = '#1a0b06';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String.fromCharCode(65 + index), p.x, p.y + 0.5);
      ctx.restore();
    });
  }

  /* Where the value chip goes: the middle of the longest drawn segment, or the
   * vertex of the first angle, nudged clear of the geometry. */
  function valueAnchor(visual, rays, p2, cw, ch) {
    let best = null, bestLen = -1;
    (visual.segments || []).forEach((seg) => {
      const a = p2(seg[0]), b = p2(seg[1]);
      if (!a || !b) return;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len > bestLen) {
        bestLen = len;
        const dx = b.x - a.x, dy = b.y - a.y;
        const nx = -dy / len, ny = dx / len;
        best = { x: (a.x + b.x) / 2 + nx * 18, y: (a.y + b.y) / 2 + ny * 18 };
      }
    });
    if (!best && rays.length) {
      const v = p2(rays[0][0]), a = p2(rays[0][1]), b = p2(rays[0][2]);
      if (v && a && b) {
        const mx = (a.x + b.x) / 2 - v.x, my = (a.y + b.y) / 2 - v.y;
        const l = Math.max(1, Math.hypot(mx, my));
        best = { x: v.x + mx / l * 62, y: v.y + my / l * 62 };
      }
    }
    return best || { x: cw / 2, y: ch * 0.08 };
  }

  function arcPath(ctx, v, a, b, r) {
    const a1 = Math.atan2(a.y - v.y, a.x - v.x), a2 = Math.atan2(b.y - v.y, b.x - v.x);
    ctx.arc(v.x, v.y, r, a1, a2, ((a2 - a1 + Math.PI * 2) % (Math.PI * 2)) > Math.PI);
  }

  function metricExplorerHtml(ms) {
    const available = Object.keys(REFS.METRICS).filter((id) => ms[id] && !ms[id].unavailable);
    if (!available.length) return '';
    const buttons = available.map((id) => {
      const m = ms[id], tone = metricTone(m), def = REFS.METRICS[id];
      return '<button class="ratio-button ' + tone + '" type="button" data-metric="' + id +
        '" data-photo="' + def.photo + '" data-tone="' + tone + '" aria-pressed="false">' +
        '<span class="ratio-dot" aria-hidden="true"></span><span class="ratio-button-copy"><b>' + def.label +
        '</b><small>' + m.value + ' ' + m.unit + '</small></span><span class="ratio-button-state">' +
        metricToneLabel(tone) + '</span></button>';
    }).join('');
    return '<section class="ratio-explorer res-section" id="ratioExplorer">' +
      '<div class="ratio-heading"><div><h2>Explore your measurements</h2>' +
      '<p>Choose any ratio or angle to see exactly where it came from and how your value compares with the selected reference.</p></div>' +
      '<div class="ratio-legend"><span class="good">In range</span><span class="near">Close</span><span class="review">Review</span></div></div>' +
      '<div class="ratio-filters" role="group" aria-label="Filter measurements">' +
      '<button class="sel" type="button" data-ratio-filter="all" aria-pressed="true">All</button>' +
      '<button type="button" data-ratio-filter="front" aria-pressed="false">Front</button>' +
      '<button type="button" data-ratio-filter="profile" aria-pressed="false">Profile</button>' +
      '<button type="button" data-ratio-filter="good" aria-pressed="false">In range</button>' +
      '<button type="button" data-ratio-filter="review" aria-pressed="false">Needs context</button>' +
      '</div><div class="ratio-layout"><div class="ratio-list" id="ratioList">' + buttons +
      '</div><div class="ratio-detail" id="ratioDetail" aria-live="polite"></div></div></section>';
  }

  function renderMetricDetail(metricId, ms) {
    const m = ms[metricId], def = REFS.METRICS[metricId], host = $('ratioDetail');
    if (!m || m.unavailable || !host) return;
    const tone = metricTone(m), rv = metricRangeStyle(m);
    const phaseLabel = def.photo === 'front' ? 'Front photo' : 'Side profile';
    const pointNames = visualPointIds(metricId, def.photo).map((id, index) => {
      const pointDef = LM.defsById(def.photo)[id];
      return '<li><span>' + String.fromCharCode(65 + index) + '</span>' + htmlText(pointDef ? pointDef.name : id) + '</li>';
    }).join('');
    host.innerHTML =
      '<div class="ratio-detail-head"><div><span class="ratio-status ' + tone + '">' + metricToneLabel(tone) +
      '</span><h3>' + def.label + '</h3></div><div class="ratio-value"><strong>' + m.value +
      '</strong><span>' + m.unit + '</span></div></div>' +
      '<div class="ratio-visual"><canvas id="ratioVisual" aria-label="' + def.label + ' highlighted on your ' + phaseLabel.toLowerCase() + '"></canvas>' +
      '<span>' + phaseLabel + ' · highlighted landmarks</span></div>' +
      '<div class="ratio-range-block"><div class="ratio-range-labels"><span>Measured ' + m.value + ' ' + m.unit +
      '</span><span>Reference ' + m.range[0] + '–' + m.range[1] + ' ' + m.unit + '</span></div>' +
      '<div class="ratio-range" style="--range-start:' + rv.start + '%;--range-end:' + rv.end +
      '%;--value-pos:' + rv.value + '%"><i></i><b></b><em><span>' + m.value + '</span></em></div>' +
      '<div class="ratio-range-ends"><span>' + rv.min + '</span><span>' + rv.max + '</span></div></div>' +
      '<div class="ratio-explanation"><h4>What this means</h4><p>' + htmlText(metricPlainMeaning(m)) + '</p><p>' + htmlText(def.describe) + '</p></div>' +
      '<div class="ratio-how"><div><h4>How it is measured</h4><p>' + htmlText(def.formulaText) + '</p></div>' +
      '<ul class="ratio-points">' + pointNames + '</ul></div>' +
      '<details class="ratio-trace"><summary>Show the calculation and source</summary><div><ul>' +
      m.trace.map((t) => '<li>' + htmlText(t) + '</li>').join('') + '</ul><p><strong>Score logic:</strong> ' +
      htmlText(m.calcText.join(' ')) + '</p><p><strong>Source:</strong> ' + htmlText(def.source) + '</p></div></details>' +
      '<p class="ratio-confidence">Measurement confidence: <strong>' + Math.round(m.confidence * 100) +
      '%</strong>' + (m.approx ? ' · photographic approximation' : '') + '</p>';
    drawMetricVisual($('ratioVisual'), metricId);
    document.querySelectorAll('#ratioList .ratio-button').forEach((btn) => {
      const selected = btn.dataset.metric === metricId;
      btn.classList.toggle('selected', selected);
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
  }

  function renderResults() {
    const R = S.lastResults, A = R.analysis, H = A.harmony;
    const prev = S.prevResults ? S.prevResults.analysis : null;
    const psl = A.psl[S.pslModel];
    const dec = INSIGHTS.scoreRating(A, S.softFactors || {});
    const prevPsl = prev && prev.psl[S.pslModel];
    const prevDec = prev ? INSIGHTS.scoreRating(prev, S.softFactors || {}) : null;
    const shape = INSIGHTS.classifyFaceShape(R.bundle.front && R.bundle.front.faceShape);
    const conf = A.confidence;
    const lowConf = conf.score < 60;
    const ms = A.metricScores;
    const readouts = INSIGHTS.featureReadouts(ms);
    const avail = Object.keys(ms).filter((k) => !ms[k].unavailable);
    const sorted = avail.slice().sort((a, b) => ms[b].score - ms[a].score);
    const best = sorted.slice(0, 4), worst = sorted.slice(-4).reverse();
    const defaultMetric = ['thirdsDeviation', 'eyeSpacing', 'jawZygRatio', 'convexity']
      .find((id) => avail.indexOf(id) >= 0) || avail[0];
    const pslPosition = dec ? Math.max(0, Math.min(100, ((dec.psl - 1) / 7) * 100)).toFixed(1) : 0;

    let changedNote = '';
    if (prev) {
      const changed = avail.filter((k) => prev.metricScores[k] && !prev.metricScores[k].unavailable &&
        Math.abs(prev.metricScores[k].score - ms[k].score) >= 1);
      if (changed.length) {
        changedNote = '<div class="changed-note"><strong>Changed since the previous calculation:</strong> ' +
          changed.map((k) => ms[k].def.label + ' (' + prev.metricScores[k].score + ' → ' + ms[k].score + ')').join(' · ') +
          ' · Overall: ' + prev.harmony.overall + ' → ' + H.overall + '</div>';
      } else changedNote = '<div class="changed-note">No metric scores changed vs the previous calculation.</div>';
    }

    const catCards = Object.keys(A.categories).map((cid) => {
      const c = A.categories[cid];
      if (c.score == null) return '';
      const rows = c.parts.map((p) => {
        if (p.unavailable) return '<tr><td>' + (REFS.METRICS[p.metric] ? REFS.METRICS[p.metric].label : p.metric) + '</td><td colspan="3" class="dim">unavailable</td></tr>';
        return '<tr><td>' + REFS.METRICS[p.metric].label + '</td><td>' + p.score + '</td><td>w ' + p.weight + ' × conf ' + p.confidence + '</td><td>' + p.contribution + '</td></tr>';
      }).join('');
      return '<div class="cat-card"><div class="cat-head"><b>' + c.label + '</b><span class="cat-score ' + scoreClass(c.score) + '">' + c.score + '</span></div>' +
        '<div class="bar"><i style="width:' + c.score + '%"></i></div>' +
        '<details><summary>Show calculation</summary><table class="mtable"><tr><th>Metric</th><th>Score</th><th>Weight</th><th>Contrib.</th></tr>' + rows +
        '</table><p class="dim">' + c.formulaText + '</p></details></div>';
    }).join('');

    const metricRows = Object.keys(REFS.METRICS).map((id) => {
      const m = ms[id];
      const def = REFS.METRICS[id];
      if (!m || m.unavailable) {
        const why = m && m.missingPoints ? ('missing: ' + m.missingPoints.map((pid) => { const dd = LM.defsById(def.photo)[pid]; return dd ? dd.name : pid; }).join(', ')) : 'unable to calculate reliably';
        return '<tr><td>' + def.label + '<span class="tag ' + def.evidence + '">' + def.evidence + '</span></td><td colspan="5" class="dim">' + why + '</td></tr>';
      }
      const rid = 'calc-' + id;
      return '<tr class="expandable" data-target="' + rid + '"><td>' + def.label +
        '<span class="tag ' + def.evidence + '">' + def.evidence + '</span>' + (m.approx ? '<span class="tag approx">photo approx.</span>' : '') + '</td>' +
        '<td><b>' + m.value + '</b> ' + m.unit + '</td>' +
        '<td>[' + m.range[0] + ', ' + m.range[1] + ']</td>' +
        '<td class="' + bandClass(m.band) + '">' + m.band + '</td>' +
        '<td class="' + scoreClass(m.score) + '"><b>' + m.score + '</b></td>' +
        '<td>' + Math.round(m.confidence * 100) + '%</td></tr>' +
        '<tr class="calcrow" id="' + rid + '" hidden><td colspan="6">' +
        '<pre>' + def.describe + '\n\nFormula: ' + def.formulaText + '\n\nMeasurement:\n  ' + m.trace.join('\n  ') +
        '\n\nScore calculation:\n  ' + m.calcText.join('\n  ') + '\n\nSource: ' + def.source + '</pre></td></tr>';
    }).join('');

    const symRows = (A.symmetry && A.symmetry.available)
      ? A.symmetry.components.slice(0, 8).map((c) => '<tr><td>' + c.label + '</td><td>' + c.pctIpd + '% of IPD</td></tr>').join('')
      : '';

    const pslOptions = Object.keys(REFS.PSL_MODELS).map((k) =>
      '<option value="' + k + '"' + (k === S.pslModel ? ' selected' : '') + '>' + REFS.PSL_MODELS[k].label + '</option>').join('');
    const pslParts = psl ? psl.parts.map((p) => '<tr><td>' + p.component + '</td><td>' + p.score + '</td><td>×' + p.weight + '</td><td>' + p.contribution + '</td></tr>').join('') : '';

    const srcList = REFS.SOURCES.map((s) => '<li>' + (s.url ? '<a href="' + s.url + '" target="_blank" rel="noopener">' + s.label + '</a>' : s.label) + ' <span class="tag ' + s.kind + '">' + s.kind + '</span></li>').join('');

    $('resultsRoot').innerHTML =
      '<div class="results-heading compact"><h1>Your result</h1>' +
      '<span>The headline is a position, not a verdict. Everything under it is the evidence, and every number traces back to the points you confirmed.</span></div>' +
      (lowConf ? '<div class="callout bad"><strong>Low analysis confidence (' + conf.score + '/100).</strong> Image quality, unconfirmed points or unticked checklist items limit reliability. Treat every number below as a rough estimate; consider re-taking the photos or reviewing the points.</div>' : '') +
      ((!S.photos.front || !S.photos.profile) ? '<div class="callout warn"><strong>Partial analysis.</strong> Only a ' + (S.photos.front ? 'front' : 'profile') + ' photo was provided: ' + (S.photos.front ? 'profile metrics (convexity, E-line, gonial angle…) are unavailable' : 'front metrics and symmetry are unavailable') + ', and the overall score is renormalized over the available parts. Add the missing photo for the complete picture.</div>' : '') +
      (A.symmetry && A.symmetry.available && A.symmetry.poseAdjusted ? '<div class="callout warn"><strong>Head rotation detected in the front photo</strong> (eye widths differ by ' + Math.round(Math.abs(A.symmetry.yawRatio) * 100) + '%). Width ratios and symmetry are distorted by pose, not anatomy; symmetry was computed pose-adjusted and marked low-confidence. Re-shoot facing the camera dead-on for a reliable reading.</div>' : '') +
      plausibilityHtml(R.plausibility, dec) +
      changedNote +
      verdictHtml(dec, prevDec) +
      '<div class="reads">' +
        readCard(dec ? dec.psl.toFixed(1) : '—', 'PSL', 'The forum number. It is defined as 4 + z, so 4.0 is the median face.') +
        readCard(dec ? dec.normie.toFixed(1) : '—', 'Casual 1–10', 'The same position on the everyday scale, anchored so that 5.0 is the median face.') +
        readCard(H.overall != null ? H.overall : '—', 'Harmony', 'How close your measurements sit to the reference bands, ignoring how rare that is.') +
        readCard(A.symmetry && A.symmetry.available ? A.symmetry.score : '—', 'Symmetry', 'Left/right agreement, as a share of the distance between your pupils.') +
        readCard(conf.score, 'Confidence', 'How much the photos and the confirmed points justify trusting all of the above.', lowConf) +
      '</div>' +

      (dec ? '<section class="psl-explainer"><div><h2>Where this number comes from</h2>' +
      '<p>PSL is forum slang for a rough appearance scale, and there is no official formula for it. What the forums do agree on is the rarity: PSL 4 is the median face, 5 is about the top 16%, 6 the top 2–3%, 7 roughly one in a thousand. Those are the points of a normal distribution, so FaceMetric works backwards from them: it estimates where your measurements fall among ordinary faces, and reports that position. PSL is then just 4 plus your distance from the middle.</p>' +
      '<p class="dim">This means the percentile is the real output and the PSL number is a restatement of it. If the percentile looks wrong to you, the argument is with the population figures in the reference tables or with the landmarks you confirmed, both of which are open to inspection below.</p>' +
      '<p class="dim">The casual <b>' + dec.normie.toFixed(1) + '/10</b> is the same position again, on a scale where <b>5.0 is the median face</b> and each standard deviation is worth ' + REFS.RATING.tenPerSd + ' points (6.25 = top 16%, 7.5 = top 2%, 10 = about one in 30,000). Forums often quote “PSL + 2” instead, but that shorthand calls the median face a 6/10, so a below-average result would read as above average. Here the two scales are the same measurement, so they always agree: your tier (' + htmlText(dec.tier) + ') can only ever land in <b>' + tierTenBand(dec.psl) + '/10</b>.</p></div>' +
      '<div class="psl-scale-wrap"><div class="psl-scale" style="--psl-position:' + pslPosition + '%"><i></i><b><span>' + dec.psl.toFixed(1) + '</span></b></div>' +
      '<div class="psl-scale-labels"><span><b>3–4</b> LTN<small>3.75–5.0 /10</small></span><span><b>4–5</b> MTN<small>5.0–6.25 /10</small></span><span><b>5–6</b> HTN<small>6.25–7.5 /10</small></span><span><b>6+</b> chadlite and up<small>7.5+ /10</small></span></div></div></section>' : '') +

      breakdownHtml(dec) +
      metricExplorerHtml(ms) +

      (dec ?
      '<details class="res-section advanced-results"><summary>How the community-style estimate is calculated</summary><div class="advanced-body">' +
      '<p class="disc">' + dec.disclaimer + '</p>' +
      '<table class="mtable"><tr><th>Component</th><th>Input</th><th>Effect</th></tr>' +
      '<tr><td>Measured geometry (composite ' + dec.composite + '/100, ' + (psl ? psl.label : '') + ')</td><td>—</td><td>base <b>' + dec.geometryPsl.toFixed(2) + ' PSL</b></td></tr>' +
      dec.parts.map((p) => {
        const opt = REFS.SOFT_FACTORS[p.id].options.find((o) => o.grade === p.grade);
        return '<tr><td>' + p.label + '</td><td>' + (opt ? opt.label : p.grade) + '</td><td>' + (p.delta >= 0 ? '+' : '') + p.delta.toFixed(2) + ' PSL</td></tr>';
      }).join('') +
      '<tr><td><b>Final</b></td><td>soft adjustment ' + (dec.softAdjustPsl >= 0 ? '+' : '') + dec.softAdjustPsl + ' PSL</td><td><b>' + dec.psl.toFixed(1) + ' / 8</b> (' + dec.normie.toFixed(1) + ' / 10 on the casual scale, where 5.0 = median)</td></tr></table>' +
      '<div class="formula">' + dec.formulaText + '</div>' +
      '<button class="btn small" id="btnEditSoft">Adjust soft-factor grades</button>' +
      '</div></details>' : '') +

      '<div class="controls-row">' +
        '<label>Reference model <select id="resRefModel"><option value="clinical"' + (S.refModel === 'clinical' ? ' selected' : '') + '>Clinical / anthropometric</option><option value="community"' + (S.refModel === 'community' ? ' selected' : '') + '>Community (Looksmax-style)</option></select></label>' +
        '<label>Sex ranges <select id="resSex"><option value="neutral"' + (S.sex === 'neutral' ? ' selected' : '') + '>Neutral</option><option value="male"' + (S.sex === 'male' ? ' selected' : '') + '>Male</option><option value="female"' + (S.sex === 'female' ? ' selected' : '') + '>Female</option></select></label>' +
        '<label>PSL model <select id="resPslModel">' + pslOptions + '</select></label>' +
        '<button class="btn small" id="btnRecalc">Recalculate</button>' +
      '</div>' +

      '<div class="res-overlays">' +
      (S.photos.front ? '<div><h2>Front landmarks</h2><canvas id="resFront"></canvas></div>' : '') +
      (S.photos.profile ? '<div><h2>Profile landmarks</h2><canvas id="resProfile"></canvas></div>' : '') +
      '</div>' +
      (S.extras.length ? '<div class="extra-strip">' + S.extras.map((u) => '<img src="' + u + '" alt="extra reference photo">').join('') + '</div><p class="dim">Extra photos are reference only, not measured.</p>' : '') +

      (shape.available ?
      '<div class="res-section"><h2>Face shape &amp; hair guidance</h2>' +
      '<div class="shape-grid"><div class="shape-card">' +
        '<div class="shape-main">' + shape.def.label + '<span class="shape-pct">' + shape.primary.pct + '% match</span></div>' +
        (shape.blend ? '<div class="shape-blend">blended with ' + shape.secondaryDef.label + ' (' + shape.secondary.pct + '%)</div>' : '<div class="shape-blend dim">runner-up: ' + shape.secondaryDef.label + ' (' + shape.secondary.pct + '%)</div>') +
        '<p>' + shape.def.describe + '</p>' +
        '<div class="formula">' + shape.trace.join('\n') + '</div>' +
        '<p class="dim">' + shape.approxNote + '</p>' +
      '</div><div class="shape-card">' +
        '<h3>Haircuts that suit a ' + shape.def.label.toLowerCase() + ' face</h3>' +
        '<ul class="nice">' + shape.def.haircuts.map((h) => '<li>' + h + '</li>').join('') + '</ul>' +
        '<h3>Usually avoid</h3>' +
        '<ul class="nice dim">' + shape.def.avoid.map((h) => '<li>' + h + '</li>').join('') + '</ul>' +
        (shape.blend ? '<p class="dim">Near-tie with ' + shape.secondaryDef.label + ' — recommendations for that shape apply too.</p>' : '') +
      '</div></div></div>' : '') +

      (readouts.length ?
      '<div class="res-section"><h2>Feature report</h2>' +
      '<p class="dim">Plain-language reading of each measured feature. Neutral wording is intentional — a deviation from a convention is a measurement, not a flaw.</p>' +
      '<div class="readout-grid">' +
      readouts.map((r) => '<div class="readout"><div class="readout-head"><span class="readout-group">' + r.group + '</span><b>' + r.title + '</b><span class="readout-val">' + r.value + '</span></div><p>' + r.text + '</p></div>').join('') +
      '</div></div>' : '') +

      '<details class="res-section advanced-results technical-results"><summary>Advanced calculations, confidence and sources</summary><div class="advanced-body">' +
      '<div class="res-section"><h2>Category scores</h2><p class="dim">' + htmlText(H.formulaText) + '</p>' +
      '<div class="cat-grid">' + catCards + '</div></div>' +

      '<div class="res-section two-col"><div><h2>Strongest results</h2><ul class="mini-list">' +
        best.map((k) => '<li><span class="score-good">' + ms[k].score + '</span> — ' + ms[k].def.label + ' (' + ms[k].value + ' ' + ms[k].unit + ', ' + ms[k].band.toLowerCase() + ')</li>').join('') +
      '</ul></div><div><h2>Largest measurable deviations</h2><ul class="mini-list">' +
        worst.map((k) => '<li><span class="' + scoreClass(ms[k].score) + '">' + ms[k].score + '</span> — ' + ms[k].def.label + ' (' + ms[k].value + ' ' + ms[k].unit + ', ' + ms[k].band.toLowerCase() + ')</li>').join('') +
      '</ul><p class="dim">Neutral wording is intentional: a deviation from a convention is a measurement, not a flaw.</p></div></div>' +

      '<div class="res-section"><h2>All measurements</h2><p class="dim">Click any row to see the full calculation: raw distances, formula, reference range, deviation and score. Tags mark the evidence basis of each reference range.</p>' +
      '<table class="mtable"><tr><th>Measurement</th><th>Value</th><th>Reference range</th><th>Assessment</th><th>Score</th><th>Conf.</th></tr>' + metricRows + '</table></div>' +

      '<div class="res-section"><h2>Symmetry detail</h2>' +
      (A.symmetry.available
        ? '<p>Score <b class="' + scoreClass(A.symmetry.score) + '">' + A.symmetry.score + '</b> · RMS asymmetry ' + (A.symmetry.rms * 100).toFixed(2) + '% of IPD</p><div class="formula">' + A.symmetry.formulaText + '</div><table class="mtable"><tr><th>Largest components</th><th>Asymmetry</th></tr>' + symRows + '</table>'
        : '<p class="dim">Not available (insufficient paired points).</p>') + '</div>' +

      '<div class="res-section"><h2>Geometry model breakdown</h2><div class="psl-panel">' +
        '<p class="disc">' + (psl ? psl.disclaimer : '') + '</p>' +
        (psl ? '<p><b style="font-size:1.5rem;color:var(--warnc)">' + dec.geometryPsl.toFixed(2) + ' / 8 geometry base</b> · ' + pslTier(dec.geometryPsl) + '</p>' +
        '<p>' + psl.describe + '</p><div class="formula">' + psl.formulaText + '</div>' +
        '<table class="mtable"><tr><th>Component</th><th>Score</th><th>Weight</th><th>Weighted</th></tr>' + pslParts + '</table>' : '<p class="dim">Not computable.</p>') +
        '<p class="dim">This is the geometry contribution to the single final PSL score shown above, not a second rating. The scale follows the recurring community convention (population middle ≈ 4–4.5, 6+ rare, 8 = theoretical ceiling). No official PSL formula exists. Skin, hair, coloring and eye-area detail are added only through the bounded soft-factor adjustment; expression and photogenicity remain outside the score.</p>' +
      '</div></div>' +

      '<div class="res-section"><h2>Confidence &amp; limitations</h2><ul class="mini-list">' +
        conf.parts.map((p) => '<li>' + p.label + ': ' + Math.round(p.value * 100) + '%</li>').join('') +
      '</ul><div class="formula">' + (conf.formulaText || '') + '</div>' +
      '<p class="dim">Inherent limits: 2-D photographs cannot measure true 3-D skeletal structure; anything requiring cephalometric X-ray or CT imaging is out of scope and is not simulated here. Ranges vary across ancestry groups and eras; the “community” model reflects forum preferences, not science.</p></div>' +

      '<div class="res-section"><h2>Sources for reference ranges</h2><ul class="sources">' + srcList + '</ul></div></div></details>' +

      '<div class="action-row">' +
        (S.photos.front ? '<button class="btn" id="btnEditF2">← Edit front points</button>' : '') +
        (S.photos.profile ? '<button class="btn" id="btnEditP2">← Edit profile points</button>' : '') +
        '<button class="btn" id="btnExportJson">Export JSON</button>' +
        '<button class="btn" id="btnReport">Download report</button>' +
      '</div>';

    if (S.photos.front) drawOverlay($('resFront'), 'front', { lines: true });
    if (S.photos.profile) drawOverlay($('resProfile'), 'profile', { lines: true });

    if (defaultMetric && $('ratioDetail')) {
      renderMetricDetail(defaultMetric, ms);
      document.querySelectorAll('#ratioList .ratio-button').forEach((btn) => {
        btn.addEventListener('click', () => renderMetricDetail(btn.dataset.metric, ms));
      });
      document.querySelectorAll('#ratioExplorer [data-ratio-filter]').forEach((filterBtn) => {
        filterBtn.addEventListener('click', () => {
          const filter = filterBtn.dataset.ratioFilter;
          document.querySelectorAll('#ratioExplorer [data-ratio-filter]').forEach((btn) => {
            const selected = btn === filterBtn;
            btn.classList.toggle('sel', selected);
            btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
          });
          let firstVisible = null;
          document.querySelectorAll('#ratioList .ratio-button').forEach((btn) => {
            const show = filter === 'all' || btn.dataset.photo === filter ||
              btn.dataset.tone === filter || (filter === 'review' && btn.dataset.tone === 'near');
            btn.hidden = !show;
            if (show && !firstVisible) firstVisible = btn;
          });
          const selectedVisible = document.querySelector('#ratioList .ratio-button.selected:not([hidden])');
          if (!selectedVisible && firstVisible) renderMetricDetail(firstVisible.dataset.metric, ms);
        });
      });
    }

    document.querySelectorAll('#resultsRoot tr.expandable').forEach((tr) => {
      tr.addEventListener('click', () => { const t = $(tr.dataset.target); t.hidden = !t.hidden; });
    });
    $('resRefModel').addEventListener('change', (e) => { S.refModel = e.target.value; runAnalysis(); renderResults(); });
    $('resSex').addEventListener('change', (e) => { S.sex = e.target.value; runAnalysis(); renderResults(); });
    $('resPslModel').addEventListener('change', (e) => { S.pslModel = e.target.value; renderResults(); });
    $('btnRecalc').addEventListener('click', () => { runAnalysis(); renderResults(); });
    if ($('btnEditSoft')) $('btnEditSoft').addEventListener('click', () => { showStep('details'); renderDetails(); });
    if ($('btnFixPoints')) $('btnFixPoints').addEventListener('click', () => {
      const pl = S.lastResults.plausibility;
      const first = pl && pl.issues.length ? pl.issues[0].points[0] : null;
      startPhase(first && first.charAt(0) === 'f' ? 'front' : 'profile', { resume: true });
    });
    if ($('btnEditF2')) $('btnEditF2').addEventListener('click', () => startPhase('front', { resume: true }));
    if ($('btnEditP2')) $('btnEditP2').addEventListener('click', () => startPhase('profile', { resume: true }));
    $('btnExportJson').addEventListener('click', exportJson);
    $('btnReport').addEventListener('click', downloadReport);
  }

  function exportJson() {
    const R = S.lastResults;
    const payload = {
      app: 'FaceMetric', version: 3, exported: new Date().toISOString(),
      settings: { mode: S.mode, sex: S.sex, refModel: S.refModel, pslModel: S.pslModel, faceDir: S.faceDir },
      softFactors: S.softFactors,
      photos: {
        front: S.photos.front ? { w: S.photos.front.w, h: S.photos.front.h, quality: S.photos.front.quality } : null,
        profile: S.photos.profile ? { w: S.photos.profile.w, h: S.photos.profile.h, quality: S.photos.profile.quality } : null
      },
      landmarks: S.landmarks,
      measurements: R ? R.bundle.metrics : null,
      symmetry: R ? R.bundle.symmetry : null,
      plausibility: R ? R.plausibility : null,
      analysis: R ? {
        harmony: R.analysis.harmony, categories: R.analysis.categories,
        metricScores: R.analysis.metricScores, psl: R.analysis.psl, confidence: R.analysis.confidence,
        refModel: R.analysis.refModel, sex: R.analysis.sex,
        /* The rating is scored against the community ideals regardless of which
         * reference model is on display, so the export has to carry those
         * scores too. Without them a re-opened export re-rates itself against
         * whatever model it was viewed under — which is the ~2 PSL clinical-vs-
         * community gap silently reappearing in every saved file. */
        ratingScores: R.analysis.ratingScores, ratingModel: R.analysis.ratingModel,
        rating: INSIGHTS.scoreRating(R.analysis, S.softFactors || {}),
        decile: INSIGHTS.scoreRating(R.analysis, S.softFactors || {}),
        faceShape: INSIGHTS.classifyFaceShape(R.bundle.front && R.bundle.front.faceShape)
      } : null
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'facemetric-analysis.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  function downloadReport() {
    const A = S.lastResults.analysis, H = A.harmony;
    const psl = A.psl[S.pslModel];
    const dec = INSIGHTS.scoreRating(A, S.softFactors || {});
    const shape = INSIGHTS.classifyFaceShape(S.lastResults.bundle.front && S.lastResults.bundle.front.faceShape);
    const ms = A.metricScores;
    const rows = Object.keys(REFS.METRICS).map((id) => {
      const m = ms[id]; const def = REFS.METRICS[id];
      if (!m || m.unavailable) return '<tr><td>' + def.label + '</td><td colspan="4">unavailable</td></tr>';
      return '<tr><td>' + def.label + '</td><td>' + m.value + ' ' + m.unit + '</td><td>[' + m.range[0] + ', ' + m.range[1] + ']</td><td>' + m.band + '</td><td>' + m.score + '</td></tr>';
    }).join('');
    const w = window.open('', '_blank');
    w.document.write('<html><head><title>FaceMetric report</title><style>body{font:13px/1.5 system-ui;margin:2em;color:#111}h1{font-size:1.4em}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:4px 8px;text-align:left;font-size:12px}small{color:#555}</style></head><body>' +
      '<h1>FaceMetric analysis report</h1><small>' + new Date().toLocaleString() + ' · reference model: ' + A.refModel + ' / ' + A.sex + ' · deterministic 2-D photogrammetry</small>' +
      '<h2>Scores</h2><ul>' +
      '<li>Overall harmony: <b>' + H.overall + '</b>/100</li>' +
      '<li>Front harmony: ' + (H.front != null ? H.front : '—') + ' · Profile harmony: ' + (H.profile != null ? H.profile : '—') + ' · Symmetry: ' + (H.symmetry != null ? H.symmetry : '—') + '</li>' +
      '<li>Analysis confidence: ' + A.confidence.score + '/100</li>' +
      (dec ? '<li>Experimental PSL rating: <b>' + dec.psl.toFixed(1) + '</b>/8 (' + dec.tier + '; ' + dec.normie.toFixed(1) + '/10 on the casual scale, 5.0 = median face) — geometry base ' + dec.geometryPsl.toFixed(2) + ' + soft factors ' + (dec.softAdjustPsl >= 0 ? '+' : '') + dec.softAdjustPsl + ' PSL — <i>' + dec.disclaimer + '</i></li>' : '') +
      (psl ? '<li>Geometry model (' + psl.label + '): composite <b>' + psl.composite + '</b>/100, producing the ' + dec.geometryPsl.toFixed(2) + '/8 base used above.</li>' : '') +
      (shape.available ? '<li>Face shape: <b>' + shape.def.label + '</b> (' + shape.primary.pct + '% match; runner-up ' + shape.secondaryDef.label + ' ' + shape.secondary.pct + '%) — suggested cuts: ' + shape.def.haircuts.slice(0, 3).join('; ') + '</li>' : '') +
      '</ul><h2>Category scores</h2><ul>' +
      Object.values(A.categories).filter((c) => c.score != null).map((c) => '<li>' + c.label + ': ' + c.score + '</li>').join('') +
      '</ul><h2>All measurements</h2><table><tr><th>Measurement</th><th>Value</th><th>Range</th><th>Assessment</th><th>Score</th></tr>' + rows + '</table>' +
      '<p><small>Not a medical evaluation and not a validated attractiveness test. Every score derives purely from user-confirmed landmark positions on two photographs.</small></p>' +
      '</body></html>');
    w.document.close();
    setTimeout(() => w.print(), 300);
  }

  /* -------------------------------- wiring -------------------------------- */
  function init() {
    $('btnStart').addEventListener('click', () => showStep('upload'));
    $('btnBackWelcome').addEventListener('click', () => showStep('welcome'));
    $('btnToMode').addEventListener('click', () => showStep('mode'));
    $('btnBackUpload').addEventListener('click', () => showStep('upload'));

    $('file-front').addEventListener('change', (e) => handleFile('front', e.target.files[0]));
    $('file-profile').addEventListener('change', (e) => handleFile('profile', e.target.files[0]));
    ['front', 'profile'].forEach((t) => {
      const drop = document.querySelector('.drop[data-photo=' + t + ']');
      drop.addEventListener('dragover', (e) => e.preventDefault());
      drop.addEventListener('drop', (e) => { e.preventDefault(); handleFile(t, e.dataTransfer.files[0]); });
    });
    $('file-extra').addEventListener('change', (e) => {
      [...e.target.files].forEach((f) => {
        const url = URL.createObjectURL(f);
        S.extras.push(url);
        const img = document.createElement('img');
        img.src = url; $('extraThumbs').appendChild(img);
      });
    });
    document.querySelectorAll('input[name=facedir]').forEach((r) =>
      r.addEventListener('change', () => { S.faceDir = document.querySelector('input[name=facedir]:checked').value; }));

    document.querySelectorAll('.mode-card').forEach((c) =>
      c.addEventListener('click', () => selectMode(c.dataset.mode)));

    // wizard buttons
    $('wzBack').addEventListener('click', () => gotoLandmark(S.wizardIdx - 1));
    $('wzSkip').addEventListener('click', () => gotoLandmark(S.wizardIdx + 1));
    $('wzClear').addEventListener('click', () => {
      const def = defsFor(S.phase)[S.wizardIdx];
      if (def) resetPointTo(def.id);
      if (S.editor) S.editor.draw();
    });
    $('wzAccept').addEventListener('click', () => {
      if (S.mode === 'auto' && $('wzAccept').textContent === 'Step through points') { S.mode = 'hybrid'; gotoLandmark(0); return; }
      acceptCurrent();
    });
    $('coachDismiss').addEventListener('click', () => {
      S.coachSeen = true;
      $('canvasCoach').hidden = true;
    });
    $('wzListBtn').addEventListener('click', () => {
      $('pointList').hidden = !$('pointList').hidden;
      renderPointList();
    });
    $('wzContinue').addEventListener('click', nextPhaseOrReview);
    document.addEventListener('keydown', (e) => {
      if (S.step !== 'front' && S.step !== 'profile') return;
      if (e.key === 'Enter' && !$('wzAccept').disabled && document.activeElement.tagName !== 'BUTTON') acceptCurrent();
    });

    // toolbar
    $('tbZoomIn').addEventListener('click', () => S.editor.zoomBy(1.3));
    $('tbZoomOut').addEventListener('click', () => S.editor.zoomBy(1 / 1.3));
    $('tbFit').addEventListener('click', () => S.editor.fit());
    $('tbUndo').addEventListener('click', () => S.editor.undo());
    $('tbRedo').addEventListener('click', () => S.editor.redo());
    [['tbLines', 'showLines'], ['tbPoints', 'showPoints'], ['tbLabels', 'showLabels']].forEach(([bid, prop]) => {
      $(bid).addEventListener('click', () => {
        S.editor[prop] = !S.editor[prop];
        $(bid).classList.toggle('on', S.editor[prop]);
        S.editor.draw();
      });
    });
    $('tbRegion').addEventListener('change', (e) => {
      const region = e.target.value;
      if (!region) return;
      if (confirm('Reset all points in region “' + region + '”?')) {
        REGIONS[S.phase][region].forEach((id) => { if (S.landmarks[S.phase][id] || S.autoSeeds[S.phase][id]) resetPointTo(id); });
      }
      e.target.value = '';
    });
    $('tbResetAll').addEventListener('click', () => {
      if (!confirm('Reset ALL points on this photo?')) return;
      const seeds = S.autoSeeds[S.phase];
      S.landmarks[S.phase] = Object.keys(seeds).length ? JSON.parse(JSON.stringify(seeds)) : {};
      setEditorContext(S.phase);
      if (S.mode === 'auto') renderAutoCard(); else gotoLandmark(0);
    });

    // review
    $('btnEditFront').addEventListener('click', () => startPhase('front', { resume: true }));
    $('btnEditProfile').addEventListener('click', () => startPhase('profile', { resume: true }));
    $('btnReviewBack').addEventListener('click', () => startPhase(S.phase, { resume: true }));
    $('btnConfirmCalc').addEventListener('click', () => {
      const missing = requiredMissing('front').concat(requiredMissing('profile'));
      if (missing.length) { alert('Required points are still missing.'); return; }
      runAnalysis();
      // First run: grade the soft factors before showing results. On
      // recalculations the existing grades are reused (adjustable from results).
      if (S.softFactors) { showStep('results'); renderResults(); }
      else { showStep('details'); renderDetails(); }
    });

    showStep('welcome');
    window.FM_DEBUG = { state: S }; // read-only introspection for tests
  }

  document.addEventListener('DOMContentLoaded', init);
})();
