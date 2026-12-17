// Disables the usage logger in the vendored MediaPipe vision bundle (see THIRD_PARTY.md).
// Upstream, every task starts a logger that POSTs usage stats to https://odml.pa.googleapis.com/v1/log once a minute.
// The page's CSP (connect-src 'self') would block that request anyway; this patch means it is never attempted.
// The logger is marked as already failed, which is the state upstream enters after a failed send: it stops
// collecting entries and never sends. Run from the repo root: node tools/patch-mediapipe.mjs
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = 'vendor/mediapipe/vision_bundle.mjs';
const UPSTREAM = '17897aaa970254b67480e15e574a07eefff881b837e64e686e0b09ccd1db80e6'; // @mediapipe/tasks-vision 1.4.0
const PATCHED = 'c23d5e9b653b1fbf4a01e017a61fa061e58502ca54bf546b5b29320d6893290e';
const FROM = 'this.h=setInterval(()=>{this.flush()},6e4)';
const TO = 'this.h=void 0,this.error=Error("usage logging disabled by ID Photo Booth")';

const sha = b => createHash('sha256').update(b).digest('hex');
const src = readFileSync(FILE, 'utf8');
const h = sha(src);
if (h === PATCHED) { console.log('already patched', h); process.exit(0); }
if (h !== UPSTREAM) throw new Error(`unexpected ${FILE} sha256 ${h}`);
if (src.split(FROM).length !== 2 || !src.includes('https://odml.pa.googleapis.com/v1/log')) throw new Error('logger not found');
const out = src.replace(FROM, TO);
writeFileSync(FILE, out);
console.log('patched', sha(out));
