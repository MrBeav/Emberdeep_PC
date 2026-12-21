import bpy, numpy as np, math, sys
from mathutils import Vector, Matrix, Quaternion
# Rigs and animates the Goblin Miner (the Scuttler's model). Needs Blender as a Python module (pip install bpy).
# Usage: python goblin_rig.py <unrigged.glb: 5.5k tris, 0.95 tall, feet at 0, facing +z> <out.glb>
# Then: gltf-transform resize --width 1024 --height 1024, jpeg --quality 82, resample, quantize.
# Joints are found from slices of the mesh; skin weights come from Blender's heat weighting on a voxel-remeshed
# copy (the real mesh has loose, open parts that heat weighting can't solve), transferred back by nearest face.
SRC=sys.argv[-2]; OUT=sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
ob=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
for o in bpy.context.scene.objects:
    if o is not ob and o.type=='EMPTY': pass
bpy.context.view_layer.objects.active=ob; ob.select_set(True)
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM'); bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
V=np.array([v.co[:] for v in ob.data.vertices])
def cen(m): s=V[m]; assert len(s)>3, 'empty'; return Vector(s.mean(0))
x,y,z=V[:,0],V[:,1],V[:,2]
J={}
for sd,sg in (('L',1),('R',-1)):
    X=x*sg
    J['hand'+sd]=cen((X>0.36)&(z<0.30)&(z>0.24))
    J['wrist'+sd]=cen((X>0.32)&(z>0.33)&(z<0.38))
    J['elbow'+sd]=cen((X>0.29)&(z>0.45)&(z<0.50))
    J['shoulder'+sd]=cen((X>0.17)&(X<0.27)&(z>0.57)&(z<0.62))
    J['clav'+sd]=cen((X>0.05)&(X<0.12)&(z>0.62)&(z<0.66))
    J['hip'+sd]=cen((X>0.06)&(X<0.16)&(z>0.33)&(z<0.38)&(y<0.12))
    J['knee'+sd]=cen((X>0.08)&(X<0.22)&(z>0.19)&(z<0.24)&(y<0.1))
    J['ankle'+sd]=cen((X>0.09)&(X<0.2)&(z>0.07)&(z<0.11)&(y<0.15))
    ft=(X>0.08)&(X<0.28)&(z<0.05); J['toe'+sd]=Vector((V[ft,0].mean(), V[ft,1].min()+0.03, 0.02))
J['pelvis']=cen((abs(x)<0.08)&(z>0.33)&(z<0.38)&(y<0.15))
J['spine']=cen((abs(x)<0.1)&(z>0.48)&(z<0.52))
J['chest']=cen((abs(x)<0.1)&(z>0.63)&(z<0.67))
J['neck']=cen((abs(x)<0.08)&(z>0.71)&(z<0.75))
J['headtop']=Vector((0, V[z>0.9,1].mean(), 0.95))
tl=(y>0.12)&(z<0.34)&(abs(x)<0.12)
J['tail0']=cen(tl&(y<0.18)); J['tail1']=cen(tl&(y>0.22)&(y<0.27)); tp=V[tl][V[tl][:,1].argmax()]; J['tail2']=Vector(tp)
for k in sorted(J): print(k, tuple(round(c,3) for c in J[k]))
arm=bpy.data.armatures.new('Rig'); ao=bpy.data.objects.new('Rig',arm); bpy.context.scene.collection.objects.link(ao)
bpy.context.view_layer.objects.active=ao; bpy.ops.object.mode_set(mode='EDIT')
def B(n,h,t,p=None,conn=False):
    b=arm.edit_bones.new(n); b.head=h; b.tail=t
    if p: b.parent=arm.edit_bones[p]; b.use_connect=conn
    b.roll=0; return b
B('Hips',J['pelvis'],J['spine'])
B('Spine',J['spine'],J['chest'],'Hips',True)
B('Chest',J['chest'],J['neck'],'Spine',True)
B('Head',J['neck'],J['headtop'],'Chest',True)
for sd in 'LR':
    B('Clav.'+sd,J['clav'+sd],J['shoulder'+sd],'Chest')
    B('UpperArm.'+sd,J['shoulder'+sd],J['elbow'+sd],'Clav.'+sd,True)
    B('Forearm.'+sd,J['elbow'+sd],J['wrist'+sd],'UpperArm.'+sd,True)
    B('Hand.'+sd,J['wrist'+sd],J['hand'+sd],'Forearm.'+sd,True)
    B('Thigh.'+sd,J['hip'+sd],J['knee'+sd],'Hips')
    B('Shin.'+sd,J['knee'+sd],J['ankle'+sd],'Thigh.'+sd,True)
    B('Foot.'+sd,J['ankle'+sd],J['toe'+sd],'Shin.'+sd,True)
