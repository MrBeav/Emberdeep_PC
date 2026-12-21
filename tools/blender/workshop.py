# Workshop models (December 2026), made with Blender as a Python module:
#   python tools/blender/workshop.py assets/models/sculta
# Writes cp_workshop.glb (the centerpiece) and the Workshop props: tool_rack, parts_shelf, lumber_pile (wall props),
# workbench, door_build, grindstone, gear_crate, mine_casings (floor props). Conventions: see kit.py.
import math, random, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

# warm timber, soot-dark iron kept light enough to read on the plank floor, rough grey forge stone, a little brass
STONE, STONE2, IRON, IRON2, STEEL, WOOD, WOODL, WOODD, BRASS, LEATHER, COAL = (0.5, 0.47, 0.44), (0.4, 0.38, 0.36), (0.4, 0.41, 0.44), (0.3, 0.31, 0.34), (0.64, 0.66, 0.7), (0.46, 0.31, 0.17), (0.6, 0.45, 0.27), (0.32, 0.21, 0.12), (0.78, 0.6, 0.28), (0.42, 0.26, 0.16), (0.16, 0.14, 0.13)

def hammer(base, ang, m_head, m_haft, parent=None, L=0.26):
    x, y, z = base; dx, dz = math.sin(ang), math.cos(ang)
    tube((x, y, z), (x + dx * L, y, z + dz * L), 0.011, m_haft, segs=5, parent=parent)
    box(0.09, 0.04, 0.04, (x + dx * L, y, z + dz * L), m_head, rot=(0, ang, 0), parent=parent)

def tongs(base, m, parent=None, L=0.3):
    x, y, z = base
    tube((x - 0.012, y, z), (x - 0.005, y, z + L), 0.007, m, segs=4, parent=parent); tube((x + 0.012, y, z), (x + 0.005, y, z + L), 0.007, m, segs=4, parent=parent)
    box(0.05, 0.02, 0.05, (x, y, z + L + 0.02), m, parent=parent)

def anvil(loc, m, parent=None, s=1.0):
    x, y, z = loc
    box(0.16 * s, 0.1 * s, 0.05 * s, (x, y, z + 0.025 * s), m, parent=parent)
    box(0.09 * s, 0.07 * s, 0.07 * s, (x, y, z + 0.085 * s), m, parent=parent)
    box(0.26 * s, 0.1 * s, 0.06 * s, (x, y, z + 0.15 * s), m, parent=parent)
    tube((x + 0.13 * s, y, z + 0.15 * s), (x + 0.24 * s, y, z + 0.165 * s), 0.035 * s, m, segs=6, r1=0.004, parent=parent)

def barrel(loc, m_wood, m_band, h=0.32, r=0.12, water=None, parent=None):
    x, y, z = loc
    lathe([(r * 0.86, 0), (r, h * 0.5), (r * 0.86, h), (0, h)], m_wood, segs=12, loc=(x, y, z), parent=parent)
    for f in (0.12, 0.88): ring(r * (0.9 if f < 0.5 else 0.9), 0.01, (x, y, z + h * f), m_band, segs=14, rsegs=3, parent=parent)
    if water: lathe([(r * 0.82, h + 0.002), (0, h + 0.002)], water, segs=12, loc=(x, y, z), parent=parent)

