# Graveyard models (December 2026), made with Blender as a Python module:
#   python tools/blender/graveyard.py assets/models/sculta
# Writes cp_graveyard.glb (the centerpiece) and the Graveyard props: ossuary, wall_tomb, dead_tree (wall props),
# headstone_round, headstone_lean, cross_stone, tomb_slab, grave_mound, open_grave, coffin, soul_lantern (floor props).
# Conventions: see kit.py. Stones are kept light (about 0.5 grey) so they read on the dark earth floor.
import math, random, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

GSTONE, GSTONE2, GSTONE3, MOSS, EARTH, EARTH2, BARK, WOODG, BONE, IRONG = (0.56, 0.56, 0.52), (0.47, 0.48, 0.45), (0.62, 0.6, 0.55), (0.34, 0.45, 0.25), (0.3, 0.23, 0.16), (0.38, 0.3, 0.2), (0.3, 0.25, 0.2), (0.4, 0.3, 0.2), (0.86, 0.82, 0.7), (0.34, 0.35, 0.37)
SOUL = (0.55, 1.0, 0.7)

def moss_patch(loc, m, seed, s=1.0, parent=None):
    blob(0.04 * s, loc, m, scale=(1.6, 1.2, 0.35), jitter=0.3, seed=seed, parent=parent)

def headstone_round_at(loc, st, ms, tilt=0.0, seed=0, parent=None, s=1.0):
    x, y, z = loc
    box(0.24 * s, 0.06 * s, 0.24 * s, (x, y, z + 0.12 * s), st, rot=(tilt, 0, 0), parent=parent)
    tube((x, y - 0.03 * s, z + 0.24 * s), (x, y + 0.03 * s, z + 0.24 * s), 0.12 * s, st, segs=10, smooth=False, parent=parent)
    box(0.3 * s, 0.1 * s, 0.04 * s, (x, y, z + 0.02 * s), st, parent=parent)
    box(0.12 * s, 0.008, 0.012, (x, y - 0.032 * s, z + 0.26 * s), mat("g_carve", (0.32, 0.32, 0.3)), parent=parent)
    box(0.09 * s, 0.008, 0.01, (x, y - 0.032 * s, z + 0.2 * s), mat("g_carve", (0.32, 0.32, 0.3)), parent=parent)
    moss_patch((x + 0.08 * s, y - 0.02, z + 0.05 * s), ms, seed, s, parent)

def lantern(loc, m_iron, m_glow, parent=None, h=0.55, name="flick"):
    x, y, z = loc
    tube((x, y, z), (x, y, z + h), 0.016, m_iron, segs=5, parent=parent)
    tube((x, y, z + h), (x + 0.1, y, z + h + 0.02), 0.01, m_iron, segs=4, parent=parent)
    box(0.07, 0.07, 0.09, (x + 0.1, y, z + h - 0.05), m_iron, parent=parent)
    fl = empty(name, (x + 0.1, y, z + h - 0.05), parent=parent)
    box(0.05, 0.075, 0.065, (0, 0, 0), m_glow, parent=fl); box(0.075, 0.05, 0.065, (0, 0, 0), m_glow, parent=fl)
    lathe([(0.045, 0), (0, 0.04)], m_iron, segs=4, loc=(x + 0.1, y, z + h - 0.005), parent=parent, smooth=False)

