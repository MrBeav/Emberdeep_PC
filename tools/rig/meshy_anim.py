# Emberdeep: shrink and animate a Meshy-rigged creature. Blender as a Python module (pip install bpy).
# python anim.py <kind> <in.glb> <out.glb>   kind: scuttler gnarl cinderwisp mothwitch gravewight cindermonk bonewarden ashdrake
import bpy, sys, math
from mathutils import Vector, Quaternion, Matrix
KIND, SRC, OUT = sys.argv[-3:]
DBG = __import__('os').environ.get('DBG')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
ao = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE'][0]
me = [o for o in bpy.context.scene.objects if o.type == 'MESH'][0]
arm = ao.data
# ---- shrink the mesh (collapse keeps the skin weights)
bpy.context.view_layer.objects.active = me; me.select_set(True)
tris = sum(len(p.vertices) - 2 for p in me.data.polygons)
dm = me.modifiers.new('dec', 'DECIMATE'); dm.ratio = min(1, int(__import__('os').environ.get('TRIS', 6000)) / tris)   # TRIS=20000 keeps all 10k (Emberdeep PC)
while me.modifiers[0] != dm: bpy.ops.object.modifier_move_up(modifier='dec')
bpy.ops.object.modifier_apply(modifier='dec')
print('tris', tris, '->', sum(len(p.vertices) - 2 for p in me.data.polygons))
# ---- old clips: keep Meshy's walk, drop the rest
keep = None
HEROES = ('lantern', 'sunblade', 'fletcher', 'chantress', 'paladin')
for a in list(bpy.data.actions):
    if a.name.lower().startswith('walking') and KIND not in HEROES: keep = a
    else: bpy.data.actions.remove(a)
if ao.animation_data:
    for t in list(ao.animation_data.nla_tracks): ao.animation_data.nla_tracks.remove(t)
    ao.animation_data.action = None
B = arm.bones; PB = ao.pose.bones
AW = ao.matrix_world.to_quaternion(); ASC = ao.matrix_world.to_scale()[0]
def W(b): return ao.matrix_world @ B[b].head_local
def chain(b, stop=None):
    out = [b]
    while True:
        ch = [c for c in B[out[-1]].children if c.name != stop]
        if len(ch) != 1: break
        out.append(ch[0].name)
    return out
# ---- roles
R = {}
names = set(B.keys())
pre = 'mixamorig:' if 'mixamorig:Hips' in names else ''
if pre + 'Hips' in names:
    n = lambda s: pre + s
    R['hips'] = n('Hips')
    sp = [c.name for c in B[n('Hips')].children if 'Spine' in c.name][0]
    spine = [sp]
    while True:
        ch = [c.name for c in B[spine[-1]].children if 'Spine' in c.name]
        if not ch: break
        spine.append(ch[0])
    R['spine'] = spine
    neck = [c.name for c in B[spine[-1]].children if 'eck' in c.name][0]
    R['neck'] = [neck]; R['head'] = [c.name for c in B[neck].children if 'Head' in c.name][0]
    for s, side in (('L', 'Left'), ('R', 'Right')):
        R['arm' + s] = [n(side + 'Shoulder'), n(side + 'Arm'), n(side + 'ForeArm'), n(side + 'Hand')]
        R['leg' + s] = [n(side + 'UpLeg'), n(side + 'Leg'), n(side + 'Foot')]
else:
    MAP = {
     'gravewight': dict(hips='Bone_000', spine=['Bone_001', 'Bone_005', 'Bone_004', 'Bone_003', 'Bone_002'], neck=['Bone_018'], head='Bone_017',
        armL=['Bone_028', 'Bone_027', 'Bone_026', 'Bone_025'], armR=['Bone_023', 'Bone_022', 'Bone_021', 'Bone_020'],
        legL=['Bone_015', 'Bone_014', 'Bone_013'], legR=['Bone_010', 'Bone_009', 'Bone_008']),
     'cinderwisp': dict(hips='Bone_000', spine=['Bone_009', 'Bone_008', 'Bone_007', 'Bone_006'], neck=['Bone_017'], head='Bone_016',
        armL=['Bone_021', 'Bone_021', 'Bone_020', 'Bone_019'], armR=['Bone_025', 'Bone_025', 'Bone_024', 'Bone_023'],
        tails=[['Bone_001', 'Bone_005', 'Bone_004'], ['Bone_014', 'Bone_013', 'Bone_012']]),
     'ashdrake': dict(hips='Bone_000', hip2='Bone_001', spine=['Bone_015', 'Bone_014', 'Bone_013', 'Bone_012'],
        neck=['Bone_028', 'Bone_027', 'Bone_026', 'Bone_025'], head='Bone_024',
        legL=['Bone_006', 'Bone_005', 'Bone_004'], legR=['Bone_011', 'Bone_010', 'Bone_009'],
        frontL=['Bone_033', 'Bone_032', 'Bone_031'], frontR=['Bone_038', 'Bone_037', 'Bone_036'],
        wingL=['Bone_041', 'Bone_040', 'Bone_039'], wingR=['Bone_044', 'Bone_043', 'Bone_042'],
        tails=[['Bone_022', 'Bone_021', 'Bone_020', 'Bone_019', 'Bone_018']]),
    }
    R = MAP[KIND]
# which side is "left": +X in Blender is the creature's left when it faces -Y
SIDE = {}
for k in ('armL', 'armR', 'legL', 'legR', 'frontL', 'frontR', 'wingL', 'wingR'):
    if k in R:
        for b in R[k]: SIDE[b] = 1 if W(R[k][-1]).x > 0 else -1
ARMB = set(b for k in ('armL', 'armR') for b in R.get(k, []))
HH = W(R['hips']).z  # hip height, to scale moves
print('hips height', round(HH, 3), 'roles', {k: v for k, v in R.items() if k in ('hips', 'head')})
AX = {'x': Vector((1, 0, 0)), 'y': Vector((0, 1, 0)), 'z': Vector((0, 0, 1))}
def restq(b): return (AW @ B[b].matrix_local.to_quaternion()).normalized()
def lq(b, rots):
    Q = Quaternion()
    s = SIDE.get(b, 1)
    for a, d in rots:
        k = 1 if a == 'x' else (-s if (a == 'z' and b in ARMB) else s)   # arm z: + turns the arm in towards the middle
        Q = Quaternion(AX[a], math.radians(d * k)) @ Q
    M = restq(b)
    return M.inverted() @ Q @ M
ARMDOWN = {}
for k in ('armL', 'armR'):
    if k in R:
        up, el = R[k][1], R[k][2]
        d = W(el) - W(up)
        ARMDOWN[up] = max(0, math.degrees(math.atan2(abs(d.x), -d.z)) - 12)   # rest arms stand out; bring them to the sides
        if len(R[k]) > 3 and R[k][2] != up:
            d2 = W(R[k][3]) - W(el)   # the forearm too, after the upper arm's turn
            ARMDOWN[el] = max(0, math.degrees(math.atan2(abs(d2.x), -d2.z)) - ARMDOWN[up] - 4)
