/* FaceMetric — application state machine, guided wizard, review & results. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const LM = window.FM_LANDMARKS, REFS = window.FM_REFS, GEO = window.FM_GEOM;
  const MEASURE = window.FM_MEASURE, SCORE = window.FM_SCORE, QUALITY = window.FM_QUALITY;
  const INSIGHTS = window.FM_INSIGHTS;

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

  function showStep(step) {
    S.step = step;
    for (const k of ['scr-welcome', 'scr-upload', 'scr-mode', 'scr-landmark', 'scr-review', 'scr-details', 'scr-results']) $(k).hidden = true;
    $(SCREENS[step]).hidden = false;
    const idx = STEP_ORDER.indexOf(step);
    document.querySelectorAll('#stepNav span').forEach((el) => {
      const i = STEP_ORDER.indexOf(el.dataset.step);
      el.classList.toggle('active', el.dataset.step === step);
      el.classList.toggle('done', i < idx);
    });
    window.scrollTo(0, 0);
  }

  /* -------------------------------- upload -------------------------------- */
  function renderChecklist(type) {
    const host = $('check-' + type);
    const items = QUALITY.CHECKLISTS[type];
    host.innerHTML = '<div class="dim" style="margin-bottom:4px">Shooting checklist (feeds the confidence score):</div>' +
      items.map((t, i) => '<label><input type="checkbox" data-type="' + type + '" data-i="' + i + '">' + t + '</label>').join('');
    host.querySelectorAll('input').forEach((cb) => {
      cb.addEventListener('change', () => {
        const set = S.photos[type].checks;
        cb.checked ? set.add(+cb.dataset.i) : set.delete(+cb.dataset.i);
      });
    });
  }

  function handleFile(type, file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      S.photos[type] = { img, url, w: img.naturalWidth, h: img.naturalHeight, quality: QUALITY.analyzeImage(img), checks: new Set() };
      S.landmarks[type] = {};
      S.autoSeeds[type] = {};
      const thumb = $('thumb-' + type);
      thumb.src = url; thumb.hidden = false;
      thumb.parentElement.querySelector('.drop-hint').style.display = 'none';
      renderQualityReport(type);
      renderChecklist(type);
      if (type === 'profile') $('facedirRow').hidden = false;
      $('btnToMode').disabled = !(S.photos.front || S.photos.profile);
      $('btnToMode').textContent = (S.photos.front && S.photos.profile) ? 'Continue →'
        : 'Continue with ' + (S.photos.front ? 'front only' : 'profile only') + ' (partial analysis) →';
    };
    img.src = url;
  }

  function renderQualityReport(type) {
    const q = S.photos[type].quality;
    const host = $('qreport-' + type);
    let html = '<div class="qstat">' + q.stats.width + '×' + q.stats.height +
      ' · sharpness ' + q.stats.sharpness + ' · brightness ' + q.stats.brightness +
      ' · auto quality ' + Math.round(q.score * 100) + '%</div>';
    q.warnings.forEach((w) => { html += '<div class="qwarn">⚠ ' + w + '</div>'; });
    if (!q.warnings.length) html += '<div class="qstat" style="color:var(--good)">✓ No automatic quality problems detected.</div>';
    host.innerHTML = html;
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
    regionSel.innerHTML = '<option value="">Reset region…</option>' +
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
    $('wzProgress').textContent = 'Landmark ' + (S.wizardIdx + 1) + ' of ' + defs.length +
      (def.required ? '' : ' · optional') + ' · ' + placedCount(S.phase) + ' placed';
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
    $('wzProgress').textContent = 'Phase complete · ' + placedCount(S.phase) + ' points placed';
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
    $('wzProgress').textContent = 'Automatic mode · ' + placedCount(S.phase) + ' points detected';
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
    $('wzProgress').textContent = 'Editing after results · ' + placedCount(S.phase) + ' points';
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
    const k = Math.min(1, maxW / photo.w);
    canvas.width = Math.round(photo.w * k);
    canvas.height = Math.round(photo.h * k);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(photo.img, 0, 0, canvas.width, canvas.height);
    const pts = S.landmarks[phase];
    const p2 = (id) => pts[id] ? { x: pts[id].x * k, y: pts[id].y * k } : null;

    ctx.lineWidth = 1;
    // reference lines
    if (opts.lines) {
      ctx.strokeStyle = 'rgba(250,204,21,0.65)';
      ctx.setLineDash([5, 4]);
      if (phase === 'front') {
        // centerline: average of available pair midpoints
        const pairs = [['f_endo_L', 'f_endo_R'], ['f_exo_L', 'f_exo_R'], ['f_pupil_L', 'f_pupil_R'], ['f_cheilion_L', 'f_cheilion_R'], ['f_zygion_L', 'f_zygion_R'], ['f_gonion_L', 'f_gonion_R']];
        let cx = 0, n = 0;
        pairs.forEach((pr) => { const a = p2(pr[0]), b = p2(pr[1]); if (a && b) { cx += (a.x + b.x) / 2; n++; } });
        if (n) { cx /= n; line(ctx, cx, 0, cx, canvas.height); }
        // thirds horizontals
        ['f_trichion', 'f_glabella', 'f_subnasale', 'f_menton'].forEach((id) => {
          const p = p2(id); if (p) line(ctx, 0, p.y, canvas.width, p.y);
        });
        // fifths verticals
        ctx.strokeStyle = 'rgba(56,189,248,0.55)';
        ['f_zygion_L', 'f_exo_L', 'f_endo_L', 'f_endo_R', 'f_exo_R', 'f_zygion_R'].forEach((id) => {
          const p = p2(id); if (p) line(ctx, p.x, Math.max(0, p.y - 60), p.x, Math.min(canvas.height, p.y + 60));
        });
      } else {
        // E-line
        const prn = p2('p_pronasale'), pog = p2('p_pogonion');
        if (prn && pog) {
          const dx = pog.x - prn.x, dy = pog.y - prn.y;
          ctx.strokeStyle = 'rgba(250,204,21,0.8)';
          line(ctx, prn.x - dx * 0.35, prn.y - dy * 0.35, pog.x + dx * 0.3, pog.y + dy * 0.3);
        }
        // convexity rays
        const g = p2('p_glabella'), sn = p2('p_subnasale');
        if (g && sn && pog) {
          ctx.strokeStyle = 'rgba(74,222,128,0.7)';
          line(ctx, sn.x, sn.y, g.x, g.y);
          line(ctx, sn.x, sn.y, pog.x, pog.y);
          arcBetween(ctx, sn, g, pog, 26);
        }
        // Frankfort
        const tr = p2('p_tragion'), orb = p2('p_orbitale');
        if (tr && orb) { ctx.strokeStyle = 'rgba(148,163,184,0.7)'; line(ctx, tr.x, tr.y, orb.x, orb.y); }
        // gonial rays
        const go = p2('p_gonion'), me = p2('p_menton');
        if (tr && go && me) {
          ctx.strokeStyle = 'rgba(251,146,60,0.7)';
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
      ctx.beginPath(); ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2);
      ctx.fillStyle = window.FM_EDITOR.COLORS[d && d.side ? d.side : 'M'];
      ctx.globalAlpha = pts[id].confirmed ? 0.95 : 0.5;
      ctx.fill(); ctx.globalAlpha = 1;
      if (!pts[id].confirmed) { ctx.strokeStyle = '#fff'; ctx.stroke(); }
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
    S.prevResults = S.lastResults;
    S.lastResults = { bundle, analysis, when: new Date().toISOString(), quality: { front: fQ, profile: pQ } };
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
      '<h1>Soft factors</h1>' +
      '<p class="lead">Landmark geometry can’t see hair, skin, coloring or eye-area detail — yet ' +
      'community ratings treat exactly these as tier-movers. Grade them honestly below (photos in ' +
      'good light help). Leaving everything on <b>Typical</b> is neutral and changes nothing; each ' +
      'grade shifts the final PSL rating by a documented, tightly bounded amount.</p>';
    for (const fid in REFS.SOFT_FACTORS) {
      const def = REFS.SOFT_FACTORS[fid];
      html += '<div class="soft-card" data-factor="' + fid + '">' +
        '<div class="soft-head"><h2>' + def.label + '</h2><span class="soft-weight">weight ' + Math.round(def.weight * 100) + '%</span></div>' +
        '<p class="dim">' + def.describe + '</p>' +
        '<div class="soft-opts">' +
        def.options.map((o) =>
          '<button class="soft-opt' + (S.softFactors[fid] === o.grade ? ' sel' : '') + '" data-grade="' + o.grade + '">' +
          '<b>' + o.label + '</b><small>' + o.desc + '</small></button>').join('') +
        '</div></div>';
    }
    html += '<div class="soft-preview" id="softPreview"></div>' +
      '<div class="nav-row">' +
      '<button class="btn" id="btnDetailsNeutral">Skip — keep everything “Typical”</button>' +
      '<button class="btn primary big" id="btnShowResults">Show results →</button></div>';
    host.innerHTML = html;

    function updatePreview() {
      const psl = S.lastResults.analysis.psl[S.pslModel];
      const dec = psl ? INSIGHTS.scoreRating(psl.composite, S.softFactors) : null;
      $('softPreview').innerHTML = dec
        ? 'Soft-factor adjustment: <b>' + (dec.softAdjustPsl >= 0 ? '+' : '') + dec.softAdjustPsl.toFixed(2) + ' PSL</b> (geometry base ' + dec.geometryPsl.toFixed(2) + ' → final ' + dec.psl.toFixed(1) + '/8)'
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
  function pslTier(v) {
    if (v >= 7) return 'at the ceiling of the scale — a region community raters essentially never award';
    if (v >= 6) return 'exceptionally rare measurement profile (community “chad” territory)';
    if (v >= 5) return 'well above the community median (“chadlite” territory in community terms)';
    if (v >= 4.5) return 'above the community median (“high-tier normie” territory)';
    if (v >= 3.5) return 'around the community median — most people land here';
    if (v >= 2.5) return 'below the community median on measured geometry';
    return 'well below the community median — remember this reflects only 2-D geometry';
  }

  function renderResults() {
    const R = S.lastResults, A = R.analysis, H = A.harmony;
    const prev = S.prevResults ? S.prevResults.analysis : null;
    const psl = A.psl[S.pslModel];
    const dec = psl ? INSIGHTS.scoreRating(psl.composite, S.softFactors || {}) : null;
    const prevPsl = prev && prev.psl[S.pslModel];
    const prevDec = prevPsl ? INSIGHTS.scoreRating(prevPsl.composite, S.softFactors || {}) : null;
    const shape = INSIGHTS.classifyFaceShape(R.bundle.front && R.bundle.front.faceShape);
    const conf = A.confidence;
    const lowConf = conf.score < 60;
    const ms = A.metricScores;
    const readouts = INSIGHTS.featureReadouts(ms);
    const avail = Object.keys(ms).filter((k) => !ms[k].unavailable);
    const sorted = avail.slice().sort((a, b) => ms[b].score - ms[a].score);
    const best = sorted.slice(0, 4), worst = sorted.slice(-4).reverse();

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
      '<h1>Results</h1>' +
      (lowConf ? '<div class="callout bad"><strong>Low analysis confidence (' + conf.score + '/100).</strong> Image quality, unconfirmed points or unticked checklist items limit reliability. Treat every number below as a rough estimate; consider re-taking the photos or reviewing the points.</div>' : '') +
      ((!S.photos.front || !S.photos.profile) ? '<div class="callout warn"><strong>Partial analysis.</strong> Only a ' + (S.photos.front ? 'front' : 'profile') + ' photo was provided: ' + (S.photos.front ? 'profile metrics (convexity, E-line, gonial angle…) are unavailable' : 'front metrics and symmetry are unavailable') + ', and the overall score is renormalized over the available parts. Add the missing photo for the complete picture.</div>' : '') +
      (A.symmetry && A.symmetry.available && A.symmetry.poseAdjusted ? '<div class="callout warn"><strong>Head rotation detected in the front photo</strong> (eye widths differ by ' + Math.round(Math.abs(A.symmetry.yawRatio) * 100) + '%). Width ratios and symmetry are distorted by pose, not anatomy; symmetry was computed pose-adjusted and marked low-confidence. Re-shoot facing the camera dead-on for a reliable reading.</div>' : '') +
      changedNote +
      '<div class="hero-wrap">' +
      (dec ?
        '<div class="rating-card">' +
          '<div class="rating-label">Experimental PSL rating</div>' +
          '<div class="rating-num">' + dec.psl.toFixed(1) + '<span>/8</span></div>' +
          '<div class="rating-tier">' + dec.tier + '</div>' +
          '<div class="rating-note">' + dec.tierNote + '</div>' +
          '<div class="rating-psl">Same score on a 1–10 scale: <b>' + dec.ten.toFixed(1) + '</b> / 10</div>' +
          (prevDec ? fmtDelta(dec.psl, prevDec.psl, 1) : '') +
        '</div>' : '') +
      '<div class="hero">' +
        stat(H.overall, 'Overall harmony', prev && prev.harmony.overall) +
        stat(H.front, 'Front harmony', prev && prev.harmony.front) +
        stat(H.profile, 'Profile harmony', prev && prev.harmony.profile) +
        stat(H.symmetry, 'Symmetry', prev && prev.harmony.symmetry) +
        stat(conf.score, 'Analysis confidence', null) +
      '</div></div>' +
      '<p class="dim">' + H.formulaText + '</p>' +

      (dec ?
      '<div class="res-section"><h2>How the PSL rating is built</h2>' +
      '<p class="disc">' + dec.disclaimer + '</p>' +
      '<table class="mtable"><tr><th>Component</th><th>Input</th><th>Effect</th></tr>' +
      '<tr><td>Measured geometry (composite ' + dec.composite + '/100, ' + (psl ? psl.label : '') + ')</td><td>—</td><td>base <b>' + dec.geometryPsl.toFixed(2) + ' PSL</b></td></tr>' +
      dec.parts.map((p) => {
        const opt = REFS.SOFT_FACTORS[p.id].options.find((o) => o.grade === p.grade);
        return '<tr><td>' + p.label + '</td><td>' + (opt ? opt.label : p.grade) + '</td><td>' + (p.delta >= 0 ? '+' : '') + p.delta.toFixed(2) + ' PSL</td></tr>';
      }).join('') +
      '<tr><td><b>Final</b></td><td>soft adjustment ' + (dec.softAdjustPsl >= 0 ? '+' : '') + dec.softAdjustPsl + ' PSL</td><td><b>' + dec.psl.toFixed(1) + ' / 8</b> (' + dec.ten.toFixed(1) + ' / 10 equivalent)</td></tr></table>' +
      '<div class="formula">' + dec.formulaText + '</div>' +
      '<button class="btn small" id="btnEditSoft">Adjust soft-factor grades</button>' +
      '</div>' : '') +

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

      '<div class="res-section"><h2>Category scores</h2><div class="cat-grid">' + catCards + '</div></div>' +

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

      '<div class="res-section"><h2>Sources for reference ranges</h2><ul class="sources">' + srcList + '</ul></div>' +

      '<div class="action-row">' +
        (S.photos.front ? '<button class="btn" id="btnEditF2">← Edit front points</button>' : '') +
        (S.photos.profile ? '<button class="btn" id="btnEditP2">← Edit profile points</button>' : '') +
        '<button class="btn" id="btnExportJson">Export JSON</button>' +
        '<button class="btn" id="btnReport">Download report</button>' +
      '</div>';

    function stat(v, label, prevV) {
      return '<div class="stat"><div class="v ' + (v != null ? scoreClass(v) : '') + '">' + (v != null ? v : '—') + '</div><div class="l">' + label + '</div>' + fmtDelta(v, prevV) + '</div>';
    }

    if (S.photos.front) drawOverlay($('resFront'), 'front', { lines: true });
    if (S.photos.profile) drawOverlay($('resProfile'), 'profile', { lines: true });

    document.querySelectorAll('#resultsRoot tr.expandable').forEach((tr) => {
      tr.addEventListener('click', () => { const t = $(tr.dataset.target); t.hidden = !t.hidden; });
    });
    $('resRefModel').addEventListener('change', (e) => { S.refModel = e.target.value; runAnalysis(); renderResults(); });
    $('resSex').addEventListener('change', (e) => { S.sex = e.target.value; runAnalysis(); renderResults(); });
    $('resPslModel').addEventListener('change', (e) => { S.pslModel = e.target.value; renderResults(); });
    $('btnRecalc').addEventListener('click', () => { runAnalysis(); renderResults(); });
    if ($('btnEditSoft')) $('btnEditSoft').addEventListener('click', () => { showStep('details'); renderDetails(); });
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
      analysis: R ? {
        harmony: R.analysis.harmony, categories: R.analysis.categories,
        metricScores: R.analysis.metricScores, psl: R.analysis.psl, confidence: R.analysis.confidence,
        refModel: R.analysis.refModel, sex: R.analysis.sex,
        rating: (R.analysis.psl[S.pslModel]) ? INSIGHTS.scoreRating(R.analysis.psl[S.pslModel].composite, S.softFactors || {}) : null,
        decile: (R.analysis.psl[S.pslModel]) ? INSIGHTS.scoreRating(R.analysis.psl[S.pslModel].composite, S.softFactors || {}) : null,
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
    const dec = psl ? INSIGHTS.scoreRating(psl.composite, S.softFactors || {}) : null;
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
      (dec ? '<li>Experimental PSL rating: <b>' + dec.psl.toFixed(1) + '</b>/8 (' + dec.tier + '; ' + dec.ten.toFixed(1) + '/10 equivalent) — geometry base ' + dec.geometryPsl.toFixed(2) + ' + soft factors ' + (dec.softAdjustPsl >= 0 ? '+' : '') + dec.softAdjustPsl + ' PSL — <i>' + dec.disclaimer + '</i></li>' : '') +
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
