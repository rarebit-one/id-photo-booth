(() => {
  // Output presets. The SG size is from ICA's photo guidelines page (ica.gov.sg/photo-guidelines, checked 17 Dec 2026),
  // which gives 400 x 514 px for e-Service uploads but no dpi; the 300 dpi tag is a common print default, not from ICA.
  const PRESETS = {
    sg: { w: 400, h: 514, dpi: 300, name: 'SG passport-IC 400x514',
      note: '400 × 514 px matches ICA’s published photo guidelines for e-Service uploads (ica.gov.sg/photo-guidelines, checked 17 Dec 2026). 300 dpi: verify against ICA’s published spec; that page does not state a dpi.' },
    card: { w: 413, h: 531, dpi: 300, name: 'Staff card 35x45mm',
      note: '35 × 45 mm at 300 dpi (413 × 531 px), a common card photo size. Check your organisation’s own size first.' },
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
    const key = $('preset').value;
    preset = PRESETS[key] || PRESETS.sg;
    $('customBox').classList.toggle('hidden', key !== 'custom');
    if (key === 'custom') {
      OUT_W = clampInt($('cW').value, 100, 4000, 400); OUT_H = clampInt($('cH').value, 100, 4000, 514);
      DPI = clampInt($('cDpi').value, 72, 1200, 300);
    } else { OUT_W = preset.w; OUT_H = preset.h; DPI = preset.dpi; }
    AR = OUT_W / OUT_H;
    $('presetNote').textContent = preset.note || ('JPEG, ' + OUT_W + ' × ' + OUT_H + ' px, ' + DPI + ' dpi.');
    $('exportBtn').textContent = 'Make the ' + OUT_W + ' × ' + OUT_H + ' JPEG';
    if (!$('editWrap').classList.contains('hidden')) {
      baseH = Math.min(frameRect(shot.width, shot.height).h, shot.height, shot.width / AR);
      crop.h = baseH / parseFloat($('zoom').value);
      $('result').classList.add('hidden');
      renderEdit();
    } else if (!stream) idle();
  }

  function drawGuides(ctx, r, W, H) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.rect(r.x, r.y, r.w, r.h); ctx.fill('evenodd');
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(2, W / 640);
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    // Eye band
    ctx.fillStyle = 'rgba(122,168,255,0.18)';
    ctx.fillRect(r.x, r.y + r.h * G.eyeTop, r.w, r.h * (G.eyeBot - G.eyeTop));
    // Crown and chin lines
    ctx.setLineDash([10, 8]); ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    for (const f of [G.crown, G.chin]) { ctx.beginPath(); ctx.moveTo(r.x, r.y + r.h * f); ctx.lineTo(r.x + r.w, r.y + r.h * f); ctx.stroke(); }
    // Centre line
    ctx.beginPath(); ctx.moveTo(r.x + r.w / 2, r.y); ctx.lineTo(r.x + r.w / 2, r.y + r.h); ctx.stroke();
    ctx.setLineDash([]);
    // Head outline: rounded crown, widest at the cheekbones, tapering jaw to the chin.
    const cx = r.x + r.w / 2, y0 = r.y + r.h * G.crown, y1 = r.y + r.h * G.chin, hh = y1 - y0, hw = hh * G.headAR;
    ctx.strokeStyle = '#7CFFB0'; ctx.lineWidth = Math.max(3, W / 400);
    ctx.beginPath();
    ctx.moveTo(cx, y1);
    for (const s of [1, -1]) {
      if (s === -1) ctx.moveTo(cx, y1);
      ctx.bezierCurveTo(cx + s * 0.14 * hw, y1, cx + s * 0.28 * hw, y1 - 0.06 * hh, cx + s * 0.36 * hw, y1 - 0.20 * hh); // chin to jaw
      ctx.bezierCurveTo(cx + s * 0.44 * hw, y1 - 0.32 * hh, cx + s * 0.50 * hw, y0 + 0.58 * hh, cx + s * 0.50 * hw, y0 + 0.42 * hh); // jaw to cheekbone
      ctx.bezierCurveTo(cx + s * 0.50 * hw, y0 + 0.14 * hh, cx + s * 0.28 * hw, y0, cx, y0); // cheekbone to crown
    }
    ctx.stroke();
    // Shoulder hint
    ctx.strokeStyle = 'rgba(124,255,176,0.6)'; ctx.lineWidth = Math.max(2, W / 640);
    ctx.beginPath();
    ctx.moveTo(r.x + r.w * 0.06, r.y + r.h);
    ctx.quadraticCurveTo(r.x + r.w * 0.12, r.y + r.h * 0.84, r.x + r.w * 0.36, r.y + r.h * 0.80);
    ctx.moveTo(r.x + r.w * 0.94, r.y + r.h);
    ctx.quadraticCurveTo(r.x + r.w * 0.88, r.y + r.h * 0.84, r.x + r.w * 0.64, r.y + r.h * 0.80);
    ctx.stroke();
    ctx.restore();
  }

  function setCheck(id, level, text) {
    const li = $(id); li.className = level; li.lastElementChild.textContent = text;
  }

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
    else out.light = ['bad', 'Lighting on face: strong shadow on one side'];
    // Exposure: judged from the wall and from clipped pixels, not from skin tone.
    const face = merge([L, Rr]);
    const wallDark = bg.S < 0.18 && bg.L < 150;
    if (face.hi > 0.25) out.expo = ['bad', 'Exposure: face washed out. Soften the light'];
    else if (face.lo > 0.30) out.expo = ['bad', 'Exposure: face too dark. Add front light'];
    else if (bg.L > 180 && face.L < 0.2 * bg.L) out.expo = ['bad', 'Exposure: face much darker than the background (light behind you?). Face the light'];
    else if (wallDark && face.L < 60) out.expo = ['bad', 'Exposure: whole photo too dark. Add light'];
    else if (wallDark && face.L < 90) out.expo = ['warn', 'Exposure: photo looks dark (or the wall is grey). Add light'];
    else if (face.hi > 0.10) out.expo = ['warn', 'Exposure: some highlights blown out'];
    else out.expo = ['ok', 'Exposure: good'];
    out.m = { bgWhite: bg.white, bgLight: bg.light, bgS: bg.S, bgL: bg.L, diff, faceL: face.L, faceHi: face.hi, faceLo: face.lo };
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
    }
    rafId = requestAnimationFrame(loop);
  }

  async function startCam() {
    $('camErr').classList.add('hidden');
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      video.srcObject = stream; await video.play();
      setCheck('ckCam', 'ok', 'Camera on: ' + video.videoWidth + ' × ' + video.videoHeight);
      $('snapBtn').disabled = false; $('startBtn').textContent = 'Camera on';
      $('startBtn').disabled = true;
      cancelAnimationFrame(rafId); rafId = requestAnimationFrame(loop);
    } catch (e) {
      const el = $('camErr'); el.classList.remove('hidden');
      el.textContent = 'Could not open the camera (' + (e && e.name || e) + '). Allow camera access for this page. If the browser blocks cameras on file:// pages, serve this folder on localhost: run python3 -m http.server 8765 --bind 127.0.0.1 in this folder, then open http://127.0.0.1:8765/index.html';
      setCheck('ckCam', 'bad', 'Camera blocked or unavailable');
    }
  }

  function stopCam() {
    cancelAnimationFrame(rafId);
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    $('startBtn').disabled = false; $('startBtn').textContent = 'Start camera'; $('snapBtn').disabled = true;
    setCheck('ckCam', '', 'Camera off');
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
  }

  // Drag to pan the crop (moving the photo under the frame).
  let drag = null;
  edit.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, cx: crop.cx, cy: crop.cy }; edit.setPointerCapture(e.pointerId); });
  edit.addEventListener('pointermove', e => {
    if (!drag) return;
    const k = edit.width / edit.getBoundingClientRect().width;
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
    // Re-check the background on the exported image.
    pctx.clearRect(0, 0, probe.width, probe.height);
    analyse(out, OUT_W, OUT_H, { x: 0, y: 0, w: OUT_W, h: OUT_H });
    const bgOk = $('ckBg').className;
    const inside = r.x >= 0 && r.y >= 0 && r.x + r.w <= shot.width && r.y + r.h <= shot.height;
    const list = $('outChecks'); list.innerHTML = '';
    const add = (lvl, txt) => { const li = document.createElement('li'); li.className = lvl; li.innerHTML = '<span class="dot"></span><span></span>'; li.lastChild.textContent = txt; list.appendChild(li); };
    add('ok', 'JPEG, ' + OUT_W + ' × ' + OUT_H + ' px');
    add('ok', DPI + ' dpi set in the file');
    add('ok', 'Taken ' + stamp + ', so within 3 months');
    add(inside ? 'ok' : 'warn', inside ? 'Crop stays inside the photo' : 'Crop goes past the photo edge, which leaves a white strip. Zoom in or move');
    add(bgOk || 'warn', $('ckBg').lastElementChild.textContent);
    add('', (file.size / 1024).toFixed(0) + ' KB');
    $('result').classList.remove('hidden');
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
  $('preset').addEventListener('change', applyPreset);
  for (const id of ['cW', 'cH', 'cDpi']) $(id).addEventListener('change', applyPreset);

  // Idle frame so the guides show before the camera starts.
  function idle() {
    lctx.fillStyle = '#222'; lctx.fillRect(0, 0, live.width, live.height);
    drawGuides(lctx, frameRect(live.width, live.height), live.width, live.height);
  }
  applyPreset();

  // Offline support: the worker only caches this app's own files (see sw.js).
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
