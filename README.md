# ID Photo Booth

Take, check and crop a passport-style photo in your browser. It is a static web page that you can install as an
app (PWA) and use offline. It is not affiliated with ICA or any government agency.

## Using it

1. Pick a photo size:
   - SG passport / IC digital upload, 400 × 514 px
   - a generic 35 × 45 mm card photo
   - a custom size
2. Press **Start camera**, or use **Choose photo** to bring in a photo you already took.
3. Line your face up with the outline. Each check shows an icon, a word (OK, Check or Fix) and, when
   something is wrong, how to fix it. The first thing to fix also shows on the photo. The checks cover:
   - the background
   - the light on your face
   - exposure
   - head size, centring and tilt
   - whether your eyes are open
4. Press **Take photo**, which uses a 3-second timer. Then set the crop with the zoom slider and by dragging.
   The face checks update as you move the crop.
5. Press **Make the 400 × 514 JPEG** (the label follows the size). Every check runs again on the
   final image. You get a JPEG at the chosen size with its dpi set, and a list of any checks that still warn.
   Save it with **Download photo**.

To run it locally, serve the folder, because browsers block the camera on `file://`:

```bash
python3 -m http.server 8765 --bind 127.0.0.1   # then open http://127.0.0.1:8765/
```

## Privacy

**No photo leaves your device.** The camera image, the loaded photo and the JPEG exist only as canvases and
`blob:` URLs inside the page. The only way out is the download link, and only when you press it. Here is what
makes that true:

- **The CSP blocks other sites.** The page's Content-Security-Policy is `default-src 'none'` with
  `connect-src 'self'` and `form-action 'none'`. Every other directive allows only `'self'`, `blob:` or
  `mediastream:`. The browser therefore refuses requests, form posts and embeds to any other site.
- **The app makes no network calls.** `app.js` has no `fetch`, XHR, `sendBeacon`, WebSocket or share call.
  The service worker only answers same-origin GET requests for the app's own files.
- **Face detection runs inside the page.** MediaPipe Face Landmarker runs as WebAssembly in the page, and its
  files are served from this site under `vendor/`. Upstream, it sends usage statistics (not images) to Google
  once a minute. That logger is patched off by `tools/patch-mediapipe.mjs`, and the CSP would block it anyway.
  [THIRD_PARTY.md](THIRD_PARTY.md) has the details.
- **A script checks all of this.** `node tools/check-privacy.mjs` asserts each point above. It fails when run
  against the unpatched upstream bundle.

The claim covers this app's code. It does not cover browser extensions, which can read any page, or what
happens to the file after you save it.

## Limits

- **It helps; it doesn't decide.** Passing every check does not mean an agency will accept the photo. Check the
  current rules of whoever asked for it.
- **The size presets have different sources.** The 400 × 514 px SG size is from ICA's photo guidelines page,
  checked 17 Dec 2026. The 300 dpi tag is a common print default; it is not from ICA.
- **Some things are not checked at all:**
  - looking sideways, up or down
  - expression and an open mouth
  - glare on glasses
  - hair over the eyes
  - hats
  - sharpness
- **The checks are heuristics.** Each one has a warning band, and the known misses are listed under Evals.
- **The first face check downloads about 19 MB** from this site. It is cached after that. Detection runs on
  the CPU, so slow phones update the face checks less often.

## Evals

The checks are scored offline against labelled images, without a browser. Every image is a synthetic drawing
(`evals/make_synthetic.py`) or an AI-generated fictional person (`evals/images-ai`, with C2PA provenance). The
runner refuses any image or fixture that is not labelled `fictional`. There are no photos of real people.

```bash
# Needs Node 20+ and Python 3 with pillow; make_landmarks.py also needs mediapipe==1.4.0.
cd evals
python prep.py images images-ai raw                   # downscale to the page's probe size
node run.mjs                                          # exits 1 on a new mismatch
python make_landmarks.py images images-ai landmarks   # only after changing the images or MediaPipe
```

- **Photo checks (background, light, exposure).** `run.mjs` lifts `scoreFrame()` out of `app.js` and runs it
  on the prepared pixels.
  - Results: background 28/31, light 25/27, exposure 27/28.
  - The six accepted misses are listed in `evals/known-misses.txt`.
- **Face checks.** `make_landmarks.py` runs the same model version as the page (Python `mediapipe` 1.4.0, on
  the CPU) over the images. It also runs it over variants whose expected result follows from how they were
  made:
  - shifted off centre
  - shrunk
  - enlarged
  - rotated 14°
  - eyes painted shut
  - two people
  - wall only

  `run.mjs` then runs the page's own `scoreFace()` on those landmarks. Results: faces 61/61, size 19/19,
  centre 15/15, tilt 14/14, eyes 14/14. The fixtures are deterministic: two runs produce the same sha256.
- **Not covered by the evals:**
  - the browser's WebAssembly output (same version, but not compared against Python)
  - live video, real cameras and real lighting
  - the warning bands for half-closed eyes and for an eye line that is too high or too low
  - glasses glare, expression and sideways turn

  [TESTING.md](TESTING.md) lists the device tests that cover these gaps.

## Licence

Apache License 2.0; see [LICENSE](LICENSE). MediaPipe (Apache-2.0) and its model are vendored under `vendor/`.
See [THIRD_PARTY.md](THIRD_PARTY.md) and `vendor/mediapipe/NOTICE`.
