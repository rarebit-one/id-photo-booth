// Runs the app's own scoreFrame() (app.js) over prepared eval images and scores it against labels.
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const src = page.slice(page.indexOf('// BEGIN-CHECKS'), page.indexOf('// END-CHECKS'));
const gm = page.match(/const G = (\{[^}]*\});/);
const G = Function(`return ${gm[1]}`)();
const { scoreFrame, scoreFace } = Function(`${src}; return { scoreFrame, scoreFace };`)();
const rawDir = new URL('./raw/', import.meta.url);
const rows = JSON.parse(readFileSync(new URL('index.json', rawDir), 'utf8'));
// Only synthetic drawings and AI-generated fictional people belong here, never photos of real people.
const unlabelled = rows.filter((r) => r.fictional !== true).map((r) => r.name);
if (unlabelled.length) { console.error('not labelled fictional:', unlabelled.join(', ')); process.exit(1); }
const tally = {}; const fails = [];
const pad = (s, n) => String(s).padEnd(n);
console.log(pad('image', 30), pad('bg', 6), pad('light', 6), pad('expo', 6), 'metrics (bgWhite bgLight bgS bgL | diff faceL hi lo)');
for (const r of rows) {
  const d = new Uint8ClampedArray(readFileSync(new URL(r.source + '__' + r.name + '.rgba', rawDir)));
  const s = scoreFrame(d, r.W, r.H, { x: 0, y: 0, w: r.W, h: r.H }, G);
  const cells = [];
  for (const k of ['bg', 'light', 'expo']) {
    const exp = r.expected[k], got = s[k][0];
    const t = (tally[k] ??= { pass: 0, fail: 0, skip: 0 });
    if (exp == null) { t.skip++; cells.push(pad(got + ' ', 6)); continue; }
    if (exp === got || (exp === 'not_ok' && got !== 'ok')) { t.pass++; cells.push(pad(got, 6)); }
    else { t.fail++; cells.push(pad(got + '✗', 6)); fails.push(`${r.name} [${r.source}]: ${k} expected ${exp}, got ${got}`); }
  }
  const m = s.m;
  console.log(pad(r.name, 30), ...cells, `${m.bgWhite.toFixed(2)} ${m.bgLight.toFixed(2)} ${m.bgS.toFixed(2)} ${m.bgL.toFixed(0)} | ${m.diff.toFixed(2)} ${m.faceL.toFixed(0)} ${m.faceHi.toFixed(2)} ${m.faceLo.toFixed(2)}`);
}
console.log('\nper check:', Object.entries(tally).map(([k, t]) => `${k} ${t.pass}/${t.pass + t.fail}`).join(' · '));
if (fails.length) console.log('\nmismatches:\n- ' + fails.join('\n- '));

// Geometry: scoreFace() on Face Landmarker fixtures (evals/make_landmarks.py, MediaPipe 1.4.0, CPU, offline).
const fx = JSON.parse(readFileSync(new URL('./landmarks/fixtures.json', import.meta.url), 'utf8'));
const notFictional = fx.filter((r) => r.fictional !== true).map((r) => r.name);
if (notFictional.length) { console.error('fixture not labelled fictional:', notFictional.join(', ')); process.exit(1); }
const GEO = ['faces', 'size', 'centre', 'tilt', 'eyes'], gt = {}, gfails = [];
console.log('\n' + pad('fixture', 38), ...GEO.map((k) => pad(k, 7)), 'metrics (size dx eyeY roll ear blink)');
for (const r of fx) {
  const s = scoreFace(r.faces, r.W, r.H, { x: 0, y: 0, w: r.W, h: r.H }, G);
  const exp = { faces: 'ok', ...r.expected }, cells = [];
  for (const k of GEO) {
    const got = s[k]?.[0] ?? '-', want = exp[k], t = (gt[k] ??= { pass: 0, fail: 0 });
    if (want == null) { cells.push(pad(got + ' ', 7)); continue; }
    if (want === got) { t.pass++; cells.push(pad(got, 7)); }
    else { t.fail++; cells.push(pad(got + '✗', 7)); gfails.push(`${r.name} [${r.source}]: ${k} expected ${want}, got ${got}`); }
  }
  const m = s.m || {}, f = (v, n = 2) => (v ?? NaN).toFixed(n);
  console.log(pad(r.name, 38), ...cells, `${f(m.size)} ${f(m.dx)} ${f(m.eyeY)} ${f(m.roll, 1)} ${f(m.ear)} ${f(m.blink)}`);
}
console.log('\ngeometry per check:', Object.entries(gt).map(([k, t]) => `${k} ${t.pass}/${t.pass + t.fail}`).join(' · '));
if (gfails.length) console.log('\ngeometry mismatches:\n- ' + gfails.join('\n- '));

// Exit 1 on any geometry mismatch, or on a photo-check mismatch not in known-misses.txt (fixed misses must be removed).
const known = readFileSync(new URL('./known-misses.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
const fresh = fails.filter((f) => !known.includes(f)), stale = known.filter((k) => !fails.includes(k));
if (fresh.length) console.log('\nnew photo-check mismatches:\n- ' + fresh.join('\n- '));
if (stale.length) console.log('\nknown misses that now pass (remove them from known-misses.txt):\n- ' + stale.join('\n- '));
process.exitCode = gfails.length || fresh.length || stale.length ? 1 : 0;
