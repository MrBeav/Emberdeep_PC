# Textured props for the Treasury and room corners: chests, gold piles, barrels and crates.
#   python tools/blender/ember_props.py <texture dir> assets/models/props
# <texture dir> holds Poly Haven CC0 2K maps named <asset>_<diff|rough|nor_gl|disp>_2k.jpg for
# medieval_wood, dark_wooden_planks, rust_coarse_01 and blackened_iron (a darkened copy of rust_coarse_01).
# Each prop is built twice: a detailed version with the photo-scanned materials (bevels, rivets, ~1,000 coins)
# and a light version for the game. The detailed one is baked onto the light one (colour x ambient occlusion)
# into one 512 JPEG, so each file is one mesh with one material, as the PROP_FILES loader expects.
# Sizes match the KayKit models they replace (Z up here, front faces -y), so the game's pp() scales still fit.
import bpy, bmesh, math, os, random, sys
from math import radians, sin, cos, pi
from mathutils import Vector, Matrix, Euler

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
TEX = os.path.abspath(argv[0] if argv else "tex")
OUT = os.path.abspath(argv[1] if len(argv) > 1 else "assets/models/props")
ONLY = set(argv[2].split(",")) if len(argv) > 2 else None
RES = 512

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = 48
    s.render.bake.margin = 6

def inp(n, *names):
    for k in names:
        if k in n.inputs:
            return n.inputs[k]

def img(path, noncolor=False):
    im = bpy.data.images.load(path, check_existing=True)
    if noncolor:
        im.colorspace_settings.name = "Non-Color"
    return im

def pbr(name, asset, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    uv = nt.nodes.new("ShaderNodeTexCoord")
    for k, sock, nc in (("diff", "Base Color", False), ("rough", "Roughness", True)):
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = img(os.path.join(TEX, f"{asset}_{k}_2k.jpg"), nc)
        nt.links.new(uv.outputs["UV"], t.inputs["Vector"]); nt.links.new(t.outputs["Color"], inp(b, sock))
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = img(os.path.join(TEX, f"{asset}_nor_gl_2k.jpg"), True)
    nt.links.new(uv.outputs["UV"], t.inputs["Vector"])
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(t.outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs[0], inp(b, "Normal"))
    inp(b, "Metallic").default_value = metal
    return m

def const(name, col, rough=0.4, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    inp(b, "Base Color").default_value = (*col, 1); inp(b, "Roughness").default_value = rough; inp(b, "Metallic").default_value = metal
    return m

def mats():
    return {"oak": pbr("oak", "medieval_wood"), "wood": pbr("wood", "dark_wooden_planks"),
            "iron": pbr("iron", "blackened_iron", 0.0), "rust": pbr("rust", "rust_coarse_01"),
            "gold": const("gold", (0.95, 0.6, 0.1), 0.3), "gold2": const("gold2", (0.8, 0.45, 0.05), 0.3), "ruby": const("ruby", (0.85, 0.05, 0.06), 0.1),
            "sapphire": const("sapphire", (0.08, 0.3, 0.95), 0.1), "dark": const("dark", (0.02, 0.015, 0.01), 0.9)}

# ------------------------------------------------------------------ geometry
def box_uv(me, tile=1.0):
    bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            c = l.vert.co
            u, v = ((c.y, c.z) if ax == 0 else (c.x, c.z) if ax == 1 else (c.x, c.y))
            l[uv].uv = (u / tile, v / tile)
    bm.to_mesh(me); bm.free()

def cyl_uv(me, tile=1.0):
    bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        if abs(f.normal.z) > 0.8:
            for l in f.loops:
                l[uv].uv = (l.vert.co.x / tile, l.vert.co.y / tile)
            continue
        a0 = math.atan2(f.calc_center_median().y, f.calc_center_median().x)
        for l in f.loops:
            a = math.atan2(l.vert.co.y, l.vert.co.x)
            if a - a0 > pi: a -= 2 * pi
            if a0 - a > pi: a += 2 * pi
            r = Vector((l.vert.co.x, l.vert.co.y)).length
            l[uv].uv = (l.vert.co.z / tile, a * max(r, 0.05) / tile)  # staves run up the barrel
    bm.to_mesh(me); bm.free()

class Part:
    """Collects bmesh pieces with materials, merges into one object."""
    def __init__(self, name):
        self.name, self.parts = name, []
    def add(self, bm, mat, uv="box", tile=1.0, m=None):
        if m is not None:
            bm.transform(m)
        me = bpy.data.meshes.new("tmp"); bm.to_mesh(me); bm.free()
        (cyl_uv if uv == "cyl" else box_uv)(me, tile)
        self.parts.append((me, mat))
    def build(self):
        ms = []
        for _, m in self.parts:
            if m not in ms:
                ms.append(m)
        bm = bmesh.new()
        for me, m in self.parts:
            for p in me.polygons:
                p.material_index = ms.index(m)
            bm.from_mesh(me); bpy.data.meshes.remove(me)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        me = bpy.data.meshes.new(self.name); bm.to_mesh(me); bm.free()
        for m in ms:
            me.materials.append(m)
        o = bpy.data.objects.new(self.name, me); bpy.context.scene.collection.objects.link(o)
        for p in me.polygons:
            p.use_smooth = True
        try:
            me.set_sharp_from_angle(angle=radians(35))
        except Exception:
            pass
        return o

def block(x0, x1, y0, y1, z0, z1, bev=0.0, seg=1):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(x1 - x0, y1 - y0, z1 - z0), verts=bm.verts)
    bmesh.ops.translate(bm, vec=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), verts=bm.verts)
    if bev > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=bev, segments=seg, affect='EDGES', profile=0.5)
    return bm

