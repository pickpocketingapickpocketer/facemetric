/* FaceMetric — rating calibration harness.   Run: node test/calibrate.js
 *
 * The rating engine claims that PSL = 4 + z, i.e. that a simulated population
 * of faces comes out centred on PSL 4 with a standard deviation of 1. This
 * script checks that claim, and reports the rho that would make it exact.
 *
 * Nothing here runs in the browser — it is the tool used to choose the
 * constants in REFS.CALIBRATION, kept in the repo so the choice is auditable
 * and re-derivable instead of being a magic number.
 */
'use strict';
const REFS = require('../js/references.js');
const SCORE = require('../js/scoring.js');
const RATING = require('../js/rating.js');

const N = Number(process.env.N || 40000);
const MODEL = process.env.MODEL || 'community';
const SEX = process.env.SEX || 'male';

/* deterministic RNG so runs are reproducible */
let seed = 12345;
function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
function randn() {
  let u = 0, v = 0;
  while (u === 0) u = rnd();
  while (v === 0) v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/* ---- generative population model -------------------------------------
 * A latent "facial quality" q shifts every metric toward its own ideal band.
 * Where the ideal band already sits on the population mean, quality instead
 * means less scatter around it. a = how strongly q drives each metric; this is
 * the one modelling assumption, and rho is then derived from it rather than
 * being guessed independently.  */
const A = Number(process.env.A || 0.55);

const ids = Object.keys(REFS.METRICS).filter(function (id) {
  return REFS.popFor(REFS.METRICS[id], SEX) && REFS.IMPORTANCE[id];
});

function sampleFace() {
  const q = randn();
  const values = {};
  ids.forEach(function (id) {
    const def = REFS.METRICS[id];
    const pop = REFS.popFor(def, SEX);
    const range = (def.ranges[MODEL] || def.ranges.clinical)[SEX] || (def.ranges[MODEL] || def.ranges.clinical).neutral;
    const idealCentre = (range[0] + range[1]) / 2;
    const delta = (idealCentre - pop.mean) / pop.sd;
    let x;
    if (Math.abs(delta) < 0.15) {
      x = randn() * (1 - 0.4 * q);            // quality = tighter around the ideal
    } else {
      x = A * q * Math.sign(delta) + Math.sqrt(1 - A * A) * randn();
    }
    values[id] = pop.mean + pop.sd * x;
  });
  // symmetry: same story, higher quality = more symmetric
  const sym = REFS.SYMMETRY_POP.mean + REFS.SYMMETRY_POP.sd * (A * q + Math.sqrt(1 - A * A) * randn());
  return { values: values, symmetry: sym, q: q };
}

function scoreFace(face) {
  const metricScores = {};
  ids.forEach(function (id) {
    const def = REFS.METRICS[id];
    const s = SCORE.scoreValue(def, face.values[id], MODEL, SEX);
    metricScores[id] = { id: id, def: def, value: face.values[id], score: s.score, confidence: 1, band: s.band };
  });
  return RATING.ratePopulation(metricScores, { available: true, score: face.symmetry, confidence: 1 }, MODEL, SEX);
}

/* ---- emit mode: regenerate js/calibration.js ------------------------------
 * Simulates a population for every (reference model × sex) combination and
 * writes the zRaw → z quantile tables the rating engine interpolates. Run
 * `node test/calibrate.js --emit` after changing any population figure,
 * ideal band, importance weight or scoring constant. */
function buildTable(model, sex, n) {
  const savedIds = ids.slice();
  const rows = [];
  for (let i = 0; i < n; i++) rows.push(scoreFaceIn(sampleFaceIn(model, sex), model, sex).zRaw);
  rows.sort(function (a, b) { return a - b; });
  // percentile grid: dense in the tails, where the mapping bends most
  const grid = [0.1, 0.25, 0.5, 1, 2, 3, 5, 7.5, 10, 15, 20, 25, 30, 35, 40, 45, 50,
    55, 60, 65, 70, 75, 80, 85, 90, 92.5, 95, 97, 98, 99, 99.5, 99.75, 99.9];
  const table = grid.map(function (p) {
    const idx = Math.min(rows.length - 1, Math.max(0, Math.round(p / 100 * rows.length) - 1));
    return [Number(rows[idx].toFixed(4)), Number(RATING.normInv(p / 100).toFixed(4))];
  });
  // enforce strict monotonicity in zRaw so interpolation cannot divide by zero
  for (let i = 1; i < table.length; i++) {
    if (table[i][0] <= table[i - 1][0]) table[i][0] = table[i - 1][0] + 1e-4;
  }
  ids.length = 0; savedIds.forEach(function (x) { ids.push(x); });
  return table;
}

/* model/sex-parameterised variants of the samplers above */
function sampleFaceIn(model, sex) {
  const q = randn();
  const values = {};
  metricIdsFor(sex).forEach(function (id) {
    const def = REFS.METRICS[id];
    const pop = REFS.popFor(def, sex);
    const rr = def.ranges[model] || def.ranges.clinical;
    const range = rr[sex] || rr.neutral;
    const idealCentre = (range[0] + range[1]) / 2;
    const delta = (idealCentre - pop.mean) / pop.sd;
    let x;
    if (Math.abs(delta) < 0.15) x = randn() * (1 - 0.4 * q);
    else x = A * q * Math.sign(delta) + Math.sqrt(1 - A * A) * randn();
    values[id] = pop.mean + pop.sd * x;
  });
  return { values: values, symmetry: REFS.SYMMETRY_POP.mean + REFS.SYMMETRY_POP.sd * (A * q + Math.sqrt(1 - A * A) * randn()) };
}
function metricIdsFor(sex) {
  return Object.keys(REFS.METRICS).filter(function (id) {
    return REFS.popFor(REFS.METRICS[id], sex) && REFS.IMPORTANCE[id];
  });
}
function scoreFaceIn(face, model, sex) {
  const metricScores = {};
  metricIdsFor(sex).forEach(function (id) {
    const def = REFS.METRICS[id];
    const s = SCORE.scoreValue(def, face.values[id], model, sex);
    metricScores[id] = { id: id, def: def, value: face.values[id], score: s.score, confidence: 1, band: s.band };
  });
  return RATING.ratePopulation(metricScores, { available: true, score: face.symmetry, confidence: 1 }, model, sex);
}

if (process.argv.indexOf('--emit') >= 0) {
  const fs = require('fs');
  const path = require('path');
  const models = ['clinical', 'community'], sexes = ['male', 'female', 'neutral'];
  const tables = {};
  models.forEach(function (m) {
    sexes.forEach(function (s) {
      seed = 987654321;                        // same population per table
      tables[m + '|' + s] = buildTable(m, s, N);
      console.log('  built ' + m + '|' + s);
    });
  });
  const body = '/* GENERATED FILE — do not edit by hand.\n' +
    ' * Regenerate with:  node test/calibrate.js --emit\n' +
    ' *\n' +
    ' * Quantile tables mapping the rating engine\'s raw aggregate (zRaw) onto a\n' +
    ' * true normal z, per reference model and sex. Needed because per-metric\n' +
    ' * scores are capped at 100, which gives the aggregate a hard ceiling and a\n' +
    ' * long lower tail — without this correction the whole upper half of the PSL\n' +
    ' * scale is unreachable and every face lands in the same tier.\n' +
    ' *\n' +
    ' * Population model: latent facial-quality factor with loading a=' + A + ',\n' +
    ' * N=' + N + ' faces per table, deterministic seed. See test/calibrate.js.\n' +
    ' * Each entry is [zRaw, z] at percentiles\n' +
    ' * 0.1 … 99.9 of the simulated population.\n' +
    ' */\n' +
    '(function (root) {\n  \'use strict\';\n  const CALIB = {\n' +
    '    generated: ' + JSON.stringify(new Date().toISOString().slice(0, 10)) + ',\n' +
    '    populationModel: { loading: ' + A + ', n: ' + N + ' },\n' +
    '    tables: {\n' +
    Object.keys(tables).map(function (k) {
      return '      ' + JSON.stringify(k) + ': [' +
        tables[k].map(function (r) { return '[' + r[0] + ',' + r[1] + ']'; }).join(',') + ']';
    }).join(',\n') +
    '\n    }\n  };\n' +
    '  if (typeof module !== \'undefined\' && module.exports) module.exports = CALIB;\n' +
    '  else root.FM_CALIB = CALIB;\n' +
    '})(typeof window !== \'undefined\' ? window : globalThis);\n';
  fs.writeFileSync(path.join(__dirname, '..', 'js', 'calibration.js'), body);
  console.log('\nwrote js/calibration.js (' + Object.keys(tables).length + ' tables)');
  process.exit(0);
}

/* ---- run ---- */
console.log('FaceMetric rating calibration  —  model=' + MODEL + ' sex=' + SEX + ' N=' + N + ' a=' + A);
console.log('metrics in play: ' + ids.length + ' (+ symmetry)\n');

const psls = [], zs = [];
for (let i = 0; i < N; i++) {
  const r = scoreFace(sampleFace());
  psls.push(r.pslRaw);
  zs.push(r.z);
}
psls.sort(function (a, b) { return a - b; });

function pct(p) { return psls[Math.min(psls.length - 1, Math.floor(p / 100 * psls.length))]; }
const mean = psls.reduce(function (a, b) { return a + b; }, 0) / psls.length;
const sd = Math.sqrt(psls.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / psls.length);

console.log('simulated PSL distribution');
console.log('  mean   ' + mean.toFixed(3) + '   (target 4.000)');
console.log('  sd     ' + sd.toFixed(3) + '   (target 1.000)');
console.log('  median ' + pct(50).toFixed(2));
console.log('');
console.log('  percentile →  PSL        community anchor');
[[15.9, 3], [50, 4], [84.1, 5], [97.7, 6], [99.87, 7]].forEach(function (a) {
  console.log('   ' + String(a[0]).padStart(6) + '%  →  ' + pct(a[0]).toFixed(2) + '        target ' + a[1]);
});

/* rho that would make the spread exactly 1.0: the reported z already divides
 * by sqrt(rho + (1-rho)H), so scale back out and re-solve. */
const H = 1 / (function () {
  const r = scoreFace(sampleFace());
  return r.independence;
})();
const currentVar = REFS.CALIBRATION.rho + (1 - REFS.CALIBRATION.rho) * H;
const neededVar = currentVar * sd * sd;
const neededRho = (neededVar - H) / (1 - H);
console.log('\nsuggested REFS.CALIBRATION.rho for sd = 1.000:  ' + neededRho.toFixed(3) +
  '   (currently ' + REFS.CALIBRATION.rho + ')');

/* ---- reference faces ---- */
console.log('\nreference faces');
function fixedFace(fn) {
  const values = {};
  ids.forEach(function (id) {
    const def = REFS.METRICS[id];
    const pop = REFS.popFor(def, SEX);
    const range = (def.ranges[MODEL] || def.ranges.clinical)[SEX] || (def.ranges[MODEL] || def.ranges.clinical).neutral;
    values[id] = fn(pop, range);
  });
  return values;
}
const cases = [
  ['every metric exactly at the population mean', fixedFace(function (pop) { return pop.mean; }), REFS.SYMMETRY_POP.mean],
  ['every metric at the centre of its ideal band', fixedFace(function (pop, r) { return (r[0] + r[1]) / 2; }), 95],
  ['every metric 1 SD toward its ideal', fixedFace(function (pop, r) {
    const c = (r[0] + r[1]) / 2; return pop.mean + Math.sign(c - pop.mean) * pop.sd;
  }), REFS.SYMMETRY_POP.mean + REFS.SYMMETRY_POP.sd],
  ['every metric 1 SD away from its ideal', fixedFace(function (pop, r) {
    const c = (r[0] + r[1]) / 2; return pop.mean - Math.sign(c - pop.mean) * pop.sd;
  }), REFS.SYMMETRY_POP.mean - REFS.SYMMETRY_POP.sd]
];
cases.forEach(function (c) {
  const r = scoreFace({ values: c[1], symmetry: c[2] });
  console.log('  ' + c[0].padEnd(46) + ' PSL ' + r.psl.toFixed(1) +
    '   percentile ' + String(r.percentile).padStart(5) + '%');
});
