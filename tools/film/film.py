# 예고편 장면. 전투기는 원점 근처에 두고 주변이 +Y 로 흐른다(기수 = -Y). 초당 30장.
# 사용: blender -b -P tools/film/film.py -- <모델 폴더> <출력 폴더> <장면> [--size 1920x1080] [--spp 48] [--frames 1,30 | 1-60]
import bpy, sys, os, math, random
from mathutils import Vector, Euler, noise
av = sys.argv[sys.argv.index('--') + 1:]; LIB, OUT, SHOT = av[:3]; opt = lambda k, d: av[av.index(k) + 1] if k in av else d
W, H = map(int, opt('--size', '1920x1080').split('x')); FPS = 30; BAR = 240 / 119.39
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; COL = S.collection; rnd = random.Random(7)
S.render.fps = FPS; V = Vector


def nodes(tree):
    n, l = tree.nodes, tree.links
    def N(t, i=None, **k):
        x = n.new(t)
        for a, v in k.items(): setattr(x, a, v)
        for a, v in (i or {}).items():
            if hasattr(v, 'is_output'): l.new(v, x.inputs[a])
            else: x.inputs[a].default_value = v
        return x
    M = lambda op, a, b=0.0, c=0.0: N('ShaderNodeMath', {0: a, 1: b, 2: c}, operation=op).outputs[0]
    R = lambda v, a, b, c, d, t='LINEAR': N('ShaderNodeMapRange', {0: v, 1: a, 2: b, 3: c, 4: d}, interpolation_type=t).outputs[0]
    return n, l, N, M, R


