# Proving Pit models (December 2026), made with Blender as a Python module:
#   python tools/blender/pit.py assets/models/sculta
# Writes cp_pit.glb (the centerpiece: the ring the bouts are fought in, so its middle stays empty) and the props
# pit_banner, pit_trophies, pit_drum (wall props), pit_bench and pit_brazier (floor props). Conventions: see kit.py.
import math, random, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

ROCK, ROCK2, SANDY, SANDY2, OAK, OAK2, IRN, IRN2, RED, RED2, BONE, HIDE, BRASS = (0.5, 0.45, 0.41), (0.4, 0.36, 0.33), (0.44, 0.39, 0.35), (0.34, 0.29, 0.26), (0.46, 0.31, 0.18), (0.34, 0.22, 0.13), (0.44, 0.44, 0.46), (0.33, 0.33, 0.36), (0.56, 0.13, 0.1), (0.4, 0.09, 0.07), (0.78, 0.72, 0.6), (0.62, 0.48, 0.34), (0.72, 0.52, 0.24)
FLAME, FLAME2, COAL = (1.0, 0.7, 0.25), (1.0, 0.45, 0.12), (1.0, 0.36, 0.08)

def at(a, r, z=0): return (math.cos(a) * r, math.sin(a) * r, z)

def torch(x, y, h, ir, fl, fl2, parent=None, lean=(0, 0)):
    top = (x + lean[0], y + lean[1], h)
    tube((x, y, 0), top, 0.022, ir, segs=6, r1=0.016, parent=parent)
    lathe([(0.02, 0), (0.05, 0.05), (0.055, 0.075), (0, 0.06)], ir, segs=8, loc=(top[0], top[1], h - 0.03), parent=parent)
    f = empty("flick", (top[0], top[1], h + 0.03), parent=parent); lathe([(0.035, 0), (0.03, 0.05), (0.015, 0.11), (0, 0.16)], fl2, segs=6, parent=f)