def cp_workshop():
    """A rough stone forge under a smoke hood, glowing coals and a flame, leather bellows on its side, an anvil on a stump in
    front, a quench barrel and a tool stand. Grand: a timber frame with a big gear that turns and a trip hammer."""
    reset()
    st, st2, ir, ir2, sl, wd, wdl, wdd, br, lt = mat("ws_stone", STONE), mat("ws_stone2", STONE2), mat("ws_iron", IRON), mat("ws_iron2", IRON2), mat("ws_steel", STEEL), mat("ws_wood", WOOD), mat("ws_woodl", WOODL), mat("ws_woodd", WOODD), mat("ws_brass", BRASS), mat("ws_leather", LEATHER)
    rnd = random.Random(3)
    # the forge: a hearth of rough stones built up into a box, a smoke hood and chimney
    for i in range(14):
        a = i / 14 * 2 * math.pi; rx, ry = 0.3 * math.cos(a), 0.2 * math.sin(a)
        blob(0.09, (rx, ry + 0.2, 0.06 + (i % 2) * 0.1), st if i % 3 else st2, scale=(1.2, 1, 0.8), jitter=0.3, seed=i)
    box(0.56, 0.38, 0.22, (0, 0.2, 0.11), st2)
    box(0.42, 0.26, 0.03, (0, 0.18, 0.235), mat("ws_coalbed", COAL))
    lathe([(0.25, 0.6), (0.17, 0.74), (0.08, 0.86), (0.08, 1.04), (0.1, 1.06), (0.1, 1.09), (0, 1.09)], st2, segs=8, loc=(0, 0.22, 0), smooth=False)
    for x in (-0.25, 0.25): tube((x, 0.36, 0.22), (x * 0.95, 0.34, 0.62), 0.03, st, segs=5)
    fl = empty("flick", (0, 0.16, 0.24))
    blob(0.06, (0, 0, 0.01), mat("ws_coal", (1, 0.42, 0.12), True), scale=(3, 1.8, 0.4), jitter=0.3, seed=9, parent=fl)
    f2 = empty("flick2", (0, 0.18, 0.25))
    lathe([(0.065, 0), (0.045, 0.06), (0, 0.15)], mat("ws_flame", (1, 0.55, 0.15), True), segs=7, parent=f2)
    # bellows on the forge's left side, pointing in
    box(0.05, 0.22, 0.14, (-0.46, 0.2, 0.3), lt, rot=(0, 0.25, 0)); box(0.02, 0.24, 0.16, (-0.5, 0.2, 0.32), wd, rot=(0, 0.35, 0)); box(0.02, 0.24, 0.16, (-0.42, 0.2, 0.27), wd, rot=(0, 0.15, 0))
    tube((-0.41, 0.2, 0.25), (-0.3, 0.2, 0.18), 0.02, ir2, segs=5); tube((-0.55, 0.2, 0.4), (-0.7, 0.2, 0.5), 0.014, wdd, segs=4)
    tube((-0.48, 0.12, 0), (-0.48, 0.12, 0.24), 0.018, wdd, segs=4); tube((-0.48, 0.28, 0), (-0.48, 0.28, 0.24), 0.018, wdd, segs=4)
    # the anvil on a tree stump in front of the forge, a hammer resting on it and a glowing bar
    lathe([(0.13, 0), (0.115, 0.04), (0.11, 0.2), (0, 0.2)], wdd, segs=9, loc=(0.05, -0.32, 0))
    lathe([(0.105, 0.2), (0, 0.2)], wdl, segs=9, loc=(0.05, -0.32, 0.002))
    anvil((0.05, -0.32, 0.2), ir, s=1.15)
    hammer((-0.08, -0.36, 0.37), 1.35, sl, wd)
    box(0.16, 0.02, 0.018, (0.12, -0.3, 0.375), mat("ws_hot", (1, 0.5, 0.15), True), rot=(0, 0, 0.3))
    # the quench barrel and a tool stand with tongs and hammers
    barrel((0.46, -0.1, 0), wdd, ir2, h=0.3, r=0.11, water=mat("ws_water", (0.2, 0.26, 0.28)))
    tube((0.45, 0.32, 0), (0.45, 0.32, 0.48), 0.02, wd, segs=5); box(0.3, 0.04, 0.03, (0.45, 0.32, 0.46), wd)
    tongs((0.36, 0.3, 0.12), ir2, L=0.3); tongs((0.54, 0.3, 0.14), ir2, L=0.28)
    # Grand: a timber frame with a big wooden gear (turns) driving a trip hammer, a brass-hubbed gear beside it
    g = empty("grand")
    for (x, y) in ((-0.62, -0.25), (-0.62, 0.22)): tube((x, y, 0), (x, y, 0.9), 0.035, wd, parent=g, segs=6)
    tube((-0.62, -0.28, 0.86), (-0.62, 0.25, 0.86), 0.03, wdd, parent=g, segs=6)
    gz = empty("spinz", (-0.62, -0.32, 0.55), parent=g)  # turns about the game's z (this file's y)
    gear(0.22, 12, 0.05, (0, 0, 0), wdl, parent=gz)
    gear(0.07, 8, 0.07, (0, 0, 0), br, parent=gz)
    for k in range(3):
        a = k / 3 * math.pi
        box(0.4, 0.02, 0.025, (0, 0, 0), wd, rot=(0, a, 0), parent=gz)
    tube((-0.62, -0.38, 0.55), (-0.62, 0.3, 0.55), 0.022, ir2, parent=g, segs=6)
    tube((-0.62, 0.22, 0.6), (-0.3, 0.0, 0.34), 0.022, wd, parent=g, segs=5); box(0.1, 0.07, 0.07, (-0.28, -0.01, 0.32), ir, parent=g)
    export("cp_workshop")

