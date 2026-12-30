"""Pack a Poly Haven CC0 texture set for Emberdeep PC.

    python tools/textures/pack_ph.py <dir with the 2K jpgs> <asset> <out name> <mean> <sat> [col size] [orm size]

Reads <asset>_diff_2k.jpg, _nor_gl_2k.jpg, _rough_2k.jpg and _ao_2k.jpg and writes to assets/textures/:
  <out>_col.jpg  colour, scaled so its mean brightness is <mean> (0..1) and its saturation is <sat> of the
                 original. The game tints terrain per tile (owner, gold, marks), so the colour map has to sit
                 at the same brightness as the canvas texture it replaces, and stay fairly neutral.
  <out>_nrm.jpg  the OpenGL-style normal map (Three.js convention), as is.
  <out>_orm.jpg  red = ambient occlusion, green = roughness, blue = 0 (used as both aoMap and roughnessMap).
"""
import sys, os
from PIL import Image, ImageEnhance, ImageStat

src, asset, out, mean, sat = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4]), float(sys.argv[5])
csize = int(sys.argv[6]) if len(sys.argv) > 6 else 2048
osize = int(sys.argv[7]) if len(sys.argv) > 7 else 1024
dst = os.path.join(os.path.dirname(__file__), "..", "..", "assets", "textures")
f = lambda k: os.path.join(src, "%s_%s_2k.jpg" % (asset, k))

col = Image.open(f("diff")).convert("RGB").resize((csize, csize), Image.LANCZOS)
col = ImageEnhance.Color(col).enhance(sat)
m = sum(ImageStat.Stat(col.convert("L")).mean) / 255.0
col = col.point(lambda v: min(255, int(round(v * mean / m))))
col.save(os.path.join(dst, out + "_col.jpg"), quality=88)

Image.open(f("nor_gl")).convert("RGB").resize((csize, csize), Image.LANCZOS).save(os.path.join(dst, out + "_nrm.jpg"), quality=92)

ao = Image.open(f("ao")).convert("L").resize((osize, osize), Image.LANCZOS)
ro = Image.open(f("rough")).convert("L").resize((osize, osize), Image.LANCZOS)
Image.merge("RGB", (ao, ro, Image.new("L", (osize, osize), 0))).save(os.path.join(dst, out + "_orm.jpg"), quality=90)

for k in ("col", "nrm", "orm"):
    p = os.path.join(dst, "%s_%s.jpg" % (out, k)); print(p, os.path.getsize(p) // 1024, "KB")
print("colour mean was %.3f, now %.3f" % (m, mean))