print('arm down', {k: round(v) for k, v in ARMDOWN.items()})
def pose_set(P):
    rot = {b: [('y', a)] for b, a in ARMDOWN.items()}
    def add(b, r): rot.setdefault(b, []).extend(r)
    for k, v in P.items():
        if k == 'loc': continue
        if '.' in k:                       # role.index  e.g. arm*.1  (* = both sides, R mirrored)
            role, i = k.split('.'); i = int(i)
            for s in ('L', 'R') if '*' in role else (role[-1],):
                rr = role.replace('*', s)
                if rr in R and i < len(R[rr]): add(R[rr][i], v)
        elif k in ('spine', 'neck'):
            # spine x: - bends forward (the spine points up, so the raw turn is the other way round from a hanging limb)
            fl = -1 if (k == 'spine' and not QUAD) else 1
            for b in R.get(k, []): add(b, [(a, d * (fl if a == 'x' else 1) / len(R[k])) for a, d in v])
        elif k == 'tail':
            for c in R.get('tails', []):
                for j, b in enumerate(c): add(b, [(a, d) for a, d in v])
        elif k in R and isinstance(R[k], str): add(R[k], v)
    return rot
def make(name, frames, fn, loop=True):
    act = bpy.data.actions.new(name); act.use_fake_user = True
    ao.animation_data_create(); ao.animation_data.action = act
    for f in range(frames + 1):
        t = f / frames; P = fn(t); rot = pose_set(P)
        for p in PB:
            p.rotation_mode = 'QUATERNION'
            p.rotation_quaternion = lq(p.name, rot.get(p.name, [])); p.location = (0, 0, 0)
            p.keyframe_insert('rotation_quaternion', frame=f + 1)
        d = Vector(P.get('loc', (0, 0, 0))) * HH
        hp = PB[R['hips']]; hp.location = restq(R['hips']).inverted() @ d / ASC
        hp.keyframe_insert('location', frame=f + 1)
    tr = ao.animation_data.nla_tracks.new(); tr.name = name; tr.strips.new(name, 1, act); ao.animation_data.action = None
S = math.sin; C = math.cos; TAU = 2 * math.pi
def swing(t, up=0.6, hit=0.15):
    return t / up if t < up else max(0, 1 - (t - up) / hit)
def ease(t): t = max(0, min(1, t)); return t * t * (3 - 2 * t)
def pulse(t, a, b): return ease((t - a) / max(1e-3, (b - a) * 0.4)) * (1 - ease((t - a - (b - a) * 0.6) / max(1e-3, (b - a) * 0.4)))
def mix(*ds):
    out = {}
    for d in ds:
        for k, v in d.items():
            if k == 'loc': o = out.get('loc', (0, 0, 0)); out['loc'] = tuple(o[i] + v[i] for i in range(3))
            else: out.setdefault(k, []).extend(v)
    return out
QUAD = KIND == 'ashdrake'
FLOAT = KIND in ('cinderwisp', 'gravewight')
HEAVY = KIND in ('gnarl',)
# ---------------- shared poses
def kneel(e):   # both knees down, upright
    if FLOAT: return {'spine': [('x', -15 * e)], 'tail': [('x', 30 * e)], 'loc': (0, 0, -0.25 * e)}
    return {'leg*.0': [('x', -12 * e)], 'leg*.1': [('x', 100 * e)], 'leg*.2': [('x', -30 * e)], 'loc': (0, 0, -0.48 * e)}
def crouch(e):
    if FLOAT: return {'spine': [('x', -10 * e)], 'loc': (0, 0, -0.12 * e)}
    return {'leg*.0': [('x', -45 * e)], 'leg*.1': [('x', 65 * e)], 'leg*.2': [('x', -20 * e)], 'loc': (0, 0, -0.2 * e)}
def breathe(t, amt=3): b = S(t * TAU); return {'spine': [('x', amt * b)], 'neck': [('x', -amt * 0.6 * b)]}
# ---------------- idle (one per creature)
def idle(t):
    b = S(t * TAU); b2 = S(t * TAU * 2)
    if QUAD:
        return {'spine': [('x', 2 * b)], 'neck': [('x', 5 * b), ('z', 14 * S(t * TAU + 1))], 'head': [('z', 10 * S(t * TAU * 2 + 0.5))],
                'tail': [('z', 10 * S(t * TAU - 0.6))], 'wing*.0': [('y', 5 * b)], 'wing*.1': [('y', 4 * b2)], 'loc': (0, 0, -0.01 * (1 + b))}
    base = mix(breathe(t), {'arm*.1': [('x', -3 * b)], 'arm*.2': [('x', -8 - 3 * b)], 'tail': [('z', 8 * S(t * TAU - 0.5))]})
    if KIND == 'gnarl':      # heavy breathing, shoulders roll, knuckles flex
        return mix(base, breathe(t, 6), {'arm*.0': [('z', 6 * b)], 'arm*.1': [('y', -12), ('x', -6 * b)], 'arm*.3': [('x', 15 * b2)], 'neck': [('z', 8 * S(t * TAU * 0.5))], 'loc': (0, 0, -0.02 * (1 + b))})
    if KIND == 'cinderwisp': # flickering hover
        f = S(t * TAU * 3)
        return mix(base, {'arm*.1': [('y', -20 + 6 * f), ('x', -10)], 'arm*.2': [('x', -20 + 10 * b2)], 'arm*.3': [('x', 15 * f)], 'tail': [('x', 15 + 8 * b), ('z', 12 * f)], 'neck': [('z', 10 * S(t * TAU))], 'loc': (0, 0, 0.05 * b)})
    if KIND == 'mothwitch':  # hands weave a slow charm
        return mix(base, {'armL.1': [('x', -40 - 10 * b), ('y', -15)], 'armR.1': [('x', -40 + 10 * b), ('y', -15)], 'arm*.2': [('x', -50 + 15 * b2)], 'arm*.3': [('x', 25 * b), ('z', 20 * b2)], 'neck': [('z', 6 * b)]})
    if KIND == 'gravewight': # drifting sway, claws hanging forward
        return mix(base, {'hips': [('z', 6 * b)], 'spine': [('x', -10), ('z', -4 * b)], 'arm*.1': [('x', -30 + 6 * b2), ('y', -8)], 'arm*.3': [('x', 30)], 'tail': [('x', 10 * b)], 'loc': (0, 0, 0.04 * b)})
    if KIND == 'cindermonk': # calm, hands folded in front
        return mix(breathe(t, 2), {'arm*.1': [('x', -25), ('z', 25)], 'arm*.2': [('x', -70)], 'arm*.3': [('x', 10)], 'neck': [('x', 4 + 2 * b)]})
    if KIND == 'bonewarden': # shifts its weight, looks about
        w = S(t * TAU)
        return mix(base, {'hips': [('y', 4 * w)], 'leg*.0': [('y', 0)], 'neck': [('z', 22 * pulse(t, 0.1, 0.45) - 22 * pulse(t, 0.55, 0.9))], 'armR.1': [('x', -10)], 'armR.2': [('x', -25)], 'loc': (0.02 * w, 0, 0)})
    if KIND == 'scuttler':   # fidgets and scratches its head
        sc = pulse(t, 0.45, 0.95); sr = S(t * TAU * 6) * sc
        return mix(base, crouch(0.25), {'armR.1': [('x', -150 * sc), ('y', -20 * sc)], 'armR.2': [('x', -60 * sc - 10 * sr)], 'neck': [('z', 15 * S(t * TAU) * (1 - sc)), ('x', 10 * sc)]})
    return base
