# Temple models (December 2026), made with Blender as a Python module:
#   python tools/blender/temple.py assets/models/sculta
# Writes cp_temple.glb (the centerpiece) and the Temple props: temple_banner, shrine_niche, candle_rack (wall props),
# prayer_mat, incense_burner, offering_table, temple_column, gong (floor props). Conventions: see kit.py.
# A temple of the ember: warm sandstone, bronze, deep red cloth with gold, and flame.
import math, random, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

SAND, SAND2, SAND3, BRONZE, BRONZE2, GOLD, RED, RED2, WAX, WOODT = (0.82, 0.74, 0.6), (0.72, 0.64, 0.5), (0.9, 0.84, 0.72), (0.7, 0.46, 0.22), (0.5, 0.32, 0.16), (0.95, 0.75, 0.3), (0.58, 0.14, 0.1), (0.42, 0.1, 0.08), (0.93, 0.88, 0.76), (0.42, 0.27, 0.15)
FLAME, FLAME2, EMBER = (1.0, 0.7, 0.25), (1.0, 0.45, 0.12), (1.0, 0.55, 0.2)

def candle(loc, wx, fl, h=0.08, r=0.016, parent=None):
    x, y, z = loc
    lathe([(r, 0), (r, h), (r * 0.7, h + 0.005), (0, h + 0.005)], wx, segs=6, loc=(x, y, z), parent=parent)
    blob(r * 0.7, (x, y, z + h + r * 1.2), fl, scale=(0.8, 0.8, 1.7), seed=int(abs(x * 100 + y * 37)), parent=parent)

def column(loc, st, st2, h=0.9, r=0.07, parent=None, broken=False, segs=10):
    x, y, z = loc
    box(r * 3, r * 3, 0.05, (x, y, z + 0.025), st2, parent=parent); tube((x, y, z + 0.05), (x, y, z + 0.09), r * 1.25, st, segs=segs, r1=r * 1.05, parent=parent, smooth=False)
    tube((x, y, z + 0.09), (x, y, z + h - 0.06), r, st, segs=segs, r1=r * 0.9, parent=parent, smooth=False)
    if not broken:
        tube((x, y, z + h - 0.06), (x, y, z + h - 0.02), r * 0.9, st, segs=segs, r1=r * 1.3, parent=parent, smooth=False)
        box(r * 3, r * 3, 0.04, (x, y, z + h), st2, parent=parent)

def fire_bowl(loc, br, br2, fl, fl2, R=0.16, parent=None, name1="flick", name2="flick2", segs=10):
    x, y, z = loc
    lathe([(0.05, 0), (0.04, 0.04), (0.03, 0.12), (0.06, 0.16), (R, 0.24), (R * 1.05, 0.26), (R * 0.9, 0.27), (0, 0.22)], br, segs=segs, loc=(x, y, z), parent=parent)
    ring(R * 1.02, 0.012, (x, y, z + 0.255), br2, segs=segs, rsegs=3, parent=parent)
    f1 = empty(name1, (x, y, z + 0.24), parent=parent); lathe([(R * 0.8, 0), (R * 0.6, 0.06), (R * 0.3, 0.14), (0, 0.2)], fl2, segs=7, parent=f1)
    f2 = empty(name2, (x, y, z + 0.25), parent=parent); lathe([(R * 0.4, 0), (R * 0.3, 0.12), (R * 0.12, 0.24), (0, 0.3)], fl, segs=6, parent=f2)