def material(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; m.node_tree.nodes.clear(); return (m, *nodes(m.node_tree))


def obj(name, data=None): o = bpy.data.objects.new(name, data); COL.objects.link(o); return o


def key(o, f, loc=None, rot=None, sc=None, lin=False):
    if loc is not None: o.location = loc; o.keyframe_insert('location', frame=f)
    if rot is not None: o.rotation_euler = rot; o.keyframe_insert('rotation_euler', frame=f)
    if sc is not None: o.scale = (sc,) * 3 if isinstance(sc, (int, float)) else sc; o.keyframe_insert('scale', frame=f)


def linear(o):
    ad = getattr(o, 'animation_data', None)
    if not ad or not ad.action: return
    a = ad.action; cs = a.fcurves if hasattr(a, 'fcurves') else [c for L in a.layers for st in L.strips for b in st.channelbags for c in b.fcurves]
    for c in cs:
        for k in c.keyframe_points: k.interpolation = 'LINEAR'


def look(o, eye, at, roll=0):
    o.location = eye; q = (V(at) - V(eye)).to_track_quat('-Z', 'Y'); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = q @ Euler((0, 0, roll)).to_quaternion()


def camera(fn, n, shake=.0, lens=35, fstop=None, focus=None):
    c = bpy.data.objects.get('cam') or obj('cam', bpy.data.cameras.new('cam')); S.camera = c; c.data.lens = lens; c.data.clip_end = 20000; c.data.sensor_width = 36; prev = None
    for f in range(0, n + 2):
        t = f / FPS; eye, at, *r = fn(t); k = lambda s, a: noise.noise(V((t * a, s, 3.1)))
        eye = V(eye); at = V(at); d = (at - eye).length; at = at + V((k(1, 7), k(2, 8), k(3, 9))) * shake * d * .02 + V((k(4, 1.1), k(5, 1.3), k(6, .9))) * d * .008
        look(c, eye, at, r[0] if r else 0)
        if prev and prev.dot(c.rotation_quaternion) < 0: c.rotation_quaternion.negate()
        prev = c.rotation_quaternion.copy(); c.keyframe_insert('location', frame=f); c.keyframe_insert('rotation_quaternion', frame=f)
    if fstop: c.data.dof.use_dof = True; c.data.dof.aperture_fstop = fstop; c.data.dof.focus_object = focus
    return c


def load(name):
    with bpy.data.libraries.load(f'{LIB}/{name}.blend') as (a, b): b.collections = [name]
    c = b.collections[0]; COL.children.link(c); return next(o for o in c.objects if o.type == 'EMPTY')


def copy(root):   # 같은 모양을 하나 더 놓는다
    r = root.copy(); COL.objects.link(r); r.animation_data_clear()
    for o in root.children: k = o.copy(); k.parent = r; COL.objects.link(k)
    return r


# ---- 하늘과 빛 ----
def sky(sun=(-1, .3, .6), planet=(700, -2600, -300, 1500), tint=(.30, .42, .55), power=4.2, fill=.5, nebula=(.012, .02, .035)):
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes.clear(); n, l, N, M, R = nodes(w.node_tree)
    d = N('ShaderNodeTexCoord').outputs['Generated']
    def stars(sc, th, k):
        v = N('ShaderNodeTexVoronoi', {'Vector': d, 'Scale': sc}); c = N('ShaderNodeSeparateColor', {0: v.outputs['Color']}); s = R(v.outputs['Distance'], 0, th, 1, 0); return M('MULTIPLY', M('POWER', s, 2), M('MULTIPLY', M('POWER', c.outputs[0], 16), k))
    st = M('ADD', stars(330, .13, 3.2), stars(110, .05, 9))
    nb = N('ShaderNodeTexNoise', {'Vector': d, 'Scale': 2.1, 'Detail': 9, 'Roughness': .6, 'Distortion': .6}); q = M('POWER', R(nb.outputs[0], .42, .78, 0, 1), 2)
    a = N('ShaderNodeBackground', {0: (.75, .86, 1, 1), 1: st}); b = N('ShaderNodeBackground', {0: (*nebula, 1), 1: M('MULTIPLY_ADD', q, 1.6, .06)}); s = N('ShaderNodeAddShader', {0: a.outputs[0], 1: b.outputs[0]}); o = N('ShaderNodeOutputWorld', {0: s.outputs[0]})
    def lamp(v, c, e, a): L = bpy.data.lights.new('sun', 'SUN'); L.energy = e; L.color = c; L.angle = a; x = obj('sun', L); x.rotation_euler = V(v).to_track_quat('Z', 'Y').to_euler()
    lamp(sun, (1, .93, .84), power, .0093)
    if planet:
        x, y, z, r = planet; lamp((x, y, z), tint, fill, 1.0)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=256, ring_count=128, radius=r, location=(x, y, z)); p = bpy.context.object; bpy.ops.object.shade_smooth(); p.rotation_euler = (.5, .3, 1.0)
        m, n, l, N, M, R = material('planet'); P = N('ShaderNodeTexCoord').outputs['Object']; u = N('ShaderNodeVectorMath', {0: P, 1: (1 / r,) * 3}, operation='MULTIPLY').outputs[0]
        nz = lambda sc, de, di, ro=.6: N('ShaderNodeTexNoise', {'Vector': u, 'Scale': sc, 'Detail': de, 'Roughness': ro, 'Distortion': di}).outputs[0]
        land = R(nz(2.6, 12, .3), .47, .53, 0, 1); hi = nz(9, 10, .2, .68)
        g = N('ShaderNodeMix', {0: land, 6: (.012, .03, .06, 1), 7: (.16, .12, .085, 1)}, data_type='RGBA').outputs[2]; g = N('ShaderNodeMix', {0: M('MULTIPLY', land, R(hi, .4, .65, 0, .8)), 6: g, 7: (.05, .06, .04, 1)}, data_type='RGBA').outputs[2]
        cl = M('MULTIPLY', R(nz(3.1, 14, 1.1, .64), .48, .7, 0, 1), R(nz(14, 9, .6, .7), .3, .62, .25, 1)); g = N('ShaderNodeMix', {0: cl, 6: g, 7: (.74, .77, .8, 1)}, data_type='RGBA').outputs[2]
        bm = N('ShaderNodeBump', {'Strength': .35, 'Distance': r * .004, 'Height': M('ADD', cl, M('MULTIPLY', hi, .4))}); b = N('ShaderNodeBsdfPrincipled', {'Base Color': g, 'Roughness': R(land, 0, 1, .32, .9), 'Normal': bm.outputs[0], 'Specular IOR Level': .4})
        lw = N('ShaderNodeLayerWeight', {0: .16}).outputs['Fresnel']; at = N('ShaderNodeBsdfDiffuse', {0: (.32, .56, 1, 1)}); mx = N('ShaderNodeMixShader', {0: R(lw, .02, .55, .06, .92), 1: b.outputs[0], 2: at.outputs[0]}); N('ShaderNodeOutputMaterial', {0: mx.outputs[0]}); p.data.materials.append(m)
        # 대기: 가장자리 바깥으로 얇게 번지는 푸른 층
        bpy.ops.mesh.primitive_uv_sphere_add(segments=256, ring_count=128, radius=r * 1.022, location=(x, y, z)); h = bpy.context.object; bpy.ops.object.shade_smooth(); m, n, l, N, M, R = material('air')
        ge = N('ShaderNodeNewGeometry'); dt = N('ShaderNodeVectorMath', {0: ge.outputs['Normal'], 1: V(sun).normalized()}, operation='DOT_PRODUCT').outputs['Value']; fc = N('ShaderNodeVectorMath', {0: ge.outputs['Normal'], 1: ge.outputs['Incoming']}, operation='DOT_PRODUCT').outputs['Value']
        k = M('MULTIPLY', M('POWER', M('MULTIPLY', R(fc, 0, .2, 0, 1), R(fc, .2, .5, 1, 0)), 1.6), R(dt, -.22, .5, 0, 1)); e = N('ShaderNodeEmission', {0: (.26, .52, 1, 1), 1: M('MULTIPLY', k, 1.5)}); t = N('ShaderNodeBsdfTransparent'); s = N('ShaderNodeAddShader', {0: e.outputs[0], 1: t.outputs[0]}); N('ShaderNodeOutputMaterial', {0: s.outputs[0]}); h.data.materials.append(m); h.visible_shadow = False