# ---------------- walk
def walk(t):
    a = S(t * TAU); c = C(t * TAU)
    if FLOAT:
        lean = -14 if KIND == 'gravewight' else -8
        arms = {'arm*.1': [('x', -45 + 6 * a), ('y', -6)], 'arm*.3': [('x', 30)]} if KIND == 'gravewight' else {'arm*.1': [('x', 15 + 6 * a), ('y', -14)], 'arm*.2': [('x', -15)]}
        return mix({'spine': [('x', lean)], 'tail': [('x', 22 + 8 * a), ('z', 12 * c)], 'neck': [('x', 5)], 'hips': [('z', 5 * a)], 'loc': (0, 0, 0.05 * a)}, arms)
    if QUAD:
        return {'legL.0': [('x', -25 * a)], 'legR.0': [('x', 25 * a)], 'legL.1': [('x', 20 * max(0, c))], 'legR.1': [('x', 20 * max(0, -c))],
                'frontL.0': [('x', 25 * a)], 'frontR.0': [('x', -25 * a)], 'frontL.1': [('x', -20 * max(0, -c))], 'frontR.1': [('x', -20 * max(0, c))],
                'spine': [('z', 6 * a)], 'neck': [('z', -6 * a), ('x', 3 * abs(a))], 'tail': [('z', -12 * a)],
                'wing*.0': [('y', 6 * abs(a))], 'loc': (0, 0, 0.03 * abs(S(t * TAU)))}
    st = {'gnarl': 22, 'mothwitch': 18, 'bonewarden': 30}.get(KIND, 28)
    sway = {'gnarl': 10, 'mothwitch': 4}.get(KIND, 5)
    bob = {'gnarl': 0.05, 'mothwitch': 0.012}.get(KIND, 0.025)
    w = {'hips': [('z', 6 * a), ('y', sway * 0.5 * a)], 'spine': [('x', -6 if KIND != 'gnarl' else -14), ('z', -sway * a)], 'neck': [('x', 4)],
         'legL.0': [('x', -st * a)], 'legR.0': [('x', st * a)], 'legL.1': [('x', 30 * max(0, c))], 'legR.1': [('x', 30 * max(0, -c))],
         'legL.2': [('x', 10 * a)], 'legR.2': [('x', -10 * a)], 'tail': [('z', -10 * a)], 'loc': (0, 0, bob * abs(S(t * TAU)) - bob * 0.5)}
    if KIND == 'mothwitch': w.update({'arm*.1': [('x', -20), ('y', -10)], 'arm*.2': [('x', -40)]})
    elif KIND == 'bonewarden': w.update({'armL.1': [('x', 25 * a)], 'armR.1': [('x', -25 * a)], 'arm*.2': [('x', -20)], 'neck': [('x', 0)]})
    else: w.update({'armL.1': [('x', 22 * a), ('y', -10 if HEAVY else 0)], 'armR.1': [('x', -22 * a), ('y', -10 if HEAVY else 0)], 'arm*.2': [('x', -15)]})
    return w
# ---------------- attack (one per creature)
def attack(t):
    s = swing(min(1, t * 1.1)); r = 1 - s
    if QUAD:
        return {'neck': [('x', 25 * s - 30 * r)], 'head': [('x', -10 * r)], 'spine': [('x', 5 * s)], 'wing*.0': [('y', -20 * s + 15 * r)], 'tail': [('z', 10 * s)], 'loc': (0, -0.15 * r, 0)}
    if KIND == 'gnarl':      # two-fisted hammer blow
        return {'spine': [('x', 10 * s - 30 * r)], 'arm*.1': [('x', -150 * s - 50 * r), ('y', 15 * s)], 'arm*.2': [('x', -30 * s)], 'neck': [('x', 10 * r)], 'loc': (0, 0, -0.06 * r)}
    if KIND == 'cinderwisp': # thrusts a burning palm
        return {'spine': [('z', -15 * s + 20 * r), ('x', -10 * r)], 'armR.1': [('x', -40 * s - 85 * r), ('y', -20 * s)], 'armR.2': [('x', -90 * s)], 'armR.3': [('x', -40 * r)], 'armL.1': [('x', -20)], 'tail': [('x', 25 * r)]}
    if KIND == 'mothwitch':  # diagonal claw slash
        return {'spine': [('z', 25 * s - 25 * r)], 'armR.1': [('x', -130 * s - 20 * r), ('y', -50 * s + 20 * r)], 'armR.2': [('x', -40 * s)], 'armR.3': [('x', 30 * r)], 'armL.1': [('x', -30), ('y', -20)]}
    if KIND == 'gravewight': # both claws rake downwards
        return {'spine': [('x', 8 * s - 30 * r)], 'arm*.1': [('x', -120 * s - 40 * r), ('y', -30 * s)], 'arm*.2': [('x', -30 * s)], 'arm*.3': [('x', 40 * r)], 'loc': (0, -0.1 * r, 0)}
    if KIND == 'cindermonk': # stepping palm strike
        return {'spine': [('z', -25 * s + 20 * r)], 'armR.1': [('x', -30 * s - 85 * r)], 'armR.2': [('x', -110 * s)], 'armR.3': [('x', -50 * r)], 'armL.1': [('x', -60 * r)], 'armL.2': [('x', -90)],
                'legL.0': [('x', -35 * r)], 'legL.1': [('x', 25 * r)], 'legR.0': [('x', 15 * r)], 'loc': (0, -0.08 * r, -0.05 * r)}
    if KIND == 'bonewarden': # overhead sword chop
        return {'spine': [('z', -15 * s), ('x', 8 * s - 20 * r)], 'armR.1': [('x', -160 * s - 40 * r), ('y', -20 * s)], 'armR.2': [('x', -50 * s - 10 * r)], 'armL.1': [('x', -50), ('z', 20)], 'armL.2': [('x', -60)]}
    if KIND == 'scuttler':   # quick left-right claw swipes
        l = pulse(t, 0, 0.5); rr = pulse(t, 0.4, 0.95)
        return mix(crouch(0.3), {'armL.1': [('x', -90 * l), ('y', -40 * l)], 'armR.1': [('x', -90 * rr), ('y', -40 * rr)], 'arm*.2': [('x', -30)], 'spine': [('z', 15 * l - 15 * rr)]})
    return {'spine': [('z', -20 * s + 25 * r), ('x', -8)], 'armR.1': [('x', -110 * s - 30 * r), ('y', -25 * s)], 'armR.2': [('x', -40 * s)]}