def cp_temple():
    """A round stepped dais of sandstone, a bronze fire bowl on a short pedestal with the eternal flame, a ring of six slender
    columns joined by a round lintel, kneeling cushions and offering bowls at the steps. Grand: a ring of ember sigils that turns
    above the flame, and two tall bronze braziers."""
    reset()
    st, st2, st3, br, br2, gd, rd, rd2, wx = mat("tp_sand", SAND), mat("tp_sand2", SAND2), mat("tp_sand3", SAND3), mat("tp_bronze", BRONZE), mat("tp_bronze2", BRONZE2), mat("tp_gold", GOLD), mat("tp_red", RED), mat("tp_red2", RED2), mat("tp_wax", WAX)
    fl, fl2, em = mat("tp_flame", FLAME, True), mat("tp_flame2", FLAME2, True), mat("tp_ember", EMBER, True)
    # stepped dais
    tube((0, 0, 0), (0, 0, 0.05), 0.62, st2, segs=16, smooth=False); tube((0, 0, 0.05), (0, 0, 0.1), 0.5, st, segs=16, smooth=False); tube((0, 0, 0.1), (0, 0, 0.15), 0.38, st3, segs=16, smooth=False)
    ring(0.44, 0.008, (0, 0, 0.1), gd, segs=16, rsegs=3)
    # the pedestal and fire bowl
    lathe([(0.12, 0), (0.1, 0.03), (0.07, 0.05), (0.06, 0.2), (0.09, 0.23), (0.09, 0.25), (0, 0.25)], st, segs=8, loc=(0, 0, 0.15), smooth=False)
    fire_bowl((0, 0, 0.4), br, br2, fl, fl2, R=0.17)
    # six columns on the lower step with a round lintel
    for k in range(6):
        a = k / 6 * 2 * math.pi + math.pi / 6
        column((math.cos(a) * 0.54, math.sin(a) * 0.54, 0.05), st3, st2, h=0.95, r=0.045, segs=6)
    ring(0.54, 0.024, (0, 0, 1.01), st2, segs=18, rsegs=4)
    # cushions and offerings at the front steps
    for i, x in enumerate((-0.2, 0.2)):
        blob(0.07, (x, -0.5, 0.11), rd if i else rd2, scale=(1.2, 1.0, 0.35), seed=i)
    lathe([(0.04, 0), (0.05, 0.03), (0, 0.025)], br, segs=8, loc=(0.0, -0.44, 0.15)); blob(0.02, (0.0, -0.44, 0.17), em, seed=3)
    for i, (x, y) in enumerate(((-0.3, -0.18), (0.31, -0.16), (-0.28, 0.2), (0.27, 0.22))): candle((x, y, 0.15), wx, fl, h=0.05 + 0.03 * (i % 2))
    # Grand: a turning ring of ember sigils above the flame, and two tall braziers outside the columns
    g = empty("grand")
    sp = empty("spin", (0, 0, 1.25), parent=g)
    ring(0.3, 0.012, (0, 0, 0), gd, segs=14, rsegs=3, parent=sp)
    for k in range(6):
        a = k / 6 * 2 * math.pi
        box(0.05, 0.05, 0.05, (math.cos(a) * 0.3, math.sin(a) * 0.3, 0), em, rot=(0.6, 0.6, a), parent=sp)
    for x in (-0.78, 0.78):
        tube((x, -0.1, 0), (x, -0.1, 0.62), 0.022, br2, segs=6, parent=g)
        for k in range(3):
            a = k / 3 * 2 * math.pi; tube((x, -0.1, 0.14), (x + math.cos(a) * 0.1, -0.1 + math.sin(a) * 0.1, 0), 0.012, br2, segs=4, parent=g)
        fire_bowl((x, -0.1, 0.5), br, br2, fl, fl2, R=0.09, parent=g, name1="flick", name2="flick2", segs=7)
    export("cp_temple")

def temple_banner():
    """wall prop: a long red banner with a gold border and an ember sun, hung from a bronze rod (front faces -y)"""
    reset(); rd, rd2, gd, br, em = mat("tb_red", RED), mat("tb_red2", RED2), mat("tb_gold", GOLD), mat("tb_bronze", BRONZE), mat("tb_sun", (1.0, 0.62, 0.22))
    tube((-0.24, -0.02, 0.92), (0.24, -0.02, 0.92), 0.012, br, segs=6); blob(0.02, (-0.25, -0.02, 0.92), br, seed=1); blob(0.02, (0.25, -0.02, 0.92), br, seed=2)
    box(0.36, 0.012, 0.66, (0, -0.02, 0.58), rd)
    for sx in (-1, 1): box(0.02, 0.014, 0.66, (sx * 0.17, -0.025, 0.58), gd)
    box(0.36, 0.014, 0.02, (0, -0.025, 0.9), gd)
    for k in range(3):  # a notched hem
        box(0.12, 0.012, 0.07, (-0.12 + k * 0.12, -0.02, 0.23), rd2, rot=(0, 0.785, 0))
    tube((0, -0.03, 0.62), (0, -0.026, 0.62), 0.07, em, segs=10, smooth=False, cap=True)
    for k in range(8):
        a = k / 8 * 2 * math.pi; box(0.02, 0.01, 0.05, (math.cos(a) * 0.1, -0.03, 0.62 + math.sin(a) * 0.1), gd, rot=(0, -a + math.pi / 2, 0))
    export("temple_banner")