# ---- 불빛 ----
def glowmat(name, rgb, k, fade=None):
    m, n, l, N, M, R = material(name); e = N('ShaderNodeEmission', {0: (*rgb, 1), 1: k})
    if fade:   # 뒤로 갈수록 꺼지는 분사 불꽃
        g = N('ShaderNodeSeparateXYZ', {0: N('ShaderNodeTexCoord').outputs['Object']}); f = N('ShaderNodeLayerWeight', {0: .5}).outputs['Facing']; a = M('MULTIPLY', M('POWER', R(g.outputs[1], 0, fade, 1, 0), 2.2), M('POWER', M('SUBTRACT', 1, f), 2.5)); l.new(M('MULTIPLY', a, k), e.inputs[1])
        s = N('ShaderNodeAddShader', {0: e.outputs[0], 1: N('ShaderNodeBsdfTransparent').outputs[0]}); N('ShaderNodeOutputMaterial', {0: s.outputs[0]})
    else: N('ShaderNodeOutputMaterial', {0: e.outputs[0]})
    return m


def rod(name, m, r, L):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=10, radius=1); o = bpy.context.object; o.name = name; o.data.transform(__import__('mathutils').Matrix.Diagonal((r, L / 2, r, 1))); o.data.materials.append(m); o.location = (0, 0, -9999); o.visible_shadow = False; return o


BOLT = {}
def shot(kind, a, b, f0, f1, light=0):
    if kind not in BOLT:
        rgb, k, r, L = {'red': ((1, .13, .035), 34, .055, 3.6), 'blue': ((.12, .62, 1), 60, .05, 3.2), 'far': ((1, .15, .04), 60, .35, 16)}[kind]; BOLT[kind] = rod(kind, glowmat(kind, rgb, k), r, L)
    o = BOLT[kind].copy(); COL.objects.link(o); o.rotation_euler = (V(b) - V(a)).to_track_quat('Y', 'Z').to_euler(); key(o, f0, a); key(o, f1, b); linear(o)
    for f, h in ((0, f0 > 1), (max(1, f0), False), (f1, True)): o.hide_render = h; o.keyframe_insert('hide_render', frame=f)
    if light:
        L = bpy.data.lights.new('b', 'POINT'); L.energy = light; L.color = (1, .2, .07) if kind != 'blue' else (.2, .62, 1); L.shadow_soft_size = .25; q = obj('b', L); key(q, f0, a); key(q, f1, b); linear(q)
        for f, h in ((0, f0 > 1), (max(1, f0), False), (f1, True)): q.hide_render = h; q.keyframe_insert('hide_render', frame=f)
    return o


def plume(ship, x, y, z, r=.2, L=2.4, k=26, rgb=(.35, .68, 1)):
    m = glowmat('plume', rgb, k, L); bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=r, radius2=r * .25, depth=L); o = bpy.context.object; bpy.ops.object.shade_smooth()
    M4 = __import__('mathutils').Matrix; o.data.transform(M4.Translation((0, L / 2, 0)) @ M4.Rotation(-math.pi / 2, 4, 'X')); o.data.materials.append(m); o.parent = ship; o.location = (x, y, z); o.visible_shadow = False
    d = rod('disc', glowmat('disc', tuple(.4 + .6 * c for c in rgb), 45), r * .72, .06); d.parent = ship; d.location = (x, y, z)
    P = bpy.data.lights.new('p', 'POINT'); P.energy = 60 * r / .2; P.color = rgb; P.shadow_soft_size = r; q = obj('p', P); q.parent = ship; q.location = (x, y + .5, z)


