/* FaceMetric — end-to-end workflow smoke test (Playwright).
 * Drives the real UI: upload → manual mode → click every landmark on both
 * photos → review → confirm → results. Asserts calculated scores appear and
 * no page errors occur.
 * Run: NODE_PATH=/home/mint/tiktok-streak/node_modules node test/e2e.js
 */
'use strict';
const path = require('path');
const http = require('http');
const fs = require('fs');
const { chromium } = require(path.join('/home/mint/tiktok-streak/node_modules', 'playwright'));

const ROOT = path.join(__dirname, '..');
const PORT = 8734;

const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(p, (err, data) => {
    if (err) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
    res.end(data);
  });
});

let failures = 0;
function window_normcdf(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z / Math.SQRT2));
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = (z < 0 ? -1 : 1) * (1 - poly * Math.exp(-(z / Math.SQRT2) * (z / Math.SQRT2)));
  return 0.5 * (1 + erf);
}
function ok(cond, msg) {
  if (cond) console.log('  ✓ ' + msg);
  else { failures++; console.error('  ✗ FAIL: ' + msg); }
}

(async () => {
  await new Promise((r) => server.listen(PORT, r));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // The MediaPipe/TFLite WASM runtime writes its own INFO banner to the
    // error channel; it is not an application error.
    if (/^INFO:/.test(m.text())) return;
    pageErrors.push(m.text());
  });

  await page.goto('http://127.0.0.1:' + PORT + '/');
  ok(await page.title() === 'FaceMetric — transparent facial-proportion analysis', 'page loads');

  // 1. welcome → upload
  await page.click('#btnStart');
  ok(await page.isVisible('#scr-upload'), 'upload screen shown');

  // Generate a synthetic photo in-page (gradient + noise so quality checks run)
  const pngBuf = Buffer.from((await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 1000; c.height = 1200;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 1000, 1200);
    g.addColorStop(0, '#c8a888'); g.addColorStop(1, '#57422f');
    x.fillStyle = g; x.fillRect(0, 0, 1000, 1200);
    for (let i = 0; i < 4000; i++) {
      x.fillStyle = 'rgba(' + (Math.random() * 255 | 0) + ',' + (Math.random() * 200 | 0) + ',80,0.35)';
      x.fillRect(Math.random() * 1000, Math.random() * 1200, 3, 3);
    }
    return c.toDataURL('image/png').split(',')[1];
  })), 'base64');

  for (const t of ['front', 'profile']) {
    await page.setInputFiles('#file-' + t, { name: t + '.png', mimeType: 'image/png', buffer: pngBuf });
    await page.waitForSelector('#thumb-' + t + ':not([hidden])');
  }
  ok(true, 'both photos uploaded and thumbnails shown');
  await page.waitForSelector('#qreport-front .qchip');
  const qtext = await page.textContent('#qreport-front');
  ok(/image quality \d+%/.test(qtext), 'automatic quality report rendered');

  // Framing: every uploaded photo gets a straighten/crop panel with a
  // before/after, even when no face can be detected in the test fixture.
  await page.waitForSelector('#framing-front .framing-compare canvas', { timeout: 20000 });
  ok(await page.isVisible('#framing-front'), 'framing panel offered for the uploaded photo');
  const framingText = await page.textContent('#framing-front');
  ok(framingText.length > 20, 'framing panel explains what it did');

  // tick a few checklist boxes
  await page.evaluate(() => {
    document.querySelectorAll('#check-front input, #check-profile input').forEach((cb, i) => { if (i % 2 === 0) cb.click(); });
  });

  await page.waitForSelector('#btnToMode:not([disabled])');
  await page.click('#btnToMode');
  ok(await page.isVisible('#scr-mode'), 'mode screen shown');

  // 2. manual mode (deterministic offline path)
  await page.selectOption('#selSex', 'male');
  await page.selectOption('#selRefModel', 'clinical');
  await page.click('.mode-card[data-mode=manual]');
  await page.waitForSelector('#scr-landmark:not([hidden])');
  ok(true, 'manual landmark phase entered');

  const prog1 = await page.textContent('#wzProgress');
  ok(/1 of \d+/.test(prog1) && /point/i.test(prog1), 'wizard shows progress (' + prog1.trim() + ')');
  const trackTicks = await page.locator('#wzTrack i').count();
  ok(trackTicks > 10, 'segmented progress track drawn, one tick per landmark (' + trackTicks + ')');
  ok(await page.isVisible('#canvasCoach'), 'first-run coach explains the click-to-place model');
  ok(await page.isVisible('.tb-help summary'), 'the full control reference is reachable from the toolbar');
  const instr = await page.textContent('#wzInstruction');
  ok(instr.length > 20, 'plain-language instruction shown');

  // Click every landmark at its template-predicted position.
  async function placeAll(phase) {
    const total = await page.evaluate(() => window.FM_LANDMARKS.forPhoto(window.FM_DEBUG.state.phase).length);
    for (let i = 0; i < total + 2; i++) {
      const done = await page.evaluate(() => !document.getElementById('wzDone').hidden);
      if (done) break;
      const target = await page.evaluate(() => {
        const S = window.FM_DEBUG.state;
        const defs = window.FM_LANDMARKS.forPhoto(S.phase);
        const def = defs[S.wizardIdx];
        if (!def) return null;
        const ph = S.photos[S.phase];
        // template coords → image px (pad so the synthetic "face" fills most of the frame)
        const ip = { x: (0.1 + def.tpl[0] * 0.8) * ph.w, y: (0.05 + def.tpl[1] * 0.85) * ph.h };
        const ed = S.editor;
        const s = ed.i2s(ip);
        const r = ed.canvas.getBoundingClientRect();
        return { x: r.left + s.x / ed.dpr, y: r.top + s.y / ed.dpr, id: def.id };
      });
      if (!target) break;
      await page.mouse.click(target.x, target.y);
      await page.waitForTimeout(220);
    }
    return page.evaluate(() => {
      const S = window.FM_DEBUG.state;
      return Object.keys(S.landmarks[S.phase]).length;
    });
  }

  const nFront = await placeAll('front');
  ok(nFront >= 25, 'all front landmarks placed by clicking (' + nFront + ')');
  ok(await page.isVisible('#wzDone'), 'front phase completion card shown');

  // exercise precision tools: undo/redo + arrow nudge on the last point
  await page.evaluate(() => {
    const S = window.FM_DEBUG.state;
    S.editor.selectedId = 'f_menton';
    S.editor.canvas.focus();
  });
  const before = await page.evaluate(() => ({ ...window.FM_DEBUG.state.landmarks.front.f_menton }));
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  const after = await page.evaluate(() => ({ ...window.FM_DEBUG.state.landmarks.front.f_menton }));
  ok(Math.abs(after.x - before.x - 1) < 1e-6 && Math.abs(after.y - before.y - 0.2) < 1e-6,
    'keyboard nudge: 1px arrow + 0.2px shift-arrow (subpixel storage)');
  await page.evaluate(() => { window.FM_DEBUG.state.editor.undo(); window.FM_DEBUG.state.editor.undo(); });
  const undone = await page.evaluate(() => ({ ...window.FM_DEBUG.state.landmarks.front.f_menton }));
  ok(Math.abs(undone.x - before.x) < 1e-6 && Math.abs(undone.y - before.y) < 1e-6, 'undo restores position');

  await page.click('#wzContinue');
  await page.waitForTimeout(300);
  const phase2 = await page.evaluate(() => window.FM_DEBUG.state.phase);
  ok(phase2 === 'profile', 'advanced to profile phase');

  const nProf = await placeAll('profile');
  ok(nProf >= 15, 'all profile landmarks placed (' + nProf + ')');
  await page.click('#wzContinue');
  await page.waitForSelector('#scr-review:not([hidden])');
  ok(true, 'review screen reached');

  const warnHtml = await page.textContent('#reviewWarnings');
  ok(warnHtml.length > 10, 'review warnings/status rendered');
  const confirmDisabled = await page.getAttribute('#btnConfirmCalc', 'disabled');
  ok(confirmDisabled === null, 'confirm button enabled (no blocking issues)');

  await page.click('#btnConfirmCalc');
  await page.waitForSelector('#scr-details:not([hidden])');
  ok(true, 'soft-factor details step shown after confirmation');
  const nSoftCards = await page.evaluate(() => document.querySelectorAll('.soft-card').length);
  ok(nSoftCards === 4, 'four soft-factor groups rendered (' + nSoftCards + ')');

  // grade coloring as "Striking" (9) and check the live preview reacts
  await page.click('.soft-card[data-factor=coloring] .soft-opt[data-grade="9"]');
  const previewText = await page.textContent('#softPreview');
  ok(/\+0\.30/.test(previewText), 'soft preview shows +0.30 coloring adjustment (' + previewText.trim() + ')');

  await page.click('#btnShowResults');
  await page.waitForSelector('#scr-results:not([hidden])');
  await page.waitForSelector('.verdict .pct');
  ok(true, 'results screen reached after details step');

  const verdictText = await page.textContent('.verdict');
  ok(/percentile/.test(verdictText) && /PSL/.test(verdictText),
    'headline leads with the percentile and restates it as PSL');
  ok(await page.isVisible('.bell svg'), 'population distribution drawn with the user marked on it');
  const readsText = await page.textContent('.reads');
  ok(/PSL/.test(readsText) && /Casual 1–10/.test(readsText) && /Confidence/.test(readsText),
    'each supporting number says what it is for');
  const dec = await page.evaluate(() => {
    const S = window.FM_DEBUG.state;
    return window.FM_INSIGHTS.scoreRating(S.lastResults.analysis, S.softFactors);
  });
  ok(dec && dec.psl >= 1 && dec.psl <= 8 && dec.percentile > 0 && dec.percentile < 100,
    'one PSL score in [1,8] backed by a percentile (' + dec.psl + ' / ' + dec.percentile + 'th)');
  ok(Math.abs(dec.percentile - 100 * window_normcdf(dec.psl - 4)) < 0.6,
    'the displayed percentile and PSL are the same statement (' + dec.percentile + '%)');

  /* The card used to show PSL 3.6 next to 5.6/10 — below median and above
   * average at the same time, because the 1–10 figure was PSL + 2. Read the
   * two numbers off the rendered page, not out of the engine. */
  const shown = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.reads .read-card, .reads > div')];
    const num = (label) => {
      const c = cards.find((el) => el.textContent.indexOf(label) >= 0);
      return c ? parseFloat(c.textContent) : null;
    };
    return { psl: num('PSL'), ten: num('Casual 1–10'), tier: document.querySelector('.verdict-tier').textContent };
  });
  ok(shown.psl != null && shown.ten != null,
    'the page shows both a PSL and a casual 1–10 figure (' + shown.psl + ' / ' + shown.ten + ')');
  ok((shown.psl < 4) === (shown.ten < 5),
    'the two displayed scales agree about being above or below average (PSL ' + shown.psl + ' ↔ ' + shown.ten + '/10)');
  ok(Math.abs(shown.ten - (5 + 1.25 * (shown.psl - 4))) <= 0.06,
    'the displayed 1–10 is the median-anchored figure, not PSL + 2 (' + shown.ten + ', PSL + 2 would be ' + (shown.psl + 2).toFixed(1) + ')');
  ok(!/LTN|Sub-normie/.test(shown.tier) || shown.ten < 5,
    'a below-median tier is never shown alongside a 5+/10 (' + shown.tier.trim() + ' · ' + shown.ten + '/10)');
  const breakdown = await page.textContent('#resultsRoot');
  ok(/What moved this result/.test(breakdown) && /Holding it back/.test(breakdown),
    'per-measurement breakdown explains where the headline came from');
  const zrows = await page.locator('.zrow').count();
  ok(zrows >= 6, 'breakdown lists individual measurements with their own percentiles (' + zrows + ')');
  ok(/Face shape/.test(await page.textContent('#resultsRoot')), 'face-shape section rendered');
  ok(/Feature report/.test(await page.textContent('#resultsRoot')), 'feature report rendered');
  const ratioCount = await page.locator('.ratio-button').count();
  ok(ratioCount >= 20, 'interactive measurement atlas renders available ratio/angle buttons (' + ratioCount + ')');
  ok(await page.isVisible('#ratioDetail') && await page.isVisible('#ratioVisual'), 'selected measurement opens a visual explanation');
  const ratioCanvas = await page.evaluate(() => ({ w: document.getElementById('ratioVisual').width, h: document.getElementById('ratioVisual').height }));
  ok(ratioCanvas.w > 0 && ratioCanvas.h > 0, 'measurement overlay draws on the user photo (' + ratioCanvas.w + '×' + ratioCanvas.h + ')');
  await page.click('.ratio-button[data-metric=eyeSpacing]');
  ok(/Eye spacing ratio/.test(await page.textContent('#ratioDetail')) &&
    /What this means/.test(await page.textContent('#ratioDetail')) &&
    /Reference/.test(await page.textContent('#ratioDetail')),
    'ratio button switches to a plain-language value, reference band and visual');
  if (process.env.FM_E2E_SCREENSHOT) {
    await page.locator('#ratioExplorer').screenshot({ path: process.env.FM_E2E_SCREENSHOT });
  }
  await page.click('[data-ratio-filter=profile]');
  const visibleFrontAfterFilter = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.ratio-button[data-photo=front]')).some((b) => !b.hidden));
  ok(!visibleFrontAfterFilter, 'front/profile filter narrows the measurement button list');
  await page.click('[data-ratio-filter=all]');
  const overall = await page.evaluate(() => window.FM_DEBUG.state.lastResults.analysis.harmony.overall);
  ok(typeof overall === 'number' && overall >= 0 && overall <= 100, 'overall harmony is a calculated number (' + overall + ')');
  const psl = await page.evaluate(() => window.FM_DEBUG.state.lastResults.analysis.psl.harmony.psl);
  ok(psl >= 1 && psl <= 8, 'PSL-style estimate in [1,8] (' + psl + ')');
  ok(/Experimental community-style estimate/.test(await page.textContent('#resultsRoot')), 'PSL disclaimer present');

  // transparency: advanced details retain the full calculation table
  await page.click('details.technical-results > summary');
  await page.click('tr.expandable');
  const calcVisible = await page.evaluate(() => !!document.querySelector('.calcrow:not([hidden])'));
  ok(calcVisible, '"show calculation" row expands with full trace');
  const calcText = await page.evaluate(() => document.querySelector('.calcrow:not([hidden])').textContent);
  ok(/Score = /.test(calcText) && /Formula/.test(calcText), 'calculation trace contains formula and score derivation');

  // reference model switch recalculates deterministically
  const jawBefore = await page.evaluate(() => window.FM_DEBUG.state.lastResults.analysis.metricScores.jawZygRatio.score);
  await page.selectOption('#resRefModel', 'community');
  await page.waitForTimeout(200);
  const jawAfter = await page.evaluate(() => window.FM_DEBUG.state.lastResults.analysis.metricScores.jawZygRatio.score);
  ok(jawBefore !== jawAfter, 'reference-model selector recalculates (jaw ratio ' + jawBefore + ' → ' + jawAfter + ')');

  // edit-after-results loop
  await page.click('#btnEditF2');
  await page.waitForSelector('#scr-landmark:not([hidden])');
  await page.evaluate(() => {
    const S = window.FM_DEBUG.state;
    const p = S.landmarks.front.f_gonion_L;
    S.editor.applyMove('f_gonion_L', { x: p.x - 25, y: p.y }, 0.95, 'manual');
    S.landmarks.front.f_gonion_L.confirmed = true;
  });
  await page.click('#wzContinue');
  await page.waitForSelector('#scr-review:not([hidden])');
  await page.click('#btnConfirmCalc');
  await page.waitForSelector('#scr-results:not([hidden])');
  const note = await page.textContent('#resultsRoot');
  ok(/Changed since the previous calculation|No metric scores changed/.test(note), 'recalculation shows changed-values note');
  const overall2 = await page.evaluate(() => window.FM_DEBUG.state.lastResults.analysis.harmony.overall);
  ok(typeof overall2 === 'number', 'recalculated overall harmony (' + overall + ' → ' + overall2 + ')');

  // ---- Scenario 2: front-photo-only partial analysis ----
  await page.goto('http://127.0.0.1:' + PORT + '/');
  await page.click('#btnStart');
  await page.setInputFiles('#file-front', { name: 'front.png', mimeType: 'image/png', buffer: pngBuf });
  await page.waitForSelector('#thumb-front:not([hidden])');
  const contBtn = await page.textContent('#btnToMode');
  ok(/front photo.*only/.test(contBtn), 'single upload enables "front only" continue (' + contBtn.trim() + ')');
  await page.click('#btnToMode');
  await page.click('.mode-card[data-mode=manual]');
  await page.waitForSelector('#scr-landmark:not([hidden])');
  await placeAll('front');
  await page.click('#wzContinue');
  await page.waitForSelector('#scr-review:not([hidden])');
  ok(true, 'front-only: skips profile phase, goes straight to review');
  ok(/No profile photo — partial analysis/.test(await page.textContent('#reviewWarnings')), 'review warns about partial analysis');
  await page.click('#btnConfirmCalc');
  await page.waitForSelector('#scr-details:not([hidden])');
  await page.click('#btnDetailsNeutral');
  await page.waitForSelector('#scr-results:not([hidden])');
  const res2 = await page.textContent('#resultsRoot');
  ok(/Partial analysis/.test(res2), 'results show partial-analysis callout');
  const h2 = await page.evaluate(() => window.FM_DEBUG.state.lastResults.analysis.harmony);
  ok(h2.front != null && h2.profile == null && h2.overall != null,
    'front-only harmony: front ' + h2.front + ', profile null, overall ' + h2.overall);

  // ---- Scenario 3: a misplaced point must be called out above the result ----
  // Drag the inner eye corners outside the outer ones, which no real face can
  // do, and check the page leads with that rather than with a rating built on
  // it. This is the whole point of the plausibility pass.
  await page.evaluate(() => {
    const S = window.FM_DEBUG.state;
    const l = S.landmarks.front.f_endo_L, r = S.landmarks.front.f_endo_R;
    S.editor.applyMove('f_endo_L', { x: S.landmarks.front.f_exo_L.x - 10, y: l.y }, 0.95, 'manual');
    S.editor.applyMove('f_endo_R', { x: S.landmarks.front.f_exo_R.x + 10, y: r.y }, 0.95, 'manual');
  });
  await page.click('#btnRecalc');
  const flagged = await page.textContent('#resultsRoot');
  ok(/a place a real face cannot be|worth a second look/.test(flagged),
    'a geometrically impossible point is announced above the headline');
  ok(await page.isVisible('.flags-panel'), 'the flags panel renders');
  const flagCount = await page.$$eval('.flag', (n) => n.length);
  ok(flagCount >= 1, 'each finding is listed as its own item (' + flagCount + ')');
  ok(await page.isVisible('#btnFixPoints'), 'and offers a way straight back to the points');

  ok(pageErrors.length === 0, 'no page errors (' + (pageErrors.length ? pageErrors.join(' | ').slice(0, 300) : 'clean') + ')');

  await browser.close();
  server.close();
  console.log(failures === 0 ? '\nE2E PASSED' : '\n' + failures + ' E2E FAILURES');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); server.close(); process.exit(1); });
