# Third-party files

Everything under `vendor/` is served from this site. The page loads nothing from any other origin; its CSP
(`default-src 'none'; connect-src 'self'; script-src 'self' 'wasm-unsafe-eval'`) blocks it.

## MediaPipe Tasks Vision 1.4.0 (Apache-2.0)

- Source: npm package `@mediapipe/tasks-vision@1.4.0`, tarball integrity
  `sha512-XWynWyK9Zv9b7EjFt9gIRLe9GYUubpi0r7y8Tsr/4uoharaPxG1SpntU8l0XT47QenylzuvXnjQBzgnuAamc/g==`.
- Licence: Apache License 2.0, copied unchanged as `vendor/mediapipe/LICENSE`, with the package's `NOTICE`.
- Model: `face_landmarker.task` (float16, version 1) from
  `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task`,
  last modified 2023-05-03. Its GCS MD5 matched on download. Licence: Apache License 2.0, as stated in Google's
  upstream model-card PDFs (BlazeFace short-range, Face Mesh V2, Blendshape V2). The
  [litert-community/MediaPipe-FaceLandmarker](https://huggingface.co/litert-community/MediaPipe-FaceLandmarker)
  model card on Hugging Face bundles those PDFs and lists the official file's sha256 `64184e22…0bc9ff`, which
  matches the vendored file byte for byte.

| File | Bytes | sha256 |
|---|---:|---|
| `vendor/mediapipe/vision_bundle.mjs` (patched, see below) | 156,425 | `c23d5e9b653b1fbf4a01e017a61fa061e58502ca54bf546b5b29320d6893290e` |
| ↳ upstream `vision_bundle.mjs` before the patch | 156,393 | `17897aaa970254b67480e15e574a07eefff881b837e64e686e0b09ccd1db80e6` |
| `vendor/mediapipe/wasm/vision_wasm_internal.js` | 336,883 | `6923fb81cd329cc178bf6431810b075a5318ed82d4727ed0c14b99b4657159bb` |
| `vendor/mediapipe/wasm/vision_wasm_internal.wasm` | 14,754,812 | `f576c8eb51efd419e700b13c5802cfb9df1d150e1ada442a73eb1194bb2683e3` |
| `vendor/mediapipe/face_landmarker.task` | 3,758,596 | `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff` |
| `vendor/mediapipe/LICENSE` | 12,331 | `8707eef0533987efc5b155d64761eeb6e20793f50b9bd1a68dad1cf4719d0ed8` |
| `vendor/mediapipe/NOTICE` | 1,385,900 | `cf26ceb88981e82bc120ab362d25dffae7b68662b506ca8629c4635c607bade3` |

Only the files above are vendored: the ES-module bundle, the `vision_wasm_internal` pair that `app.js` points it
at, and the one model. The package's other files (`vision_bundle.cjs`/`.js`, source maps, `vision.d.ts`,
`README.md` and the `vision_wasm_module_internal` pair) are not shipped.

### Patch: usage logging disabled

Upstream, each task created by `vision_bundle.mjs` starts a usage logger that, once a minute, POSTs a
protobuf of task statistics to `https://odml.pa.googleapis.com/v1/log` with an API key read from the wasm.
From the minified code, those statistics are task types, timings and call counts. That was read, not
measured, and the app promises no network traffic at all, so:

1. The CSP has no `connect-src` for that origin, so the browser would refuse the request.
2. `tools/patch-mediapipe.mjs` changes the logger's constructor so it starts in the state upstream enters after
   a failed send (`this.error` set, no timer). In that state it neither queues entries nor sends. The script
   checks the upstream sha256 before patching and is idempotent.

The patch replaces one expression:

```diff
- this.h=setInterval(()=>{this.flush()},6e4)
+ this.h=void 0,this.error=Error("usage logging disabled by ID Photo Booth")
```

### Network code that remains, and why it stays on this origin

| Code | What it fetches | Origin |
|---|---|---|
| bundle `Rh` | `<script src>` for the wasm glue | `vendor/mediapipe/wasm/…` (same origin) |
| glue `fetch(binaryFile)` | the `.wasm` | same origin |
| bundle `fetch(modelAssetPath)` | the `.task` model | same origin |
| glue XHR paths | Emscripten lazy-file and worker paths, unused here | none called |
| bundle logger `fetch` | `odml.pa.googleapis.com` | patched off, and blocked by CSP |

All three URLs are built in `app.js` from `location.href` plus `vendor/mediapipe/`.

## Updating

1. `npm pack @mediapipe/tasks-vision@<version>`, check the integrity, and copy the files listed above.
2. Re-run `node tools/patch-mediapipe.mjs` (update `UPSTREAM`/`PATCHED` after reading the new logger code).
3. Regenerate the landmark fixtures with the matching Python `mediapipe` and re-run the evals (see README).
4. Update this table and bump the service-worker cache name in `sw.js`.
