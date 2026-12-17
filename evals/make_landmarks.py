"""Runs MediaPipe Face Landmarker (Python, CPU, offline) over the eval images and writes landmark fixtures.

The page runs the same model in the browser; evals/run.mjs feeds these fixtures to the page's own geometry
checks, so the checks are tested without a browser. Each image is centre-cropped to the 400:514 frame first,
like prep.py, so landmark coordinates are fractions of the crop frame. Besides each original, the good AI
images get geometric variants whose expected result follows from the transform itself (shifted, shrunk,
enlarged, rotated, eyes painted shut, two people, wall only), not from looking at the output.

Run (needs mediapipe==1.4.0, the model at evals/../vendor/mediapipe/face_landmarker.task):
  python make_landmarks.py images images-ai landmarks
"""
import hashlib, json, sys
from pathlib import Path
import mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision
from PIL import Image, ImageDraw

MODEL = Path(__file__).resolve().parent.parent / 'vendor' / 'mediapipe' / 'face_landmarker.task'
# Only the landmarks the geometry checks read (MediaPipe face mesh indices; 468/473 are the iris centres).
KEEP = [1, 10, 33, 133, 145, 152, 159, 234, 263, 362, 374, 386, 454, 468, 473]
AR = 400 / 514


def frame(im):
    w, h = im.size
    if w / h > AR:
        cw = h * AR; box = ((w - cw) / 2, 0, (w + cw) / 2, h)
    else:
        ch = w / AR; box = (0, (h - ch) / 2, w, (h + ch) / 2)
    return im.crop(tuple(round(v) for v in box))


def closed_eyes(im, lm):
    """Paints each eye over with cheek-coloured skin and a lash line: a closed-eye version of the same face."""
    out = im.copy(); d = ImageDraw.Draw(out); w, h = im.size
    for a, b, up, lo in [(33, 133, 159, 145), (362, 263, 386, 374)]:
        xs = [lm[str(k)][0] * w for k in (a, b)]; ys = [lm[str(k)][1] * h for k in (up, lo)]
        ew = abs(xs[1] - xs[0]); x0, x1 = min(xs) - ew * 0.15, max(xs) + ew * 0.15
        y0, y1 = min(ys) - ew * 0.25, max(ys) + ew * 0.2
        cx, cy = round((x0 + x1) / 2), round(y1 + ew * 0.5)
        patch = im.crop((cx - 3, cy - 3, cx + 4, cy + 4)).resize((1, 1), Image.BOX).getpixel((0, 0))
        d.ellipse([x0, y0, x1, y1], fill=patch)
        my = (y0 + y1) / 2 + ew * 0.05
        d.arc([x0 + ew * 0.1, my - ew * 0.2, x1 - ew * 0.1, my + ew * 0.2], 10, 170, fill=(30, 22, 20), width=max(2, round(ew * 0.06)))
    return out


def variants(im, lm):
    """Variants of a well-framed photo, each with the result the transform implies."""
    w, h = im.size
    white = (255, 255, 255)
    shifted = Image.new('RGB', (w, h), white); shifted.paste(im, (round(w * 0.18), 0))
    small = Image.new('RGB', (w, h), white)
    s = im.resize((round(w * 0.6), round(h * 0.6)), Image.LANCZOS); small.paste(s, ((w - s.width) // 2, round(h * 0.25)))
    b = im.resize((round(w * 1.5), round(h * 1.5)), Image.LANCZOS)
    big = b.crop(((b.width - w) // 2, round(h * 0.2), (b.width - w) // 2 + w, round(h * 0.2) + h))
    tilted = im.rotate(14, resample=Image.BICUBIC, fillcolor=white)
    two = Image.new('RGB', (w, h), white); half = im.resize((w // 2, h // 2), Image.LANCZOS)
    two.paste(half, (0, h // 4)); two.paste(half, (w - half.width, h // 4))
    wall = im.crop((0, 0, round(w * 0.12), round(h * 0.12))).resize((w, h), Image.BICUBIC)  # top-left corner: wall only
    return [('off_centre', shifted, {'centre': 'bad'}), ('head_small', small, {'size': 'bad'}),
            ('head_big', big, {'size': 'bad'}), ('tilted', tilted, {'tilt': 'bad'}),
            ('eyes_closed', closed_eyes(im, lm), {'eyes': 'bad'}),
            ('two_people', two, {'faces': 'bad'}), ('no_face', wall, {'faces': 'bad'})]


def detect(fl, im):
    r = fl.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=__import__('numpy').asarray(im.convert('RGB'))))
    faces = []
    for i, face in enumerate(r.face_landmarks):
        bs = {c.category_name: round(c.score, 4) for c in r.face_blendshapes[i]} if r.face_blendshapes else {}
        faces.append({'lm': {str(k): [round(face[k].x, 5), round(face[k].y, 5)] for k in KEEP},
                      'blink': [bs.get('eyeBlinkLeft'), bs.get('eyeBlinkRight')]})
    return faces


def main():
    img_dirs, out = [Path(a) for a in sys.argv[1:-1]], Path(sys.argv[-1]); out.mkdir(exist_ok=True)
    opts = vision.FaceLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(MODEL), delegate=BaseOptions.Delegate.CPU),
        running_mode=vision.RunningMode.IMAGE, num_faces=2, output_face_blendshapes=True)
    rows = []
    with vision.FaceLandmarker.create_from_options(opts) as fl:
        for img_dir in img_dirs:
            for mf in sorted(img_dir.glob('manifest-*.json')):
                for row in json.loads(mf.read_text()):
                    im = frame(Image.open(img_dir / row['file']).convert('RGB'))
                    base = {k: row[k] for k in ('name', 'source', 'fictional')}
                    faces = detect(fl, im)
                    rows.append(dict(base, W=im.width, H=im.height, expected=row.get('geometry', {}), faces=faces))
                    if row.get('geometry', {}).get('variants'):
                        for tag, v, exp in variants(im, faces[0]['lm']):
                            rows.append(dict(base, name=row['name'] + '~' + tag, W=v.width, H=v.height,
                                             expected=exp, faces=detect(fl, v)))
    data = json.dumps(rows, indent=0, sort_keys=True).encode()
    (out / 'fixtures.json').write_bytes(data)
    print(len(rows), 'fixtures', sum(len(r['faces']) == 1 for r in rows), 'with one face', 'sha256', hashlib.sha256(data).hexdigest())


if __name__ == '__main__':
    main()
