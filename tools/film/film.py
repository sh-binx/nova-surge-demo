# 예고편 장면. 전투기는 원점 근처에 두고 주변이 +Y 로 흐른다(기수 = -Y). 초당 30장.
# 지구는 모델 폴더의 earth.jpg(나사 VIIRS 위성 사진, 경위도 투영)를 쓴다.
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
# 관문마다 다른 별: 낮은 땅, 땅, 높은 땅, 구름, 대기
WORLD = {'rust': ((.062, .028, .016), (.17, .086, .044), (.25, .158, .092), (.53, .37, .24), (1, .5, .22)), 'sulphur': ((.085, .065, .028), (.20, .16, .078), (.28, .24, .15), (.56, .51, .36), (1, .78, .4)),
         'dusk': ((.045, .026, .045), (.125, .078, .108), (.20, .138, .175), (.50, .40, .48), (.82, .52, .92)), 'moss': ((.014, .036, .033), (.047, .092, .08), (.09, .14, .115), (.40, .50, .45), (.42, .95, .76)), 'ash': ((.02, .02, .022), (.06, .056, .056), (.12, .112, .11), (.40, .38, .37), (1, .44, .26))}
def sky(sun=(-1, .3, .6), planet=(700, -2600, -300, 1500), tint=(.30, .42, .55), power=4.2, fill=.5, nebula=(.012, .02, .035), earth=None, turn=(.5, .3, 1.0), haze=1.0, world='rust'):
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes.clear(); n, l, N, M, R = nodes(w.node_tree)
    d = N('ShaderNodeTexCoord').outputs['Generated']
    def stars(sc, th, k):
        v = N('ShaderNodeTexVoronoi', {'Vector': d, 'Scale': sc}); c = N('ShaderNodeSeparateColor', {0: v.outputs['Color']}); s = R(v.outputs['Distance'], 0, th, 1, 0); return M('MULTIPLY', M('POWER', s, 2), M('MULTIPLY', M('POWER', c.outputs[0], 16), k))
    st = M('ADD', stars(330, .13, 3.2), stars(110, .05, 9))
    nb = N('ShaderNodeTexNoise', {'Vector': d, 'Scale': 2.1, 'Detail': 9, 'Roughness': .6, 'Distortion': .6}); q = M('POWER', R(nb.outputs[0], .42, .78, 0, 1), 2)
    a = N('ShaderNodeBackground', {0: (.75, .86, 1, 1), 1: st}); b = N('ShaderNodeBackground', {0: (*nebula, 1), 1: M('MULTIPLY_ADD', q, 1.6, .06)}); s = N('ShaderNodeAddShader', {0: a.outputs[0], 1: b.outputs[0]}); o = N('ShaderNodeOutputWorld', {0: s.outputs[0]})
    def lamp(v, c, e, a): L = bpy.data.lights.new('sun', 'SUN'); L.energy = e; L.color = c; L.angle = a; x = obj('sun', L); x.rotation_euler = V(v).to_track_quat('Z', 'Y').to_euler()
    lamp(sun, (1, .93, .84), power, .0093)
    lo, mi, up, cw, aw = WORLD[world]; far = earth and earth[1] < 1   # 지구가 아닌 별. 먼지 낀 주황빛 대기
    if planet:
        x, y, z, r = planet; lamp((x, y, z), tint, fill, 1.0)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=256, ring_count=128, radius=r, location=(x, y, z)); p = bpy.context.object; bpy.ops.object.shade_smooth(); p.rotation_euler = turn
        m, n, l, N, M, R = material('planet'); P = N('ShaderNodeTexCoord').outputs['Object']; u = N('ShaderNodeVectorMath', {0: P, 1: (1 / r,) * 3}, operation='MULTIPLY').outputs[0]
        nz = lambda sc, de, di, ro=.6: N('ShaderNodeTexNoise', {'Vector': u, 'Scale': sc, 'Detail': de, 'Roughness': ro, 'Distortion': di}).outputs[0]
        land = R(nz(2.6, 12, .3), .47, .53, 0, 1); hi = nz(9, 10, .2, .68)
        g = N('ShaderNodeMix', {0: land, 6: (.012, .03, .06, 1), 7: (.16, .12, .085, 1)}, data_type='RGBA').outputs[2]; g = N('ShaderNodeMix', {0: M('MULTIPLY', land, R(hi, .4, .65, 0, .8)), 6: g, 7: (.05, .06, .04, 1)}, data_type='RGBA').outputs[2]
        cl = M('MULTIPLY', R(nz(3.1, 14, 1.1, .64), .48, .7, 0, 1), R(nz(14, 9, .6, .7), .3, .62, .25, 1)); g = N('ShaderNodeMix', {0: cl, 6: g, 7: (.74, .77, .8, 1)}, data_type='RGBA').outputs[2]
        bm = N('ShaderNodeBump', {'Strength': .35, 'Distance': r * .004, 'Height': M('ADD', cl, M('MULTIPLY', hi, .4))}); b = N('ShaderNodeBsdfPrincipled', {'Base Color': g, 'Roughness': R(land, 0, 1, .32, .9), 'Normal': bm.outputs[0], 'Specular IOR Level': .4})
        if earth:   # 실제 위성 사진. earth=(색조, 채도, 밝기) 로 다른 별처럼 물들일 수 있다
            im = N('ShaderNodeTexImage'); im.image = bpy.data.images.load(f'{LIB}/earth.jpg', check_existing=True); im.interpolation = 'Cubic'; hs = N('ShaderNodeHueSaturation', {'Hue': earth[0], 'Saturation': earth[1], 'Value': earth[2], 'Color': im.outputs[0]}); lum = N('ShaderNodeRGBToBW', {0: im.outputs[0]}).outputs[0]
            fine = nz(150, 8, .5, .7); g = N('ShaderNodeMix', {0: M('MULTIPLY', R(lum, .25, .7, .15, .55), 1), 6: hs.outputs[0], 7: N('ShaderNodeMix', {0: 1.0, 6: hs.outputs[0], 7: N('ShaderNodeCombineColor', {0: R(fine, .3, .7, .72, 1.15), 1: R(fine, .3, .7, .72, 1.15), 2: R(fine, .3, .7, .72, 1.15)}).outputs[0]}, data_type='RGBA', blend_type='MULTIPLY').outputs[2]}, data_type='RGBA').outputs[2]
            south = R(M('ADD', N('ShaderNodeSeparateXYZ', {0: u}).outputs[2], M('MULTIPLY', M('SUBTRACT', nz(5, 8, .6), .5), .22)), -.80, -.62, 1, 0); g = N('ShaderNodeMix', {0: south, 6: g, 7: N('ShaderNodeMix', {0: R(nz(7, 12, .9, .66), .38, .62, 0, 1), 6: (.42, .47, .54, 1), 7: (.72, .75, .79, 1)}, data_type='RGBA').outputs[2]}, data_type='RGBA').outputs[2]
            if earth[1] < 1:   # 낯선 별: 실제 구름만 가져오고 땅과 바다는 새로 칠한다
                c3 = N('ShaderNodeSeparateColor', {0: im.outputs[0]}); cl = M('MULTIPLY', R(M('MINIMUM', c3.outputs[0], c3.outputs[2]), .16, .62, 0, 1), 1); cl = N('ShaderNodeMix', {0: south, 2: cl, 3: R(nz(3.4, 14, 1.2, .66), .46, .7, 0, .9)}).outputs[0]; g = N('ShaderNodeMix', {0: land, 6: (*lo, 1), 7: (*mi, 1)}, data_type='RGBA').outputs[2]; g = N('ShaderNodeMix', {0: M('MULTIPLY', land, R(hi, .38, .66, 0, .85)), 6: g, 7: (*up, 1)}, data_type='RGBA').outputs[2]
                g = N('ShaderNodeMix', {0: M('MULTIPLY', cl, R(fine, .3, .7, .42, .62)), 6: g, 7: (*cw, 1)}, data_type='RGBA').outputs[2]
            bm = N('ShaderNodeBump', {'Strength': .3 if far else .14, 'Distance': r * .0025, 'Height': N('ShaderNodeMix', {0: south, 2: lum, 3: .3}).outputs[0]}); b = N('ShaderNodeBsdfPrincipled', {'Base Color': g, 'Roughness': R(lum, .08, .3, .38, .9) if far else 1.0, 'Normal': bm.outputs[0], 'Specular IOR Level': .3 if far else 0.0})
        lw = N('ShaderNodeLayerWeight', {0: .16}).outputs['Fresnel']; at = N('ShaderNodeBsdfDiffuse', {0: (*[.75 * c for c in aw], 1) if far else (.32, .56, 1, 1)}); mx = N('ShaderNodeMixShader', {0: R(lw, .02, .55, .06, .92), 1: b.outputs[0], 2: at.outputs[0]}); N('ShaderNodeOutputMaterial', {0: mx.outputs[0]}); p.data.materials.append(m)
        # 대기: 가장자리 바깥으로 얇게 번지는 푸른 층
        bpy.ops.mesh.primitive_uv_sphere_add(segments=256, ring_count=128, radius=r * 1.022, location=(x, y, z)); h = bpy.context.object; bpy.ops.object.shade_smooth(); m, n, l, N, M, R = material('air')
        ge = N('ShaderNodeNewGeometry'); dt = N('ShaderNodeVectorMath', {0: ge.outputs['Normal'], 1: V(sun).normalized()}, operation='DOT_PRODUCT').outputs['Value']; fc = N('ShaderNodeVectorMath', {0: ge.outputs['Normal'], 1: ge.outputs['Incoming']}, operation='DOT_PRODUCT').outputs['Value']
        k = M('MULTIPLY', M('POWER', M('MULTIPLY', R(fc, 0, .2, 0, 1), R(fc, .2, .5, 1, 0)), 1.6), R(dt, .02 if far else -.22, .7 if far else .5, 0, 1)); e = N('ShaderNodeEmission', {0: (*aw, 1) if far else (.26, .52, 1, 1), 1: M('MULTIPLY', k, (.5 if far else 1.5) * haze)}); t = N('ShaderNodeBsdfTransparent'); s = N('ShaderNodeAddShader', {0: e.outputs[0], 1: t.outputs[0]}); N('ShaderNodeOutputMaterial', {0: s.outputs[0]}); h.data.materials.append(m); h.visible_shadow = False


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