def gnarled_tree(base, bark, seed=1, scale=1.0, parent=None):
    rnd = random.Random(seed); x, y, z = base; s = scale
    pts = [(x, y, z), (x + 0.03 * s, y + 0.02 * s, z + 0.35 * s), (x - 0.04 * s, y, z + 0.7 * s), (x + 0.02 * s, y - 0.03 * s, z + 0.95 * s)]
    rs = [0.07, 0.055, 0.04, 0.025]
    for i in range(3): tube(pts[i], pts[i + 1], rs[i] * s, bark, segs=6, r1=rs[i + 1] * s, parent=parent)
    for k in range(5):  # roots
        a = k / 5 * 2 * math.pi + rnd.random() * 0.5
        tube((x, y, z + 0.05 * s), (x + math.cos(a) * 0.17 * s, y + math.sin(a) * 0.17 * s, z), 0.035 * s, bark, segs=4, r1=0.01, parent=parent)
    for k in range(6):  # crooked bare branches
        i = 1 + k % 3; p0 = pts[i]; a = rnd.random() * 2 * math.pi; L = (0.18 + rnd.random() * 0.2) * s
        p1 = (p0[0] + math.cos(a) * L, p0[1] + math.sin(a) * L, p0[2] + L * 0.6)
        tube(p0, p1, rs[i] * 0.5 * s, bark, segs=4, r1=0.006, parent=parent)
        a2 = a + (rnd.random() - 0.5) * 1.5
        tube(p1, (p1[0] + math.cos(a2) * L * 0.5, p1[1] + math.sin(a2) * L * 0.5, p1[2] + L * 0.1), 0.008 * s, bark, segs=3, r1=0.003, parent=parent)

