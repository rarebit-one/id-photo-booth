"""Draws the app icons from plain shapes (no third-party artwork). Run: python tools/make_icons.py"""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "icons"
BLUE, WHITE, INK = (31, 95, 191), (255, 255, 255), (29, 29, 27)


def draw(size, safe):
    """safe = fraction of the canvas the motif may use (maskable icons need it inside the centre 80%)."""
    s = 4 * size  # supersample, then downscale for smooth edges
    im = Image.new("RGB", (s, s), BLUE)
    d = ImageDraw.Draw(im)
    m = s * (1 - safe) / 2 + s * 0.12 * safe
    fw = s - 2 * m
    fh = fw * 514 / 400
    if fh > s - 2 * m:
        fh = s - 2 * m
        fw = fh * 400 / 514
    x0, y0 = (s - fw) / 2, (s - fh) / 2
    d.rounded_rectangle([x0, y0, x0 + fw, y0 + fh], radius=fw * 0.06, fill=WHITE)
    cx = s / 2
    # Shoulders, then head: a plain silhouette inside the photo frame.
    d.ellipse([cx - fw * 0.42, y0 + fh * 0.74, cx + fw * 0.42, y0 + fh * 1.25], fill=INK)
    d.rectangle([x0, y0 + fh, x0 + fw, s], fill=BLUE)
    d.ellipse([cx - fw * 0.22, y0 + fh * 0.16, cx + fw * 0.22, y0 + fh * 0.70], fill=INK)
    return im.resize((size, size), Image.LANCZOS)


def main():
    OUT.mkdir(exist_ok=True)
    for name, size, safe in [("icon-192.png", 192, 1.0), ("icon-512.png", 512, 1.0),
                             ("icon-maskable-512.png", 512, 0.8), ("apple-touch-icon.png", 180, 0.9)]:
        draw(size, safe).save(OUT / name, optimize=True)
        print(name)


if __name__ == "__main__":
    main()