def plume(ship, x, y, z, r=.2, L=2.4, k=26, rgb=(.35, .68, 1), disc=45):
    m = glowmat('plume', rgb, k, L); bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=r, radius2=r * .25, depth=L); o = bpy.context.object; bpy.ops.object.shade_smooth()
    M4 = __import__('mathutils').Matrix; o.data.transform(M4.Translation((0, L / 2, 0)) @ M4.Rotation(-math.pi / 2, 4, 'X')); o.data.materials.append(m); o.parent = ship; o.location = (x, y, z); o.visible_shadow = False
    d = rod('disc', glowmat('disc', tuple(.4 + .6 * c for c in rgb) if disc > 20 else rgb, disc), r * .72, .06); d.parent = ship; d.location = (x, y, z)
    P = bpy.data.lights.new('p', 'POINT'); P.energy = 60 * r / .2 * min(1, disc / 45); P.color = rgb; P.shadow_soft_size = r; q = obj('p', P); q.parent = ship; q.location = (x, y + .5, z)


# 폭발: 구 안의 부피 불꽃. 반지름과 잡음이 시간에 따라 부풀고 식는다.
EV = []   # 소리를 맞출 때 쓰는 폭발 기록
def blast(at, size, f0, dur=34, seed=0, steps=1.0, light=900):
    EV.append([f0, *[round(x, 1) for x in at], round(size, 1)]); bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1, location=at); o = bpy.context.object; o.display_type = 'WIRE'; m, n, l, N, M, R = material('fire'); T = N('ShaderNodeValue'); t = T.outputs[0]
    P = N('ShaderNodeTexCoord').outputs['Object']; r = N('ShaderNodeVectorMath', {0: P}, operation='LENGTH').outputs['Value']; r = M('MULTIPLY', r, 1.0)
    off = N('ShaderNodeVectorMath', {0: P, 1: (seed * 3.7, seed * 1.3, 0)}, operation='ADD').outputs[0]
    a = N('ShaderNodeTexNoise', {'Vector': off, 'W': M('MULTIPLY', t, .9), 'Scale': 2.3, 'Detail': 6, 'Roughness': .62, 'Distortion': .35}, noise_dimensions='4D').outputs[0]
    edge = M('ADD', r, M('MULTIPLY', M('SUBTRACT', a, .5), -1.7)); rad = R(t, 0, 1, .42, .72); core = M('SUBTRACT', rad, edge); d = R(core, 0, .16, 0, 1)
    fade = R(t, .45, 1, 1, 0); den = M('MULTIPLY', M('MULTIPLY', d, 14 / size * steps), fade); heat = M('MULTIPLY', R(core, .0, .42, 0, 1), R(t, 0, .8, 1.15, .12)); heat = M('MULTIPLY', heat, R(a, .35, .65, .75, 1.2))
    bb = N('ShaderNodeBlackbody', {0: R(heat, 0, 1.1, 950, 4600)}); em = M('MULTIPLY', M('POWER', heat, 3.6), M('MULTIPLY', d, 290 / size)); v = N('ShaderNodeVolumePrincipled', {'Color': (.05, .045, .04, 1), 'Density': den, 'Emission Strength': em}); l.new(bb.outputs[0], v.inputs['Emission Color']); N('ShaderNodeOutputMaterial', {1: v.outputs[0]}); o.data.materials.append(m)
    o.rotation_euler = [rnd.uniform(0, 6) for _ in range(3)]
    T.outputs[0].default_value = 0; T.outputs[0].keyframe_insert('default_value', frame=f0); T.outputs[0].default_value = 1; T.outputs[0].keyframe_insert('default_value', frame=f0 + dur); linear(m.node_tree)
    for f, s in ((f0 - 1, .02), (f0, .25), (f0 + 3, .62), (f0 + 9, .88), (f0 + dur, 1.12)): key(o, f, sc=s * size)
    for f, h in ((min(0, f0 - 1), True), (f0, False), (f0 + dur, True)): o.hide_render = h; o.keyframe_insert('hide_render', frame=f)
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
    n = F1; sky((-.8, -.3, .75), (2400, 1500, -500, 1500), earth=(.5, .55, .8), turn=(.9, .4, 2.4)); s = fighter(); walls(n, 60, 22, -8, 2.2, (1,), 10)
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