def death(t):
    e = ease(t / 0.7)
    if QUAD:
        return {'hips': [('y', 75 * e)], 'neck': [('x', 25 * e), ('z', 20 * e)], 'leg*.0': [('x', -20 * e)], 'front*.0': [('x', 20 * e)],
                'wing*.0': [('y', 30 * e)], 'tail': [('z', 8 * e)], 'loc': (0, 0, -0.62 * e)}
    return {'hips': [('x', 80 * e)], 'spine': [('x', 8 * e)], 'neck': [('x', 20 * e)], 'arm*.1': [('x', -30 * e)],
            'leg*.0': [('x', -40 * e)], 'leg*.1': [('x', 30 * e)], 'tail': [('x', -20 * e)], 'loc': (0, 0.1 * e, -0.7 * e if not FLOAT else -0.5 * e)}
# ---------------- tasks
def train(t):  # a looping practice routine at the dummy
    if QUAD:
        b = pulse(t, 0, 0.45); w = pulse(t, 0.5, 1)
        return {'neck': [('x', 25 * b)], 'head': [('x', -10 * b)], 'spine': [('z', 25 * w)], 'tail': [('z', -45 * w)], 'hips': [('z', 15 * w)], 'wing*.0': [('y', -15 * b)]}
    p1 = pulse(t, 0, 0.33); p2 = pulse(t, 0.33, 0.66); p3 = pulse(t, 0.66, 1)
    if KIND == 'gnarl':   # left, right, two-handed slam
        return mix(crouch(0.2), {'armL.1': [('x', -85 * p1)], 'armL.2': [('x', -20 * p1)], 'armR.1': [('x', -85 * p2)], 'spine': [('z', 15 * p1 - 15 * p2), ('x', 10 * p3 * 0 - 25 * p3)]}, {'arm*.1': [('x', -100 * p3)], 'arm*.2': [('x', -20 * p3)]})
    if KIND == 'cindermonk':  # kata: punch, punch, kick
        return mix({'armL.1': [('x', -85 * p1)], 'armL.2': [('x', -10 * p1 - 60 * (1 - p1))], 'armR.1': [('x', -85 * p2)], 'armR.2': [('x', -10 * p2 - 60 * (1 - p2))],
                    'spine': [('z', 18 * p1 - 18 * p2)], 'legR.0': [('x', -80 * p3)], 'legR.1': [('x', 10 * p3)], 'legL.1': [('x', 15 * p3)], 'loc': (0, 0, -0.03)})
    if KIND == 'bonewarden':  # sword: cut, cut, thrust
        return {'armR.1': [('x', -120 * p1 - 60 * p2 - 85 * p3), ('y', -40 * p1 + 30 * p2)], 'armR.2': [('x', -40 * (p1 + p2))], 'spine': [('z', -20 * p1 + 20 * p2)], 'armL.1': [('x', -50), ('z', 20)], 'armL.2': [('x', -60)],
                'legL.0': [('x', -25 * p3)], 'legL.1': [('x', 20 * p3)], 'loc': (0, -0.06 * p3, 0)}
    if KIND in ('cinderwisp', 'mothwitch'):  # casting jabs, then a spin
        sp = ease((t - 0.66) / 0.34) if t > 0.66 else 0
        return {'armR.1': [('x', -85 * p1), ('y', -15)], 'armR.2': [('x', -60 * (1 - p1))], 'armL.1': [('x', -85 * p2), ('y', -15)], 'armL.2': [('x', -60 * (1 - p2))], 'hips': [('z', 360 * sp)],
                'spine': [('z', 15 * p1 - 15 * p2)], 'tail': [('z', 25 * p3)], 'loc': (0, 0, 0.06 * p3 if FLOAT else 0)}
    # gravewight, scuttler: raking combos
    return {'armR.1': [('x', -110 * p1 - 40 * p3), ('y', -25 * p1)], 'armL.1': [('x', -110 * p2 - 40 * p3), ('y', -25 * p2)], 'arm*.3': [('x', 35 * p3)], 'spine': [('z', 12 * p1 - 12 * p2), ('x', -20 * p3)]}
def research(t):  # studying at a lectern / book
    b = S(t * TAU); pg = pulse(t, 0.55, 0.85)
    if QUAD:
        return {'neck': [('x', 25 + 5 * b), ('z', 25 * pulse(t, 0.1, 0.5) - 25 * pulse(t, 0.5, 0.9))], 'head': [('z', 15 * pulse(t, 0.2, 0.4))], 'leg*.0': [('x', -35)], 'leg*.1': [('x', 50)], 'tail': [('z', 10 * b)], 'loc': (0, 0, -0.12)}
    if KIND == 'gnarl':   # puzzled head scratch over the book
        sc = pulse(t, 0.3, 0.9); sr = S(t * TAU * 6) * sc
        return {'spine': [('x', -20)], 'neck': [('x', 20), ('z', 12 * sc)], 'armL.1': [('x', -55)], 'armL.2': [('x', -60)], 'armR.1': [('x', -150 * sc - 40 * (1 - sc)), ('y', -20 * sc)], 'armR.2': [('x', -70 * sc - 10 * sr)]}
    if KIND in ('cindermonk', 'mothwitch'):  # holds a book, turns a page, nods along
        return mix(breathe(t, 2), {'spine': [('x', -10)], 'neck': [('x', 22 + 5 * S(t * TAU * 2))], 'armL.1': [('x', -45), ('z', 35)], 'armL.2': [('x', -80)],
                    'armR.1': [('x', -45 - 10 * pg), ('z', 15 + 25 * pg)], 'armR.2': [('x', -70)], 'armR.3': [('x', 30 * pg)]})
    if KIND == 'bonewarden':  # reads at arm's length, hand on chin
        return {'spine': [('x', -8)], 'neck': [('x', 18), ('z', 5 * b)], 'armL.1': [('x', -60)], 'armL.2': [('x', -40)], 'armR.1': [('x', -40), ('z', 30)], 'armR.2': [('x', -130)], 'armR.3': [('x', 20)]}
    # floating spirits: hands hover over the pages, drifting
    return {'spine': [('x', -18)], 'neck': [('x', 25), ('z', 10 * b)], 'arm*.1': [('x', -60 + 8 * S(t * TAU * 2)), ('y', -15)], 'arm*.2': [('x', -20)], 'arm*.3': [('x', 25 + 15 * b)], 'loc': (0, 0, 0.03 * b)}