def tool_rack():
    """wall prop: a timber board on two posts hung with hammers, tongs, a saw, a file and a coil of rope (front faces -y)"""
    reset(); wd, wdd, ir, sl, rp = mat("tr_wood", WOOD), mat("tr_woodd", WOODD), mat("tr_iron", IRON2), mat("tr_steel", STEEL), mat("tr_rope", (0.62, 0.5, 0.33))
    for x in (-0.33, 0.33): tube((x, 0.02, 0), (x * 1.02, 0.03, 0.7), 0.024, wdd, segs=6)
    box(0.74, 0.03, 0.34, (0, 0.03, 0.48), wd, rot=(0, 0.02, 0))
    for (x, a) in ((-0.24, math.pi), (-0.1, math.pi + 0.1)): hammer((x, -0.02, 0.6), a, ir, wdd, L=0.22)
    tongs((0.03, -0.02, 0.3), ir, L=0.3)
    box(0.22, 0.008, 0.07, (0.2, -0.02, 0.5), sl, rot=(0, 0.1, 0)); box(0.06, 0.02, 0.06, (0.33, -0.02, 0.5), wdd)
    tube((0.12, -0.02, 0.34), (0.15, -0.02, 0.5), 0.008, sl, segs=4)
    ring(0.06, 0.018, (0.27, -0.03, 0.32), rp, segs=12, rsegs=4, rot=(math.pi / 2, 0, 0))
    box(0.1, 0.06, 0.06, (-0.18, -0.03, 0.03), wdd)
    export("tool_rack")

def parts_shelf():
    """wall prop: rough shelves full of trap and door parts - gears, springs, vent grilles, rivet jars and an ember-mine casing"""
    reset(); wd, wdd, ir, ir2, br, gl = mat("ps_wood", WOOD), mat("ps_woodd", WOODD), mat("ps_iron", IRON), mat("ps_iron2", IRON2), mat("ps_brass", BRASS), mat("ps_glow", (1, 0.5, 0.15), True)
    for x in (-0.34, 0.34): box(0.04, 0.22, 0.86, (x, 0.0, 0.43), wdd)
    for z in (0.06, 0.34, 0.62): box(0.7, 0.22, 0.03, (0, 0.0, z), wd)
    gear(0.07, 8, 0.02, (-0.22, -0.02, 0.43), ir); gear(0.05, 7, 0.02, (-0.12, -0.04, 0.41), br)
    for k in range(3): ring(0.025, 0.006, (0.04 + k * 0.012, -0.02, 0.37 + k * 0.022), ir2, segs=8, rsegs=3)
    box(0.16, 0.12, 0.02, (0.2, 0.0, 0.43), ir2, rot=(0.9, 0, 0.1))
    for k in range(5): box(0.012, 0.12, 0.012, (0.14 + k * 0.03, 0.0, 0.43), ir, rot=(0.9, 0, 0.1))
    lathe([(0.05, 0), (0.06, 0.06), (0.05, 0.1), (0, 0.11)], ir2, segs=10, loc=(-0.18, 0.0, 0.645)); blob(0.012, (-0.18, 0.0, 0.76), gl, seed=1)
    for (x, h) in ((0.0, 0.1), (0.1, 0.08)): lathe([(0.035, 0), (0.035, h), (0.025, h + 0.01), (0, h + 0.01)], mat("ps_jar", (0.5, 0.42, 0.32)), segs=8, loc=(x, 0.0, 0.635))
    gear(0.08, 9, 0.025, (0.24, 0.0, 0.73), ir); box(0.3, 0.08, 0.04, (-0.1, 0.0, 0.1), ir2, rot=(0, 0, 0.1)); lathe([(0.06, 0), (0.07, 0.12), (0, 0.13)], wdd, segs=8, loc=(0.2, 0.0, 0.075))
    export("parts_shelf")

