// Runs photo-booth.html's own scoreFrame() over prepared eval images and scores it against labels.
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const src = page.slice(page.indexOf('// BEGIN-CHECKS'), page.indexOf('// END-CHECKS'));
const gm = page.match(/const G = (\{[^}]*\});/);
const G = Function(`return ${gm[1]}`)();
const scoreFrame = Function(`${src}; return scoreFrame;`)();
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