def eat(t):  # tearing into food
    c = abs(S(t * TAU * 3)); bite = pulse(t, 0.2, 0.6)
    if QUAD:
        return {'neck': [('x', 45 + 10 * c), ('z', 20 * S(t * TAU * 2))], 'head': [('x', 15 * c), ('z', 10 * S(t * TAU * 4))], 'front*.0': [('x', -10)], 'leg*.0': [('x', -15)], 'loc': (0, 0, -0.06)}
    if KIND == 'gnarl':   # two-handed gobble
        return mix(crouch(0.35), {'spine': [('x', -25)], 'neck': [('x', 15 + 8 * c)], 'arm*.1': [('x', -70 - 25 * bite), ('z', 50)], 'arm*.2': [('x', -100 * bite - 40)]})
    if KIND in ('mothwitch', 'cindermonk'):  # dainty, one hand to the mouth
        return {'spine': [('x', -6)], 'neck': [('x', 10 + 6 * c * bite)], 'armR.1': [('x', -30 - 25 * bite), ('z', 50)], 'armR.2': [('x', -60 - 70 * bite)], 'armL.1': [('x', -40), ('z', 15)], 'armL.2': [('x', -80)]}
    # hunched over, both hands
    return mix(crouch(0.5), {'spine': [('x', -30)], 'neck': [('x', 20 + 8 * c)], 'arm*.1': [('x', -55 - 20 * bite), ('z', 45)], 'arm*.2': [('x', -90 * bite - 30)]})
def pray(t):
    b = S(t * TAU)
    if QUAD:
        return {'neck': [('x', 40 + 4 * b)], 'head': [('x', 15)], 'wing*.0': [('y', -30 - 8 * b)], 'wing*.1': [('y', -15)], 'leg*.0': [('x', -40)], 'leg*.1': [('x', 60)], 'front*.0': [('x', -20)], 'loc': (0, 0, -0.18)}
    if KIND in ('cinderwisp', 'gravewight'):  # hovering, arms spread
        return mix(kneel(1), {'arm*.1': [('x', -60), ('y', -50 - 10 * b)], 'arm*.2': [('x', -10)], 'arm*.3': [('x', -20 * b)], 'neck': [('x', -25)], 'loc': (0, 0, 0.04 * b)})
    if KIND == 'gnarl':   # kneels and thumps its chest
        th = pulse(t, 0.3, 0.55) + pulse(t, 0.65, 0.9)
        return mix(kneel(1), {'spine': [('x', -15)], 'neck': [('x', 25)], 'armR.1': [('x', -40), ('z', 40)], 'armR.2': [('x', -90 - 20 * th)], 'armL.1': [('x', -10)]})
    if KIND == 'bonewarden':  # bowed, standing, sword hand on its chest
        return mix(breathe(t, 2), {'spine': [('x', -25)], 'neck': [('x', 25)], 'armR.1': [('x', -40), ('z', 40)], 'armR.2': [('x', -100)], 'armL.1': [('x', -10)]})
    # kneels with palms together
    return mix(kneel(1), breathe(t, 3), {'spine': [('x', -8)], 'neck': [('x', 20)], 'arm*.1': [('x', -45), ('z', 35)], 'arm*.2': [('x', -95)], 'arm*.3': [('x', 20)]})
def sleep(t):  # lying down, breathing
    b = S(t * TAU)
    if QUAD:
        return {'leg*.0': [('x', -60)], 'leg*.1': [('x', 90)], 'front*.0': [('x', 55)], 'front*.1': [('x', -70)], 'neck': [('x', 25 + 3 * b), ('z', 40)], 'head': [('x', 10)],
                'wing*.0': [('y', 35)], 'wing*.1': [('y', 20)], 'tail': [('z', 22)], 'spine': [('x', 2 * b)], 'loc': (0, 0, -0.38)}
    if FLOAT:  # curls into a ball, hovering low
        return {'spine': [('x', -45 + 3 * b)], 'neck': [('x', 30)], 'arm*.1': [('x', -60), ('z', 40)], 'arm*.2': [('x', -100)], 'tail': [('x', 60)], 'leg*.0': [('x', -80)], 'leg*.1': [('x', 110)], 'loc': (0, 0, -0.35 + 0.02 * b)}
    if KIND == 'bonewarden':  # flat on its back, arms crossed, like a tomb lid
        return {'hips': [('x', -88)], 'arm*.1': [('x', -20), ('z', 40)], 'arm*.2': [('x', -110)], 'spine': [('x', 1.5 * b)], 'loc': (0, -0.1, -0.78)}
    # on its side, knees drawn up
    return {'hips': [('y', 82)], 'spine': [('x', -25 + 3 * b)], 'neck': [('x', 15)], 'leg*.0': [('x', -60)], 'leg*.1': [('x', 80)], 'arm*.1': [('x', -50), ('z', 20)], 'arm*.2': [('x', -90)],
            'tail': [('z', 20)], 'loc': (0, 0, -0.72 + 0.01 * b)}
def slam(t):
    s = swing(t, 0.55, 0.12); r = 1 - s
    return {'spine': [('x', 10 * s - 30 * r)], 'arm*.1': [('x', -160 * s - 60 * r)], 'arm*.2': [('x', -20 * s)], 'neck': [('x', 10 * r)],
            'leg*.0': [('x', -30 * r)], 'leg*.1': [('x', 40 * r)], 'loc': (0, 0, -0.12 * r)}
def burst(t):
    s = ease(t / 0.45) if t < 0.45 else 1 - ease((t - 0.45) / 0.15); r = ease((t - 0.45) / 0.15) * (1 - ease((t - 0.75) / 0.25))
    return {'spine': [('x', -15 * s + 10 * r)], 'arm*.1': [('x', -40 * s - 60 * r), ('y', 20 * s - 70 * r)], 'arm*.2': [('x', -60 * s)], 'tail': [('x', 25 * r)],
            'neck': [('x', 15 * s - 15 * r)], 'loc': (0, 0, 0.08 * r)}
def dust(t):
    a = S(t * TAU)
    return {'spine': [('z', 15 * a)], 'arm*.1': [('x', -70), ('y', -40 + 20 * a)], 'arm*.2': [('x', -20 + 15 * a)], 'arm*.3': [('x', 20 * a)], 'neck': [('z', -10 * a)]}
def drain(t):
    e = ease(t / 0.3) * (1 - ease((t - 0.8) / 0.2)); j = S(t * 40) * 3
    return {'spine': [('x', -25 * e)], 'arm*.1': [('x', (-85 + j) * e), ('y', -10 * e)], 'arm*.2': [('x', -10 * e)], 'arm*.3': [('x', 25 * e)], 'neck': [('x', 15 * e)]}
def kindle(t):
    e = ease(t / 0.35) * (1 - ease((t - 0.8) / 0.2))
    return {'spine': [('x', 12 * e)], 'arm*.1': [('x', -150 * e), ('y', -20 * e)], 'arm*.2': [('x', -15 * e)], 'neck': [('x', -25 * e)], 'loc': (0, 0, 0.03 * e)}
def guard(t):
    e = ease(t / 0.25) * (1 - ease((t - 0.8) / 0.2))
    return {'spine': [('x', -10 * e)], 'arm*.1': [('x', -80 * e), ('z', 45 * e)], 'arm*.2': [('x', -70 * e)], 'leg*.0': [('x', -20 * e)], 'leg*.1': [('x', 25 * e)], 'loc': (0, 0, -0.08 * e)}