def cp_pit():
    """A ring of rough boulders round trampled red sand, with a glowing seam of ember in the floor inside them, leaning
    sharpened stakes hung with chain, and four torches. Grand: four tall banner poles and a champion's horned skull."""
    reset(); rnd = random.Random(11)
    ro, ro2, sa, sa2, ok, ok2, ir, ir2, bo = mat("pt_rock", ROCK), mat("pt_rock2", ROCK2), mat("pt_sand", SANDY), mat("pt_sand2", SANDY2), mat("pt_oak", OAK), mat("pt_oak2", OAK2), mat("pt_iron", IRN), mat("pt_iron2", IRN2), mat("pt_bone", BONE)
    fl, fl2, co = mat("pt_flame", FLAME, True), mat("pt_flame2", FLAME2, True), mat("pt_coal", COAL, True)
    lathe([(0.66, 0), (0.64, 0.012), (0.4, 0.008), (0, 0.006)], sa, segs=28)
    for k in range(9):  # scuffs and drag marks in the sand
        a = rnd.random() * 6.28; r = 0.12 + rnd.random() * 0.4; x, y, _ = at(a, r)
        box(0.1 + rnd.random() * 0.12, 0.018, 0.005, (x, y, 0.013), sa2, rot=(0, 0, rnd.random() * 3.1))
    n = 26  # a broken seam of ember between the sand and the stones
    for k in range(n):
        if rnd.random() < 0.22: continue
        a = (k + 0.5) / n * 2 * math.pi; x, y, _ = at(a, 0.6)
        box(0.13, 0.016 + rnd.random() * 0.014, 0.008, (x, y, 0.013), co, rot=(0, 0, a + math.pi / 2 + rnd.uniform(-0.1, 0.1)))
    n = 24
    for k in range(n):  # the boulders
        a = k / n * 2 * math.pi + rnd.uniform(-0.04, 0.04); s = 0.075 + rnd.random() * 0.035
        x, y, _ = at(a, 0.7 + rnd.uniform(-0.015, 0.02))
        blob(s, (x, y, s * 0.55), ro if rnd.random() < 0.6 else ro2, scale=(1.15, 0.95, 0.9 + rnd.random() * 0.5), subdiv=2, jitter=0.2, seed=k)
    tips = []
    for k in range(12):  # stakes leaning outwards, chained in pairs, with four gaps to come in by
        a = (k + 0.5) / 12 * 2 * math.pi
        if k % 3 == 1: continue
        b = at(a, 0.76); h = 0.26 + rnd.random() * 0.08; t = at(a + rnd.uniform(-0.05, 0.05), 0.9, h)
        tube(b, t, 0.026, ok if k % 2 else ok2, segs=6, r1=0.022); d = Vector(t) - Vector(b)
        tube(t, tuple(Vector(t) + d * 0.22), 0.022, ok2, segs=6, r1=0.002); ring(0.028, 0.006, tuple(Vector(b) + d * 0.75), ir2, segs=8, rsegs=3)
        tips.append((k, tuple(Vector(b) + d * 0.8)))
    for i in range(len(tips)):
        (k0, p), (k1, q) = tips[i], tips[(i + 1) % len(tips)]
        if (k1 - k0) % 12 != 1: continue
        m = [(p[0] * (1 - u) + q[0] * u, p[1] * (1 - u) + q[1] * u, p[2] * (1 - u) + q[2] * u - 0.09 * math.sin(u * math.pi)) for u in (0, 0.33, 0.66, 1)]
        chain(m, ir, link=0.04, wire=0.006)
    for k in range(4):
        a = (k * 3 + 1.5) / 12 * 2 * math.pi + 0.27; x, y, _ = at(a, 0.8); torch(x, y, 0.44, ir2, fl, fl2, lean=(x * 0.05, y * 0.05))
    g = empty("grand"); rd, rd2, br = mat("pt_red", RED), mat("pt_red2", RED2), mat("pt_brass", BRASS)
    for k in range(4):  # tall poles with torn pennants
        a = (k + 0.5) / 4 * 2 * math.pi + 0.26; x, y, _ = at(a, 0.95); h = 0.86
        tube((x, y, 0), (x, y, h), 0.02, ok2, segs=6, r1=0.015, parent=g); blob(0.026, (x, y, h + 0.015), br, seed=k, parent=g)
        ta = a + math.pi / 2; tx, ty = math.cos(ta), math.sin(ta)
        for j in range(4):
            w = 0.055; hh = 0.3 - j * 0.055 - rnd.random() * 0.03
            box(w, 0.008, hh, (x + tx * (0.03 + w * (j + 0.5)), y + ty * (0.03 + w * (j + 0.5)), h - 0.05 - hh / 2), rd if j % 2 else rd2, rot=(0, 0, ta), parent=g)
    # the champion's skull on a post
    a = 0.26; x, y, _ = at(a, 0.98); tube((x, y, 0), (x, y, 0.5), 0.03, ok, segs=6, parent=g)
    blob(0.075, (x, y, 0.56), bo, scale=(1, 0.9, 1), subdiv=2, seed=3, parent=g)
    ix, iy = -math.cos(a), -math.sin(a); blob(0.045, (x + ix * 0.06, y + iy * 0.06, 0.51), bo, scale=(1, 1, 0.9), subdiv=1, seed=4, parent=g)
    for s in (-1, 1):
        px, py = -iy * s, ix * s
        blob(0.017, (x + ix * 0.066 + px * 0.03, y + iy * 0.066 + py * 0.03, 0.57), mat("pt_dark", (0.12, 0.08, 0.07)), seed=5, parent=g)
        p0, p1, p2 = (x + px * 0.06, y + py * 0.06, 0.59), (x + px * 0.17, y + py * 0.17, 0.62), (x + px * 0.2, y + py * 0.2, 0.74)
        tube(p0, p1, 0.022, ok2, segs=6, r1=0.016, parent=g); tube(p1, p2, 0.016, ok2, segs=6, r1=0.002, parent=g)
    export("cp_pit")