def shrine_niche():
    """wall prop: an arched sandstone niche with a small seated statue, an offering bowl and candles"""
    reset(); st, st2, st3, gd, wx, fl, sh = mat("sn_sand", SAND), mat("sn_sand2", SAND2), mat("sn_sand3", SAND3), mat("sn_gold", GOLD), mat("sn_wax", WAX), mat("sn_flame", FLAME, True), mat("sn_shadow", (0.36, 0.28, 0.2))
    box(0.56, 0.16, 0.14, (0, 0.02, 0.07), st2)
    for sx in (-1, 1): box(0.1, 0.16, 0.72, (sx * 0.23, 0.02, 0.5), st)
    box(0.56, 0.16, 0.12, (0, 0.02, 0.92), st); tube((0, 0.07, 0.76), (0, 0.1, 0.76), 0.18, sh, segs=12, smooth=False)
    ring(0.17, 0.035, (0, 0.0, 0.76), st, segs=12, rsegs=4, rot=(math.pi / 2, 0, 0)); box(0.08, 0.06, 0.06, (0, -0.04, 0.95), st3)
    box(0.36, 0.02, 0.62, (0, 0.09, 0.46), sh)
    # a seated statue: crossed legs, body, head, a flame held in the lap
    blob(0.08, (0, 0.03, 0.17), st3, scale=(1.4, 1, 0.5), seed=1); lathe([(0.07, 0), (0.06, 0.12), (0.03, 0.18), (0, 0.19)], st3, segs=8, loc=(0, 0.03, 0.18))
    blob(0.035, (0, 0.03, 0.41), st3, seed=2); blob(0.02, (0, -0.02, 0.24), mat("sn_ember", EMBER, True), seed=3)
    lathe([(0.04, 0), (0.05, 0.025), (0, 0.02)], gd, segs=8, loc=(0, -0.08, 0.14))
    candle((-0.19, -0.06, 0.14), wx, fl, h=0.07); candle((0.19, -0.06, 0.14), wx, fl, h=0.05)
    export("shrine_niche")

def candle_rack():
    """wall prop: a tiered bronze stand crowded with candles of many heights"""
    reset(); br, br2, wx, fl = mat("cr_bronze", BRONZE), mat("cr_bronze2", BRONZE2), mat("cr_wax", WAX), mat("cr_flame", FLAME, True)
    rnd = random.Random(4)
    for i, (z, d) in enumerate(((0.18, -0.08), (0.34, 0.0), (0.5, 0.07))):
        box(0.56 - i * 0.1, 0.1, 0.02, (0, d, z), br)
        for k in range(5 - i):
            if rnd.random() < 0.85: candle((-0.22 + i * 0.05 + k * 0.11 + rnd.uniform(-0.02, 0.02), d, z + 0.01), wx, fl, h=0.04 + rnd.random() * 0.06, r=0.013)
    for sx in (-1, 1): tube((sx * 0.27, -0.08, 0), (sx * 0.2, 0.07, 0.52), 0.014, br2, segs=5)
    box(0.6, 0.14, 0.03, (0, -0.06, 0.015), br2)
    for k in range(5): blob(0.015, (-0.2 + k * 0.1, -0.12, 0.035), wx, scale=(1.5, 1.5, 0.4), seed=k)  # wax drips
    export("candle_rack")

def prayer_mat():
    """floor: a woven red mat with a gold border and a cushion at its head; a creature kneels on it facing the centerpiece (+y = forward)"""
    reset(); rd, rd2, gd = mat("pm_red", RED), mat("pm_red2", RED2), mat("pm_gold", GOLD)
    box(0.36, 0.52, 0.012, (0, 0, 0.006), rd2); box(0.3, 0.46, 0.014, (0, 0, 0.007), rd)
    for k in range(3): box(0.24, 0.012, 0.016, (0, -0.15 + k * 0.15, 0.008), gd)
    blob(0.08, (0, -0.2, 0.03), rd2, scale=(1.4, 0.9, 0.4), seed=2)
    for sx in (-1, 1):
        for k in range(4): box(0.008, 0.035, 0.004, (sx * (0.1 + k * 0.022) * 0.6 + sx * 0.08, 0.28, 0.003), gd)
    export("prayer_mat")