# 폭발: 구 안의 부피 불꽃. 반지름과 잡음이 시간에 따라 부풀고 식는다.
def blast(at, size, f0, dur=34, seed=0, steps=1.0, light=900):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1, location=at); o = bpy.context.object; o.display_type = 'WIRE'; m, n, l, N, M, R = material('fire'); T = N('ShaderNodeValue'); t = T.outputs[0]
    P = N('ShaderNodeTexCoord').outputs['Object']; r = N('ShaderNodeVectorMath', {0: P}, operation='LENGTH').outputs['Value']; r = M('MULTIPLY', r, 1.0)
    off = N('ShaderNodeVectorMath', {0: P, 1: (seed * 3.7, seed * 1.3, 0)}, operation='ADD').outputs[0]
    a = N('ShaderNodeTexNoise', {'Vector': off, 'W': M('MULTIPLY', t, .9), 'Scale': 2.3, 'Detail': 6, 'Roughness': .62, 'Distortion': .35}, noise_dimensions='4D').outputs[0]
    edge = M('ADD', r, M('MULTIPLY', M('SUBTRACT', a, .5), -1.7)); rad = R(t, 0, 1, .42, .72); core = M('SUBTRACT', rad, edge); d = R(core, 0, .16, 0, 1)
    fade = R(t, .45, 1, 1, 0); den = M('MULTIPLY', M('MULTIPLY', d, 14 / size * steps), fade); heat = M('MULTIPLY', R(core, .0, .42, 0, 1), R(t, 0, .8, 1.15, .12)); heat = M('MULTIPLY', heat, R(a, .35, .65, .75, 1.2))
    bb = N('ShaderNodeBlackbody', {0: R(heat, 0, 1.1, 950, 4600)}); em = M('MULTIPLY', M('POWER', heat, 3.6), M('MULTIPLY', d, 290 / size)); v = N('ShaderNodeVolumePrincipled', {'Color': (.05, .045, .04, 1), 'Density': den, 'Emission Strength': em}); l.new(bb.outputs[0], v.inputs['Emission Color']); N('ShaderNodeOutputMaterial', {1: v.outputs[0]}); o.data.materials.append(m)
    o.rotation_euler = [rnd.uniform(0, 6) for _ in range(3)]
    T.outputs[0].default_value = 0; T.outputs[0].keyframe_insert('default_value', frame=f0); T.outputs[0].default_value = 1; T.outputs[0].keyframe_insert('default_value', frame=f0 + dur); linear(m.node_tree)
    for f, s in ((f0 - 1, .02), (f0, .25), (f0 + 3, .62), (f0 + 9, .88), (f0 + dur, 1.12)): key(o, f, sc=s * size)
    for f, h in ((0, True), (f0, False), (f0 + dur, True)): o.hide_render = h; o.keyframe_insert('hide_render', frame=f)
    L = bpy.data.lights.new('f', 'POINT'); L.color = (1, .5, .2); L.shadow_soft_size = size * .3; q = obj('f', L); q.location = at
    for f, e in ((f0 - 1, 0), (f0, light * 3), (f0 + 5, light), (f0 + dur, 0)): L.energy = e; L.keyframe_insert('energy', frame=f)
    return o


def debris(at, size, f0, n=40, speed=9, m=None):
    m = m or bpy.data.materials.get('main') or next(iter(bpy.data.materials))
    for i in range(n):
        bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; s = size * rnd.uniform(.02, .11) * (rnd.random() ** 1.5 + .3)
        for v in o.data.vertices: v.co = V((v.co.x * s * rnd.uniform(.5, 2.4), v.co.y * s * rnd.uniform(.5, 1.6), v.co.z * s * rnd.uniform(.15, .6))) + V([rnd.uniform(-.25, .25) * s for _ in range(3)])
        o.data.materials.append(m); d = V([rnd.gauss(0, 1) for _ in range(3)]).normalized() * speed * rnd.uniform(.3, 1.3); a = [rnd.uniform(0, 6) for _ in range(3)]; w = [rnd.uniform(-7, 7) for _ in range(3)]
        key(o, f0 - 1, at, a, .001); key(o, f0, at, a, 1); key(o, f0 + 90, V(at) + d * 3, [a[j] + w[j] * 3 for j in range(3)], 1); linear(o)


