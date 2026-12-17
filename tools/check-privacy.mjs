// Checks the facts behind the README's "no photo leaves your device" claim. Exits 1 if any fails.
// Run from the repo root: node tools/check-privacy.mjs
import { readFileSync } from 'node:fs';

const read = f => readFileSync(f, 'utf8');
const fails = [];
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails.push(what); };

// 1. The CSP only lets the page talk to its own origin, and blocks forms, plugins and frames.
const html = read('index.html');
const csp = (html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
const dir = Object.fromEntries(csp.split(';').map(s => s.trim().split(/\s+/)).filter(a => a[0]).map(([k, ...v]) => [k, v]));
check(String(dir['default-src']) === "'none'", "CSP default-src 'none'");
check(String(dir['connect-src']) === "'self'", "CSP connect-src 'self' only (fetch, XHR, beacons, websockets)");
check(String(dir['form-action']) === "'none'", "CSP form-action 'none'");
for (const k of ['script-src', 'img-src', 'media-src', 'worker-src', 'style-src', 'manifest-src'])
  check((dir[k] || []).every(v => ["'self'", "'wasm-unsafe-eval'", 'blob:', 'mediastream:'].includes(v)), `CSP ${k} has no other origin: ${(dir[k] || []).join(' ')}`);
check(!/<script[^>]+src="(https?:)?\/\//.test(html) && !/<link[^>]+href="(https?:)?\/\//.test(html), 'index.html loads no off-origin script or stylesheet');

// 2. The app's own code has no network calls except the service worker's same-origin cache fill.
const app = read('app.js');
for (const k of ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'EventSource', 'navigator.share'])
  check(!app.includes(k), `app.js has no ${k}`);
const sw = read('sw.js');
check(/origin !== self\.location\.origin\) return;/.test(sw) && (sw.match(/fetch\(/g) || []).length === 1,
  'sw.js fetches only same-origin GETs');

// 3. The vendored MediaPipe bundle's one off-origin URL is the usage logger, and the logger is patched off.
const bundle = read('vendor/mediapipe/vision_bundle.mjs');
const urls = [...new Set(bundle.match(/https?:\/\/[^"'`\s)]+/g) || [])];
check(urls.length === 1 && urls[0] === 'https://odml.pa.googleapis.com/v1/log', `bundle off-origin URLs: ${urls.join(' ')}`);
check(bundle.includes('this.error=Error("usage logging disabled by ID Photo Booth")') && !bundle.includes('this.flush()},6e4)'),
  'bundle usage logger is patched off (tools/patch-mediapipe.mjs)');

// 4. The wasm glue's URLs are all in comments; its only fetches load the wasm the page points it at.
const glue = read('vendor/mediapipe/wasm/vision_wasm_internal.js');
const code = glue.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
check(!/https?:\/\//.test(code), 'wasm glue has no URLs outside comments');

console.log(fails.length ? `\n${fails.length} failed` : '\nall privacy checks passed');
process.exit(fails.length ? 1 : 0);