def breath(t):
    a = ease(t / 0.35); b = ease((t - 0.35) / 0.15) * (1 - ease((t - 0.85) / 0.15))
    return {'neck': [('x', -25 * a * (1 - b) + 30 * b)], 'head': [('x', 15 * b)], 'spine': [('x', -8 * a * (1 - b) + 6 * b)],
            'wing*.0': [('y', -25 * a * (1 - b) + 10 * b)], 'front*.0': [('x', 10 * a * (1 - b))], 'loc': (0, 0, 0.04 * a * (1 - b))}
def mine(t):
    s = swing(t); h = 1 - s
    return {'spine': [('x', -18 * h + 6 * s)], 'arm*.1': [('x', -150 * s - 40 * h)], 'arm*.2': [('x', -30 * s - 20 * h)], 'neck': [('x', 8 * h)],
            'leg*.0': [('x', -15)], 'leg*.1': [('x', 20)], 'loc': (0, 0, -0.04)}
def claim(t):
    a = S(t * TAU)
    return {'spine': [('x', -30)], 'neck': [('x', 15)], 'armL.1': [('x', -55 - 25 * max(0, a))], 'armR.1': [('x', -55 - 25 * max(0, -a))], 'arm*.2': [('x', -25)],
            'leg*.0': [('x', -45)], 'leg*.1': [('x', 60)], 'leg*.2': [('x', -15)], 'loc': (0, 0, -0.18)}
def fortify(t):
    a = abs(S(t * TAU)); c = abs(C(t * TAU))
    return {'spine': [('x', -10)], 'armL.1': [('x', -80 - 15 * a), ('z', -10)], 'armR.1': [('x', -80 - 15 * c), ('z', -10)], 'arm*.2': [('x', -30 + 25 * a)],
            'neck': [('x', 6)], 'leg*.0': [('x', -10)], 'leg*.1': [('x', 12)]}
# ---------------- heroes (the owner's Meshy-rigged hero models, December 2026). Each holds its weapon in the game
# (CR_GEAR in index.html): Lanternbearer knife + lantern, Sunblade sword + shield, Fletcher crossbow, Chantress staff, Paladin two-handed axe.
def h_hold(k):   # weapon carry pose, the base of idle and walk
    return {'lantern': {'armL.1': [('x', -50)], 'armL.2': [('x', -45)], 'armR.1': [('x', -12)], 'armR.2': [('x', -35)]},
            'sunblade': {'armL.1': [('x', -30), ('z', 25)], 'armL.2': [('x', -50)], 'armR.1': [('x', -18)], 'armR.2': [('x', -40)]},
            'fletcher': {'armR.1': [('x', -30), ('z', 10)], 'armR.2': [('x', -65)], 'armL.1': [('x', -35), ('z', 30)], 'armL.2': [('x', -70)]},
            'chantress': {'armR.1': [('x', -22), ('y', -12)], 'armR.2': [('x', -45)], 'armL.1': [('x', -8)], 'armL.2': [('x', -20)]},
            'paladin': {'armR.1': [('x', -30), ('z', 25)], 'armR.2': [('x', -75)], 'armL.1': [('x', -38), ('z', 38)], 'armL.2': [('x', -85)]}}[k]
def h_idle(t):
    b = S(t * TAU); look = pulse(t, 0.1, 0.45) - pulse(t, 0.55, 0.9)
    extra = {'lantern': {'armL.3': [('x', 8 * b)], 'neck': [('z', 25 * look)]},          # lifts the lantern, peers about
             'sunblade': {'hips': [('y', 3 * b)], 'neck': [('z', 12 * look)]},
             'fletcher': {'neck': [('z', 30 * look)], 'spine': [('z', 8 * look)]},     # scans for targets
             'chantress': {'armL.1': [('x', -20 * pulse(t, 0.3, 0.8))], 'armL.2': [('x', -40 * pulse(t, 0.3, 0.8))], 'neck': [('x', 5 * b)]},
             'paladin': {'hips': [('y', 4 * b)], 'spine': [('x', 3 * b)], 'neck': [('z', 10 * look)]}}[KIND]
    return mix(breathe(t, 3), h_hold(KIND), extra)
def h_walk(t, st=26, lean=-6, swing=True):
    a = S(t * TAU); c = C(t * TAU)
    w = {'hips': [('z', 6 * a)], 'spine': [('x', lean), ('z', -5 * a)], 'neck': [('x', 4)],
         'legL.0': [('x', -st * a)], 'legR.0': [('x', st * a)], 'legL.1': [('x', 30 * max(0, c))], 'legR.1': [('x', 30 * max(0, -c))],
         'legL.2': [('x', 10 * a)], 'legR.2': [('x', -10 * a)], 'loc': (0, 0, 0.025 * abs(S(t * TAU)) - 0.012)}
    h = h_hold(KIND)
    if swing and KIND in ('lantern', 'sunblade', 'chantress'): h = mix(h, {'armR.1': [('x', -14 * a)]})
    return mix(w, h)
def h_attack(t):
    s = swing(min(1, t * 1.1)); r = 1 - s
    if KIND == 'lantern':   # knife lunge
        return mix(h_hold('lantern'), {'spine': [('z', -20 * s + 20 * r)], 'armR.1': [('x', 15 * s - 85 * r)], 'armR.2': [('x', -90 * s + 30 * r)], 'legL.0': [('x', -30 * r)], 'legL.1': [('x', 20 * r)], 'loc': (0, -0.08 * r, -0.04 * r)})
    if KIND == 'sunblade':  # sword cut, shield up
        return mix(h_hold('sunblade'), {'spine': [('z', -15 * s + 10 * r), ('x', 6 * s - 18 * r)], 'armR.1': [('x', -150 * s - 40 * r), ('y', -25 * s)], 'armR.2': [('x', -40 * s)]})
    if KIND == 'fletcher':  # aim and loose, recoil
        e = ease(t / 0.4); k = pulse(t, 0.55, 0.8)
        return {'armR.1': [('x', -30 - 55 * e + 12 * k), ('z', 10)], 'armR.2': [('x', -65 + 50 * e)], 'armL.1': [('x', -35 - 45 * e + 12 * k), ('z', 30)], 'armL.2': [('x', -70 + 30 * e)],
                'spine': [('x', 6 * k), ('z', 10 * e)], 'neck': [('z', -8 * e)]}
    if KIND == 'chantress': # thrusts the staff, palm out
        return mix(h_hold('chantress'), {'armR.1': [('x', -20 * s - 80 * r)], 'armR.2': [('x', -40 * s + 30 * r)], 'armL.1': [('x', -70 * r)], 'armL.2': [('x', -10)], 'spine': [('x', -12 * r)]})
    # paladin: two-handed overhead chop
    return {'spine': [('x', 10 * s - 32 * r)], 'arm*.1': [('x', -165 * s - 45 * r), ('z', 22)], 'arm*.2': [('x', -35 * s - 20 * r)], 'neck': [('x', 8 * r)], 'leg*.0': [('x', -10 * r)], 'legL.1': [('x', 15 * r)], 'loc': (0, -0.05 * r, -0.05 * r)}