def walls(n_frames, speed, x=30, z=-9, k=2.0, sides=(-1, 1), rows=9):
    d = load('dock'); wall = [o for o in d.children if o.name.startswith('wall')]; tow = [o for o in d.children if o.name.startswith(('tower', 'depot'))]
    for o in d.children: o.hide_render = True; o.location.z = -99999
    for s in sides:
        for i in range(rows):
            for src in wall + ([tow[i % len(tow)]] if tow else []):
                o = src.copy(); COL.objects.link(o); o.parent = None; o.hide_render = False; a = V((s * x, -i * 12 * k + 24, z)); r = (0, 0, 0 if s > 0 else math.pi); key(o, 0, a, r, k); key(o, n_frames, a + V((0, speed * n_frames / FPS, 0)), r, k); linear(o)


def fly(ship, fn, n):
    for f in range(0, n + 2): p, r = fn(f / FPS); key(ship, f, p, r)


def fighter():
    s = load('A'); [plume(s, x, 1.55, .06, .17, 2.6) for x in (-.43, .43)]; return s


F1 = round(BAR * FPS)
ease = lambda x: (lambda t: t * t * (3 - 2 * t))(max(0, min(1, x)))
wob = lambda t, s, a=1.0: noise.noise(V((t * a, s, .7)))


# 1. 쫓기는 전투기를 앞에서 마주 보며 물러난다. 탄이 앞질러 가고, 마지막에 카메라 옆을 스쳐 지나간다.
def hook():
    n = F1; sky((-.8, -.45, .5), (-1500, 3000, 500, 1300)); s = fighter(); walls(n, 64, 13, -6.5, 2.2, (1,), 14)
    path = lambda t: V((1.1 * math.sin(t * 2.3 + .4) - .6 * ease((t - 1.3) / .7), -13.5 * ease((t - 1.25) / .8) ** 2, .7 * math.sin(t * 1.7) + .9 * ease((t - 1.3) / .7)))
    fly(s, lambda t: (path(t), (.04 * math.sin(t * 3), .75 * math.cos(t * 2.3 + .4) + .35 * wob(t, 2, 3), .08 * math.sin(t * 2.3))), n); d0 = load('drone')
    for i in range(5):
        d = d0 if i == 0 else copy(d0); plume(d, 0, .55, .02, .07, 1.0, 20, (.5, 1, .75)); b = V((-9 + i * 4.4, 21 + (i * 7) % 13, 1.5 + (i * 5) % 4)); fly(d, lambda t, b=b, i=i: (b + V((1.5 * math.sin(t * 1.8 + i), -5 * t, .8 * math.sin(t * 2.4 + i * 2))), (0, .6 * math.cos(t * 1.8 + i), 0)), n); [setattr(d, 'scale', (2.6,) * 3)]
    for i in range(36):
        f = -14 + i * 2.05; p = path(max(0, (f + 9) / FPS)); a = rnd.uniform(0, 6.28); r = rnd.uniform(1.0, 5.5); q = p + V((math.cos(a) * r * 1.3, 0, math.sin(a) * r * .8)); shot('red', (q.x * 1.6 - 2, 48, q.z * 1.3 + 2), (q.x, -30, q.z), f, f + 19, 340 if r < 2.8 else 0)
    camera(lambda t: ((2.7, -8.2 - .6 * t, .5 + .3 * t), path(min(t, 1.62)) * .7 + V((0, 0, .2))), n, 1.0, 30); return n


# 2. 뒤를 따라가며 거대한 함을 향해 파고든다.
def chase():
    n = F1 * 2; sky((-.75, .1, .62), (-1300, -3600, 250, 1500)); s = fighter(); walls(n, 46, 34, -13, 2.4, rows=12)
    g = load('gatekeeper'); key(g, 0, (26, -330, 12), (0, 0, .25), 20); key(g, n, (12, -250, 8), (0, 0, .2), 20); linear(g)
    path = lambda t: V((4.2 * math.sin(t * 1.9) + 1.6 * wob(t, 1, 1.4), 0, 1.3 * math.sin(t * 1.35 + 1)))
    fly(s, lambda t: (path(t), (-.03 + .1 * math.cos(t * 1.35 + 1), -.62 * math.cos(t * 1.9), -.12 * math.cos(t * 1.9))), n)
    for i in range(80):
        f = -18 + i * 1.75; p = path(max(0, (f + 22) / FPS)); a = rnd.uniform(0, 6.28); r = rnd.uniform(1.4, 9); q = p + V((math.cos(a) * r * 1.5, 0, math.sin(a) * r * .8)); shot('red', (q.x * .3 + 12, -240, q.z * .3 + 8), (q.x, 14, q.z), f, f + 26, 300 if r < 4 else 0)
    for i in range(int(n / 5)):
        f = 3 + i * 5; p = path(f / FPS); sd = (-1, 1)[i % 2]; shot('blue', p + V((sd * 1.1, -2, 0)), V((p.x * .4 + 12, -230, 10)), f, f + 24, 90)
    for i in range(6): blast((rnd.uniform(-8, 38), -rnd.uniform(225, 262), rnd.uniform(2, 22)), rnd.uniform(7, 13), 12 + i * 17, 32, i, light=2e5)
    camera(lambda t: (path(t - .16) * .62 + V((.6, 9.6 - 1.4 * ease(t / 4), 2.5)), path(t) * .88 + V((0, -14, -.9)), -.07 * math.cos((t - .1) * 1.9)), n, .8, 26); return n