def lumber_pile():
    """wall prop: planks and beams leaning against the wall, a few lying at their feet, and a saw-horse"""
    reset(); wd, wdl, wdd = mat("lp_wood", WOOD), mat("lp_woodl", WOODL), mat("lp_woodd", WOODD)
    for k in range(5):
        x = -0.28 + k * 0.13; lean = 0.22 + 0.04 * (k % 2)
        box(0.1, 0.025, 0.8, (x, 0.08 - lean * 0.4, 0.38), wdl if k % 2 else wd, rot=(-lean, 0, 0.03 * (k - 2)))
    for k in range(3): box(0.6, 0.08, 0.05, (0.0, -0.18 + k * 0.03, 0.025 + k * 0.05), wdd if k % 2 else wd, rot=(0, 0, 0.05 * k))
    export("lumber_pile")

def workbench():
    """floor: a heavy workbench with a vice, a half-made flame-vent grille, a hammer, a mallet and shavings"""
    reset(); wd, wdd, wdl, ir, ir2, sl = mat("wb_wood", WOOD), mat("wb_woodd", WOODD), mat("wb_woodl", WOODL), mat("wb_iron", IRON), mat("wb_iron2", IRON2), mat("wb_steel", STEEL)
    box(0.7, 0.36, 0.05, (0, 0, 0.36), wdl)
    for (x, y) in ((-0.3, -0.14), (0.3, -0.14), (-0.3, 0.14), (0.3, 0.14)): box(0.05, 0.05, 0.34, (x, y, 0.17), wdd)
    box(0.62, 0.04, 0.04, (0, 0.14, 0.08), wdd)
    box(0.08, 0.1, 0.06, (0.3, -0.18, 0.4), ir); box(0.04, 0.03, 0.1, (0.3, -0.24, 0.36), ir2); tube((0.24, -0.24, 0.38), (0.36, -0.24, 0.38), 0.006, sl, segs=4)
    box(0.22, 0.18, 0.015, (-0.08, 0.02, 0.395), ir2, rot=(0, 0, 0.2))
    for k in range(5): box(0.012, 0.18, 0.02, (-0.16 + k * 0.04, 0.02, 0.405), ir, rot=(0, 0, 0.2))
    hammer((0.08, 0.12, 0.395), 1.55, sl, wd, L=0.2)
    lathe([(0.04, 0), (0.04, 0.1), (0, 0.1)], wdd, segs=8, loc=(-0.28, -0.08, 0.385))
    for k in range(6): blob(0.012, (-0.2 + k * 0.08, -0.25 + (k % 3) * 0.04, 0.005), wdl, scale=(2, 1, 0.4), seed=k)
    export("workbench")

def door_build():
    """floor: an Iron Door being built, laid across two trestles: planks, iron bands and studs, a bucket of rivets"""
    reset(); wd, wdd, ir, ir2 = mat("db_wood", WOOD), mat("db_woodd", WOODD), mat("db_iron", IRON), mat("db_iron2", IRON2)
    for x in (-0.26, 0.26):
        for y in (-0.1, 0.1): tube((x, y * 1.6, 0), (x, y * 0.4, 0.26), 0.014, wdd, segs=4)
        box(0.05, 0.4, 0.04, (x, 0, 0.27), wd)
    for k in range(4): box(0.16, 0.66, 0.03, (-0.24 + k * 0.16, 0, 0.305), wd if k % 2 else wdd)
    for y in (-0.22, 0.22): box(0.7, 0.05, 0.012, (0, y, 0.325), ir)
    for y in (-0.22, 0.22):
        for x in (-0.28, -0.1, 0.1, 0.28): blob(0.012, (x, y, 0.33), ir2, scale=(1, 1, 0.6), seed=int(x * 100))
    lathe([(0.05, 0), (0.06, 0.08), (0, 0.08)], ir2, segs=8, loc=(0.36, 0.3, 0)); lathe([(0.05, 0.075), (0, 0.075)], ir, segs=8, loc=(0.36, 0.3, 0.002))
    export("door_build")

