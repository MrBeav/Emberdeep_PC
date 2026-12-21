# Rebake a sharper albedo for an Emberdeep creature: high-poly source -> game mesh UVs.
# blender -b -P bake_sharp.py -- <source_hi.glb> <game.glb> <out_prefix> [size]
import bpy, sys, numpy as np
a = sys.argv[sys.argv.index("--") + 1:]
import os; AOK = float(os.environ.get("AOK", "0.6"))
src, game, out = a[:3]; size = int(a[3]) if len(a) > 3 else 1024
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = 48
bpy.ops.import_scene.gltf(filepath=src)
his = [o for o in bpy.data.objects if o.type == "MESH"]
bpy.ops.import_scene.gltf(filepath=game)
lo = next(o for o in bpy.data.objects if o.type == "MESH" and o not in his and o.find_armature())
for o in list(bpy.data.objects):
    if o.type == "MESH" and o not in his and o != lo: bpy.data.objects.remove(o)
for m in list(lo.modifiers): lo.modifiers.remove(m)
mw = lo.matrix_world.copy(); lo.parent = None; lo.matrix_world = mw
mat = bpy.data.materials.new("bake"); mat.use_nodes = True; lo.data.materials.clear(); lo.data.materials.append(mat)
tn = mat.node_tree.nodes.new("ShaderNodeTexImage"); mat.node_tree.nodes.active = tn
def bake(kind, name, noncolor):
    img = bpy.data.images.new(name, size, size, alpha=False)
    if noncolor: img.colorspace_settings.name = "Non-Color"
    tn.image = img
    bpy.ops.object.select_all(action="DESELECT")
    for h in his: h.select_set(True)
    lo.select_set(True); bpy.context.view_layer.objects.active = lo
    kw = dict(type=kind, use_selected_to_active=True, cage_extrusion=0.03, max_ray_distance=0.12, margin=48)
    if kind == "DIFFUSE": kw["pass_filter"] = {"COLOR"}
    bpy.ops.object.bake(**kw)
    return img
col = bake("DIFFUSE", "col", False)
ao = bake("AO", "ao", True)
c = np.array(col.pixels[:]).reshape(size, size, 4)
o = np.array(ao.pixels[:]).reshape(size, size, 4)[..., 0]
med = np.median(o[o > 0.02]) if (o > 0.02).any() else 1.0
mult = np.clip(1 + AOK * (o / med - 1), 0.3, 1.15)[..., None]
c[..., :3] = np.clip(c[..., :3] * mult, 0, 1)
col.pixels[:] = c.ravel()
old = a[4] if len(a) > 4 else None
if old:  # match the brightness of the texture it replaces, on the painted area
    oi = bpy.data.images.load(old); oi.scale(size, size)
    op = np.array(oi.pixels[:]).reshape(size, size, 4)[..., :3]
    m = c[..., :3].max(-1) > 0.004
    k = op[m].mean() / max(c[..., :3][m].mean(), 1e-4)
    c[..., :3] = np.clip(c[..., :3] * k, 0, 1); col.pixels[:] = c.ravel(); print("GAIN", round(float(k), 3))
col.filepath_raw = out + ".png"; col.file_format = "PNG"; col.save()
print("BAKED", out, "median_ao", round(float(med), 3), "mean", c[..., :3].mean())
