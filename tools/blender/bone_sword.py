# The Bonewarden's sword: pitted dark steel with a chipped edge and teal runes, a skull and horns for a guard, a wrapped bone grip.
#   python tools/blender/bone_sword.py out.glb [size]     then: node tools/rig/meshy_pack_pc.js out.glb assets/models/props/bone_sword.glb 1024 1024
# Everything is made here (no outside textures). Z up, grip at the origin, blade along +Z (glTF +y), edges on +-X.
# Colour, normal, roughness/metal, occlusion and glow are baked from procedural materials onto one mesh.
import bpy, bmesh, math, random, sys, os, tempfile
import numpy as np
from mathutils import Vector
OUT = os.path.abspath(sys.argv[1]); RES = int(sys.argv[2]) if len(sys.argv) > 2 else 1024
random.seed(7); S, C, PI = math.sin, math.cos, math.pi
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 24; sc.render.bake.margin = 8

# ---- materials: each channel is kept so it can be sent to the emission for baking
CH = {}
def mat(name, dark, light, scale, rough, metal, bump, glow=None, stretch=(1, 1, 1), pits=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N = nt.nodes; L = nt.links
    out = [n for n in N if n.type == 'OUTPUT_MATERIAL'][0]; b = [n for n in N if n.type == 'BSDF_PRINCIPLED'][0]
    tc = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; L.new(tc.outputs['Object'], mp.inputs['Vector'])
    n1 = N.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = scale; n1.inputs['Detail'].default_value = 9; n1.inputs['Roughness'].default_value = 0.68; L.new(mp.outputs[0], n1.inputs['Vector'])
    r = N.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = 0.34; r.color_ramp.elements[1].position = 0.66
    r.color_ramp.elements[0].color = (*dark, 1); r.color_ramp.elements[1].color = (*light, 1); L.new(n1.outputs[0], r.inputs[0])
    rr = N.new('ShaderNodeMapRange'); rr.inputs[1].default_value = 0.35; rr.inputs[2].default_value = 0.65; rr.inputs[3].default_value = rough[1]; rr.inputs[4].default_value = rough[0]; L.new(n1.outputs[0], rr.inputs[0])
    h = n1.outputs[0]
    if pits:   # small round pits, the look of old iron
        v = N.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = pits; L.new(tc.outputs['Object'], v.inputs['Vector'])
        p = N.new('ShaderNodeMapRange'); p.inputs[1].default_value = 0.0; p.inputs[2].default_value = 0.35; L.new(v.outputs['Distance'], p.inputs[0])
        a = N.new('ShaderNodeMath'); a.operation = 'MULTIPLY'; L.new(p.outputs[0], a.inputs[0]); L.new(n1.outputs[0], a.inputs[1]); h = a.outputs[0]
    bp = N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = 0.012; L.new(h, bp.inputs['Height']); L.new(bp.outputs[0], b.inputs['Normal'])
    em = N.new('ShaderNodeEmission'); L.new(em.outputs[0], out.inputs['Surface'])
    CH[name] = dict(nt=nt, em=em, out=out, bsdf=b, col=r.outputs[0], rough=rr.outputs[0], metal=metal, glow=glow or (0, 0, 0)); return m
def lin(h): h = h.lstrip('#'); return tuple((lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4))
M = {
    'steel': mat('steel', lin('4a4642'), lin('8d8f92'), 9, (0.3, 0.62), 1, 0.5, stretch=(1, 1, 0.35), pits=46),
    'edge':  mat('edge', lin('9a9c9e'), lin('d0d3d4'), 14, (0.18, 0.36), 1, 0.25),
    'iron':  mat('iron', lin('2c2724'), lin('5d5650'), 12, (0.42, 0.7), 0.9, 0.7, pits=40),
    'bone':  mat('bone', lin('8a7350'), lin('dccfa8'), 7, (0.5, 0.8), 0, 0.6, stretch=(1, 1, 0.5)),
    'wrap':  mat('wrap', lin('2a1a12'), lin('5b3a26'), 18, (0.6, 0.9), 0, 0.8),
    'void':  mat('void', lin('0c0a09'), lin('1a1512'), 8, (0.8, 0.95), 0, 0.2),
    'rune':  mat('rune', lin('1f8f8a'), lin('48d8cc'), 6, (0.4, 0.5), 0, 0.1, glow=lin('36cfc4')),
}
KEYS = list(M); PARTS = []
def obj(name, bm, smooth=True):
    me = bpy.data.meshes.new(name); bm.normal_update(); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    for k in KEYS: me.materials.append(M[k])
    for p in me.polygons: p.use_smooth = smooth
    PARTS.append(o); return o
def loft(rings, mats, cap=True):   # rings: lists of points; mats(i, j) gives the material of a quad
    bm = bmesh.new(); R = [[bm.verts.new(p) for p in r] for r in rings]; n = len(R[0])
    for i in range(len(R) - 1):
        for j in range(n):
            f = bm.faces.new((R[i][j], R[i][(j + 1) % n], R[i + 1][(j + 1) % n], R[i + 1][j])); f.material_index = KEYS.index(mats(i, j))
    if cap:
        for r, k in ((R[0][::-1], 0), (R[-1], len(R) - 2)): bm.faces.new(r).material_index = KEYS.index(mats(k, 0))
    return bm
def tube(pts, rad, seg, mats, flat=1.0):
    rings = []; pts = [Vector(p) for p in pts]; ref = Vector((0, 1, 0))
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized(); u = ref.cross(t).normalized(); v = t.cross(u)
        rings.append([p + (u * C(a) + v * S(a) * flat) * rad(i) for a in (2 * PI * k / seg for k in range(seg))])
    return loft(rings, mats)

# ---- blade: a broad leaf with a fuller, its edge chipped and worn
Z0, Z1, NS = 0.30, 1.62, 64
def width(t): return (0.112 + 0.026 * S(PI * min(1, t * 1.25)) ) * (1 if t < 0.74 else max(0.0, 1 - ((t - 0.74) / 0.26) ** 1.55))
CHIPS = {s: [(random.uniform(0.1, 0.9), random.uniform(0.008, 0.022), random.uniform(0.012, 0.028)) for _ in range(7)] for s in (-1, 1)}
def edge(t, s):
    w = width(t)
    for c, w0, d in CHIPS[s]:
        if abs(t - c) < w0: w -= d * (1 - abs(t - c) / w0)
    return max(0.0015, w + 0.0035 * S(t * 71 + s) * S(t * 23))
rings = []
for i in range(NS + 1):
    t = i / NS; z = Z0 + (Z1 - Z0) * t; a, b = edge(t, 1), edge(t, -1); w = width(t); k = 1 - 0.55 * t; e = min(1, (1 - t) * 9)
    th = 0.030 * k * (0.25 + 0.75 * e); f = 0.030 * (1 - t * 0.5) * e if t < 0.72 else 0.030 * 0.64 * max(0, 1 - (t - 0.72) / 0.08) ; g = 0.011 * (1 if t < 0.70 else max(0, 1 - (t - 0.70) / 0.08))
    bev = lambda q: max(f + 0.004, q * 0.68)
    half = [(a, 0), (bev(a) if a > 0.03 else a * 0.68, th * 0.72), (min(f + 0.006, a * 0.6), th), (min(f, a * 0.4), th - g), (-min(f, b * 0.4), th - g), (-min(f + 0.006, b * 0.6), th), (-(bev(b) if b > 0.03 else b * 0.68), th * 0.72)]
    rings.append([(x, y, z) for x, y in half] + [(-b, 0, z)] + [(x, -y, z) for x, y in half[1:][::-1]])
EDGEQ = {0, 6, 7, 13}
blade = obj('blade', loft(rings, lambda i, j: 'edge' if j in EDGEQ else 'steel'))
blade.data.set_sharp_from_angle(angle=math.radians(9))   # crisp bevels and chips, not melted ones
# ---- runes cut in the fuller, both faces
GL = [[(0, 0, 0, 1), (0, 1, 1, .6), (0, .5, 1, .1)], [(0, 0, .5, 1), (.5, 1, 1, 0)], [(.5, 0, .5, 1), (0, .7, .5, 1), (.5, 1, 1, .7)], [(0, 0, 1, 1), (0, 1, 1, 0)], [(0, 0, 0, 1), (1, 0, 1, 1), (0, .7, 1, .3)], [(.5, 0, .5, 1), (0, .35, 1, .65)], [(0, 1, .5, .5), (1, 1, .5, .5), (.5, .5, .5, 0)], [(0, 0, 1, .5), (1, .5, 0, 1)]]
for face in (1, -1):
    for q, g in enumerate(GL):
        z = 0.44 + q * 0.093; t = (z - Z0) / (Z1 - Z0); y = 0.030 * (1 - 0.55 * t) - 0.011 + 0.0012; sc_ = 0.034 * (1 - t * 0.4)
        for x0, y0, x1, y1 in g:
            p, r = Vector(((x0 - .5) * sc_ * face, face * y, z + y0 * 0.058)), Vector(((x1 - .5) * sc_ * face, face * y, z + y1 * 0.058)); d = (r - p).normalized(); u = Vector((-d.z, 0, d.x)) * 0.0032
            bm = bmesh.new(); vs = [bm.verts.new(v) for v in (p - u, r - u, r + u, p + u)]; fa = bm.faces.new(vs if face < 0 else vs[::-1]); fa.material_index = KEYS.index('rune'); bm.normal_update()
            if fa.normal.y * face < 0: fa.normal_flip()
            obj('rune', bm, False)
# ---- guard: ribbed horns sweeping out and up from an iron collar
for s in (1, -1):
    P = []; n = 26
    for i in range(n + 1):
        t = i / n; a = t * 1.75; P.append((s * (0.03 + 0.25 * S(a)), 0, 0.235 - 0.055 * S(t * PI * 0.9) + 0.215 * t ** 2.3))
    obj('horn', tube(P, lambda i: max(0.003, 0.050 * (1 - (i / n) ** 1.25) * (1 + (0.09 if i % 3 == 0 else -0.02)) + 0.002), 12, lambda i, j: 'iron' if i < 3 else 'bone', 0.86))
obj('collar', tube([(0, 0, z) for z in (0.165, 0.175, 0.20, 0.27, 0.325, 0.345, 0.355)], lambda i: (0.045, 0.058, 0.066, 0.078, 0.082, 0.072, 0.05)[i], 14, lambda i, j: 'iron', 0.62))
# ---- a skull on each face of the collar
def skull(face):
    bm = bmesh.new()
    def ball(x, y, z, rx, ry, rz):
        r = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)['verts']
        for v in r: v.co = Vector((x + v.co.x * rx, y + v.co.y * ry, z + v.co.z * rz))
    ball(0, 0, 0.030, 0.052, 0.040, 0.050); ball(0, 0.010, -0.006, 0.036, 0.034, 0.030); ball(0.030, 0.012, 0.000, 0.017, 0.020, 0.013); ball(-0.030, 0.012, 0.000, 0.017, 0.020, 0.013); ball(0, 0.012, -0.036, 0.024, 0.026, 0.020)
    ball(0.022, 0.030, 0.028, 0.019, 0.012, 0.007); ball(-0.022, 0.030, 0.028, 0.019, 0.012, 0.007)
    o = obj('skull', bm); bpy.context.view_layer.objects.active = o; o.select_set(True)
    m = o.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = 0.0035; bpy.ops.object.modifier_apply(modifier='r')
    cb = bmesh.new()
    for x, y, z, r1, r2 in ((0.020, 0.040, 0.012, 0.0135, 0.012), (-0.020, 0.040, 0.012, 0.0135, 0.012), (0, 0.044, -0.010, 0.0065, 0.010)):
        for v in bmesh.ops.create_icosphere(cb, subdivisions=2, radius=1)['verts']: v.co = Vector((x + v.co.x * r1, y + v.co.y * 0.022, z + v.co.z * r2))
    for k in range(-3, 4):
        for v in bmesh.ops.create_cube(cb, size=1)['verts']: v.co = Vector((k * 0.0062 + v.co.x * 0.0016, 0.036 + v.co.y * 0.012, -0.034 + v.co.z * 0.017))
    cut = obj('cut', cb); PARTS.remove(cut)
    d = o.modifiers.new('b', 'BOOLEAN'); d.operation = 'DIFFERENCE'; d.object = cut; d.solver = 'EXACT'; bpy.ops.object.modifier_apply(modifier='b'); bpy.data.objects.remove(cut)
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, 1500 / max(1, sum(len(p.vertices) - 2 for p in o.data.polygons))); bpy.ops.object.modifier_apply(modifier='d')
    for p in o.data.polygons:
        c = p.center; hole = any((c.x - x) ** 2 / r ** 2 + (c.z - z) ** 2 / q ** 2 < 0.92 and c.y < 0.036 for x, z, r, q in ((0.020, 0.012, 0.0135, 0.012), (-0.020, 0.012, 0.0135, 0.012), (0, -0.010, 0.0065, 0.010))) and c.y > 0
        eye = hole and abs(c.x) > 0.01 and c.y < 0.027
        p.material_index = KEYS.index('rune' if eye else 'void' if hole else 'bone'); p.use_smooth = True
    for v in o.data.vertices: v.co = Vector((v.co.x * face * 1.25, face * (v.co.y * 1.1 + 0.036), v.co.z * 1.25 + 0.262))
    o.select_set(False)
