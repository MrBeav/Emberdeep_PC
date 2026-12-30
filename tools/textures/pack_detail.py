"""Pack three Poly Haven CC0 colour maps into one detail texture for the props (assets/textures/prop_detail.jpg):
red = wood grain, green = stone, blue = pitted iron. Each channel is the map's brightness, high-passed (so only the
grain is left, no big light and dark patches), with its mean at 0.5 and its spread normalised, so the shader can
multiply a prop's own colour by 2 x the sample.

    python tools/textures/pack_detail.py <wood.jpg> <stone.jpg> <iron.jpg> [size]
"""
import sys, os
from PIL import Image, ImageFilter, ImageStat, ImageChops
S = int(sys.argv[4]) if len(sys.argv) > 4 else 1024
def chan(p, spread):
    g = Image.open(p).convert("L").resize((S, S), Image.LANCZOS)
    low = g.filter(ImageFilter.GaussianBlur(S / 24))
    hp = ImageChops.add(ImageChops.subtract(g, low, 1, 128), ImageChops.constant(g, 0), 1, 0)  # grain around 128
    sd = ImageStat.Stat(hp).stddev[0] or 1
    return hp.point(lambda v: max(0, min(255, int(128 + (v - 128) * spread / sd))))
out = Image.merge("RGB", (chan(sys.argv[1], 34), chan(sys.argv[2], 30), chan(sys.argv[3], 30)))
dst = os.path.join(os.path.dirname(__file__), "..", "..", "assets", "textures", "prop_detail.jpg")
out.save(dst, quality=90); print(dst, os.path.getsize(dst) // 1024, "KB")
