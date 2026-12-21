# decimate a static weapon GLB: python dec.py in.glb out.glb target_tris
import bpy, sys
SRC, OUT, TGT = sys.argv[-3], sys.argv[-2], int(sys.argv[-1])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
ms = [o for o in bpy.context.scene.objects if o.type == 'MESH']
for o in ms:
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    d = o.modifiers.new('dec', 'DECIMATE'); d.ratio = min(1, TGT / tris); d.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='dec')
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    print('tris', tris, '->', sum(len(p.vertices) - 2 for p in o.data.polygons))
    vs = [o.matrix_world @ v.co for v in o.data.vertices]
    print('BB', [round(min(v[i] for v in vs), 3) for i in range(3)], [round(max(v[i] for v in vs), 3) for i in range(3)])
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=85)
