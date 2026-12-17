"""Generate labelled synthetic staff-photo test images (400x514) for photo-booth.html checks."""
import json, random, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance

OUT = Path(sys.argv[1])
W, H = 400, 514
CROWN, CHIN, AR = 0.10, 0.72, 0.76

def head_poly(cx, y0, y1, ar):
    hh = y1 - y0; hw = hh * ar
    def bez(p0, p1, p2, p3, n=30):
        return [tuple(((1-t)**3)*p0[i] + 3*((1-t)**2)*t*p1[i] + 3*(1-t)*t*t*p2[i] + t**3*p3[i] for i in (0, 1)) for t in [k/n for k in range(n+1)]]
    sides = []
    for s in (1, -1):
        a = (cx, y1); b = (cx+s*.36*hw, y1-.20*hh); c = (cx+s*.5*hw, y0+.42*hh); e = (cx, y0)
        sides.append(bez(a, (cx+s*.14*hw, y1), (cx+s*.28*hw, y1-.06*hh), b) + bez(b, (cx+s*.44*hw, y1-.32*hh), (cx+s*.5*hw, y0+.58*hh), c) + bez(c, (cx+s*.5*hw, y0+.14*hh), (cx+s*.28*hw, y0), e))
    return sides[0] + list(reversed(sides[1]))

def portrait(bg=(245, 245, 245), skin=(214, 170, 140), hair=(35, 28, 24), shirt=(40, 60, 95),
             shadow=0.0, scale=1.0, dx=0, big_hair=False, clutter=False, wall_grad=None, seed=0):
    random.seed(seed)
    im = Image.new('RGB', (W, H), bg)
    d = ImageDraw.Draw(im)
    if wall_grad:  # darken wall towards one side (shadow on wall)
        side, amt = wall_grad
        for x in range(W):
            f = (x / W) if side == 'right' else (1 - x / W)
            k = 1 - amt * f
            d.line([(x, 0), (x, H)], fill=tuple(int(c * k) for c in bg))
    if clutter:
        for _ in range(14):
            x0, y0 = random.randint(0, W), random.randint(0, int(H * .35))
            d.rectangle([x0, y0, x0 + random.randint(20, 90), y0 + random.randint(8, 40)],
                        fill=tuple(random.randint(30, 200) for _ in range(3)))
    cx = W / 2 + dx
    y0 = H * CROWN; y1 = H * CHIN
    if scale != 1.0:
        mid = (y0 + y1) / 2; y0 = mid - (mid - y0) * scale; y1 = mid + (y1 - mid) * scale
    hh = y1 - y0; hw = hh * AR
    # shoulders / shirt
    d.ellipse([cx - W * .55, y1 - hh * .05, cx + W * .55, H + H * .5], fill=shirt)
    d.rectangle([cx - hw * .22, y1 - hh * .15, cx + hw * .22, y1 + hh * .12], fill=skin)  # neck
    # hair mass
    if big_hair:
        d.ellipse([cx - W * .62, y0 - hh * .35, cx + W * .62, y0 + hh * .75], fill=hair)
    else:
        d.ellipse([cx - hw * .56, y0 - hh * .04, cx + hw * .56, y0 + hh * .55], fill=hair)
    d.polygon(head_poly(cx, y0 + hh * .08, y1, AR * 0.95), fill=skin)
    # features
    ey = y0 + hh * .47
    for s in (-1, 1):
        d.ellipse([cx + s * hw * .2 - 9, ey - 5, cx + s * hw * .2 + 9, ey + 5], fill=(40, 30, 28))
    d.line([(cx - hw * .12, y0 + hh * .78), (cx + hw * .12, y0 + hh * .78)], fill=(120, 60, 55), width=3)
    im = im.filter(ImageFilter.GaussianBlur(1.2))
    if shadow:  # darken the left half of the face/head region
        px = im.load()
        for y in range(int(y0), int(y1 + hh * .1)):
            for x in range(0, int(cx)):
                r, g, b = px[x, y]
                if (r, g, b) != bg and abs(r - bg[0]) + abs(g - bg[1]) + abs(b - bg[2]) > 30:
                    px[x, y] = (int(r * (1 - shadow)), int(g * (1 - shadow)), int(b * (1 - shadow)))
    return im