skull(1); skull(-1)
# ---- grip: leather wound round a long bone, with a knuckle of the bone for a pommel
ng = 60
obj('grip', tube([(0, 0, -0.19 + 0.365 * i / ng) for i in range(ng + 1)], lambda i: 0.034 + 0.006 * S(i / ng * PI) + 0.0042 * abs(S(i / ng * PI * 11)), 12, lambda i, j: 'wrap', 0.86))
obj('neck', tube([(0, 0, z) for z in (-0.185, -0.20, -0.215, -0.235)], lambda i: (0.044, 0.046, 0.040, 0.030)[i], 12, lambda i, j: 'iron', 0.9))
bm = bmesh.new()
for x, z, r in ((0.030, -0.283, 0.040), (-0.030, -0.279, 0.037), (0, -0.248, 0.034)):
    for v in bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)['verts']: v.co = Vector((x + v.co.x * r, v.co.y * r * 0.9, z + v.co.z * r))
o = obj('pommel', bm); bpy.context.view_layer.objects.active = o; o.select_set(True)
m = o.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = 0.005; bpy.ops.object.modifier_apply(modifier='r')
m = o.modifiers.new('s', 'SMOOTH'); m.iterations = 4; bpy.ops.object.modifier_apply(modifier='s')
m = o.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, 500 / sum(len(p.vertices) - 2 for p in o.data.polygons)); bpy.ops.object.modifier_apply(modifier='d')
for p in o.data.polygons: p.material_index = KEYS.index('bone'); p.use_smooth = True
# ---- one mesh, unwrapped
bpy.ops.object.select_all(action='DESELECT')
for o in PARTS: o.select_set(True)
bpy.context.view_layer.objects.active = PARTS[0]; bpy.ops.object.join(); o = PARTS[0]; o.name = o.data.name = 'bone_sword'
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.quads_convert_to_tris()
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004); bpy.ops.object.mode_set(mode='OBJECT')
print('TRIS', len(o.data.polygons), 'size', [round(v, 2) for v in o.dimensions])
# ---- bake
def bake(name, setup, kind='EMIT', nc=True):
    im = bpy.data.images.new(name, RES, RES, float_buffer=False); im.colorspace_settings.name = 'Non-Color' if nc else 'sRGB'
    for k, c in CH.items():
        nt = c['nt']; em = c['em']
        for l in list(em.inputs[0].links): nt.links.remove(l)
        v = setup(c) if setup else None
        if v is not None:
            if hasattr(v, 'node'): nt.links.new(v, em.inputs[0])
            else: em.inputs[0].default_value = (*v, 1) if isinstance(v, tuple) else (v, v, v, 1)
        nt.links.new((em if kind == 'EMIT' else c['bsdf']).outputs[0], c['out'].inputs['Surface'])
        t = nt.nodes.get('BK') or nt.nodes.new('ShaderNodeTexImage'); t.name = 'BK'; t.image = im; nt.nodes.active = t
    bpy.ops.object.bake(type=kind); a = np.empty(RES * RES * 4, np.float32); im.pixels.foreach_get(a); return im, a.reshape(RES, RES, 4)