def incense_burner():
    """floor: a bronze incense burner on three legs with glowing coals and a few curls of pale smoke"""
    reset(); br, br2, em, sm = mat("ib_bronze", BRONZE), mat("ib_bronze2", BRONZE2), mat("ib_ember", EMBER, True), mat("ib_smoke", (0.85, 0.82, 0.78))
    for k in range(3):
        a = k / 3 * 2 * math.pi; tube((math.cos(a) * 0.1, math.sin(a) * 0.1, 0), (math.cos(a) * 0.05, math.sin(a) * 0.05, 0.16), 0.012, br2, segs=4)
    lathe([(0.04, 0.14), (0.09, 0.18), (0.1, 0.24), (0.08, 0.26), (0, 0.24)], br, segs=10)
    lathe([(0.08, 0.26), (0.05, 0.3), (0.02, 0.33), (0.01, 0.36), (0, 0.36)], br2, segs=8)
    for k in range(4): a = k / 4 * 2 * math.pi; box(0.02, 0.01, 0.02, (math.cos(a) * 0.065, math.sin(a) * 0.065, 0.285), em, rot=(0, 0, a))
    for k in range(3): blob(0.03 - k * 0.006, (0.01 * k, 0.012 * k, 0.42 + k * 0.08), sm, scale=(1.3, 1.3, 0.7), seed=k)
    export("incense_burner")

def offering_table():
    """floor: a low sandstone table with bronze bowls, fruit, a small heap of coins and candles"""
    reset(); st, st2, br, gd, wx, fl = mat("ot_sand", SAND), mat("ot_sand2", SAND2), mat("ot_bronze", BRONZE), mat("ot_gold", GOLD), mat("ot_wax", WAX), mat("ot_flame", FLAME, True)
    box(0.5, 0.3, 0.05, (0, 0, 0.2), st)
    for sx in (-1, 1): box(0.08, 0.24, 0.18, (sx * 0.19, 0, 0.09), st2)
    lathe([(0.05, 0), (0.07, 0.04), (0, 0.035)], br, segs=8, loc=(-0.1, 0.03, 0.225))
    for k in range(3): blob(0.025, (-0.1 + (k - 1) * 0.025, 0.03 + (k % 2) * 0.02, 0.26), mat("ot_fruit%d" % k, [(0.75, 0.2, 0.12), (0.85, 0.6, 0.15), (0.45, 0.55, 0.2)][k]), seed=k)
    for k in range(5): tube((0.08 + k * 0.012, -0.06, 0.225 + k * 0.007), (0.08 + k * 0.012, -0.06, 0.232 + k * 0.007), 0.022, gd, segs=8, smooth=False)
    candle((0.18, 0.08, 0.225), wx, fl, h=0.06); candle((-0.2, -0.08, 0.225), wx, fl, h=0.04)
    export("offering_table")

def temple_column():
    reset(); column((0, 0, 0), mat("tc_sand", SAND3), mat("tc_sand2", SAND2), h=1.05, r=0.08)
    ring(0.085, 0.01, (0, 0, 0.3), mat("tc_gold", GOLD), segs=12, rsegs=3)
    export("temple_column")

def gong():
    """floor: a bronze gong hung in a dark timber frame, a padded mallet leaning on it"""
    reset(); wd, br, br2, rd = mat("gg_wood", WOODT), mat("gg_bronze", BRONZE), mat("gg_bronze2", BRONZE2), mat("gg_red", RED)
    for sx in (-1, 1): tube((sx * 0.26, 0, 0), (sx * 0.24, 0, 0.72), 0.025, wd, segs=6); tube((sx * 0.26, -0.1, 0), (sx * 0.26, 0.1, 0), 0.025, wd, segs=5)
    box(0.62, 0.05, 0.05, (0, 0, 0.72), wd); box(0.06, 0.06, 0.03, (-0.3, 0, 0.745), wd); box(0.06, 0.06, 0.03, (0.3, 0, 0.745), wd)
    tube((0, -0.015, 0.4), (0, 0.015, 0.4), 0.2, br, segs=16, smooth=False); ring(0.2, 0.012, (0, 0, 0.4), br2, segs=16, rsegs=3, rot=(math.pi / 2, 0, 0))
    tube((0, -0.02, 0.4), (0, -0.017, 0.4), 0.06, br2, segs=10, smooth=False)
    for sx in (-1, 1): tube((sx * 0.13, 0, 0.55), (sx * 0.08, 0, 0.72), 0.005, br2, segs=3)
    tube((0.3, -0.12, 0), (0.24, -0.08, 0.3), 0.01, wd, segs=4); blob(0.03, (0.24, -0.08, 0.32), rd, seed=1)
    export("gong")

if __name__ == "__main__":
    for f in (cp_temple, temple_banner, shrine_niche, candle_rack, prayer_mat, incense_burner, offering_table, temple_column, gong): f()