# 3. 동체 바로 옆을 스치는 탄. 붉은 빛이 기체를 훑는다.
def graze():
    n = F1; sky((-.8, -.3, .75), (2400, 1500, -500, 1500)); s = fighter(); walls(n, 60, 22, -8, 2.2, (1,), 10)
    fly(s, lambda t: ((.25 * wob(t, 3), 0, .3 * wob(t, 4)), (.05 * wob(t, 5), -.35 + 1.25 * ease((t - .25) / 1.2), .06 * wob(t, 6))), n)
    for i in range(24): f = -8 + i * 3; a = rnd.uniform(0, 6.28); r = rnd.uniform(1.0, 3.4); shot('red', (math.cos(a) * r, -70, math.sin(a) * r * .8), (math.cos(a) * r * 1.1, 30, math.sin(a) * r * .8), f, f + 22, 420)
    camera(lambda t: ((-4.6 + .7 * t, -5.2 + .9 * t, 1.5 - .3 * t), (-.1, -.55, .15)), n, .7, 40, 2.8, s); return n


# 7. 머리 위로 끝없이 지나가는 함체
def come():
    n = F1; sky((.85, .5, -.12), (1500, -3300, -1100, 1700), fill=.9); g = load('gatekeeper'); key(g, 0, (4, -112, 33), (0, 0, .12), 19); key(g, n, (2, -62, 29), (0, 0, .1), 19); linear(g); s = fighter()
    fly(s, lambda t: ((7 - 4 * t, 6 - 26 * t, -1.5 + 1.8 * t), (-.12, .5 - .5 * t, .16)), n)
    for i in range(18): f = i * 3; shot('red', (rnd.choice((-46, 46, 0)), -85, 26), (rnd.uniform(-18, 18), 40, rnd.uniform(-8, 6)), f, f + 26, 0)
    camera(lambda t: ((-3 + .8 * t, 16, -5.5), (1, -40, 15 - 1.5 * t)), n, .5, 22); return n


# 8. 정적: 탄이 거의 멈추고 기체에 푸른 힘이 모인다
def still():
    n = F1; sky((-.7, .5, .55), (-1900, 2300, -700, 1400)); s = fighter(); fly(s, lambda t: ((0, -.25 * t, .05 * math.sin(t)), (.02, .22 - .1 * t, 0)), n)
    for i in range(46):
        a = i / 46 * 6.283 * 3 + rnd.uniform(-.1, .1); r = 6.2 + rnd.uniform(0, 9); d = V((math.cos(a), math.sin(a), rnd.uniform(-.28, .28))); shot('red', d * r, d * (r - 2.0), 0, n + 2, 55 if i % 2 else 0)
    for x in (-1.6, 0, 1.6):
        L = bpy.data.lights.new('c', 'POINT'); L.color = (.2, .7, 1); L.shadow_soft_size = .3; q = obj('c', L); q.parent = s; q.location = (x, -.2, .9)
        for f, e in ((0, 0), (n * .35, 12), (n, 150)): L.energy = e; L.keyframe_insert('energy', frame=f)
    camera(lambda t: ((-3.9 + .7 * t, -7.4 + 1.1 * t, 1.5 - .25 * t), (0, 0, .1)), n, .1, 38, 2.2, s); return n


