"""Downscale each eval image to the page's 160-px-wide probe and dump raw RGBA."""
import json, sys
from pathlib import Path
from PIL import Image
img_dirs, raw_dir = [Path(a) for a in sys.argv[1:-1]], Path(sys.argv[-1]); raw_dir.mkdir(exist_ok=True)
rows = []
for img_dir, mf in [(d, m) for d in img_dirs for m in sorted(d.glob('manifest-*.json'))]:
    for row in json.loads(mf.read_text()):
        im = Image.open(img_dir / row['file']).convert('RGBA')
        w, h = im.size; pw = 160; ph = max(1, round(pw * h / w))
        # Portrait photo: crop to the 400:514 frame first (centre), like the page's frame.
        ar = 400 / 514
        if w / h > ar:
            cw = h * ar; box = ((w - cw) / 2, 0, (w + cw) / 2, h)
        else:
            ch = w / ar; box = (0, (h - ch) / 2, w, (h + ch) / 2)
        im = im.crop(tuple(round(v) for v in box)); w, h = im.size; ph = max(1, round(pw * h / w))
        small = im.resize((pw, ph), Image.BILINEAR)
        (raw_dir / (row['source'] + '__' + row['name'] + '.rgba')).write_bytes(small.tobytes())
        rows.append(dict(row, W=pw, H=ph))
(raw_dir / 'index.json').write_text(json.dumps(rows, indent=1))
print(len(rows), 'prepared')