def pit_bench():
    """floor: a split-log bench in two steps, with a hide thrown over it and a dropped mug (sit facing -y)"""
    reset(); ok, ok2, hd, ir = mat("pb_oak", OAK), mat("pb_oak2", OAK2), mat("pb_hide", HIDE), mat("pb_iron", IRN)
    for z, y, r in ((0.11, -0.06, 0.05), (0.21, 0.09, 0.055)):
        tube((-0.36, y, z), (0.36, y + 0.01, z), r, ok, segs=8); box(0.7, r * 1.7, 0.012, (0, y, z + r * 0.93), mat("pb_cut", (0.6, 0.45, 0.29)))
        for x in (-0.25, 0.24): tube((x, y, 0), (x, y, z), 0.035, ok2, segs=6)
    box(0.2, 0.13, 0.012, (-0.12, 0.08, 0.274), hd, rot=(0.05, 0, 0.12)); box(0.18, 0.012, 0.09, (-0.12, 0.012, 0.225), hd, rot=(0.2, 0, 0.12))
    lathe([(0.024, 0), (0.028, 0.05), (0.022, 0.05), (0.02, 0.01), (0, 0.01)], ir, segs=8, loc=(0.2, -0.06, 0.163))
    export("pit_bench")

def pit_banner():
    """wall prop: a long torn banner with two crossed blades (front faces -y)"""
    reset(); rd, rd2, ir, br, ok = mat("pn_red", RED), mat("pn_red2", RED2), mat("pn_iron", (0.6, 0.6, 0.62)), mat("pn_brass", BRASS), mat("pn_oak", OAK2)
    tube((-0.27, -0.03, 0.95), (0.27, -0.03, 0.95), 0.016, ok, segs=6)
    for x in (-0.28, 0.28): blob(0.026, (x, -0.03, 0.95), br, seed=1)
    rnd = random.Random(5)
    for k in range(6):
        h = 0.62 - rnd.random() * 0.16; box(0.076, 0.012, h, (-0.185 + k * 0.074, -0.03 - (k % 2) * 0.005, 0.94 - h / 2), rd if k not in (0, 5) else rd2)
    for s in (-1, 1):
        a = (s * -0.13, -0.05, 0.42); b = (s * 0.13, -0.05, 0.78); tube(a, b, 0.017, ir, segs=4, r1=0.006)
        d = (Vector(b) - Vector(a)).normalized(); p = Vector(a); side = Vector((d.z, 0, -d.x)) * 0.05
        tube(tuple(p - side), tuple(p + side), 0.011, br, segs=5); tube(a, tuple(p - d * 0.08), 0.012, ok, segs=5)
    export("pit_banner")

def pit_trophies():
    """wall prop: a timber board hung with a dented shield, a helmet and a pair of horns, over a chest of broken blades"""
    reset(); ok, ok2, ir, ir2, br, bo, rd = mat("pr_oak", OAK), mat("pr_oak2", OAK2), mat("pr_iron", (0.55, 0.55, 0.58)), mat("pr_iron2", IRN2), mat("pr_brass", BRASS), mat("pr_bone", BONE), mat("pr_red", RED)
    for k in range(3): box(0.6, 0.03, 0.12, (0.01 * (k - 1), 0.05, 0.5 + k * 0.13), ok if k % 2 else ok2, rot=(0, 0.02 * (k - 1), 0))
    for x in (-0.24, 0.24): box(0.05, 0.04, 0.8, (x, 0.07, 0.42), ok2)
    tube((-0.14, 0.03, 0.62), (-0.14, -0.01, 0.62), 0.13, rd, segs=14, r1=0.12); ring(0.125, 0.014, (-0.14, -0.005, 0.62), ir, segs=14, rsegs=4, rot=(math.pi / 2, 0, 0)); blob(0.035, (-0.14, -0.015, 0.62), br, seed=2)
    lathe([(0.075, 0), (0.08, 0.05), (0.06, 0.1), (0.02, 0.125), (0, 0.125)], ir, segs=10, loc=(0.13, -0.02, 0.6)); box(0.012, 0.03, 0.09, (0.13, -0.095, 0.62), ir2); ring(0.079, 0.008, (0.13, -0.02, 0.615), br, segs=10, rsegs=3)
    for s in (-1, 1): tube((0.13 + s * 0.06, -0.02, 0.68), (0.13 + s * 0.13, -0.03, 0.72), 0.018, bo, segs=6, r1=0.013); tube((0.13 + s * 0.13, -0.03, 0.72), (0.13 + s * 0.15, -0.03, 0.81), 0.013, bo, segs=6, r1=0.002)
    box(0.4, 0.2, 0.14, (0, -0.03, 0.07), ok); box(0.42, 0.22, 0.02, (0, -0.03, 0.1), ir2)
    rnd = random.Random(3)
    for k in range(6):
        x = -0.15 + k * 0.06; l = 0.12 + rnd.random() * 0.12; tube((x, -0.03, 0.12), (x + rnd.uniform(-0.08, 0.08), -0.03 + rnd.uniform(-0.06, 0.06), 0.14 + l), 0.014, ir, segs=4, r1=0.007)
    export("pit_trophies")