# 9. 서지: 빛의 막이 터져 나가며 편대를 부순다
def surge():
    n = F1; sky((-.7, .3, .6), (900, -3400, -200, 1500)); s = fighter(); fly(s, lambda t: ((0, -1.2 * t, 0), (.0, .1 * math.sin(t * 2), 0)), n); dr = load('drone'); hit = []
    for i in range(22):
        a = rnd.uniform(-1.15, 1.15); r = rnd.uniform(9, 27); p = V((math.sin(a) * r, -math.cos(a) * r, rnd.uniform(-2.5, 5))); d = dr if i == 0 else copy(dr); f = 6 + int((r - 2) / 1.15); q = V((0, 3, 0)); key(d, 0, p - q * .5, (0, 0, math.pi), 2.4); key(d, f, p, (0, 0, math.pi), 2.4); linear(d)
        for o in d.children: o.hide_render = False; o.keyframe_insert('hide_render', frame=f); o.hide_render = True; o.keyframe_insert('hide_render', frame=f + 2)
        blast(p, rnd.uniform(2.6, 4.2), f, 26, i, light=1800); debris(p, 5, f, 7, 8)
    for i in range(40): a = rnd.uniform(0, 6.283); r = rnd.uniform(3, 12); d = V((math.cos(a), math.sin(a), rnd.uniform(-.2, .3))); shot('red', d * r, d * (r - .8), 0, 6 + int((r - 2) / 1.15), 0)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64, radius=1); w = bpy.context.object; bpy.ops.object.shade_smooth(); w.visible_shadow = False; m, nn, l, N, M, R = material('wave'); T = N('ShaderNodeValue'); P = N('ShaderNodeTexCoord').outputs['Object']; fc = N('ShaderNodeLayerWeight', {0: .35}).outputs['Facing']
    z = N('ShaderNodeSeparateXYZ', {0: P}).outputs[2]; nz = N('ShaderNodeTexNoise', {'Vector': P, 'Scale': 5, 'Detail': 7, 'Roughness': .65, 'Distortion': 1.2}).outputs[0]; k = M('MULTIPLY', M('ADD', M('MULTIPLY', M('POWER', fc, 11), 2.6), M('MULTIPLY', M('POWER', fc, 3), .05)), R(nz, .35, .7, .1, 1.5))
    e = N('ShaderNodeEmission', {0: (.2, .66, 1, 1), 1: M('MULTIPLY', k, T.outputs[0])}); a = N('ShaderNodeAddShader', {0: e.outputs[0], 1: N('ShaderNodeBsdfTransparent').outputs[0]}); N('ShaderNodeOutputMaterial', {0: a.outputs[0]}); w.data.materials.append(m)
    for f, r in ((0, .2), (3, 1.2), (7, 4), (n, 62)): key(w, f, (0, 0, 0), sc=r)
    linear(w)
    for f, e in ((0, 40), (8, 12), (30, 3), (n, .0)): T.outputs[0].default_value = e; T.outputs[0].keyframe_insert('default_value', frame=f)
    L = bpy.data.lights.new('c', 'POINT'); L.color = (.35, .75, 1); L.shadow_soft_size = 1; q = obj('c', L); q.location = (0, 0, 1.4)
    for f, e in ((0, 1500), (2, 9000), (10, 1200), (n, 60)): L.energy = e; L.keyframe_insert('energy', frame=f)
    camera(lambda t: ((3.4 - 1.2 * t, 8.5 + 3.2 * ease(t / 1.4), 3.2 + 1.8 * ease(t / 1.4)), (0, -7, .4)), n, 2.2, 26); return n


# 10. 함이 갈라지며 무너진다. 전투기는 불길을 뚫고 이쪽으로 나온다.
def fall():
    n = F1; sky((-.8, -.35, .5), (1500, 3300, 200, 1500)); g = load('gatekeeper'); key(g, 0, (0, 66, 6), (0, 0, .5), 9); key(g, n, (0, 70, 2), (.1, .16, .56), 9); linear(g); s = fighter()
    fly(s, lambda t: ((-6 + 5.2 * t, 40 - 24 * t, 3.5 - 2.0 * t), (.1, -.7 + .9 * t, -.22)), n)
    for i in range(9): p = V((rnd.uniform(-24, 24), 66 + rnd.uniform(-20, 2), 7 + rnd.uniform(-6, 9))); f = 1 + int(i * 5); blast(p, rnd.uniform(8, 19) * (1.5 if i in (3, 6) else 1), f, 40, i, light=1.2e5); debris(p, 14, f, 12, 22)
    camera(lambda t: ((3.2, -14 - 1.5 * t, -1.2), (0, 40, 4 - 1.2 * t)), n, 1.8, 30); return n