def env(t, a=0.3, b=0.8): return ease(t / a) * (1 - ease((t - b) / (1 - b)))
def h_douse(t):     # crouches and sweeps the lantern over the floor
    e = env(t, 0.25, 0.8); sw = S(t * TAU * 1.5) * e
    return mix(h_hold('lantern'), crouch(0.7 * e), {'spine': [('x', -30 * e), ('z', 12 * sw)], 'armL.1': [('x', -25 * e), ('y', 20 * sw)], 'armL.2': [('x', 35 * e)]})
def h_throw(t):     # overhand flask throw
    a = ease(t / 0.4); b = ease((t - 0.4) / 0.12); r = 1 - ease((t - 0.7) / 0.3)
    return mix(h_hold('lantern'), {'armR.1': [('x', (-165 * a * (1 - b) - 70 * b) * r + 0), ('y', -25 * a * (1 - b))], 'armR.2': [('x', -90 * a * (1 - b) * r)], 'spine': [('z', (22 * a * (1 - b) - 22 * b) * r), ('x', -12 * b * r)], 'legL.0': [('x', -20 * b * r)]})
def h_dodge(t):     # sidestep and duck
    e = env(t, 0.25, 0.65)
    return mix(h_hold('lantern'), crouch(0.5 * e), {'spine': [('y', -22 * e)], 'hips': [('y', -10 * e)], 'loc': (0.35 * e, 0, 0)})
def h_sunstrike(t): # leaping overhead strike
    a = ease(t / 0.45); b = ease((t - 0.45) / 0.12); r = 1 - ease((t - 0.75) / 0.25); up = a * (1 - b)
    return mix(h_hold('sunblade'), {'armR.1': [('x', (-175 * up - 50 * b) * r), ('y', -10 * up)], 'armR.2': [('x', -20 * up * r)], 'spine': [('x', (12 * up - 35 * b) * r)], 'neck': [('x', -10 * up * r)],
               'leg*.0': [('x', -25 * b * r)], 'leg*.1': [('x', 40 * b * r)], 'loc': (0, -0.12 * b * r, (0.12 * up - 0.18 * b) * r)})
def h_bash(t):
    a = ease(t / 0.3); b = ease((t - 0.3) / 0.12); r = 1 - ease((t - 0.65) / 0.35)
    return mix(h_hold('sunblade'), {'armL.1': [('x', (10 * a * (1 - b) - 55 * b) * r), ('z', -15 * b * r)], 'armL.2': [('x', (-20 * a + 55 * b) * r)], 'spine': [('z', (20 * a * (1 - b) - 25 * b) * r)], 'legL.0': [('x', -30 * b * r)], 'loc': (0, -0.15 * b * r, 0)})
def h_defend(t):
    e = env(t, 0.2, 0.85)
    return mix(h_hold('sunblade'), crouch(0.35 * e), {'armL.1': [('x', -45 * e), ('z', 10 * e)], 'armL.2': [('x', 10 * e)], 'armR.1': [('x', 30 * e), ('y', -15 * e)], 'spine': [('x', -10 * e)]})
def h_charge(t):
    return mix(h_walk(t, 44, -22, False), {'armL.1': [('x', -60), ('z', 25)], 'armL.2': [('x', -60)], 'armR.1': [('x', 25)], 'armR.2': [('x', -20)], 'loc': (0, 0, 0.05 * abs(S(t * TAU)))})
def h_bolt(t):      # drops to a knee, long aim, big recoil
    e = env(t, 0.25, 0.85); k = pulse(t, 0.6, 0.85)
    return mix(kneel(0.45 * e), {'legL.0': [('x', -50 * e)], 'armR.1': [('x', -85 * e + 20 * k), ('z', 10)], 'armR.2': [('x', -15 * e)], 'armL.1': [('x', -80 * e + 20 * k), ('z', 30)], 'armL.2': [('x', -40 * e)], 'spine': [('x', 10 * k), ('z', 12 * e)]})
def h_reload(t):
    p = pulse(t, 0.15, 0.75)
    return {'armR.1': [('x', -30), ('z', 10)], 'armR.2': [('x', -75)], 'armL.1': [('x', -35 - 25 * p), ('z', 30 - 15 * p)], 'armL.2': [('x', -70 - 50 * p)], 'spine': [('x', -10 * p)], 'neck': [('x', 15 * p)]}
def h_roll(t):      # forward roll
    e = ease(t); tuck = S(math.pi * min(1, t * 1.05))
    return {'hips': [('x', 360 * e)], 'spine': [('x', -40 * tuck)], 'neck': [('x', 30 * tuck)], 'leg*.0': [('x', -90 * tuck)], 'leg*.1': [('x', 110 * tuck)], 'arm*.1': [('x', -60 * tuck)], 'arm*.2': [('x', -60 * tuck)],
            'loc': (0, -0.6 * e, -0.45 * tuck)}
def h_knife(t):     # draws a knife from the hip and slashes
    a = pulse(t, 0, 0.35); b = pulse(t, 0.35, 0.8)
    return {'armR.1': [('x', 25 * a - 100 * b), ('y', -30 * b)], 'armR.2': [('x', -40 * a - 20 * b)], 'armL.1': [('x', -35), ('z', 30)], 'armL.2': [('x', -70)], 'spine': [('z', 25 * b)]}
def h_chant(t):     # staff raised high, face up to the sun
    e = env(t, 0.3, 0.85); b = S(t * TAU * 2) * e
    return {'armR.1': [('x', -165 * e - 22 * (1 - e)), ('y', -12)], 'armR.2': [('x', -10 * e - 45 * (1 - e))], 'armL.1': [('x', -140 * e), ('y', -35 * e)], 'armL.2': [('x', -10)],
            'neck': [('x', -28 * e)], 'spine': [('x', 10 * e + 2 * b)], 'loc': (0, 0, 0.05 * e)}
def h_heal(t):      # free palm out, pouring light
    e = env(t, 0.25, 0.8)
    return mix(h_hold('chantress'), {'armL.1': [('x', -85 * e), ('z', 10 * e)], 'armL.2': [('x', -10 * e)], 'armL.3': [('x', -30 * e)], 'spine': [('x', -8 * e)], 'neck': [('x', 8 * e)]})
def h_ward(t):      # arms spread, a dome of light
    e = env(t, 0.3, 0.8)
    return {'armR.1': [('x', -45 * e - 22 * (1 - e)), ('y', -55 * e - 12 * (1 - e))], 'armR.2': [('x', -45 * (1 - e))], 'armL.1': [('x', -40 * e), ('y', -65 * e)], 'armL.2': [('x', -10)], 'neck': [('x', -15 * e)], 'spine': [('x', 8 * e)]}
def h_praise(t):    # thrusts the staff up and hops
    e = env(t, 0.25, 0.75); hop = pulse(t, 0.25, 0.6)
    return {'armR.1': [('x', -150 * e - 22 * (1 - e))], 'armR.2': [('x', -20 * e - 45 * (1 - e))], 'armL.1': [('x', -100 * e), ('y', -30 * e)], 'neck': [('x', -18 * e)], 'loc': (0, 0, 0.12 * hop), 'leg*.1': [('x', 20 * hop)]}
