/* FaceMetric — screenshot helper for design review.
 * Renders the flow screens to /tmp so layout can be inspected visually.
 * Run: node test/shots.js [outdir]
 */
'use strict';
const path = require('path');
const http = require('http');
const fs = require('fs');
const { chromium } = require(path.join('/home/mint/tiktok-streak/node_modules', 'playwright'));

const ROOT = path.join(__dirname, '..');
const OUT = process.argv[2] || '/tmp/fm-shots';
const PORT = 8736;
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml' };

const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]);
  const p = path.join(ROOT, rel === '/' ? 'index.html' : rel);
  fs.readFile(p, (err, data) => {
    if (err) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
    res.end(data);
  });
});

/* A crude but face-like test image: an oval head with eyes, nose and mouth,
 * drawn at a deliberate tilt so the framing panel has something to correct. */
function facePng(tiltDeg, profile) {
  const { createCanvas } = (() => { try { return require('canvas'); } catch (e) { return {}; } })();
  if (!createCanvas) return null;
  return null;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  await new Promise((r) => server.listen(PORT, r));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await page.goto('http://localhost:' + PORT + '/index.html');

  // Build a face-ish PNG in the page itself, so no extra deps are needed.
  const makeImage = (tilt, profile) => page.evaluate(({ tilt, profile }) => {
    const c = document.createElement('canvas');
    c.width = 900; c.height = 1200;
    const x = c.getContext('2d');
    x.fillStyle = '#2a3138'; x.fillRect(0, 0, 900, 1200);
    x.save(); x.translate(450, 600); x.rotate(tilt * Math.PI / 180);
    x.fillStyle = '#c8a68c';
    if (profile) {
      x.beginPath();
      x.moveTo(120, -330); x.quadraticCurveTo(-150, -300, -150, -60);
      x.lineTo(-250, 90); x.lineTo(-150, 120); x.lineTo(-160, 250);
      x.quadraticCurveTo(-60, 400, 130, 380); x.lineTo(190, 380); x.lineTo(190, -330);
      x.closePath(); x.fill();
      x.fillStyle = '#3a2f2a'; x.beginPath(); x.arc(-60, -70, 14, 0, 7); x.fill();
      x.fillStyle = '#8a6a55'; x.fillRect(120, -60, 40, 30);
    } else {
      x.beginPath(); x.ellipse(0, 0, 230, 310, 0, 0, 7); x.fill();
      x.fillStyle = '#3a2f2a';
      x.beginPath(); x.ellipse(-95, -60, 34, 16, 0, 0, 7); x.fill();
      x.beginPath(); x.ellipse(95, -60, 34, 16, 0, 0, 7); x.fill();
      x.fillStyle = '#a8836b'; x.fillRect(-14, -40, 28, 90);
      x.fillStyle = '#8a4a45';
      x.beginPath(); x.ellipse(0, 150, 70, 24, 0, 0, 7); x.fill();
    }
    x.restore();
    return c.toDataURL('image/png');
  }, { tilt, profile });

  async function upload(id, dataUrl) {
    await page.evaluate(async ({ id, dataUrl }) => {
      const blob = await (await fetch(dataUrl)).blob();
      const file = new File([blob], id + '.png', { type: 'image/png' });
      const dt = new DataTransfer();
      dt.items.add(file);
      const input = document.getElementById('file-' + id);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, { id, dataUrl });
  }

  const shot = async (name, opts) => {
    await page.screenshot(Object.assign({ path: path.join(OUT, name + '.png') }, opts || {}));
    console.log('  ' + name + '.png');
  };

  await page.click('#btnStart');
  await page.waitForSelector('#scr-upload:not([hidden])');
  await shot('1-upload-empty');

  await upload('front', await makeImage(7, false));
  await upload('profile', await makeImage(-9, true));
  await page.waitForTimeout(3500);            // let detection + framing settle
  await shot('2-upload-filled', { fullPage: true });

  await page.click('#btnToMode');
  await page.waitForSelector('#scr-mode:not([hidden])');
  await shot('3-mode');

  await page.click('.mode-card[data-mode=manual]');
  await page.waitForSelector('#scr-landmark:not([hidden])');
  await page.waitForTimeout(600);
  await shot('4-landmark');

  await page.click('.tb-help summary');
  await page.waitForTimeout(250);
  await shot('4b-landmark-help');
  await page.click('.tb-help summary');

  /* Fill every landmark from its template position. Good enough to exercise the
   * review and results rendering; the numbers are meaningless by construction. */
  await page.evaluate(() => {
    const S = window.FM_DEBUG.state;
    ['front', 'profile'].forEach((phase) => {
      if (!S.photos[phase]) return;
      const defs = window.FM_LANDMARKS.forPhoto(phase);
      const p = S.photos[phase];
      defs.forEach((d) => {
        let tx = d.tpl[0];
        if (phase === 'profile' && S.faceDir === 'right') tx = 1 - tx;
        S.landmarks[phase][d.id] = {
          x: tx * p.w, y: d.tpl[1] * p.h, conf: 0.95, source: 'manual', confirmed: true
        };
      });
    });
  });

  await page.click('#wzListBtn');
  await page.evaluate(() => document.getElementById('wzContinue').click());
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const b = document.getElementById('wzContinue');
    if (b && !document.getElementById('scr-review').hidden === false) b.click();
  });
  if (await page.isVisible('#scr-landmark')) {
    await page.evaluate(() => document.getElementById('wzContinue').click());
    await page.waitForTimeout(400);
  }
  await page.waitForSelector('#scr-review:not([hidden])', { timeout: 15000 });
  await page.waitForTimeout(500);
  await shot('5-review', { fullPage: true });

  await page.click('#btnConfirmCalc');
  await page.waitForSelector('#scr-details:not([hidden])');
  await shot('6-details', { fullPage: true });
  await page.click('#btnShowResults');
  await page.waitForSelector('#scr-results:not([hidden])');
  await page.waitForTimeout(600);
  await shot('7-results');
  await shot('7b-results-full', { fullPage: true });
  /* The landmark-flag panel, forced by breaking a point the way people
   * actually break it, so the design review sees the state that matters. */
  await page.evaluate(() => {
    const S = window.FM_DEBUG.state;
    const f = S.landmarks.front;
    if (f && f.f_zygion_L && f.f_exo_L) {
      f.f_zygion_L.x = f.f_exo_L.x - 4;
      f.f_zygion_R.x = f.f_exo_R.x + 4;
    }
    const p = S.landmarks.profile;
    if (p && p.p_columella && p.p_subnasale) p.p_columella.x = p.p_subnasale.x + 14;
  });
  await page.click('#btnRecalc');
  await page.waitForTimeout(400);
  const flags = await page.$('.flags-panel');
  if (flags) {
    await flags.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await flags.screenshot({ path: path.join(OUT, '9-landmark-flags.png') });
    console.log('  9-landmark-flags.png');
  }

  const explorer = await page.$('#ratioExplorer');
  if (explorer) {
    await explorer.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await explorer.screenshot({ path: path.join(OUT, '8-ratio-explorer.png') });
    console.log('  8-ratio-explorer.png');
  }

  await browser.close();
  server.close();
  console.log('\nwrote to ' + OUT);
})().catch((e) => { console.error(e); process.exit(1); });
