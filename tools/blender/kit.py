# Shared helpers for the Blender-made room models (tools/blender/<room>.py). Blender as a Python module: pip install bpy.
# Conventions match the Sculta scripts: Z up, 1 unit = 1 tile, origin on the floor at the tile's middle, a wall prop's front
# faces -y (its back goes against the wall). Colours are authored as sRGB and stored linear (as Sculta does), so the game's
# cpMat/scMerge get the authored values back; an emissive material becomes an unlit glow. Node names drive animation in the
# game (CP_ANIM): "grand" (Grand rooms only), "sway", "flick", "flick2", "spin", "spinz", "bob".
import bpy, bmesh, math, sys, os, random
from mathutils import Vector, Matrix

OUT = sys.argv[-1] if len(sys.argv) > 1 and not sys.argv[-1].endswith(".py") else "assets/models/sculta"
MATS = {}

def lin(c): return tuple(((v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in c)

def mat(name, col, glow=False):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = lin(col) + (1,)
    b.inputs["Roughness"].default_value = 0.9
    if glow:
        b.inputs["Emission Color"].default_value = lin(col) + (1,)
        b.inputs["Emission Strength"].default_value = 1.0
    MATS[name] = m; return m

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); MATS.clear()

def finish(o, m, smooth=True, parent=None):
    o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = smooth
    if parent: o.parent = parent
    return o

def empty(name, loc=(0, 0, 0), parent=None):
    e = bpy.data.objects.new(name, None); e.location = loc; bpy.context.scene.collection.objects.link(e)
    if parent: e.parent = parent
    return e

def mesh_from_bm(bm, name):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o

def box(sx, sy, sz, loc, m, rot=(0, 0, 0), parent=None, smooth=False):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(rot[0], 3, "X") @ Matrix.Rotation(rot[1], 3, "Y") @ Matrix.Rotation(rot[2], 3, "Z"), verts=bm.verts)
    bmesh.ops.translate(bm, vec=loc, verts=bm.verts)
    return finish(mesh_from_bm(bm, "box"), m, smooth, parent)

def tube(p0, p1, r, m, segs=6, r1=None, parent=None, smooth=True, cap=True):
    """a tapered cylinder between two points"""
    p0, p1 = Vector(p0), Vector(p1); d = p1 - p0; L = d.length
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=cap, segments=segs, radius1=r, radius2=r if r1 is None else r1, depth=L)
    bmesh.ops.translate(bm, vec=(0, 0, L / 2), verts=bm.verts)
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=q.to_matrix(), verts=bm.verts)
    bmesh.ops.translate(bm, vec=p0, verts=bm.verts)
    return finish(mesh_from_bm(bm, "tube"), m, smooth, parent)

def blob(r, loc, m, scale=(1, 1, 1), subdiv=1, parent=None, jitter=0.0, seed=0):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=r)
    rnd = random.Random(seed)
    for v in bm.verts:
        v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2])) * (1 + (rnd.random() - 0.5) * jitter)
    bmesh.ops.translate(bm, vec=loc, verts=bm.verts)
    return finish(mesh_from_bm(bm, "blob"), m, True, parent)

def ring(R, r, loc, m, segs=12, rsegs=4, rot=(0, 0, 0), parent=None):
    bm = bmesh.new()
    verts = []
    for i in range(segs):
        a = i / segs * 2 * math.pi; ca, sa = math.cos(a), math.sin(a)
        row = []
        for j in range(rsegs):
            b = j / rsegs * 2 * math.pi
            row.append(bm.verts.new(((R + r * math.cos(b)) * ca, (R + r * math.cos(b)) * sa, r * math.sin(b))))
        verts.append(row)
    for i in range(segs):
        for j in range(rsegs):
            bm.faces.new((verts[i][j], verts[(i + 1) % segs][j], verts[(i + 1) % segs][(j + 1) % rsegs], verts[i][(j + 1) % rsegs]))
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(rot[0], 3, "X") @ Matrix.Rotation(rot[1], 3, "Y") @ Matrix.Rotation(rot[2], 3, "Z"), verts=bm.verts)
    bmesh.ops.translate(bm, vec=loc, verts=bm.verts)
    return finish(mesh_from_bm(bm, "ring"), m, True, parent)