def grindstone():
    """floor: a round grindstone in a timber frame with a crank handle and a water trough below"""
    reset(); st, wd, wdd, ir = mat("gs_stone", (0.62, 0.58, 0.52)), mat("gs_wood", WOOD), mat("gs_woodd", WOODD), mat("gs_iron", IRON2)
    tube((0, -0.035, 0.3), (0, 0.035, 0.3), 0.17, st, segs=16, smooth=False)
    for y in (-0.06, 0.06):
        tube((-0.14, y, 0), (0, y, 0.32), 0.02, wd, segs=5); tube((0.14, y, 0), (0, y, 0.32), 0.02, wd, segs=5)
    tube((0, -0.1, 0.3), (0, 0.1, 0.3), 0.012, ir, segs=5); tube((0, -0.1, 0.3), (0, -0.12, 0.42), 0.01, ir, segs=4); tube((0, -0.12, 0.42), (0, -0.2, 0.42), 0.014, wdd, segs=4)
    box(0.3, 0.12, 0.06, (0, 0, 0.03), wdd); box(0.26, 0.08, 0.01, (0, 0, 0.061), mat("gs_water", (0.2, 0.26, 0.28)))
    export("grindstone")

def gear_crate():
    """floor: an open crate spilling gears, springs and bolts"""
    reset(); wd, wdd, ir, br = mat("gc_wood", WOOD), mat("gc_woodd", WOODD), mat("gc_iron", IRON), mat("gc_brass", BRASS)
    for (x, y, sx, sy) in ((0, -0.13, 0.3, 0.025), (0, 0.13, 0.3, 0.025), (-0.14, 0, 0.025, 0.26), (0.14, 0, 0.025, 0.26)): box(sx, sy, 0.18, (x, y, 0.09), wd)
    box(0.28, 0.24, 0.02, (0, 0, 0.01), wdd)
    gear(0.06, 8, 0.02, (-0.04, 0.0, 0.17), ir, axis="z"); gear(0.045, 7, 0.02, (0.06, 0.03, 0.18), br, axis="z")
    gear(0.07, 9, 0.02, (0.22, -0.1, 0.012), ir, axis="z"); gear(0.04, 7, 0.02, (0.25, 0.06, 0.012), br, axis="z")
    for k in range(4): ring(0.02, 0.005, (0.2, 0.12, 0.01 + k * 0.012), ir, segs=8, rsegs=3)
    box(0.3, 0.18, 0.02, (0.04, -0.27, 0.01), wd, rot=(0, 0, 0.25))
    export("gear_crate")

def mine_casings():
    """floor: a row of iron Ember Mine casings waiting for their charge, one glowing, and a coil of fuse cord"""
    reset(); ir, ir2, gl, rp = mat("mc_iron", IRON), mat("mc_iron2", IRON2), mat("mc_glow", (1, 0.48, 0.12), True), mat("mc_cord", (0.62, 0.5, 0.33))
    for k, (x, y) in enumerate(((-0.15, -0.05), (0.0, 0.06), (0.15, -0.04))):
        lathe([(0.055, 0), (0.075, 0.04), (0.07, 0.09), (0.04, 0.11), (0.02, 0.13), (0, 0.13)], ir if k % 2 else ir2, segs=10, loc=(x, y, 0))
        if k == 1:
            for a in (0, 2.1, 4.2): blob(0.012, (x + 0.06 * math.cos(a), y + 0.06 * math.sin(a), 0.07), gl, seed=k)
    ring(0.05, 0.008, (0.2, 0.18, 0.008), rp, segs=12, rsegs=3); ring(0.035, 0.008, (0.2, 0.18, 0.02), rp, segs=10, rsegs=3)
    export("mine_casings")

if __name__ == "__main__":
    for f in (cp_workshop, tool_rack, parts_shelf, lumber_pile, workbench, door_build, grindstone, gear_crate, mine_casings): f()