def cylinder(r1, r2, depth, seg=16, z=0.0, caps=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, segments=seg, radius1=r1, radius2=r2, depth=depth)
    bmesh.ops.translate(bm, vec=(0, 0, z + depth / 2), verts=bm.verts)
    return bm

def ico(r, sub=1):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r); return bm

def prism(pts_yz, x0, x1):
    """Closed prism from a (y, z) outline, extruded along x."""
    bm = bmesh.new()
    f = [bm.verts.new((x0, y, z)) for y, z in pts_yz]; k = [bm.verts.new((x1, y, z)) for y, z in pts_yz]
    bm.faces.new(f); bm.faces.new(k[::-1]); n = len(f)
    for j in range(n):
        jj = (j + 1) % n; bm.faces.new((f[j], k[j], k[jj], f[jj]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm

# ------------------------------------------------------------------ props (metres, Z up, front -y, base on z=0)
def chest(hi, M, open_lid=False):
    P = Part("chest_hi" if hi else "chest_lo")
    W, D, H = 1.1, 0.65, 0.5
    bev = 0.012 if hi else 0.0
    P.add(block(-W / 2, W / 2, -D / 2, D / 2, 0.0, H, bev, 2 if hi else 1), M["oak"], tile=1.2)
    R = D / 2; n = 7 if hi else 5
    lid = Matrix.Identity(4)
    if open_lid:  # hinge on the back top edge, swung open past upright
        lid = Matrix.Translation((0, D / 2, H)) @ Matrix.Rotation(radians(-105), 4, 'X') @ Matrix.Translation((0, -D / 2, -H))
    def arc(r0, r1, a0, a1):
        return [(cos(a0) * r1, sin(a0) * r1 * 0.75 + H), (cos(a1) * r1, sin(a1) * r1 * 0.75 + H),
                (cos(a1) * r0, sin(a1) * r0 * 0.75 + H), (cos(a0) * r0, sin(a0) * r0 * 0.75 + H)]
    for i in range(n):
        a0, a1 = pi * i / n, pi * (i + 1) / n
        P.add(prism(arc(R - 0.04, R, a0, a1), -W / 2, W / 2), M["oak"], tile=1.2, m=lid)
    for sgn in (-1, 1):
        bm = bmesh.new(); ring = [bm.verts.new((sgn * W / 2, cos(pi * i / 12) * R, H + sin(pi * i / 12) * R * 0.75)) for i in range(13)]
        bm.faces.new(ring if sgn > 0 else ring[::-1]); P.add(bm, M["oak"], tile=1.2, m=lid)
    segs = 12 if hi else 6
    for x in (-W / 2 + 0.12, -0.03, W / 2 - 0.15):
        P.add(block(x, x + 0.06, -D / 2 - 0.012, D / 2 + 0.012, -0.004, H, 0.004 if hi else 0), M["iron"], tile=0.5)
        for i in range(segs):
            a0, a1 = pi * i / segs, pi * (i + 1) / segs
            P.add(prism(arc(R - 0.01, R + 0.012, a0, a1), x, x + 0.06), M["iron"], tile=0.5, m=lid)
        if hi:
            for zz in (0.08, 0.25, 0.42):
                for y in (-D / 2 - 0.014, D / 2 + 0.014):
                    P.add(ico(0.012), M["iron"], m=Matrix.Translation((x + 0.03, y, zz)))
    for x in (-W / 2, W / 2):
        for y in (-D / 2, D / 2):
            P.add(block(x - 0.016, x + 0.016, y - 0.016, y + 0.016, 0.0, 0.13, 0.004 if hi else 0), M["iron"], tile=0.5)
    P.add(block(-0.08, 0.08, -D / 2 - 0.022, -D / 2, H - 0.18, H - 0.0, 0.006 if hi else 0), M["iron"], tile=0.5)
    if not open_lid:
        P.add(block(-0.025, 0.025, -D / 2 - 0.036, -D / 2 - 0.022, H - 0.12, H + 0.1, 0.004 if hi else 0), M["iron"], tile=0.5)
    if hi:
        kh = cylinder(0.012, 0.012, 0.01, 10); P.add(kh, M["dark"], m=Matrix.Translation((0, -D / 2 - 0.023, H - 0.09)) @ Matrix.Rotation(radians(90), 4, 'X'))
    if open_lid:  # heaped gold inside, spilling over the front
        pile(P, hi, M, rx=W / 2 - 0.06, ry=D / 2 - 0.06, h=0.18, z0=H - 0.08, n=420, seed=5, spill=True)
        if not hi:  # dark inner walls so the opening reads from above
            P.add(block(-W / 2 + 0.03, W / 2 - 0.03, -D / 2 + 0.03, D / 2 - 0.03, H - 0.1, H - 0.09), M["dark"])
    return P.build()

def pile(P, hi, M, rx, ry, h, z0=0.0, n=900, seed=1, spill=False, gems=8, stacks=0):
    """A gold heap: hi = hundreds of coins and gems on a core; lo = the core plus a few big-ish coins for the silhouette."""
    rnd = random.Random(seed)
    core = bmesh.new(); bmesh.ops.create_uvsphere(core, u_segments=24 if hi else 16, v_segments=10 if hi else 6, radius=1.0)
    bmesh.ops.delete(core, geom=[v for v in core.verts if v.co.z < -0.01], context='VERTS')
    for v in core.verts:
        v.co.z = v.co.z ** 1.4 if v.co.z > 0 else v.co.z
    bmesh.ops.scale(core, vec=(rx, ry, h), verts=core.verts)
    P.add(core, M["gold"], m=Matrix.Translation((0, 0, z0)))
    def height(x, y):
        d = (x / rx) ** 2 + (y / ry) ** 2
        return h * max(0.0, 1 - d) ** 0.7 if d < 1 else 0.0
    count = n if hi else max(10, n // 19)
    seg, r = (10, 0.022) if hi else (5, 0.032)
    for k in range(count):
        x = rnd.gauss(0, rx * 0.45); y = rnd.gauss(0, ry * 0.45)
        if spill and k % 9 == 0:
            y = -ry - rnd.uniform(0.0, 0.08); x = rnd.uniform(-rx, rx) * 0.8
        z = z0 + height(x, y) + rnd.uniform(-0.006, 0.004)
        if spill and y < -ry:
            z = rnd.uniform(0.002, z0) if rnd.random() < 0.3 else 0.003
        c = cylinder(r, r, 0.005, seg, caps=True)
        P.add(c, M["gold2" if hi and k % 5 == 0 else "gold"], m=Matrix.Translation((x, y, max(0.003, z))) @ Euler((rnd.uniform(-0.7, 0.7), rnd.uniform(-0.7, 0.7), rnd.uniform(0, 6.28))).to_matrix().to_4x4())
    for s in range(stacks):  # a few neat coin columns on big heaps (reads well from above)
        a = rnd.uniform(0, 2 * pi); d = rnd.uniform(0.35, 0.75)
        x, y = cos(a) * rx * d, sin(a) * ry * d; hh = rnd.uniform(0.12, 0.3) * (h / 0.6)
        P.add(cylinder(0.05, 0.05, hh, 12 if hi else 8), M["gold"], m=Matrix.Translation((x, y, z0 + height(x, y) * 0.7)))
    if hi:
        for k in range(gems):
            g = ico(rnd.uniform(0.025, 0.045)); bmesh.ops.scale(g, vec=(1, 1, 0.7), verts=g.verts)
            x, y = rnd.gauss(0, rx * 0.4), rnd.gauss(0, ry * 0.4)
            P.add(g, M["ruby" if k % 2 else "sapphire"], m=Matrix.Translation((x, y, z0 + height(x, y) + 0.01)))

def gold(hi, M, size):
    P = Part("gold_hi" if hi else "gold_lo")
    rx, ry, h, n, st = {"l": (0.7, 0.8, 0.62, 1500, 5), "m": (0.48, 0.5, 0.34, 800, 2), "s": (0.46, 0.43, 0.2, 450, 1)}[size]
    pile(P, hi, M, rx, ry, h, n=n, seed={"l": 11, "m": 12, "s": 13}[size], gems={"l": 10, "m": 6, "s": 3}[size], stacks=st)
    return P.build()

def barrel(hi, M, height=1.0):
    P = Part("barrel_hi" if hi else "barrel_lo")
    H, R0, R1 = height, 0.3 * height, 0.36 * height
    seg, rings = (24, 12) if hi else (14, 6)
    bm = bmesh.new(); rows = []
    for j in range(rings + 1):
        z = H * j / rings; r = R0 + (R1 - R0) * sin(pi * j / rings)
        rows.append([bm.verts.new((cos(2 * pi * i / seg) * r, sin(2 * pi * i / seg) * r, z)) for i in range(seg)])
    for j in range(rings):
        for i in range(seg):
            ii = (i + 1) % seg; bm.faces.new((rows[j][i], rows[j][ii], rows[j + 1][ii], rows[j + 1][i]))
    for j, dz in ((0, 0.03), (rings, -0.03)):
        cen = [bm.verts.new((v.co.x * 0.92, v.co.y * 0.92, v.co.z + dz * height)) for v in rows[j]]
        for i in range(seg):
            ii = (i + 1) % seg
            bm.faces.new((rows[j][i], cen[i], cen[ii], rows[j][ii]) if j == 0 else (rows[j][ii], cen[ii], cen[i], rows[j][i]))
        bm.faces.new(cen if j == rings else cen[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    P.add(bm, M["wood"], uv="cyl", tile=1.0)
    for zz in (0.08, 0.3, 0.7, 0.92):
        r = R0 + (R1 - R0) * sin(pi * zz) + 0.007 * height
        hoop = cylinder(r, r, 0.05 * height, seg, z=zz * H - 0.025 * height, caps=False)
        if hi:
            bmesh.ops.solidify(hoop, geom=hoop.faces[:], thickness=0.006)
        P.add(hoop, M["iron"], uv="cyl", tile=0.5)
    if hi:  # bung and nails
        P.add(cylinder(0.035, 0.03, 0.02, 10), M["dark"], m=Matrix.Translation((0.12, 0.0, H - 0.03 * height)))
        for zz in (0.08, 0.3, 0.7, 0.92):
            for i in range(6):
                a = 2 * pi * i / 6 + zz
                r = R0 + (R1 - R0) * sin(pi * zz) + 0.012 * height
                P.add(ico(0.008), M["iron"], m=Matrix.Translation((cos(a) * r, sin(a) * r, zz * H)))
    return P

def crate(P, hi, M, m, S=0.9):
    t = 0.07; b = 0.008 if hi else 0.0
    def add(bm):
        P.add(bm, M["wood"], tile=1.0, m=m)
    add(block(-S / 2 + 0.03, S / 2 - 0.03, -S / 2 + 0.03, S / 2 - 0.03, 0.03, S - 0.03, 0.005 if hi else 0))
    for x in (-S / 2, S / 2 - t):
        for y in (-S / 2, S / 2 - t):
            add(block(x, x + t, y, y + t, 0, S, b))
    for z in (0, S - t):
        add(block(-S / 2, S / 2, -S / 2, -S / 2 + t, z, z + t, b)); add(block(-S / 2, S / 2, S / 2 - t, S / 2, z, z + t, b))
        add(block(-S / 2, -S / 2 + t, -S / 2, S / 2, z, z + t, b)); add(block(S / 2 - t, S / 2, -S / 2, S / 2, z, z + t, b))
    for sgn in (-1, 1):
        bm = block(-0.6, 0.6, -0.03, 0.0, -0.035, 0.035, 0.006 if hi else 0)
        bm.transform(Matrix.Translation((0, sgn * S / 2 + (0.0 if sgn > 0 else 0.03), S / 2)) @ Matrix.Rotation(radians(45 * sgn), 4, 'Y'))
        add(bm)
    if hi:  # nails at the frame corners
        for x in (-S / 2 + 0.035, S / 2 - 0.035):
            for z in (0.035, S - 0.035):
                P.add(ico(0.009), M["iron"], m=m @ Matrix.Translation((x, -S / 2 - 0.002, z)))

def crates(hi, M, layout):
    P = Part("crates_hi" if hi else "crates_lo")
    for (x, y, z, rz, s) in layout:
        crate(P, hi, M, Matrix.Translation((x, y, z)) @ Matrix.Rotation(radians(rz), 4, 'Z'), s)
    return P.build()

# ------------------------------------------------------------------ bake hi -> lo and export
def atlas_uv(o):
    me = o.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name="UVMap")
    bpy.context.view_layer.objects.active = o
    for x in bpy.context.view_layer.objects:
        x.select_set(x == o)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=radians(60), island_margin=0.012, area_weight=0.6)
    bpy.ops.object.mode_set(mode='OBJECT')

AO_FLOOR = 0.25
def bake(hi, lo, name, scale_to, rot=None):
    atlas_uv(lo)
    me = lo.data; me.materials.clear()
    m = bpy.data.materials.new("M_" + name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    me.materials.append(m)
    dimg = bpy.data.images.new(name + "_d", RES, RES); aimg = bpy.data.images.new(name + "_ao", RES, RES)
    aimg.colorspace_settings.name = "Non-Color"
    tn = nt.nodes.new("ShaderNodeTexImage"); nt.nodes.active = tn
    s = bpy.context.scene; bk = s.render.bake
    bk.use_selected_to_active = True; bk.cage_extrusion = 0.03; bk.max_ray_distance = 0.12
    for x in bpy.context.view_layer.objects:
        x.select_set(x in (hi, lo))
    bpy.context.view_layer.objects.active = lo
    tn.image = dimg; s.cycles.samples = 4
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, use_selected_to_active=True)
    tn.image = aimg; s.cycles.samples = 48
    bpy.ops.object.bake(type='AO', use_selected_to_active=True)
    D = list(dimg.pixels); A = list(aimg.pixels)
    # texels where the bake ray missed come out black: fill them with the average colour, and treat them as unshadowed
    lit = [i for i in range(0, len(D), 4) if D[i] + D[i + 1] + D[i + 2] > 0.06]
    avg = [sum(D[i + c] for i in lit) / max(1, len(lit)) for c in range(3)]
    for i in range(0, len(D), 4):
        if D[i] + D[i + 1] + D[i + 2] <= 0.06:
            D[i], D[i + 1], D[i + 2] = avg; A[i] = max(A[i], 0.8)
    out = [0.0] * len(D)
    for i in range(0, len(D), 4):
        ao = AO_FLOOR + (1 - AO_FLOOR) * A[i] ** 1.3
        for c in range(3):
            out[i + c] = min(1.0, D[i + c] * ao * 1.05)
        out[i + 3] = 1.0
    fin = bpy.data.images.new(name, RES, RES); fin.pixels = out
    fin.filepath_raw = os.path.join(bpy.app.tempdir, name + ".png"); fin.file_format = 'PNG'; fin.save()
    tn.image = fin
    nt.links.new(tn.outputs["Color"], inp(b, "Base Color")); inp(b, "Roughness").default_value = 0.8
    for n in list(nt.nodes):
        if n.type == 'TEX_IMAGE' and n.name != tn.name:
            nt.nodes.remove(n)
    # fit to the KayKit model's size (x, y, z), keeping proportions by the largest ratio that fits
    lo.data.update(); bb = [lo.matrix_world @ Vector(c) for c in lo.bound_box]
    size = [max(p[i] for p in bb) - min(p[i] for p in bb) for i in range(3)]
    k = min(scale_to[i] / size[i] for i in range(3))
    lo.data.transform(Matrix.Scale(k, 4))
    hi.select_set(False); hi.hide_set(True); hi.hide_render = True
    lo.select_set(True); bpy.context.view_layer.objects.active = lo
    lo.name = name
    path = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_image_format='JPEG',
                              export_jpeg_quality=86, export_normals=True, export_materials='EXPORT', export_yup=True)
    tris = sum(len(p.vertices) - 2 for p in lo.data.polygons)
    print(f"EXPORT {name}: {tris} tris, {os.path.getsize(path) // 1024} KB, scale {k:.2f}")

# KayKit sizes (x, y, z with z up) of the models these stand in for
JOBS = {
    "ember_chest_open": (lambda M, hi: chest(hi, M, open_lid=True), (1.7, 1.45, 1.3)),     # chest_gold (Treasury corners)
    "ember_chest": (lambda M, hi: chest(hi, M), (1.5, 1.3, 1.0)),                         # trunk_large_A (Treasury walls)
    "ember_gold_l": (lambda M, hi: gold(hi, M, "l"), (1.44, 1.66, 1.16)),                 # coin_stack_large
    "ember_gold_m": (lambda M, hi: gold(hi, M, "m"), (0.99, 1.03, 0.64)),                 # coin_stack_medium
    "ember_gold_s": (lambda M, hi: gold(hi, M, "s"), (0.96, 0.9, 0.48)),                  # coin_stack_small
    "ember_barrel": (lambda M, hi: barrel(hi, M).build(), (1.8, 1.8, 2.0)),               # barrel_large
    "ember_crates": (lambda M, hi: crates(hi, M, [(0, 0, 0, 4, 0.9), (0.06, 0.03, 0.9, -14, 0.8)]), (2.09, 2.25, 2.14)),   # crates_stacked
    "ember_boxes": (lambda M, hi: crates(hi, M, [(-0.47, 0.0, 0, 3, 0.9), (0.48, -0.04, 0, -6, 0.9), (0.0, 0.62, 0, 12, 0.75),
                                                 (-0.2, 0.05, 0.9, 20, 0.75)]), (3.47, 3.63, 3.31)),                      # box_stacked
}
os.makedirs(OUT, exist_ok=True)
for name, (fn, size) in JOBS.items():
    if ONLY and name not in ONLY:
        continue
    reset(); M = mats(); random.seed(3)
    AO_FLOOR = 0.5 if name.startswith("ember_gold") else 0.25  # softer shading between coins
    hi = fn(M, True); random.seed(3); lo = fn(M, False)
    bake(hi, lo, name, size)