B('Tail1',J['tail0'],J['tail1'],'Hips'); B('Tail2',J['tail1'],J['tail2'],'Tail1',True)
bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.object.select_all(action='DESELECT')
px=ob.copy(); px.data=ob.data.copy(); bpy.context.scene.collection.objects.link(px)
m=px.modifiers.new('rm','REMESH'); m.mode='VOXEL'; m.voxel_size=float(__import__('os').environ.get('VOX','0.012'))
bpy.context.view_layer.objects.active=px; px.select_set(True); bpy.ops.object.modifier_apply(modifier='rm')
print('proxy verts',len(px.data.vertices))
ao.select_set(True); bpy.context.view_layer.objects.active=ao
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
print('proxy unweighted', sum(1 for v in px.data.vertices if not v.groups))
bpy.ops.object.select_all(action='DESELECT')
for bn in arm.bones: ob.vertex_groups.new(name=bn.name)
dt=ob.modifiers.new('dt','DATA_TRANSFER'); dt.object=px; dt.use_vert_data=True; dt.data_types_verts={'VGROUP_WEIGHTS'}
dt.vert_mapping='POLYINTERP_NEAREST'; dt.layers_vgroup_select_src='ALL'; dt.layers_vgroup_select_dst='NAME'
bpy.context.view_layer.objects.active=ob; ob.select_set(True); bpy.ops.object.modifier_apply(modifier='dt')
bpy.ops.object.vertex_group_normalize_all(lock_active=False)
bpy.ops.object.vertex_group_limit_total(limit=4)
bpy.ops.object.vertex_group_normalize_all(lock_active=False)
bpy.data.objects.remove(px)
ob.parent=ao; am=ob.modifiers.new('arm','ARMATURE'); am.object=ao
arm=ao.data
segs=[(b.name,b.head_local,b.tail_local) for b in arm.bones]
def sd(p,a,b):
    ab=b-a; t=max(0,min(1,(p-a).dot(ab)/ab.length_squared)); return (p-a-ab*t).length
for v in ob.data.vertices:
    if any(g.weight>0.01 for g in v.groups): continue
    best=min(segs,key=lambda s:sd(v.co,s[1],s[2])); ob.vertex_groups[best[0]].add([v.index],1.0,'REPLACE')
print('verts without weights:', sum(1 for v in ob.data.vertices if not any(g.weight>0.01 for g in v.groups)))
# ---- animation
FPS=30; bpy.context.scene.render.fps=FPS
pb=ao.pose.bones
for p in pb: p.rotation_mode='QUATERNION'
REST={b.name:b.matrix_local.to_3x3() for b in arm.bones}
AX={'x':Vector((1,0,0)),'y':Vector((0,1,0)),'z':Vector((0,0,1))}
def q(bn,rots):
    """rots: list of (axis, deg, mirror) in armature space; returns bone-local quaternion"""
    M=REST[bn]; Q=Quaternion()
    for a,d in rots:
        sgn=1
        Q=Quaternion(AX[a],math.radians(d))@Q
    return (M.inverted()@Q.to_matrix()@M).to_quaternion()
def side(bn): return -1 if bn.endswith('.R') else 1
def make(name, frames, poses, loop=True):
    """poses(t) -> dict bone -> list[(axis,deg)] plus optional 'loc' for Hips"""
    act=bpy.data.actions.new(name); act.use_fake_user=True
    ao.animation_data_create(); ao.animation_data.action=act
    for f in range(frames+1):
        t=f/frames; P=poses(t)
        for p in pb:
            p.rotation_quaternion=q(p.name,P.get(p.name,[])) ; p.location=(0,0,0)
        if 'loc' in P:
            # Hips location in bone space: convert armature delta
            M=REST['Hips']; p=pb['Hips']; p.location=M.inverted()@Vector(P['loc'])
        for p in pb:
            p.keyframe_insert('rotation_quaternion',frame=f+1)
        pb['Hips'].keyframe_insert('location',frame=f+1)
    tr=ao.animation_data.nla_tracks.new(); tr.name=name; st=tr.strips.new(name,1,act); ao.animation_data.action=None
S=math.sin; C=math.cos; TAU=2*math.pi
def mirr(d):  # helper to build L/R pairs: x-axis rotations same, y/z flipped for R
    out={}
    for k,v in d.items():
        if '*' in k:
            for sd,sg in (('L',1),('R',-1)): out[k.replace('*',sd)]=[(a,dd*(sg if a!='x' else 1)) for a,dd in v]
        else: out[k]=v
    return out