# ==== 이야기 장면: 화물선단을 이끌고 관문을 지나 집으로 간다 ====
def tint(root, base, rgb, k):   # 이 모형의 등 색만 바꾼다. (장, 밝기) 목록을 주면 시간에 따라 켜지고 꺼진다
    for o in root.children:
        for sl in o.material_slots:
            if sl.material and sl.material.name.startswith(base):
                m = sl.material.copy(); sl.link = 'OBJECT'; sl.material = m; e = next(x for x in m.node_tree.nodes if x.type == 'EMISSION'); e.inputs[0].default_value = (*rgb[0], 1); e.inputs[1].default_value = k
                if len(rgb) > 1:
                    e.inputs[0].keyframe_insert('default_value', frame=rgb[2]); e.inputs[0].default_value = (*rgb[1], 1); e.inputs[0].keyframe_insert('default_value', frame=rgb[2] + 8)


def keylight(s, *lamps):   # 기체를 따라다니는 작은 조명. 어두운 배경에서 윤곽을 살린다
    for x, y, z, e, c in lamps: L = bpy.data.lights.new('k', 'POINT'); L.energy = e; L.shadow_soft_size = .8; L.color = c; q = obj('k', L); q.parent = s; q.location = (x, y, z)


def foe():
    d = load('drone'); tint(d, 'jet', ((1, .28, .07),), 16); return d


def convoy(places, n, speed, k=3.0, hot=30):
    h0 = load('hauler'); hs = []
    for i, p in enumerate(places):
        h = h0 if i == 0 else copy(h0); hs.append(h); a = V(p); key(h, 0, a, (0, .03 * math.sin(i * 2.1), 0), k); key(h, n, a + V((0, -speed * n / FPS, 0)), (0, .03 * math.sin(i * 2.1 + .4), 0), k); linear(h)
        for x in (-1.15, 1.15):
            for z in (-.8, .8): plume(h, x, 14.6, z, .56, 5, hot * .13, (.3, .6, 1), 7)
    return hs