col, ca = bake('col', lambda c: c['col'], nc=False); _, ra = bake('rough', lambda c: c['rough']); _, ma = bake('metal', lambda c: float(c['metal'])); glo, _ = bake('glow', lambda c: c['glow'], nc=False)
nrm, _ = bake('nrm', None, 'NORMAL'); _, ao = bake('ao', None, 'AO')
ca[..., :3] *= (0.35 + 0.65 * ao[..., :1]); col.pixels.foreach_set(ca.ravel()); orm = bpy.data.images.new('orm', RES, RES); orm.colorspace_settings.name = 'Non-Color'
oa = np.ones_like(ca); oa[..., 0] = ao[..., 0]; oa[..., 1] = ra[..., 0]; oa[..., 2] = ma[..., 0]; orm.pixels.foreach_set(oa.ravel())
for im in (col, nrm, orm, glo): im.filepath_raw = os.path.join(tempfile.gettempdir(), 'bs_' + im.name + '.png'); im.file_format = 'PNG'; im.save()
fm = bpy.data.materials.new('bone_sword'); fm.use_nodes = True; nt = fm.node_tree; b = [n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'][0]
def tex(im): t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; return t.outputs[0]
nt.links.new(tex(col), b.inputs['Base Color']); sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tex(orm), sp.inputs[0]); nt.links.new(sp.outputs[1], b.inputs['Roughness']); nt.links.new(sp.outputs[2], b.inputs['Metallic'])
nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tex(nrm), nm.inputs['Color']); nt.links.new(nm.outputs[0], b.inputs['Normal'])
nt.links.new(tex(glo), b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1
o.data.materials.clear(); o.data.materials.append(fm)
for p in o.data.polygons: p.material_index = 0
bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_image_format='AUTO')