def h_cleave(t):    # wide two-handed sweep
    a = ease(t / 0.4); b = ease((t - 0.4) / 0.15); r = 1 - ease((t - 0.75) / 0.25); wind = a * (1 - b)
    return {'spine': [('z', (55 * wind - 65 * b) * r), ('x', -12 * r)], 'arm*.1': [('x', -85 * r - 30 * (1 - r)), ('y', (-30 * wind) * r), ('z', 22)], 'arm*.2': [('x', -20 * r - 75 * (1 - r))],
            'hips': [('z', (15 * wind - 15 * b) * r)], 'leg*.0': [('x', -12 * r)], 'loc': (0, 0, -0.06 * r)}
def h_altar(t):     # kneels, axe planted, head bowed
    e = env(t, 0.3, 0.85)
    return mix(kneel(0.6 * e), {'legL.0': [('x', -55 * e)], 'arm*.1': [('x', -40 * e - 30 * (1 - e)), ('z', 30)], 'arm*.2': [('x', -60 * e - 75 * (1 - e))], 'neck': [('x', 30 * e)], 'spine': [('x', -10 * e)]})
def h_warcry(t):
    e = env(t, 0.25, 0.8); sh = S(t * TAU * 6) * 3 * e
    return {'armR.1': [('x', -150 * e - 30 * (1 - e)), ('y', -30 * e), ('z', 25 * (1 - e))], 'armR.2': [('x', -20 * e - 75 * (1 - e))], 'armL.1': [('x', -130 * e - 38 * (1 - e)), ('y', -50 * e)], 'armL.2': [('x', -20)],
            'neck': [('x', -30 * e + sh)], 'spine': [('x', 12 * e)], 'leg*.0': [('y', 8 * e)]}
def h_whirl(t):     # spins with the axe out
    return {'hips': [('z', 360 * t)], 'arm*.1': [('x', -70), ('y', -40), ('z', 20)], 'arm*.2': [('x', -20)], 'spine': [('x', -10)], 'leg*.0': [('x', -15)], 'leg*.1': [('x', 20)], 'loc': (0, 0, -0.06)}
HCLIPS = {'lantern': [('DouseLantern', 36, h_douse, False), ('ThrowFlask', 30, h_throw, False), ('Dodge', 18, h_dodge, False)],
          'sunblade': [('SunStrike', 36, h_sunstrike, False), ('ShieldBash', 24, h_bash, False), ('DefendStance', 36, h_defend, False), ('Charge', 20, h_charge, True)],
          'fletcher': [('PiercingBolt', 42, h_bolt, False), ('Reload', 30, h_reload, False), ('SkirmishRoll', 24, h_roll, False), ('DrawKnife', 24, h_knife, False)],
          'chantress': [('DawnChant', 42, h_chant, False), ('HealCast', 36, h_heal, False), ('SunWard', 36, h_ward, False), ('PraiseLight', 30, h_praise, False)],
          'paladin': [('DawnCleave', 36, h_cleave, False), ('AltarStance', 42, h_altar, False), ('WarCry', 36, h_warcry, False), ('Whirlwind', 24, h_whirl, True)]}
SPECIAL = {'gnarl': ('GroundSlam', slam), 'cinderwisp': ('FireBurst', burst), 'mothwitch': ('SleepDust', dust), 'gravewight': ('SoulDrain', drain),
           'cindermonk': ('Kindle', kindle), 'bonewarden': ('BoneGuard', guard), 'ashdrake': ('FireBreath', breath)}
if DBG:
    make('Elb', 4, lambda t: {'arm*.2': [('x', -90)]}); make('Eat', 4, lambda t: {'arm*.1': [('x', -60), ('z', 25)], 'arm*.2': [('x', -130)]}); make('Fold', 4, lambda t: {'arm*.1': [('x', -25), ('z', 25)], 'arm*.2': [('x', -70)]})
    make('Rest', 4, lambda t: {}); make('Low', 4, lambda t: {'loc': (0, 0, -0.35)}); make('Lean', 4, lambda t: {'spine': [('x', -45)]})
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_skins=True, export_image_format='JPEG')
    sys.exit(0)
if KIND in HEROES:
    make('Idle', 72, h_idle); make('Walk', 30, lambda t: h_walk(t, 30 if KIND != 'paladin' else 24))
    make('Attack', 18, h_attack, False); make('Death', 36, death, False)
    for n, f, fn, lp in HCLIPS[KIND]: make(n, f, fn, lp)
    import mathutils
    zs = [(me.matrix_world @ v.co).z for v in me.data.vertices]; print('HEIGHT', round(max(zs) - min(zs), 4), 'MINZ', round(min(zs), 4))
    bpy.context.scene.render.fps = 30
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animation_mode='NLA_TRACKS', export_force_sampling=True,
        export_def_bones=True, export_skins=True, export_image_format='JPEG', export_jpeg_quality=95, export_apply=False)
    print('exported', OUT); sys.exit(0)
make('Idle', 72, idle)
if keep:
    hp = R['hips']; path = 'pose.bones["%s"].location' % hp
    fcs = [fc for fc in keep.fcurves if fc.data_path == path] if hasattr(keep, 'fcurves') else []
    if not fcs:
        for lay in getattr(keep, 'layers', []):
            for st in lay.strips:
                for cb in st.channelbags: fcs += [fc for fc in cb.fcurves if fc.data_path == path]
    if len(fcs) == 3:
        fcs.sort(key=lambda f: f.array_index); n = len(fcs[0].keyframe_points); M = restq(hp)
        Ws = [M @ Vector([fcs[i].keyframe_points[k].co[1] for i in range(3)]) for k in range(n)]
        for k, w in enumerate(Ws):
            loc = M.inverted() @ Vector((Ws[0].x, Ws[0].y, w.z))
            for i in range(3): fcs[i].keyframe_points[k].co[1] = loc[i]; fcs[i].keyframe_points[k].handle_left_type = fcs[i].keyframe_points[k].handle_right_type = 'AUTO'
        print('walk: travel removed from', n, 'keys')
    keep.name = 'Walk'; keep.use_fake_user = True
    ao.animation_data_create(); tr = ao.animation_data.nla_tracks.new(); tr.name = 'Walk'; tr.strips.new('Walk', int(keep.frame_range[0]), keep)
else:
    make('Walk', 30, walk)
make('Attack', 18, attack, False)
make('Death', 36, death, False)
if KIND in SPECIAL: n, f = SPECIAL[KIND]; make(n, 36, f, False)
if KIND == 'scuttler':
    make('Mine', 36, mine); make('Claim', 30, claim); make('Fortify', 30, fortify)
else:
    make('Train', 48, train); make('Research', 72, research); make('Eat', 36, eat); make('Pray', 72, pray); make('Sleep', 90, sleep)
bpy.context.scene.render.fps = 30
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animation_mode='NLA_TRACKS', export_force_sampling=True,
    export_def_bones=True, export_skins=True, export_image_format='JPEG', export_jpeg_quality=95, export_apply=False)
print('exported', OUT)