RED, BLUE = (1, .07, .02), (.25, .7, 1)
def ringgate(at, k, col=RED, col2=None, when=0, glow=9):
    g = load('gate'); g.location = at; g.scale = (k,) * 3; tint(g, 'lampg', (col, col2, when) if col2 else (col,), glow); return g


# 0. 화물선단이 붉게 닫힌 관문으로 향한다. 전투기가 앞질러 나간다.
def opening():
    n = F1; sky((-.72, .55, .5), (900, -4200, -250, 1500), power=5, fill=.6, earth=(.5, .55, .8), turn=(.35, .5, 2.2)); s = fighter()
    ringgate((95, -1050, 60), 21); convoy([(24, -78, -9), (-52, -196, -8), (60, -300, 4), (4, -420, 10), (88, -540, 22), (52, -690, 32), (100, -800, 42)], n, 16, 3)
    fly(s, lambda t: ((-5.4 + 6.0 * ease(t / 2), 11.5 - 6 * t - 6.5 * t * t, 4.3 - .5 * t), (-.04, .5 - .95 * ease(t / 1.8), -.1)), n)
    camera(lambda t: ((-9 + 1.6 * t, 17 - 5 * t, 6.5 - .5 * t), (13, -80, -.5 + 1.2 * t)), n, .35, 27); return n


# 1. 조종석 옆에서 본 호위기. 화물선 옆구리가 뒤로 흐른다.
def escort():
    n = F1; sky((-.74, -.42, .62), (2600, 1700, -500, 1600), power=5, fill=.7, earth=(.5, .55, .8), turn=(.9, .2, .6)); s = fighter(); convoy([(27, -14, -6), (44, 78, 5), (62, -112, 0)], n, -9, 3)
    fly(s, lambda t: ((.18 * wob(t, 3), 0, .2 * wob(t, 4)), (.03 * wob(t, 5), .30 - .5 * ease(t / 2), .04 * wob(t, 6))), n)
    camera(lambda t: ((-4.9 + .5 * t, -5.9 + .7 * t, 1.25 + .15 * t), (.5, -.5, .1)), n, .35, 36, 2.8, s); return n


# 2. 편대가 덮쳐 화물선이 불탄다
def ambush():
    n = F1; sky((-.72, -.4, .56), (2300, 3200, -700, 1500), power=5, fill=.6, earth=(.5, .55, .8), turn=(.2, .7, 3.2)); convoy([(6, -62, -8), (52, 40, 4), (96, 120, -14)], n, 8, 3); d0 = foe(); eye = V((-31, -124, 5))
    for i in range(9):
        d = d0 if i == 0 else copy(d0); d.rotation_mode = 'QUATERNION'; plume(d, 0, .55, .02, .08, 1.1, 22, (1, .35, .1)); b = eye + V((-16 + (i * 7.3) % 22, -9 - i * 6.5, 3.4 + (i * 3.7) % 7)); e = V((20 + (i * 13) % 46, 34 + i * 9, 6 + (i * 7) % 18))
        pt = lambda t, b=b, e=e, i=i: b.lerp(e, max(0, t * 1.05 - i * .07) / 2) + V((0, 0, -7 * math.sin(max(0, min(3.14, t * 1.6 - i * .11)))))
        for f in range(0, n + 2):
            t = f / FPS; v = pt(t + .05) - pt(t - .02); v = v if v.length > .01 else e - b; d.location = pt(t); d.rotation_quaternion = v.to_track_quat('-Y', 'Z') @ Euler((0, .5 * math.sin(t * 2.4 + i), 0)).to_quaternion(); d.scale = (3.2,) * 3; d.keyframe_insert('location', frame=f); d.keyframe_insert('rotation_quaternion', frame=f)
        for j in range(5): f = 5 + i * 3 + j * 7; p = pt(f / FPS); shot('red', p, (rnd.uniform(-1, 12), -66 + rnd.uniform(-26, 34), rnd.uniform(-13, 0)), f, f + 8, 260)
    for i in range(10): p = V((rnd.uniform(-4, 6), -64 + rnd.uniform(-22, 30), rnd.uniform(-8, 1))); f = 12 + i * 4; z = rnd.uniform(5, 9) * (1.6 if i in (4, 8) else 1); blast(p, z, f, 38, i, light=3e4); debris(p, 7, f, 14, 16)
    # 호위기가 선단 곁을 떠나 적 앞으로 치고 올라온다
    f0 = (V((4, -66, -6.5)) - eye).normalized(); l0 = V((-f0.y, f0.x, 0)).normalized(); at = lambda f, l, u: eye + f0 * f + l0 * l + V((0, 0, u))   # 카메라에서 본 앞, 왼쪽, 위
    s = fighter(); A, B, C = at(46, 21, -1), at(21, -5, -3.5), at(3, 13, 8); q = lambda u: A * (1 - u) ** 2 + B * 2 * u * (1 - u) + C * u * u; go = lambda t: q(max(0, t / 1.75) ** 1.15)
    def pose(t):
        v = (go(t + .04) - go(max(0, t - .01))).normalized(); return go(t), (-math.asin(v.z), -.95 * ease((t - .55) / .7), math.atan2(v.x, -v.y))
    fly(s, pose, n); keylight(s, (-3, -3.6, 1.6, 420, (.85, .92, 1)))
    for i in range(9):
        f = 8 + i * 3.4; p, r = pose(f / FPS)
        for sd in (-1.15, 1.15): shot('blue', p + V((sd, -1, 0)), at(-24, -15 + sd, 17), f, f + 9)
    camera(lambda t: (eye + V((3 * t, 3 * t, -.6 * t)), (4, -66, -6.5)), n, 1.7, 27); return n