def boss(name, k, sun, eye, move, at=(0, 0, 0), lens=45, planet=(-1900, 2600, 500, 1500)):
    def f():
        n = F1 // 2 + 1; sky(sun, planet, fill=.9); g = load(name); key(g, 0, (0, 0, 0), (0, 0, 0), k); key(g, n, (0, -1.4 * k / 6, 0), (0, 0, .05), k); linear(g); R = k
        for i in range(10): fr = -4 + i * 3; shot('red', (rnd.uniform(-3, 3) * R, -2 * R, rnd.uniform(0, .5) * R), (rnd.uniform(-9, 9) * R, -22 * R, rnd.uniform(-3, 4) * R), fr, fr + 22, 0)
        camera(lambda t: (V(eye) * R + V(move) * R * t, V(at) * R), n, .5, lens); return n
    return f


# 14. 끝: 행성의 새벽을 등지고 고요히 난다
def end():
    n = F1 * 2 + 10; sky((-.86, .12, .4), (1500, 2500, -900, 1500), power=4.6, fill=.7); s = fighter(); fly(s, lambda t: ((-2.0 + .1 * t, -.45 * t, .1 * math.sin(t * .8)), (.02, .2 + .08 * math.sin(t * .7), .05)), n)
    camera(lambda t: ((-4.6 + .25 * t, -7.6 - .12 * t, .95), (.55, 1.0, .62)), n, .05, 36); return n


SHOTS = {k: v for k, v in globals().items() if k in ('hook', 'chase', 'graze', 'come', 'still', 'surge', 'fall', 'end')}
SHOTS.update(b1=boss('warden', 6, (-.85, -.1, .42), (-3.6, -8.6, -.5), (.5, .6, .06), (0, 0, .25), 42, (1500, 2700, -300, 1500)), b2=boss('twin', 7, (.85, -.15, .45), (4.2, -7.4, 1.2), (-.6, .4, -.1), (0, 0, .1), 40, (-1500, 2700, 100, 1600)),
             b3=boss('elite', 7, (-.95, .22, .34), (-3.6, -6.8, 2.4), (.7, .25, -.2), (0, 0, 0), 40, (1500, 2600, -900, 1500)), b4=boss('monarch', 7, (-.95, .12, .3), (-3.6, -7.2, 1.4), (.7, .3, -.2), (0, 0, .2), 40, (1500, 2600, -500, 1500)))


def bloom():
    t = bpy.data.node_groups.new('c', 'CompositorNodeTree'); S.compositing_node_group = t; t.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor'); r = t.nodes.new('CompositorNodeRLayers'); g = t.nodes.new('CompositorNodeGlare'); o = t.nodes.new('NodeGroupOutput')
    for k, v in (('Type', 'Bloom'), ('Quality', 'High'), ('Threshold', 1.2), ('Smoothness', .4), ('Strength', .3), ('Size', .62), ('Saturation', 1.0)):
        if k in g.inputs:
            try: g.inputs[k].default_value = v
            except Exception as e: print('번짐', k, e)
    t.links.new(r.outputs[0], g.inputs[0]); t.links.new(g.outputs[0], o.inputs[0]); S.render.use_compositing = True


n = SHOTS[SHOT](); S.frame_start, S.frame_end = 1, n; bloom()
p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices()
for d in p.devices: d.use = d.type == 'METAL'
S.render.engine = 'CYCLES'; C = S.cycles; C.device = 'GPU'; C.samples = int(opt('--spp', 48)); C.use_adaptive_sampling = True; C.adaptive_threshold = .04; C.use_denoising = True; C.denoiser = 'OPENIMAGEDENOISE'; C.denoising_use_gpu = True; C.max_bounces = 4; C.glossy_bounces = 3; C.diffuse_bounces = 2; C.transparent_max_bounces = 12; C.volume_bounces = 0; C.volume_biased = True; C.volume_step_rate = 2.5; C.volume_max_steps = 96; C.sample_clamp_indirect = 6; C.caustics_reflective = C.caustics_refractive = False
S.render.use_persistent_data = True; S.render.use_motion_blur = True; S.render.motion_blur_shutter = .5; S.render.resolution_x, S.render.resolution_y = W, H
S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast'; S.render.image_settings.file_format = 'JPEG'; S.render.image_settings.quality = 97; os.makedirs(OUT, exist_ok=True)
fr = opt('--frames', f'1-{n}'); fr = range(int(fr.split('-')[0]), int(fr.split('-')[1]) + 1) if '-' in fr else [int(x) for x in fr.split(',')]; import time
for f in fr:
    t = time.time(); path = f'{OUT}/{SHOT}-{f:04d}.jpg'
    if os.path.exists(path) and '--force' not in av: continue
    S.frame_set(f); S.render.filepath = path; bpy.ops.render.render(write_still=True); print('장면', SHOT, f, '/', n, round(time.time() - t, 1), '초', flush=True)