# forward is -Y; rotating a hanging limb forward = negative about x. Goblin's left is +X.
def idle(t):
    b=S(t*TAU)
    return mirr({'Spine':[('x',2*b)],'Chest':[('x',2*b)],'Head':[('x',-3*b),('z',4*S(t*TAU+1))],
      'UpperArm.*':[('y',0),('x',-3*b)],'Forearm.*':[('x',-5-3*b)],'Tail1':[('z',8*S(t*TAU))],'Tail2':[('z',12*S(t*TAU-0.8))],'loc':(0,0,-0.004*(1+b))})
def walk(t):
    a=S(t*TAU); c=C(t*TAU)
    d={'Hips':[('z',6*a)],'Spine':[('x',-6)],'Chest':[('z',-5*a)],'Head':[('x',4)],
       'Thigh.L':[('x',-30*a)],'Thigh.R':[('x',30*a)],
       'Shin.L':[('x',25*max(0,c))],'Shin.R':[('x',25*max(0,-c))],
       'Foot.L':[('x',12*a)],'Foot.R':[('x',-12*a)],
       'UpperArm.L':[('x',25*a)],'UpperArm.R':[('x',-25*a)],'Forearm.L':[('x',-15)],'Forearm.R':[('x',-15)],
       'Tail1':[('z',-12*a)],'Tail2':[('z',-16*S(t*TAU-0.7))],'loc':(0,0,0.012*abs(S(t*TAU))-0.006)}
    return d
def swing(t):  # 0..1 -> raise slowly then strike fast
    return (t/0.6) if t<0.6 else 1-((t-0.6)/0.15 if t<0.75 else 1)
def mine(t):
    s=swing(t); hit=1-s
    return mirr({'Spine':[('x',-18*hit+6*s)],'Chest':[('x',-10*hit+4*s)],'Head':[('x',8*hit)],
      'UpperArm.*':[('x',-150*s-40*hit),('y',0)],'Forearm.*':[('x',-30*s-20*hit)],
      'Thigh.*':[('x',-15)],'Shin.*':[('x',20)],'Foot.*':[('x',-5)],'loc':(0,0,-0.02)})
def claim(t):
    a=S(t*TAU); 
    return mirr({'Spine':[('x',-25)],'Chest':[('x',-15)],'Head':[('x',12)],
      'UpperArm.L':[('x',-55-25*max(0,a))],'UpperArm.R':[('x',-55-25*max(0,-a))],'Forearm.*':[('x',-25)],
      'Thigh.*':[('x',-40)],'Shin.*':[('x',55)],'Foot.*':[('x',-15)],'Tail1':[('z',10*a)],'loc':(0,0,-0.07)})
def fortify(t):
    a=abs(S(t*TAU))
    return mirr({'Spine':[('x',-10)],'UpperArm.L':[('x',-80-15*a),('z',-10)],'UpperArm.R':[('x',-80-15*abs(C(t*TAU))),('z',10)],'Forearm.*':[('x',-30+25*a)],
      'Head':[('x',6)],'Thigh.*':[('x',-10)],'Shin.*':[('x',12)]})
def attack(t):
    s=swing(min(1,t*1.1))
    return mirr({'Spine':[('z',-20*s+25*(1-s)),('x',-8)],'Chest':[('z',-15*s+20*(1-s))],
      'UpperArm.R':[('x',-110*s-30*(1-s)),('z',-30*s)],'Forearm.R':[('x',-40*s)],
      'UpperArm.L':[('x',-30)],'Forearm.L':[('x',-30)],'Head':[('x',5)]})
def death(t):
    e=min(1,t/0.7); e=e*e*(3-2*e)
    return mirr({'Hips':[('x',80*e)],'Spine':[('x',8*e)],'Head':[('x',20*e)],'UpperArm.*':[('x',-30*e),('y',0),('z',0)],
      'Thigh.*':[('x',-40*e)],'Shin.*':[('x',30*e)],'loc':(0,0.05*e,-0.25*e)})
make('Idle',60,idle); make('Walk',30,walk); make('Mine',36,mine); make('Claim',30,claim)
make('Fortify',30,fortify); make('Attack',18,attack,False); make('Death',36,death,False)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animation_mode='NLA_TRACKS', export_force_sampling=True,
   export_def_bones=True, export_skins=True, export_image_format='JPEG', export_jpeg_quality=82, export_apply=False)
print('exported')