# 3. 호위기가 불길을 뚫고 정면으로 달려든다
def dive():
    n = F1; sky((-.62, -.66, .5), (-1700, 3300, 300, 1400), power=5, fill=.6, earth=(.5, .55, .8), turn=(.4, 1.1, 5)); s = fighter(); convoy([(34, 95, -10), (-52, 170, 4)], n, 0, 3); d0 = foe()
    path = lambda t: V((1.0 * math.sin(t * 2.1 + .4), 24 * (1 - ease(t / .75)) - 6.2 * ease((t - 1.45) / .6) ** 2, .35 * math.sin(t * 1.7) - .1 - 1.1 * ease((t - 1.2) / .8)))
    fly(s, lambda t: (path(t), (.0 + .05 * math.sin(t * 3), .5 * math.cos(t * 2.1 + .4), .10 + .08 * math.sin(t * 2.3))), n)
    keylight(s, (-3, -3.6, .6, 520, (.85, .92, 1)), (3, 1.5, 2, 200, (.4, .7, 1)))
    blast((0, 17, .5), 7, 1, 40, 2, light=2e4); debris((0, 15, 0), 7, 2, 26, 11)
    for i in range(6):
        d = d0 if i == 0 else copy(d0); b = V((-11 + i * 4.6, 26 + (i * 7) % 15, 2.0 + (i * 5) % 5)); f = 16 + i * 7; fly(d, lambda t, b=b, i=i: (b + V((1.2 * math.sin(t * 1.8 + i), -4 * t, .8 * math.sin(t * 2.4 + i * 2))), (0, .6 * math.cos(t * 1.8 + i), 0)), n); d.scale = (3,) * 3
        if i % 2: q = b + V((0, -4 * f / FPS, 0)); blast(q, 5, f, 32, i, light=6000); debris(q, 5, f, 10, 9); [(setattr(o, 'hide_render', h), o.keyframe_insert('hide_render', frame=ff)) for o in d.children for ff, h in ((0, False), (f + 2, True))]
    for i in range(20):
        f = 6 + i * 2.7; p = path(f / FPS)
        for sd in (-1.15, 1.15): shot('blue', p + V((sd, -2, 0)), p + V((sd * 1.6, -46, -.6)), f, f + 9, 160)
    for i in range(16): f = -6 + i * 4; a = rnd.uniform(0, 6.28); q = V((math.cos(a) * rnd.uniform(1.4, 5), 0, math.sin(a) * rnd.uniform(1.2, 3))); shot('red', q + V((0, -60, 0)), q + V((0, 40, 0)), f, f + 17, 300)
    camera(lambda t: ((1.7, -7.0 - .4 * t, 1.75 - .2 * t), path(max(t, .3)) * .62 + V((0, 0, .1))), n, 1.1, 31); return n


# 10. 문지기 앞에 홀로 선다. 적이 좁혀 오고 기체에 푸른 힘이 모인다. 앞뒤 장면이 같은 적과 탄을 써서 이어진다.
WAVE = [(0, .5), (3, 5), (10, 15), (18, 32), (28, 80), (38, 165), (61, 330)]   # (장, 파동 반지름)
def reach(r):
    for (f0, a), (f1, b) in zip(WAVE, WAVE[1:]):
        if r <= b: return f0 + (f1 - f0) * (r - a) / (b - a)
    return 60
def swarm(shift, move, n, burn=False):
    q = random.Random(11); d0 = foe()
    for i in range(22):
        a = q.uniform(-.72, .78); r = q.uniform(13, 56); p = V((math.sin(a) * r, -math.cos(a) * r, q.uniform(-3, 9))); d = d0 if i == 0 else copy(d0); f = int(reach(r)) + 1; w = q.uniform(-.5, .5); z = q.uniform(2.2, 7) * (1.35 if i % 6 == 0 else 1); e = f if burn else n
        key(d, 0, p + V((0, shift, 0)), (0, w, math.pi), 3); key(d, e, p + V((0, shift + move, 0)), (0, w * .5, math.pi), 3); linear(d); plume(d, 0, .55, .02, .07, 1.0, 18, (1, .35, .1))
        if burn:
            for o in d.children: o.hide_render = False; o.keyframe_insert('hide_render', frame=f); o.hide_render = True; o.keyframe_insert('hide_render', frame=f + 2)
            at = p + V((0, shift + move, 0)); blast(at, z, f, int(20 + z * 2.4), i, light=900 * z); debris(at, 6, f, 9, 13)
    for i in range(44):
        a = q.uniform(0, 6.283); r = q.uniform(3, 14); b = V((math.cos(a) * r, -q.uniform(3, 46), math.sin(a) * r * .5)); shot('red', b + V((0, shift * .6, 0)), b + V((0, (shift + move) * .6, 0)), 0, int(reach(b.length)) + 1 if burn else n + 2, 60 if i % 4 == 0 and not burn else 0)
ARENA = dict(planet=(-2300, -4300, -900, 1700), power=5, fill=.7, earth=(.5, .55, .8), turn=(.3, .9, 1.4))