def cp_graveyard():
    """A small stone mausoleum with a peaked roof, two short columns and an iron door with a green soul-light in its crack,
    two soul lanterns, a dead gnarled tree, a freshly dug grave with a dirt heap and a shovel. Grand: a hooded mourner statue
    and soul wisps circling the roof."""
    reset()
    st, st2, st3, ms, ea, ea2, bk, wd, ir, gl, bn = mat("gy_stone", GSTONE), mat("gy_stone2", GSTONE2), mat("gy_stone3", GSTONE3), mat("gy_moss", MOSS), mat("gy_earth", EARTH), mat("gy_earth2", EARTH2), mat("gy_bark", BARK), mat("gy_wood", WOODG), mat("gy_iron", IRONG), mat("gy_soul", SOUL, True), mat("gy_bone", BONE)
    # steps and plinth
    box(0.66, 0.6, 0.05, (0, 0.06, 0.025), st2); box(0.58, 0.5, 0.05, (0, 0.08, 0.075), st)
    # the mausoleum body, set back
    box(0.5, 0.38, 0.46, (0, 0.14, 0.33), st3)
    for x in (-0.2, 0.2):  # columns at the front
        tube((x, -0.08, 0.1), (x, -0.08, 0.56), 0.035, st, segs=8)
        box(0.09, 0.09, 0.03, (x, -0.08, 0.115), st2); box(0.09, 0.09, 0.03, (x, -0.08, 0.56), st2)
    box(0.56, 0.48, 0.05, (0, 0.1, 0.6), st2)  # lintel
    # peaked roof: two sloped slabs and a pediment front
    for sx in (-1, 1): box(0.34, 0.5, 0.035, (sx * 0.14, 0.1, 0.7), st, rot=(0, sx * 0.55, 0))
    bm_tri = [(-0.29, -0.13, 0.625), (0.29, -0.13, 0.625), (0, -0.13, 0.8)]
    import bmesh
    bm = bmesh.new(); vs = [bm.verts.new(p) for p in bm_tri]; vb = [bm.verts.new((p[0], p[1] + 0.46, p[2])) for p in bm_tri]
    bm.faces.new(vs); bm.faces.new(list(reversed(vb)))
    for i in range(3): bm.faces.new((vs[i], vs[(i + 1) % 3], vb[(i + 1) % 3], vb[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); finish(mesh_from_bm(bm, "pediment"), st3, False)
    blob(0.035, (0, -0.135, 0.69), gl, scale=(1, 0.3, 1), seed=2)  # a soul-light gem in the pediment
    box(0.03, 0.03, 0.12, (0, 0.1, 0.86), st2); box(0.09, 0.03, 0.03, (0, 0.1, 0.88), st2)  # a stone cross on the ridge
    # the iron door, slightly ajar, green light in the gap
    box(0.2, 0.025, 0.34, (-0.005, -0.055, 0.27), ir, rot=(0, 0, 0.08))
    for z in (0.17, 0.37): box(0.21, 0.03, 0.02, (-0.005, -0.06, z), mat("gy_iron2", (0.26, 0.27, 0.28)), rot=(0, 0, 0.08))
    fl = empty("flick", (0.1, -0.045, 0.27)); box(0.02, 0.01, 0.32, (0, 0, 0), gl, parent=fl)
    for i in range(8): moss_patch((-0.25 + (i % 4) * 0.17, -0.06 + (i // 4) * 0.42, 0.11 + (i % 3) * 0.12), ms, i)
    # soul lanterns either side of the steps
    lantern((-0.4, -0.2, 0), ir, gl, h=0.5, name="flick")
    lantern((0.4, -0.2, 0), ir, gl, h=0.5, name="flick2")
    # the dead tree behind, to one side
    gnarled_tree((0.42, 0.38, 0), bk, seed=4, scale=1.0)
    # a freshly dug grave in front-left: a dark pit, a heap of earth with a shovel stuck in it
    box(0.16, 0.3, 0.012, (-0.36, -0.48, 0.006), mat("gy_pit", (0.1, 0.08, 0.06)))
    blob(0.1, (-0.16, -0.5, 0.0), ea2, scale=(1.3, 1.6, 0.6), jitter=0.25, seed=7)
    tube((-0.17, -0.5, 0.04), (-0.12, -0.46, 0.34), 0.011, wd, segs=4); box(0.07, 0.015, 0.09, (-0.175, -0.505, 0.03), ir, rot=(0.1, 0.15, 0))
    box(0.06, 0.015, 0.015, (-0.12, -0.46, 0.34), wd)
    blob(0.025, (-0.42, -0.34, 0.015), bn, scale=(1.2, 1, 0.8), seed=8)
    # Grand: a hooded mourner statue on a plinth and soul wisps circling above the roof
    g = empty("grand")
    box(0.2, 0.2, 0.12, (-0.5, 0.3, 0.06), st2, parent=g)
    lathe([(0.1, 0.12), (0.085, 0.3), (0.06, 0.48), (0.07, 0.52), (0.055, 0.6), (0.02, 0.63), (0, 0.63)], st3, segs=10, loc=(-0.5, 0.3, 0), parent=g)
    blob(0.03, (-0.5, 0.255, 0.42), st3, scale=(1.6, 1, 1), seed=11, parent=g)  # clasped hands
    blob(0.03, (-0.5, 0.262, 0.565), mat("gy_shadow", (0.14, 0.14, 0.14)), scale=(1, 0.4, 1.3), seed=12, parent=g)  # the dark of the hood
    sp = empty("spin", (0, 0.1, 1.0), parent=g)
    for k in range(3):
        a = k / 3 * 2 * math.pi
        b = empty("bob", (math.cos(a) * 0.32, math.sin(a) * 0.32, (k - 1) * 0.04), parent=sp)
        blob(0.035, (0, 0, 0), gl, seed=20 + k, parent=b); tube((0, 0, 0), (-math.sin(a) * 0.1, math.cos(a) * 0.1, -0.03), 0.02, gl, segs=4, r1=0.002, parent=b)
    export("cp_graveyard")

def ossuary():
    """wall prop: stone niches set into the wall, stacked with skulls and long bones, a candle stub (front faces -y)"""
    reset(); st, st2, bn, bn2, wx, gl = mat("os_stone", GSTONE), mat("os_stone2", GSTONE2), mat("os_bone", BONE), mat("os_bone2", (0.74, 0.7, 0.6)), mat("os_wax", (0.9, 0.86, 0.74)), mat("os_flame", (1, 0.75, 0.35), True)
    box(0.74, 0.16, 0.8, (0, 0.06, 0.4), st2)
    for z in (0.02, 0.3, 0.58, 0.78): box(0.76, 0.2, 0.04, (0, 0.03, z), st)
    for x in (-0.36, 0.0, 0.36): box(0.04, 0.2, 0.78, (x, 0.03, 0.4), st)
    box(0.66, 0.012, 0.52, (0, -0.02, 0.32), mat("os_dark", (0.16, 0.15, 0.14)))
    rnd = random.Random(5)
    for row, z in enumerate((0.04, 0.32)):
        for k in range(6):
            x = -0.3 + k * 0.12 + rnd.uniform(-0.02, 0.02)
            if (k == 2 or k == 3) and row == 0: continue
            if rnd.random() < 0.55:
                blob(0.045, (x, -0.04, z + 0.05), bn if k % 2 else bn2, scale=(1, 1.1, 0.95), seed=k + row * 10)
                box(0.04, 0.012, 0.016, (x, -0.087, z + 0.035), mat("os_eye", (0.12, 0.11, 0.1)))
            else:
                for j in range(2): tube((x - 0.05, -0.04, z + 0.015 + j * 0.025), (x + 0.05, -0.05, z + 0.02 + j * 0.025), 0.011, bn2, segs=4)
    for k in range(3): tube((-0.08 + k * 0.03, -0.04, 0.06), (0.1 + k * 0.02, -0.05, 0.06), 0.012, bn, segs=4)
    lathe([(0.02, 0), (0.02, 0.05), (0, 0.05)], wx, segs=6, loc=(0.28, -0.04, 0.6)); blob(0.012, (0.28, -0.04, 0.665), gl, scale=(0.8, 0.8, 1.6), seed=3)
    export("ossuary")

def wall_tomb():
    """wall prop: a tomb set against the wall with a carved slab lid, a sunken face-plaque above it and two candles"""
    reset(); st, st2, st3, ms, wx, gl, gs = mat("wt_stone", GSTONE), mat("wt_stone2", GSTONE2), mat("wt_stone3", GSTONE3), mat("wt_moss", MOSS), mat("wt_wax", (0.9, 0.86, 0.74)), mat("wt_flame", (1, 0.75, 0.35), True), mat("wt_soul", SOUL, True)
    box(0.6, 0.3, 0.26, (0, -0.06, 0.13), st2)
    box(0.66, 0.36, 0.05, (0, -0.06, 0.285), st3, rot=(0, 0.02, 0))
    box(0.4, 0.2, 0.03, (0, -0.06, 0.32), st)
    box(0.5, 0.06, 0.5, (0, 0.1, 0.55), st)
    box(0.36, 0.02, 0.32, (0, 0.065, 0.56), st2)
    blob(0.06, (0, 0.06, 0.58), st3, scale=(0.8, 0.5, 1), seed=2)  # a worn carved face
    box(0.06, 0.01, 0.012, (0, 0.03, 0.6), mat("wt_dark", (0.2, 0.2, 0.19)))
    blob(0.012, (-0.02, 0.028, 0.6), gs, seed=4); blob(0.012, (0.02, 0.028, 0.6), gs, seed=5)
    for i, x in enumerate((-0.24, 0.22)):
        h = 0.06 + i * 0.03; lathe([(0.018, 0), (0.018, h), (0, h)], wx, segs=6, loc=(x, -0.14, 0.31)); blob(0.011, (x, -0.14, 0.31 + h + 0.015), gl, scale=(0.8, 0.8, 1.6), seed=i)
    for i in range(4): moss_patch((-0.25 + i * 0.16, -0.21, 0.02 + (i % 2) * 0.1), ms, i)
    export("wall_tomb")

def dead_tree():
    """wall prop: a gnarled dead tree grown up against the rock, roots spread out over the floor"""
    reset(); bk = mat("dt_bark", BARK); gnarled_tree((0, 0.12, 0), bk, seed=9, scale=1.1); export("dead_tree")

def headstone_round():
    reset(); headstone_round_at((0, 0.1, 0), mat("hr_stone", GSTONE), mat("hr_moss", MOSS), seed=1)
    blob(0.09, (0, -0.12, 0), mat("hr_earth", EARTH2), scale=(1.4, 2.4, 0.35), jitter=0.2, seed=2)
    export("headstone_round")

def headstone_lean():
    """floor: an old cracked headstone leaning back, half its top broken off and lying in the grass"""
    reset(); st, st2, ms = mat("hl_stone", GSTONE2), mat("hl_stone3", GSTONE3), mat("hl_moss", MOSS)
    box(0.22, 0.06, 0.3, (0, 0.1, 0.14), st, rot=(0.28, 0, 0.1))
    box(0.14, 0.05, 0.1, (0.05, 0.16, 0.32), st, rot=(0.28, 0, 0.35))
    box(0.1, 0.05, 0.08, (0.18, -0.08, 0.02), st2, rot=(1.4, 0, 0.6))
    moss_patch((-0.06, 0.06, 0.12), ms, 3); moss_patch((0.05, 0.08, 0.04), ms, 4)
    blob(0.09, (0, -0.1, 0), mat("hl_earth", EARTH2), scale=(1.4, 2.4, 0.3), jitter=0.2, seed=5)
    export("headstone_lean")

def cross_stone():
    """floor: a ringed stone cross on a stepped base"""
    reset(); st, st2, ms = mat("cs_stone", GSTONE3), mat("cs_stone2", GSTONE2), mat("cs_moss", MOSS)
    box(0.22, 0.18, 0.05, (0, 0.1, 0.025), st2); box(0.15, 0.12, 0.05, (0, 0.1, 0.075), st2)
    box(0.06, 0.05, 0.42, (0, 0.1, 0.3), st); box(0.24, 0.05, 0.06, (0, 0.1, 0.4), st)
    ring(0.075, 0.014, (0, 0.1, 0.4), st, segs=12, rsegs=4, rot=(math.pi / 2, 0, 0))
    moss_patch((0.03, 0.06, 0.09), ms, 6)
    export("cross_stone")

def tomb_slab():
    """floor: a long lid of stone flat on the ground, cracked across, a small head stone at one end"""
    reset(); st, st2, ms, dk = mat("ts_stone", GSTONE), mat("ts_stone2", GSTONE2), mat("ts_moss", MOSS), mat("ts_crack", (0.2, 0.19, 0.18))
    box(0.3, 0.26, 0.05, (0, -0.05, 0.025), st, rot=(0, 0, 0.02)); box(0.3, 0.24, 0.05, (0.01, 0.2, 0.03), st, rot=(0.04, 0, -0.03))
    box(0.32, 0.012, 0.012, (0, 0.075, 0.056), dk)
    box(0.12, 0.02, 0.006, (0, -0.05, 0.052), dk); box(0.02, 0.1, 0.006, (0, -0.05, 0.052), dk)
    box(0.24, 0.05, 0.16, (0, 0.36, 0.08), st2)
    moss_patch((0.1, -0.15, 0.05), ms, 1); moss_patch((-0.1, 0.25, 0.06), ms, 2)
    export("tomb_slab")

def grave_mound():
    """floor: a low mound of earth with a crooked wooden cross and a wilted posy"""
    reset(); ea, wd, fl = mat("gm_earth", EARTH2), mat("gm_wood", WOODG), mat("gm_flower", (0.55, 0.42, 0.5))
    blob(0.12, (0, -0.02, 0), ea, scale=(1.3, 2.4, 0.45), jitter=0.25, seed=3)
    box(0.03, 0.03, 0.34, (0, 0.24, 0.17), wd, rot=(0.12, 0.15, 0)); box(0.16, 0.025, 0.03, (0.0, 0.235, 0.26), wd, rot=(0.12, 0.15, 0))
    tube((0.02, -0.1, 0.04), (0.06, -0.14, 0.07), 0.006, mat("gm_stem", (0.34, 0.4, 0.22)), segs=3)
    blob(0.015, (0.06, -0.14, 0.07), fl, seed=4); blob(0.012, (0.04, -0.16, 0.06), fl, seed=5)
    export("grave_mound")

def open_grave():
    """floor: a dug grave: a dark pit, a heap of earth beside it and a shovel stuck in the heap"""
    reset(); ea, wd, ir = mat("og_earth", EARTH2), mat("og_wood", WOODG), mat("og_iron", IRONG)
    box(0.2, 0.42, 0.01, (-0.06, 0, 0.005), mat("og_pit", (0.08, 0.06, 0.05)))
    for (x, y, sx, sy) in ((-0.06, -0.22, 0.24, 0.04), (-0.06, 0.22, 0.24, 0.04), (-0.18, 0, 0.04, 0.44), (0.06, 0, 0.04, 0.44)): box(sx, sy, 0.03, (x, y, 0.015), ea)
    blob(0.1, (0.2, 0.05, 0), ea, scale=(1.1, 2.0, 0.6), jitter=0.25, seed=6)
    tube((0.2, 0.0, 0.05), (0.23, 0.04, 0.34), 0.011, wd, segs=4); box(0.07, 0.015, 0.09, (0.198, -0.005, 0.04), ir, rot=(0.1, 0.15, 0)); box(0.06, 0.015, 0.015, (0.23, 0.04, 0.34), wd)
    export("open_grave")

def coffin():
    """floor: an old wooden coffin, its lid slid aside, a lantern-lit glow of soul-light inside"""
    reset(); wd, wdd, ir, gl = mat("cf_wood", WOODG), mat("cf_woodd", (0.28, 0.2, 0.13)), mat("cf_iron", IRONG), mat("cf_soul", SOUL, True)
    import bmesh
    def hexa(z0, h, m, inset=0.0):
        pts = [(0, -0.3 + inset), (0.09 - inset, -0.26 + inset), (0.13 - inset, 0.12), (0.07 - inset, 0.3 - inset), (-0.07 + inset, 0.3 - inset), (-0.13 + inset, 0.12), (-0.09 + inset, -0.26 + inset)]
        bm = bmesh.new(); top = [bm.verts.new((x, y, z0 + h)) for x, y in pts]; bot = [bm.verts.new((x, y, z0)) for x, y in pts]
        bm.faces.new(top); bm.faces.new(list(reversed(bot)))
        for i in range(len(pts)): bm.faces.new((bot[i], bot[(i + 1) % len(pts)], top[(i + 1) % len(pts)], top[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return finish(mesh_from_bm(bm, "coffin"), m, False)
    hexa(0, 0.14, wdd); hexa(0.139, 0.002, gl, inset=0.025)
    lid = hexa(0, 0.03, wd); lid.location = (0.08, 0.04, 0.15); lid.rotation_euler = (0, 0.12, 0.25)
    box(0.02, 0.2, 0.006, (0.08, 0.04, 0.185), ir, rot=(0, 0.12, 0.25)); box(0.12, 0.02, 0.006, (0.07, 0.1, 0.18), ir, rot=(0, 0.12, 0.25))
    export("coffin")

def soul_lantern():
    reset(); lantern((0, 0, 0), mat("sl_iron", IRONG), mat("sl_soul", SOUL, True), h=0.5, name="flick")
    blob(0.05, (0, 0, 0), mat("sl_stone", GSTONE2), scale=(1.4, 1.4, 0.5), seed=1)
    export("soul_lantern")

if __name__ == "__main__":
    for f in (cp_graveyard, ossuary, wall_tomb, dead_tree, headstone_round, headstone_lean, cross_stone, tomb_slab, grave_mound, open_grave, coffin, soul_lantern): f()