def pit_drum():
    """wall prop: a big war drum on a cradle, with two beaters"""
    reset(); ok, ok2, hd, rd, br = mat("pd_oak", OAK), mat("pd_oak2", OAK2), mat("pd_hide", (0.76, 0.64, 0.48)), mat("pd_red", RED), mat("pd_brass", BRASS)
    c = Vector((0, 0.02, 0.33)); d = Vector((0, -1, 0.35)).normalized()
    p = [tuple(c + d * t) for t in (-0.15, 0, 0.15)]
    tube(p[0], p[1], 0.17, rd, segs=14, r1=0.215); tube(p[1], p[2], 0.215, rd, segs=14, r1=0.18); tube(p[2], tuple(c + d * 0.158), 0.182, hd, segs=14, r1=0.17)
    q = Vector((0, 0, 1)).rotation_difference(d)
    for t, R in ((0.13, 0.19), (-0.13, 0.18)):
        o = ring(R, 0.012, (0, 0, 0), br, segs=16, rsegs=4); o.rotation_mode = "QUATERNION"; o.rotation_quaternion = q; o.location = c + d * t
    for s in (-1, 1):
        tube((s * 0.24, -0.14, 0), (s * 0.19, 0.12, 0.34), 0.024, ok, segs=6); tube((s * 0.24, 0.16, 0), (s * 0.19, -0.1, 0.26), 0.024, ok2, segs=6)
    for s in (-1, 1): tube((s * 0.12, -0.25, 0.02), (s * 0.05 + 0.03, -0.2, 0.025), 0.009, ok2, segs=5); blob(0.026, (s * 0.13, -0.255, 0.028), hd, seed=1)
    export("pit_drum")

def pit_brazier():
    """floor: a tall iron fire cage (the game puts its flame at height 0.5)"""
    reset(); ir, ir2, co = mat("pz_iron", IRN), mat("pz_iron2", IRN2), mat("pz_coal", COAL, True)
    for k in range(3): a = k / 3 * 6.283; tube(at(a, 0.15), at(a, 0.035, 0.24), 0.016, ir2, segs=5)
    tube((0, 0, 0.2), (0, 0, 0.36), 0.026, ir, segs=6); lathe([(0.03, 0), (0.1, 0.05), (0.12, 0.09), (0.1, 0.09), (0, 0.05)], ir, segs=10, loc=(0, 0, 0.35))
    for k in range(6): a = k / 6 * 6.283; tube(at(a, 0.115, 0.43), at(a, 0.14, 0.55), 0.009, ir2, segs=4, r1=0.004)
    for k in range(7): a = k * 2.4; blob(0.03, at(a, 0.05 * (k % 3) * 0.7, 0.44), co, seed=k, scale=(1, 1, 0.7))
    export("pit_brazier")

for f in (cp_pit, pit_bench, pit_banner, pit_trophies, pit_drum, pit_brazier): f()