# 10-1. 조종석 정면. 붉은 탄 사이에서 푸른 빛이 차오른다
def face():
    n = F1 // 2; sky((-.62, -.5, .5), (1900, 3300, -300, 1500), power=5, fill=.6, earth=(.5, .55, .8), turn=(.9, .2, 3)); s = fighter(); fly(s, lambda t: ((.05 * wob(t, 3), -.2 * t, .05 * wob(t, 4)), (.02, .13 - .1 * t, .0)), n)
    for i in range(26): a = rnd.uniform(0, 6.283); r = rnd.uniform(2.2, 8); q = V((math.cos(a) * r, 0, math.sin(a) * r * .7)); y = rnd.uniform(1, 26); shot('red', q + V((0, y - 4, 0)), q + V((0, y + 6, 0)), 0, n + 2, 60 if i % 3 == 0 else 0).scale = (.55, .8, .55)
    for x in (-1.5, 0, 1.5):
        L = bpy.data.lights.new('c', 'POINT'); L.color = BLUE; L.shadow_soft_size = .3; q = obj('c', L); q.parent = s; q.location = (x, -.5, .9)
        for f, e in ((0, 6), (n, 230)): L.energy = e; L.keyframe_insert('energy', frame=f)
    camera(lambda t: ((-1.9 + .5 * t, -5.6 + .9 * t, .95 - .1 * t), (.05, 0, .12)), n, .3, 40, 2.8, s); return n


def stand():
    n = F1 // 2 + 1; sky((-.62, .62, .48), **ARENA); s = fighter(); fly(s, lambda t: ((-1.0, .35 - .35 * t, .2), (0, .05 - .05 * t, -.03)), n)
    ringgate((10, -330, 22), 13); g = load('gatekeeper'); key(g, 0, (11, -182, 20), (.03, 0, .09), 15); key(g, n, (10, -160, 20), (.03, 0, .06), 15); linear(g); swarm(-22, 22, n)
    for x in (-1.6, 0, 1.6):
        L = bpy.data.lights.new('c', 'POINT'); L.color = BLUE; L.shadow_soft_size = .3; q = obj('c', L); q.parent = s; q.location = (x, .1, .9)
        for f, e in ((0, 60), (n, 330)): L.energy = e; L.keyframe_insert('energy', frame=f)
    camera(lambda t: ((-4.3 + .7 * t, 8.0 - 1.2 * t, 2.2 - .2 * t), (3.2, -40, 1.4 + .2 * t)), n, .35, 26); return n


# 11. 힘이 벽처럼 밀려 나가며 닿는 차례대로 적이 터지고, 마지막에 문지기를 때린다
def burst():
    n = F1; sky((-.62, .62, .48), **ARENA); s = fighter(); fly(s, lambda t: ((-1.0, -1.0 * t, .2), (0, .08 * math.sin(t * 2), -.03)), n)
    ringgate((10, -330, 22), 13); g = load('gatekeeper'); key(g, 0, (10, -160, 20), (.03, 0, .06), 15); key(g, 34, (10, -160, 20), (.03, 0, .06), 15); key(g, n, (13, -172, 23), (.16, .1, .1), 15); swarm(0, 0, n, True)
    for i in range(9): p = V((rnd.uniform(-28, 46), -160 + rnd.uniform(8, 22), 20 + rnd.uniform(-10, 14))); f = 37 + i * 2; blast(p, rnd.uniform(8, 21), f, 38, i + 30, light=1.5e5); debris(p, 14, f, 7, 26)
    bpy.ops.mesh.primitive_cylinder_add(vertices=256, radius=1, depth=1, end_fill_type='NOTHING'); w = bpy.context.object; bpy.ops.object.shade_smooth(); w.visible_shadow = False; m, nn, l, N, M, R = material('wave'); T = N('ShaderNodeValue'); P = N('ShaderNodeTexCoord').outputs['Object']; z = N('ShaderNodeSeparateXYZ', {0: P}).outputs[2]
    str_ = N('ShaderNodeTexNoise', {'Vector': N('ShaderNodeVectorMath', {0: P, 1: (1, 1, .22)}, operation='MULTIPLY').outputs[0], 'Scale': 16, 'Detail': 10, 'Roughness': .74, 'Distortion': .9}).outputs[0]; big = N('ShaderNodeTexNoise', {'Vector': P, 'Scale': 3.4, 'Detail': 5, 'Roughness': .6}).outputs[0]
    h = M('ADD', z, .5); lim = R(big, .32, .68, .3, 1.0); k = M('MULTIPLY', M('POWER', R(M('DIVIDE', h, lim), 0, 1, 1, 0), 2.2), R(str_, .38, .68, .03, 1.6))
    e = N('ShaderNodeEmission', {0: (.2, .6, 1, 1), 1: M('MULTIPLY', k, T.outputs[0])}); a = N('ShaderNodeAddShader', {0: e.outputs[0], 1: N('ShaderNodeBsdfTransparent').outputs[0]}); N('ShaderNodeOutputMaterial', {0: a.outputs[0]}); w.data.materials.append(m)
    for f, r in WAVE: H = .8 + min(r, 90) * .17; key(w, f, (-1, 0, -1.5 + H / 2), (.05, .02, 0), (r, r, H))
    linear(w)
    bpy.ops.mesh.primitive_circle_add(vertices=256, radius=1, fill_type='NGON'); d = bpy.context.object; d.visible_shadow = False; m2, nn, l, N, M, R = material('ring'); P = N('ShaderNodeTexCoord').outputs['Object']; q = N('ShaderNodeVectorMath', {0: P}, operation='LENGTH').outputs['Value']
    nz = N('ShaderNodeTexNoise', {'Vector': P, 'Scale': 9, 'Detail': 10, 'Roughness': .74, 'Distortion': 1.1}).outputs[0]; k = M('MULTIPLY', M('POWER', R(q, .62, 1, 0, 1), 3.2), R(nz, .36, .66, .05, 1.5)); e = N('ShaderNodeEmission', {0: (.2, .6, 1, 1), 1: M('MULTIPLY', k, N('ShaderNodeValue').outputs[0])}); a = N('ShaderNodeAddShader', {0: e.outputs[0], 1: N('ShaderNodeBsdfTransparent').outputs[0]}); N('ShaderNodeOutputMaterial', {0: a.outputs[0]}); d.data.materials.append(m2)
    for x in [x for x in m2.node_tree.nodes if x.type == 'VALUE']: G = x
    for f, e in ((0, 14), (6, 7), (18, 3.6), (30, 1.4), (39, 0)): G.outputs[0].default_value = e; G.outputs[0].keyframe_insert('default_value', frame=f)
    for f, r in WAVE: key(d, f, (-1, 0, -1.5), (.05, .02, 0), r)
    linear(d)
    for f, e in ((0, 18), (6, 8), (18, 4.2), (30, 2.0), (39, .7), (46, 0)): T.outputs[0].default_value = e; T.outputs[0].keyframe_insert('default_value', frame=f)
    L = bpy.data.lights.new('c', 'POINT'); L.color = (.4, .76, 1); L.shadow_soft_size = 1; q = obj('c', L); q.location = (-1, -1.5, 2.2)
    for f, e in ((0, 2500), (2, 14000), (10, 1500), (n, 60)): L.energy = e; L.keyframe_insert('energy', frame=f)
    camera(lambda t: ((-3.6 + .7 * t, 6.8 + 1.6 * ease(t / 1.2), 2.0 + .5 * ease(t / 1.2)), (3.2, -40, 1.6)), n, 2.4, 26); return n