# expected: ok | warn | bad, or None when the check isn't meant to be judged in that case
CASES = [
  ('good_white_even',        dict(),                                          dict(bg='ok',   light='ok',   expo='ok')),
  ('good_offwhite_wall',     dict(bg=(232, 232, 228)),                        dict(bg='ok',   light='ok',   expo='ok')),
  ('good_pale_skin',         dict(skin=(238, 208, 192)),                      dict(bg='ok',   light='ok',   expo='ok')),
  ('good_medium_skin',       dict(skin=(176, 128, 96)),                       dict(bg='ok',   light='ok',   expo='ok')),
  ('good_dark_skin',         dict(skin=(112, 76, 56)),                        dict(bg='ok',   light='ok',   expo='ok')),
  ('good_very_dark_skin',    dict(skin=(78, 52, 40)),                         dict(bg='ok',   light='ok',   expo='ok')),
  ('bad_grey_wall',          dict(bg=(188, 188, 188)),                        dict(bg='warn', light='ok',   expo='ok')),
  ('bad_dark_grey_wall',     dict(bg=(120, 120, 122)),                        dict(bg='bad',  light='ok',   expo='ok')),
  ('bad_cream_wall',         dict(bg=(240, 226, 192)),                        dict(bg='bad',  light='ok',   expo='ok')),
  ('bad_blue_wall',          dict(bg=(120, 160, 215)),                        dict(bg='bad',  light='ok',   expo='ok')),
  ('bad_cluttered',          dict(clutter=True),                              dict(bg='bad',  light='ok',   expo='ok')),
  ('bad_wall_shadow',        dict(wall_grad=('right', 0.35)),                 dict(bg='warn', light='ok',   expo='ok')),
  ('bad_face_shadow_mild',   dict(shadow=0.17),                               dict(bg='ok',   light='warn', expo='ok')),
  ('bad_face_shadow_strong', dict(shadow=0.40),                               dict(bg='ok',   light='bad',  expo='ok')),
  ('bad_dark_skin_shadow',   dict(skin=(112, 76, 56), shadow=0.35),           dict(bg='ok',   light='bad',  expo=None)),
  ('limit_big_hair_corners', dict(big_hair=True),                             dict(bg='ok',   light='ok',   expo='ok')),
  ('limit_white_shirt',      dict(shirt=(246, 246, 246)),                     dict(bg='ok',   light='ok',   expo='ok')),
  ('limit_off_centre',       dict(dx=-70),                                    dict(bg='ok',   light=None,   expo=None)),
  ('limit_head_too_small',   dict(scale=0.6),                                 dict(bg='ok',   light=None,   expo=None)),
]
POST = {  # whole-image exposure changes
  'bad_underexposed': ('good_white_even', 0.45, dict(bg='bad', light='ok', expo='bad')),
  'bad_overexposed':  ('good_pale_skin', 1.45,  dict(bg='ok',  light='ok', expo='bad')),
}

OUT.mkdir(parents=True, exist_ok=True)
manifest = []
imgs = {}
for name, kw, exp in CASES:
    im = portrait(**kw); imgs[name] = im
    im.save(OUT / f'{name}.png'); manifest.append(dict(name=name, file=f'{name}.png', expected=exp, source='synthetic'))
for name, (base, f, exp) in POST.items():
    im = ImageEnhance.Brightness(imgs[base]).enhance(f)
    im.save(OUT / f'{name}.png'); manifest.append(dict(name=name, file=f'{name}.png', expected=exp, source='synthetic'))
(OUT / 'manifest-synthetic.json').write_text(json.dumps(manifest, indent=1))
print(len(manifest), 'images')