def lathe(profile, m, segs=12, loc=(0, 0, 0), parent=None, smooth=True):
    """profile: [(radius, z), ...] bottom to top, revolved round z"""
    bm = bmesh.new(); rows = []
    for (rr, z) in profile:
        if rr < 1e-4: rows.append([bm.verts.new((0, 0, z))]); continue
        rows.append([bm.verts.new((rr * math.cos(i / segs * 2 * math.pi), rr * math.sin(i / segs * 2 * math.pi), z)) for i in range(segs)])
    for k in range(len(rows) - 1):
        A, B = rows[k], rows[k + 1]
        for i in range(segs):
            if len(A) == 1: bm.faces.new((A[0], B[i], B[(i + 1) % segs]))
            elif len(B) == 1: bm.faces.new((A[i], A[(i + 1) % segs], B[0]))
            else: bm.faces.new((A[i], A[(i + 1) % segs], B[(i + 1) % segs], B[i]))
    if len(rows[0]) > 1: bm.faces.new(list(reversed(rows[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.translate(bm, vec=loc, verts=bm.verts)
    return finish(mesh_from_bm(bm, "lathe"), m, smooth, parent)

def chain(pts, m, link=0.035, wire=0.008, parent=None):
    """links along a polyline, each turned 90 degrees from the last"""
    k = 0
    for a, b in zip(pts, pts[1:]):
        a, b = Vector(a), Vector(b); d = b - a; n = max(1, int(d.length / (link * 1.5)))
        for i in range(n):
            p = a + d * ((i + 0.5) / n)
            q = Vector((1, 0, 0)).rotation_difference(d.normalized())
            o = ring(link * 0.5, wire, (0, 0, 0), m, segs=6, rsegs=3, parent=parent)
            o.rotation_mode = "QUATERNION"
            o.rotation_quaternion = q @ (Matrix.Rotation(math.pi / 2 * (k % 2), 4, "X").to_quaternion()) @ Matrix.Rotation(math.pi / 2, 4, "X").to_quaternion()
            o.location = p; k += 1

def export(name):
    path = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, export_apply=True, export_materials="EXPORT", export_texcoords=False, export_animations=False)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print(name, tris, "triangles", os.path.getsize(path) // 1024, "KB")

# palette: light stones and iron on the dark Prison floor (the owner found dark props read as black blobs)
STONE, STONE2, IRON, IRON2, WOOD, WOODD, ROPE, STRAW, CLOTH = (0.52, 0.5, 0.47), (0.44, 0.42, 0.4), (0.46, 0.47, 0.5), (0.36, 0.37, 0.4), (0.45, 0.31, 0.18), (0.33, 0.22, 0.13), (0.62, 0.5, 0.33), (0.66, 0.55, 0.32), (0.42, 0.32, 0.28)


def gear(R, teeth, thick, loc, m, axis="y", parent=None, tooth=None, bore=0.0):
    """a spur gear standing upright (axis "y": the wheel is in the x-z plane, so the game's spinz turns it)"""
    tooth = tooth or R * 0.16; bm = bmesh.new(); pts = []
    for i in range(teeth * 4):
        a = i / (teeth * 4) * 2 * math.pi; rr = R + (tooth if (i % 4) in (1, 2) else 0)
        pts.append((rr * math.cos(a), rr * math.sin(a)))
    top = [bm.verts.new((x, y, thick / 2)) for x, y in pts]; bot = [bm.verts.new((x, y, -thick / 2)) for x, y in pts]
    bm.faces.new(top); bm.faces.new(list(reversed(bot)))
    n = len(pts)
    for i in range(n): bm.faces.new((bot[i], bot[(i + 1) % n], top[(i + 1) % n], top[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if axis == "y": bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, "X"), verts=bm.verts)
    bmesh.ops.translate(bm, vec=loc, verts=bm.verts)
    return finish(mesh_from_bm(bm, "gear"), m, False, parent)

def out_dir(default="assets/models/sculta"):
    return sys.argv[-1] if len(sys.argv) > 1 and not sys.argv[-1].endswith(".py") else default