def tear(o, f, n):   # 함체와 겉 설비를 같은 금에서 둘로 가른다. 겉면이 그대로 붙은 채 벌어진다
    import bmesh
    for sd in (-1, 1):
        k = o.copy(); k.data = o.data.copy(); COL.objects.link(k); bm = bmesh.new(); bm.from_mesh(k.data); cut = lambda c: c.x - .28 * math.sin(c.y * 3.1) - .16 * math.sin(c.y * 7.7 + 1) - .1 * c.z
        bmesh.ops.delete(bm, geom=[q for q in bm.faces if (cut(o.matrix_local @ q.calc_center_median()) > 0) != (sd > 0)], context='FACES'); bm.to_mesh(k.data); bm.free(); L, Q = k.location.copy(), k.rotation_euler.copy()
        key(k, 0, L, Q); key(k, f, L, Q); key(k, n, L + V((sd * 1.75, .3 * sd, -.35 * sd - .2)), (Q.x + .12, Q.y - sd * .42, Q.z + sd * .2)); linear(k)
    o.hide_render = True


# 12. 문지기가 무너지고 관문의 등이 푸르게 바뀐다. 호위기가 불길을 뚫고 나온다.
def breakup():
    n = F1; sky((-.7, -.5, .55), (1700, 3700, -300, 1500), power=5, fill=.7, earth=(.5, .55, .8), turn=(.6, .2, 4)); ringgate((-14, 210, 14), 9.5, RED, BLUE, 26, 12); g = load('gatekeeper'); parts = list(g.children); key(g, 0, (4, 74, 12), (0, 0, .45), 9); key(g, n, (6, 80, 8), (.14, .2, .52), 9); linear(g); s = fighter()
    for o in parts: tear(o, 13, n)
    for i in range(5): blast((5 + rnd.uniform(-3, 3), 72, 12 + (i - 2) * 4), 11 + i % 2 * 5, 13 + i * 2, 40, i + 50, light=2.4e5)
    fly(s, lambda t: ((-4.6 + 3.9 * t, 25 - 22.5 * t, 1.9 - .95 * t), (-.02, -.6 + .62 * t, .02 + .08 * t)), n)
    keylight(s, (-2.5, -4, 3, 700, (.8, .9, 1)), (2.5, 3, 2, 260, (1, .5, .2)))
    for i in range(12): p = V((rnd.uniform(-24, 28), 72 + rnd.uniform(-20, 2), 11 + rnd.uniform(-7, 10))); f = 1 + int(i * 4); blast(p, rnd.uniform(8, 17) * (1.6 if i in (3, 7) else 1), f, 40, i, light=1.4e5); debris(p, 14, f, 9, 24)
    for i, (x, z, r, f) in enumerate(((-10, 7, 13, -13), (6, 9, 17, -9), (20, 13, 12, -11), (13, 5, 10, -5))): blast((x, 66, z), r, f, 38, i + 70, light=1.4e5); debris((x, 66, z), 14, f, 8, 24)   # 앞 장면의 불길이 이어진다
    camera(lambda t: ((3.2, -15.5 - .8 * t, 1.1), (-1.2, 40, 4.6 - 1.8 * t)), n, 1.6, 33); return n


# 13. 푸르게 열린 관문을 선단이 지난다. 첫 장면과 같은 구도지만 이번에는 관문 너머가 지구다.
def through():
    n = F1 // 2; sky((-.72, .55, .5), (500, -5200, -300, 1500), power=5, fill=.8, tint=(.35, .55, .85), earth=(.5, 1.12, 1.0), turn=(1.2, .3, 1.2), haze=1.3); s = fighter()
    ringgate((26, -330, 14), 8.5, BLUE, glow=11); convoy([(20, -58, -9), (4, -190, 4), (44, -290, 16), (18, -420, 14), (30, -560, 18)], n, 34, 3)
    fly(s, lambda t: ((-3.0 + 1.2 * t, 1.5 - 5 * t, 2.6 - .3 * t), (-.03, .34 - .3 * t, -.12)), n)
    camera(lambda t: ((-7.4 + 1.4 * t, 13 - 4 * t, 5.2 - .4 * t), (11, -80, 2.4)), n, .35, 27); return n


