(() => {
  // Output presets. The SG size is from ICA's photo guidelines page (ica.gov.sg/photo-guidelines, checked 17 Dec 2026),
  // which gives 400 x 514 px for e-Service uploads but no dpi; the 300 dpi tag is a common print default, not from ICA.
  const PRESETS = {
    sg: { w: 400, h: 514, dpi: 300, name: 'SG passport-IC 400x514',
      note: '400 × 514 px is from ICA’s photo guidelines (checked 17 Dec 2026). The 300 dpi tag is a print default, not from ICA.' },
    card: { w: 413, h: 531, dpi: 300, name: 'Staff card 35x45mm',
      note: '35 × 45 mm at 300 dpi (413 × 531 px). Check the size your organisation asks for.' },
    custom: { w: 400, h: 514, dpi: 300, name: 'Photo', note: '' },
  };
  let OUT_W = 400, OUT_H = 514, AR = OUT_W / OUT_H, DPI = 300, preset = PRESETS.sg;
  // Guide geometry as fractions of the crop frame height (top = 0).
  // headAR = head width / crown-to-chin height (about 0.75 for adults, hair included).
  const G = { crown: 0.10, chin: 0.72, eyeTop: 0.37, eyeBot: 0.47, faceW: 0.36, headAR: 0.76 };

  const $ = id => document.getElementById(id);
  const live = $('live'), lctx = live.getContext('2d');
  const edit = $('edit'), ectx = edit.getContext('2d');
  const probe = document.createElement('canvas'); probe.width = 160; probe.height = 90;
  const pctx = probe.getContext('2d', { willReadFrequently: true });
  const shot = document.createElement('canvas'); const sctx = shot.getContext('2d');
  const video = document.createElement('video'); video.playsInline = true; video.muted = true;

  let stream = null, rafId = 0, lastProbe = 0;
  // Crop in shot pixel coordinates.
  let crop = { cx: 0, cy: 0, h: 0 };
  let baseH = 0;

  function frameRect(w, h) {
    let fh = h * 0.92, fw = fh * AR;
    if (fw > w * 0.92) { fw = w * 0.92; fh = fw / AR; }
    return { x: (w - fw) / 2, y: (h - fh) / 2, w: fw, h: fh };
  }

  const clampInt = (v, lo, hi, dflt) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };

  function applyPreset() {
    const key = (document.querySelector('input[name=preset]:checked') || {}).value;
    preset = PRESETS[key] || PRESETS.sg;
    $('customBox').classList.toggle('hidden', key !== 'custom');
    if (key === 'custom') {
      OUT_W = clampInt($('cW').value, 100, 4000, 400); OUT_H = clampInt($('cH').value, 100, 4000, 514);
      DPI = clampInt($('cDpi').value, 72, 1200, 300);
    } else { OUT_W = preset.w; OUT_H = preset.h; DPI = preset.dpi; }
    AR = OUT_W / OUT_H;
    $('presetNote').textContent = preset.note || ('JPEG, ' + OUT_W + ' × ' + OUT_H + ' px, ' + DPI + ' dpi.');
    $('exportBtn').textContent = 'Make the ' + OUT_W + ' × ' + OUT_H + ' JPEG';
    for (const el of document.querySelectorAll('.tag')) el.textContent = OUT_W + ' × ' + OUT_H + ' px';
    if (!$('editWrap').classList.contains('hidden')) {
      baseH = Math.min(frameRect(shot.width, shot.height).h, shot.height, shot.width / AR);
      crop.h = baseH / parseFloat($('zoom').value);
      $('result').classList.add('hidden');
      renderEdit();
    } else if (!stream) idle();
  }

  // Canvas pixels per CSS pixel. The canvas letterboxes when its height is capped (object-fit: contain).
  const cssScale = c => Math.max(c.width / (c.clientWidth || 360), c.height / (c.clientHeight || Infinity));

  function drawGuides(ctx, r, W, H) {
    const px = cssScale(ctx.canvas); // lines keep their width on screen whatever the camera resolution
    // Every line gets a dark edge under it, so it shows against a white wall as well as a dark room.
    const ink = (w, c) => { ctx.lineWidth = (w + 2) * px; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.stroke(); ctx.lineWidth = w * px; ctx.strokeStyle = c; ctx.stroke(); };
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.rect(r.x, r.y, r.w, r.h); ctx.fill('evenodd');
    ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ink(2, '#ffffff');
    // Eye band
    ctx.fillStyle = 'rgba(122,168,255,0.22)';
    ctx.fillRect(r.x, r.y + r.h * G.eyeTop, r.w, r.h * (G.eyeBot - G.eyeTop));
    // Crown, chin and centre lines
    ctx.setLineDash([6 * px, 6 * px]); ctx.beginPath();
    for (const f of [G.crown, G.chin]) { ctx.moveTo(r.x, r.y + r.h * f); ctx.lineTo(r.x + r.w, r.y + r.h * f); }
    ctx.moveTo(r.x + r.w / 2, r.y); ctx.lineTo(r.x + r.w / 2, r.y + r.h);
    ink(1, '#ffffff'); ctx.setLineDash([]);
    // Head outline: rounded crown, widest at the cheekbones, tapering jaw to the chin.
    const cx = r.x + r.w / 2, y0 = r.y + r.h * G.crown, y1 = r.y + r.h * G.chin, hh = y1 - y0, hw = hh * G.headAR;
    ctx.beginPath();
    for (const s of [1, -1]) {
      ctx.moveTo(cx, y1);
      ctx.bezierCurveTo(cx + s * 0.14 * hw, y1, cx + s * 0.28 * hw, y1 - 0.06 * hh, cx + s * 0.36 * hw, y1 - 0.20 * hh); // chin to jaw
      ctx.bezierCurveTo(cx + s * 0.44 * hw, y1 - 0.32 * hh, cx + s * 0.50 * hw, y0 + 0.58 * hh, cx + s * 0.50 * hw, y0 + 0.42 * hh); // jaw to cheekbone
      ctx.bezierCurveTo(cx + s * 0.50 * hw, y0 + 0.14 * hh, cx + s * 0.28 * hw, y0, cx, y0); // cheekbone to crown
    }
    ink(3, '#7CFFB0');
    // Shoulder hint
    ctx.beginPath();
    ctx.moveTo(r.x + r.w * 0.06, r.y + r.h);
    ctx.quadraticCurveTo(r.x + r.w * 0.12, r.y + r.h * 0.84, r.x + r.w * 0.36, r.y + r.h * 0.80);
    ctx.moveTo(r.x + r.w * 0.94, r.y + r.h);
    ctx.quadraticCurveTo(r.x + r.w * 0.88, r.y + r.h * 0.84, r.x + r.w * 0.64, r.y + r.h * 0.80);
    ink(2, 'rgba(124,255,176,0.75)');
    ctx.restore();
  }

  // A check message is "Label: status. Fix hint". Each row shows an icon and a word for the level (never colour
  // alone), then the label and status, with the hint on its own line.
  const LVL = { ok: ['i-ok', 'OK'], warn: ['i-warn', 'Check'], bad: ['i-bad', 'Fix'], '': ['i-wait', ''] };
  const newRow = id => { const li = $('rowT').content.firstElementChild.cloneNode(true); if (id) li.id = id; return li; };
  const setIcon = (el, level) => el.querySelector('use').setAttribute('href', '#' + LVL[level][0]);
  function fillRow(li, level, text) {
    if (li.dataset.k === level + text) return;
    li.dataset.k = level + text; li.className = level;
    const c = text.indexOf(': '), rest = c < 0 ? text : text.slice(c + 2), d = rest.indexOf('. ');
    setIcon(li, level);
    li.querySelector('b').textContent = c < 0 ? '' : text.slice(0, c);
    li.querySelector('.ckm').textContent = d < 0 ? rest : rest.slice(0, d);
    li.querySelector('.lvl').textContent = LVL[level][1];
    li.querySelector('.ckf').textContent = d < 0 ? '' : rest.slice(d + 2);
    if (li.id) sumLive();
  }
  function setSum(el, level, text) { el.className = 'sum ' + level + (text ? '' : ' hidden'); setIcon(el, level); el.lastElementChild.textContent = text; }
  // One line on the photo itself: the first thing to fix, since the full list is below the photo on a phone.
  // The camera view sums every check but the camera row; the crop view sums the face checks, the only ones
  // that follow the crop before the JPEG is made.
  function sumLive() {
    for (const [id, from, all] of [['liveSum', 1, 'All checks passed'], ['editSum', 4, 'Face checks passed']]) {
      const rows = [...$('liveChecks').children].slice(from), pick = l => rows.filter(r => r.className === l);
      const bad = pick('bad'), warn = pick('warn'), first = bad[0] || warn[0], more = bad.length + warn.length - 1;
      const text = first ? first.querySelector('b').textContent + ': ' + (first.querySelector('.ckf').textContent || first.querySelector('.ckm').textContent) + (more ? ' (+' + more + ' more)' : '')
        : rows.length && pick('ok').length === rows.length ? all : '';
      setSum($(id), !text ? '' : bad.length ? 'bad' : warn.length ? 'warn' : 'ok', text);
    }
  }
  function setCheck(id, level, text) { fillRow($(id), level, text); }
  for (const [id, text] of [['ckCam', 'Camera: not started'], ['ckBg', 'Background: waiting'], ['ckLight', 'Lighting on face: waiting'],
    ['ckExpo', 'Exposure: waiting'], ['ckFace', 'Face checks: waiting'], ['ckSize', 'Head size: waiting'],
    ['ckCentre', 'Centring: waiting'], ['ckTilt', 'Head tilt: waiting'], ['ckEyes', 'Eyes: waiting']]) {
    $('liveChecks').appendChild(newRow(id)); setCheck(id, '', text);
  }

  // On-device face checks: MediaPipe Face Landmarker, served from this site's vendor/mediapipe (see THIRD_PARTY.md).
  // It loads on first use and runs on the CPU in this page's WebAssembly; frames are not sent anywhere.
  const MP = 'vendor/mediapipe/', FACE_CK = { faces: ['ckFace', 'Face'], size: ['ckSize', 'Head size'],
    centre: ['ckCentre', 'Centring'], tilt: ['ckTilt', 'Head tilt'], eyes: ['ckEyes', 'Eyes'] };
  const fcan = document.createElement('canvas'), fctx = fcan.getContext('2d', { willReadFrequently: true });
  let landmarker = null, lmLoad = null, lastFace = 0, faceTimer = 0;
  function loadLandmarker() {
    if (lmLoad) return lmLoad;
    setCheck('ckFace', '', 'Face checks: loading (about 19 MB, first time only)');
    const abs = p => new URL(MP + p, location.href).href;
    lmLoad = import('./' + MP + 'vision_bundle.mjs')
      .then(({ FaceLandmarker }) => FaceLandmarker.createFromOptions(
        { wasmLoaderPath: abs('wasm/vision_wasm_internal.js'), wasmBinaryPath: abs('wasm/vision_wasm_internal.wasm') },
        { baseOptions: { modelAssetPath: abs('face_landmarker.task'), delegate: 'CPU' },
          runningMode: 'IMAGE', numFaces: 2, outputFaceBlendshapes: true }))
      .then(l => { landmarker = l; setCheck('ckFace', '', 'Face checks: ready'); return l; })
      .catch(e => {
        setCheck('ckFace', 'warn', 'Face checks: not available in this browser. Check head size, centring and eyes yourself (' + (e && e.message || e) + ')');
        return null;
      });
    return lmLoad;
  }

  // Detects faces in frame R of src (sw x sh source pixels), redrawn at 400 px wide like the eval fixtures.
  function analyseFace(src, sw, sh, R) {
    if (!landmarker) return null;
    fcan.width = 400; fcan.height = Math.round(400 / AR);
    fctx.fillStyle = '#ffffff'; fctx.fillRect(0, 0, fcan.width, fcan.height);
    const k = fcan.width / R.w, x0 = Math.max(0, R.x), y0 = Math.max(0, R.y);
    const x1 = Math.min(sw, R.x + R.w), y1 = Math.min(sh, R.y + R.h);
    if (x1 > x0 && y1 > y0) fctx.drawImage(src, x0, y0, x1 - x0, y1 - y0, (x0 - R.x) * k, (y0 - R.y) * k, (x1 - x0) * k, (y1 - y0) * k);
    let res;
    try { res = landmarker.detect(fcan); } catch (e) { return null; }
    const faces = res.faceLandmarks.map((pts, i) => {
      const bs = ((res.faceBlendshapes || [])[i] || { categories: [] }).categories, sc = n => (bs.find(c => c.categoryName === n) || {}).score;
      return { lm: pts.map(p => [p.x, p.y]), blink: [sc('eyeBlinkLeft'), sc('eyeBlinkRight')] };
    });
    const s = scoreFace(faces, fcan.width, fcan.height, { x: 0, y: 0, w: fcan.width, h: fcan.height }, G);
    for (const [key, [id, label]] of Object.entries(FACE_CK)) {
      if (s[key]) setCheck(id, s[key][0], s[key][1]); else setCheck(id, '', label + ': needs one face in view');
    }
    return s;
  }
  function faceSoon(fn) { clearTimeout(faceTimer); faceTimer = setTimeout(fn, 250); }

  // BEGIN-CHECKS (pure: tested by evals/run.mjs)
  // Share of pixels in a box that are white wall, light-neutral wall, or neither; plus clipping counts.
  function classify(data, W, H, x0, y0, x1, y1) {
    let n = 0, white = 0, light = 0, sumS = 0, sumL = 0, lo = 0, hi = 0;
    for (let y = Math.max(0, y0 | 0); y < Math.min(H, Math.ceil(y1)); y++) {
      for (let x = Math.max(0, x0 | 0); x < Math.min(W, Math.ceil(x1)); x++) {
        const i = (y * W + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
        const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const mx = Math.max(r, g, b), S = mx === 0 ? 0 : (mx - Math.min(r, g, b)) / mx;
        if (L > 200 && S < 0.12) white++; else if (L > 160 && S < 0.15) light++;
        if (L < 25) lo++; if (L > 245) hi++;
        sumS += S; sumL += L; n++;
      }
    }
    n = Math.max(1, n);
    return { n, white: white / n, light: light / n, S: sumS / n, L: sumL / n, lo: lo / n, hi: hi / n };
  }

  function merge(parts) {
    const n = parts.reduce((a, p) => a + p.n, 0) || 1, f = k => parts.reduce((a, p) => a + p[k] * p.n, 0) / n;
    return { n, white: f('white'), light: f('light'), S: f('S'), L: f('L'), lo: f('lo'), hi: f('hi') };
  }

  // d: RGBA pixels (W x H); R: crop frame in those pixel coordinates.
  function scoreFrame(d, W, H, R, G) {
    const out = {};
    // Background: the outer corners of the frame (outer 15% wide, top 35% tall) plus the strip above the crown.
    const sw = R.w * 0.15, sh = R.h * 0.35, top = R.h * G.crown * 0.8;
    const bg = merge([
      classify(d, W, H, R.x, R.y, R.x + sw, R.y + sh),
      classify(d, W, H, R.x + R.w - sw, R.y, R.x + R.w, R.y + sh),
      classify(d, W, H, R.x + sw, R.y, R.x + R.w - sw, R.y + top),
    ]);
    if (bg.white >= 0.85) out.bg = ['ok', 'Background: white and plain'];
    else if (bg.S >= 0.18) out.bg = ['bad', 'Background: not neutral. Use a white wall'];
    else if (bg.white + bg.light >= 0.85) out.bg = ['warn', 'Background: light but greyish. Add light on the wall, or raise Brightness later'];
    else if (bg.white + bg.light >= 0.6) out.bg = ['warn', 'Background: something in the corners (hair, a shadow or an object). Centre yourself and clear the wall'];
    else out.bg = ['bad', 'Background: too dark or busy. Use a plain white wall, lit evenly'];
    // Face lighting: compare left and right halves of the face area (eye band to chin).
    const fx = R.x + R.w * (0.5 - G.faceW / 2), fy = R.y + R.h * G.eyeTop, fw = R.w * G.faceW, fh = R.h * (G.chin - G.eyeTop);
    const L = classify(d, W, H, fx, fy, fx + fw / 2, fy + fh);
    const Rr = classify(d, W, H, fx + fw / 2, fy, fx + fw, fy + fh);
    const diff = Math.abs(L.L - Rr.L) / Math.max(1, Math.max(L.L, Rr.L));
    if (diff < 0.12) out.light = ['ok', 'Lighting on face: even'];
    else if (diff < 0.22) out.light = ['warn', 'Lighting on face: one side darker. Turn towards the light'];
    else out.light = ['bad', 'Lighting on face: strong shadow on one side. Face the light'];
    // Exposure: judged from the wall and from clipped pixels, not from skin tone.
    const face = merge([L, Rr]);
    const wallDark = bg.S < 0.18 && bg.L < 150;
    if (face.hi > 0.25) out.expo = ['bad', 'Exposure: face washed out. Soften the light'];
    else if (face.lo > 0.30) out.expo = ['bad', 'Exposure: face too dark. Add front light'];
    else if (bg.L > 180 && face.L < 0.2 * bg.L) out.expo = ['bad', 'Exposure: face much darker than the background (light behind you?). Face the light'];
    else if (wallDark && face.L < 60) out.expo = ['bad', 'Exposure: whole photo too dark. Add light'];
    else if (wallDark && face.L < 90) out.expo = ['warn', 'Exposure: photo looks dark (or the wall is grey). Add light'];
    else if (face.hi > 0.10) out.expo = ['warn', 'Exposure: some highlights blown out. Soften the light'];
    else out.expo = ['ok', 'Exposure: good'];
    out.m = { bgWhite: bg.white, bgLight: bg.light, bgS: bg.S, bgL: bg.L, diff, faceL: face.L, faceHi: face.hi, faceLo: face.lo };
    return out;
  }

  // faces: Face Landmarker results, each { lm: { index: [x, y] } normalised to the W x H image, blink: [l, r] }.
  // Only these mesh indices are read: 10 top of forehead, 152 chin, 234/454 face sides, 468/473 iris centres,
  // 33/133 + 159/145 and 362/263 + 386/374 eye corners and lids.
  function scoreFace(faces, W, H, R, G) {
    const out = {};
    if (!faces || faces.length === 0) { out.faces = ['bad', 'Face: none found. Face the camera, in good light']; return out; }
    if (faces.length > 1) { out.faces = ['bad', 'Face: more than one person in view. Only you should be in the photo']; return out; }
    out.faces = ['ok', 'Face: one person'];
    const f = faces[0], p = k => [(f.lm[k][0] * W - R.x) / R.w, (f.lm[k][1] * H - R.y) / R.h]; // frame fractions
    const dist = (a, b) => Math.hypot((a[0] - b[0]) * R.w, (a[1] - b[1]) * R.h);
    // Size: forehead-to-chin is about 0.76 of crown-to-chin (hair excluded), so compare it with the guide oval.
    const want = 0.76 * (G.chin - G.crown), size = (p(152)[1] - p(10)[1]) / want;
    if (size >= 0.8 && size <= 1.2) out.size = ['ok', 'Head size: good'];
    else if (size >= 0.7 && size <= 1.3) out.size = ['warn', size < 1 ? 'Head size: a little small. Move closer' : 'Head size: a little big. Move back'];
    else out.size = ['bad', size < 1 ? 'Head size: too small. Move closer or zoom in' : 'Head size: too big. Move back or zoom out'];
    // Centring: midpoint of the face sides against the centre line; eye line against the shaded band.
    const dx = (p(234)[0] + p(454)[0]) / 2 - 0.5, eyeY = (p(468)[1] + p(473)[1]) / 2;
    const highLow = eyeY < G.eyeTop - 0.05 ? 'eyes above the band. Move the photo up' : eyeY > G.eyeBot + 0.03 ? 'eyes below the band. Move the photo down' : '';
    if (Math.abs(dx) > 0.09) out.centre = ['bad', 'Centring: face is off to one side. Line your nose up with the centre line'];
    else if (Math.abs(dx) > 0.05) out.centre = ['warn', 'Centring: face slightly off centre. Move to the centre line'];
    else if (highLow) out.centre = ['warn', 'Centring: ' + highLow];
    else out.centre = ['ok', 'Centring: good'];
    // Tilt: angle of the line between the iris centres.
    const a = p(468), b = p(473), tilt = Math.abs(Math.atan2((b[1] - a[1]) * R.h, (b[0] - a[0]) * R.w) * 180 / Math.PI);
    const roll = Math.min(tilt, 180 - tilt);
    if (roll <= 4) out.tilt = ['ok', 'Head tilt: level'];
    else if (roll <= 8) out.tilt = ['warn', 'Head tilt: slightly tilted. Level your head'];
    else out.tilt = ['bad', 'Head tilt: tilted. Keep your head straight'];
    // Eyes open: lid gap over eye width (both eyes), backed up by the model's blink scores.
    const ear = (dist(p(159), p(145)) / dist(p(33), p(133)) + dist(p(386), p(374)) / dist(p(362), p(263))) / 2;
    const blink = Math.max(f.blink?.[0] ?? 0, f.blink?.[1] ?? 0);
    if (ear < 0.22 || blink > 0.5) out.eyes = ['bad', 'Eyes: closed or nearly closed. Keep them open'];
    else if (ear < 0.26) out.eyes = ['warn', 'Eyes: look half-closed. Open them a little wider'];
    else out.eyes = ['ok', 'Eyes: open'];
    out.m = { size, dx, eyeY, roll, ear, blink };
    return out;
  }
  // END-CHECKS

  function analyse(src, sw, sh, r) {
    // r is in source pixel coordinates (unmirrored). Keep the source aspect ratio in the probe.
    probe.width = 160; probe.height = Math.max(1, Math.round(160 * sh / sw));
    pctx.drawImage(src, 0, 0, sw, sh, 0, 0, probe.width, probe.height);
    const d = pctx.getImageData(0, 0, probe.width, probe.height).data;
    const k = probe.width / sw;
    const s = scoreFrame(d, probe.width, probe.height, { x: r.x * k, y: r.y * k, w: r.w * k, h: r.h * k }, G);
    setCheck('ckBg', s.bg[0], s.bg[1]);
    setCheck('ckLight', s.light[0], s.light[1]);
    setCheck('ckExpo', s.expo[0], s.expo[1]);
    return s;
  }

  function loop(t) {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (vw && vh) {
      if (live.width !== vw || live.height !== vh) { live.width = vw; live.height = vh; }
      lctx.save(); lctx.translate(vw, 0); lctx.scale(-1, 1); lctx.drawImage(video, 0, 0, vw, vh); lctx.restore();
      const r = frameRect(vw, vh);
      drawGuides(lctx, r, vw, vh);
      if (t - lastProbe > 300) { lastProbe = t; analyse(video, vw, vh, r); } // frame is centred, so mirroring doesn't move it
      else if (landmarker && t - lastFace > 500) { lastFace = t; analyseFace(video, vw, vh, r); }
    }
    rafId = requestAnimationFrame(loop);
  }

  async function startCam() {
    $('camErr').classList.add('hidden');
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      video.srcObject = stream; await video.play();
      setCheck('ckCam', 'ok', 'Camera: on, ' + video.videoWidth + ' × ' + video.videoHeight);
      const hadFocus = document.activeElement === $('startBtn');
      $('startBtn').classList.add('hidden'); $('snapBtn').classList.remove('hidden'); $('snapBtn').disabled = false;
      if (hadFocus) $('snapBtn').focus();
      loadLandmarker();
      cancelAnimationFrame(rafId); rafId = requestAnimationFrame(loop);
    } catch (e) {
      const el = $('camErr'); el.classList.remove('hidden');
      el.textContent = 'Could not open the camera (' + (e && e.name || e) + '). Allow camera access for this page, or use Choose photo.'
        + (location.protocol === 'file:' ? ' Browsers block the camera on file:// pages; see the README to serve this folder.' : '');
      setCheck('ckCam', 'bad', 'Camera: blocked or unavailable. Allow camera access, or use Choose photo');
    }
  }

  function stopCam() {
    cancelAnimationFrame(rafId);
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    $('startBtn').classList.remove('hidden'); $('snapBtn').classList.add('hidden');
    setCheck('ckCam', '', 'Camera: off');
  }

  function snap() {
    $('snapBtn').disabled = true;
    const cd = $('countdown'); cd.classList.remove('hidden');
    let n = 3; cd.textContent = n;
    const iv = setInterval(() => {
      n--;
      if (n > 0) { cd.textContent = n; return; }
      clearInterval(iv); cd.classList.add('hidden');
      const vw = video.videoWidth, vh = video.videoHeight;
      shot.width = vw; shot.height = vh;
      sctx.drawImage(video, 0, 0, vw, vh); // unmirrored: how others see you
      stopCam();
      openEditor();
    }, 1000);
  }

  function loadFile(file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      shot.width = img.naturalWidth; shot.height = img.naturalHeight;
      sctx.drawImage(img, 0, 0); URL.revokeObjectURL(url);
      stopCam(); openEditor();
    };
    img.onerror = () => { URL.revokeObjectURL(url); alert('Could not read that image.'); };
    img.src = url;
  }

  function openEditor() {
    $('liveWrap').classList.add('hidden'); $('editWrap').classList.remove('hidden'); $('result').classList.add('hidden');
    const r = frameRect(shot.width, shot.height);
    baseH = Math.min(r.h, shot.height, shot.width / AR);
    crop = { cx: shot.width / 2, cy: shot.height / 2, h: baseH };
    $('zoom').value = 1; $('bright').value = 1; $('contrast').value = 1;
    edit.width = shot.width; edit.height = shot.height;
    renderEdit();
    loadLandmarker().then(() => renderEdit());
  }

  function cropRect() {
    const h = crop.h, w = h * AR;
    return { x: crop.cx - w / 2, y: crop.cy - h / 2, w, h };
  }

  function filterStr() { return 'brightness(' + $('bright').value + ') contrast(' + $('contrast').value + ')'; }

  function renderEdit() {
    ectx.save(); ectx.filter = filterStr();
    ectx.fillStyle = '#000'; ectx.fillRect(0, 0, edit.width, edit.height);
    ectx.drawImage(shot, 0, 0); ectx.restore();
    const r = cropRect();
    drawGuides(ectx, r, edit.width, edit.height);
    if (landmarker) faceSoon(() => analyseFace(shot, shot.width, shot.height, cropRect()));
  }

  // Drag to pan the crop (moving the photo under the frame).
  let drag = null;
  edit.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, cx: crop.cx, cy: crop.cy }; edit.setPointerCapture(e.pointerId); });
  edit.addEventListener('pointermove', e => {
    if (!drag) return;
    const k = cssScale(edit);
    crop.cx = drag.cx - (e.clientX - drag.x) * k;
    crop.cy = drag.cy - (e.clientY - drag.y) * k;
    renderEdit();
  });
  edit.addEventListener('pointerup', () => { drag = null; });
  edit.addEventListener('pointercancel', () => { drag = null; });
  $('zoom').addEventListener('input', () => { crop.h = baseH / parseFloat($('zoom').value); renderEdit(); });
  $('bright').addEventListener('input', renderEdit);
  $('contrast').addEventListener('input', renderEdit);

  // Set JFIF density to dpi x dpi (insert an APP0 segment if the encoder omitted one).
  function setDpi(buf, dpi) {
    let u = new Uint8Array(buf);
    const isJfif = u[2] === 0xFF && u[3] === 0xE0 && u[6] === 0x4A && u[7] === 0x46 && u[8] === 0x49 && u[9] === 0x46 && u[10] === 0;
    if (!isJfif) {
      const app0 = new Uint8Array([0xFF,0xE0,0x00,0x10,0x4A,0x46,0x49,0x46,0x00,0x01,0x01,0,0,0,0,0,0,0]);
      const out = new Uint8Array(u.length + app0.length);
      out.set(u.subarray(0, 2), 0); out.set(app0, 2); out.set(u.subarray(2), 2 + app0.length);
      u = out;
    }
    u[13] = 1; u[14] = dpi >> 8; u[15] = dpi & 255; u[16] = dpi >> 8; u[17] = dpi & 255;
    return u;
  }

  async function exportJpeg() {
    const out = document.createElement('canvas'); out.width = OUT_W; out.height = OUT_H;
    const o = out.getContext('2d');
    o.fillStyle = '#ffffff'; o.fillRect(0, 0, OUT_W, OUT_H);
    o.imageSmoothingQuality = 'high';
    o.filter = filterStr();
    const r = cropRect();
    o.drawImage(shot, r.x, r.y, r.w, r.h, 0, 0, OUT_W, OUT_H);
    o.filter = 'none';
    const blob = await new Promise(res => out.toBlob(res, 'image/jpeg', 0.95));
    const bytes = setDpi(await blob.arrayBuffer(), DPI);
    const file = new Blob([bytes], { type: 'image/jpeg' });
    const url = URL.createObjectURL(file);
    $('outImg').src = url;
    const d = new Date(), pad = n => String(n).padStart(2, '0');
    const stamp = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    const a = $('dlLink'); a.href = url; a.download = (preset === PRESETS.custom ? 'Photo ' + OUT_W + 'x' + OUT_H : preset.name) + ' (' + stamp + ').jpg';
    // Run every check again on the exported image.
    pctx.clearRect(0, 0, probe.width, probe.height);
    const photo = analyse(out, OUT_W, OUT_H, { x: 0, y: 0, w: OUT_W, h: OUT_H });
    const face = analyseFace(out, OUT_W, OUT_H, { x: 0, y: 0, w: OUT_W, h: OUT_H });
    const inside = r.x >= 0 && r.y >= 0 && r.x + r.w <= shot.width && r.y + r.h <= shot.height;
    const list = $('outChecks'); list.replaceChildren();
    const add = (lvl, txt) => { const li = newRow(); fillRow(li, lvl, txt); list.appendChild(li); };
    add('ok', 'File: JPEG, ' + OUT_W + ' × ' + OUT_H + ' px, ' + DPI + ' dpi, ' + (file.size / 1024).toFixed(0) + ' KB');
    add('ok', 'Date: taken ' + stamp + ', so within 3 months');
    add(inside ? 'ok' : 'warn', inside ? 'Crop: inside the photo' : 'Crop: goes past the photo edge, which leaves a white strip. Zoom in or move the photo');
    for (const key of ['bg', 'light', 'expo']) add(photo[key][0], photo[key][1]);
    if (face) for (const key of Object.keys(FACE_CK)) if (face[key]) add(face[key][0], face[key][1]);
    if (!face) add('warn', 'Face checks: did not run. Check head size, centring and eyes yourself');
    const lv = [...list.children].map(li => li.className), nb = lv.filter(l => l === 'bad').length, nw = lv.filter(l => l === 'warn').length;
    setSum($('outSum'), nb ? 'bad' : nw ? 'warn' : 'ok',
      nb || nw ? [nb && nb + ' to fix', nw && nw + ' to check'].filter(Boolean).join(', ') : 'All checks passed');
    $('result').classList.remove('hidden');
    $('result').scrollIntoView();
  }

  $('startBtn').addEventListener('click', startCam);
  $('snapBtn').addEventListener('click', snap);
  $('fileIn').addEventListener('change', e => loadFile(e.target.files[0]));
  $('retakeBtn').addEventListener('click', () => {
    $('editWrap').classList.add('hidden'); $('liveWrap').classList.remove('hidden');
    lctx.clearRect(0, 0, live.width, live.height);
    startCam();
  });
  $('exportBtn').addEventListener('click', exportJpeg);
  for (const el of document.querySelectorAll('input[name=preset], #cW, #cH, #cDpi')) el.addEventListener('change', applyPreset);

  // Idle frame so the guides show before the camera starts.
  function idle() {
    const tall = !matchMedia('(min-width: 860px)').matches; // a portrait frame on phones, so the guide is not tiny
    live.width = tall ? 720 : 1280; live.height = tall ? 960 : 720;
    lctx.fillStyle = '#222'; lctx.fillRect(0, 0, live.width, live.height);
    drawGuides(lctx, frameRect(live.width, live.height), live.width, live.height);
  }
  applyPreset();

  // Offline support: the worker only caches this app's own files (see sw.js).
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