# 13~14. 집. 실제 지구 위로 선단이 내려가고 호위기가 곁을 지킨다.
def home():
    n = F1 * 2 + 10; sun = (.75, -.2, .42); sky(sun, (-250, -2500, -1950, 2300), power=5.4, fill=.9, tint=(.35, .55, .85), nebula=(.006, .01, .018), earth=(.5, 1.3, 1.25), turn=(1.15, .1, 5.1), haze=1.4); s = fighter()
    fly(s, lambda t: ((-2.0 + .1 * t, -.35 * t, -.35 + .07 * math.sin(t * .8)), (.02, .24 - .05 * t + .03 * math.sin(t * .7), -.12)), n)
    convoy([(-30, -120, -17), (-6, -215, -22), (-62, -260, -30), (24, -350, -36), (-34, -440, -48), (4, -560, -60)], n, 11, 3, 40)
    L = bpy.data.lights.new('k', 'AREA'); L.energy = 900; L.size = 9; L.color = (.62, .78, 1); q = obj('k', L); q.location = (-9, 9, 7); q.rotation_euler = (V((-2.3, 0, -.6)) - q.location).to_track_quat('-Z', 'Y').to_euler()
    camera(lambda t: ((-3.4 + .22 * t, 8.4 - .22 * t, 1.7), (1.0, -12, .85 + .1 * t)), n, .05, 31); return n


def boss(name, k, sun, eye, move, at=(0, 0, 0), lens=45, planet=(-1900, 2600, 500, 1500), world='rust', turn=(.6, .3, 2)):
    def f():
        n = F1 // 2 + 1; sky(sun, planet, fill=.9, earth=(.5, .55, .8), turn=turn, world=world); g = load(name); key(g, 0, (0, 0, 0), (0, 0, 0), k); key(g, n, (0, -1.4 * k / 6, 0), (0, 0, .05), k); linear(g); R = k
        for i in range(10): fr = -4 + i * 3; shot('red', (rnd.uniform(-3, 3) * R, -2 * R, rnd.uniform(0, .5) * R), (rnd.uniform(-9, 9) * R, -22 * R, rnd.uniform(-3, 4) * R), fr, fr + 22, 0)
        camera(lambda t: (V(eye) * R + V(move) * R * t, V(at) * R), n, .5, lens); return n
    return f


# 14. 끝: 행성의 새벽을 등지고 고요히 난다
def end():
    n = F1 * 2 + 10; sky((-.86, .12, .4), (1500, 2500, -900, 1500), power=4.6, fill=.7); s = fighter(); fly(s, lambda t: ((-2.0 + .1 * t, -.45 * t, .1 * math.sin(t * .8)), (.02, .2 + .08 * math.sin(t * .7), .05)), n)
    camera(lambda t: ((-4.6 + .25 * t, -7.6 - .12 * t, .95), (.55, 1.0, .62)), n, .05, 36); return n


SHOTS = {k: v for k, v in globals().items() if k in ('hook', 'chase', 'graze', 'come', 'still', 'surge', 'fall', 'end', 'opening', 'escort', 'ambush', 'dive', 'stand', 'burst', 'breakup', 'home', 'face', 'through')}
SHOTS.update(b1=boss('warden', 6, (-.85, -.1, .42), (-3.6, -8.6, -.5), (.5, .6, .06), (0, 0, .25), 42, (1500, 2700, -300, 1500), 'sulphur', (.5, .3, 1.2)), b2=boss('twin', 7, (.85, -.15, .45), (4.2, -7.4, 1.2), (-.6, .4, -.1), (0, 0, .1), 40, (-1500, 2700, 100, 1600), 'dusk', (.8, .2, 4)),
             b3=boss('elite', 7, (-.95, .22, .34), (-3.6, -6.8, 2.4), (.7, .25, -.2), (0, 0, 0), 40, (1500, 2600, -900, 1500), 'moss', (.3, .6, 2.6)), b4=boss('monarch', 7, (-.95, .12, .3), (-3.6, -7.2, 1.4), (.7, .3, -.2), (0, 0, .2), 40, (1500, 2600, -500, 1500), 'ash', (.7, .1, 5.2)))


def bloom():
    t = bpy.data.node_groups.new('c', 'CompositorNodeTree'); S.compositing_node_group = t; t.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor'); r = t.nodes.new('CompositorNodeRLayers'); g = t.nodes.new('CompositorNodeGlare'); o = t.nodes.new('NodeGroupOutput')
    for k, v in (('Type', 'Bloom'), ('Quality', 'High'), ('Threshold', 1.2), ('Smoothness', .4), ('Strength', .3), ('Size', .62), ('Saturation', 1.0)):
        if k in g.inputs:
            try: g.inputs[k].default_value = v
            except Exception as e: print('번짐', k, e)
    t.links.new(r.outputs[0], g.inputs[0]); t.links.new(g.outputs[0], o.inputs[0]); S.render.use_compositing = True


n = SHOTS[SHOT](); os.makedirs(OUT, exist_ok=True); __import__('json').dump(EV, open(f'{OUT}/{SHOT}.json', 'w')); S.frame_start, S.frame_end = 1, n; bloom()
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
