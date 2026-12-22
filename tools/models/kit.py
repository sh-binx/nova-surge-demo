# 적 함대 모델 부품 상자. 블렌더 좌표: 앞(플레이어 쪽) = -Y, 위 = +Z. glTF로 내보내면 게임의 +Z, +Y가 된다.
import bpy, bmesh, math, random
from mathutils import Vector, Matrix

TAU = math.tau
PAL = {}      # 이름 -> (색, 발광 세기)
_mats = {}
MODE = {'studio': False}   # 초상·아이콘은 실제 금속 재질로 그린다
_parts = []   # 지금 만드는 부품의 물체들


def srgb(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c]


def reset(palette):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear(); _parts.clear(); PAL.clear(); PAL.update(palette)


# 굽기 전 재질. 판 이음새, 닳은 모서리, 틈 그늘, 얼룩을 색 하나로 합쳐 발광으로 내보낸다.
def mat(name):
    if name in _mats: return _mats[name]
    col, glow = PAL[name][:2]
    scale = PAL[name][2] if len(PAL[name]) > 2 else 1
    m = bpy.data.materials.new(name); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    N = lambda t, **k: _node(n, t, k)
    out = N('ShaderNodeOutputMaterial'); em = N('ShaderNodeEmission'); l.new(em.outputs[0], out.inputs[0])
    rgb = (*srgb(col), 1)
    if glow:
        # 가장자리로 갈수록 짙어지는 발광면
        ao = N('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = .12
        mix = N('ShaderNodeMix', data_type='RGBA'); mix.inputs[6].default_value = (*[c * .55 for c in rgb[:3]], 1); mix.inputs[7].default_value = rgb
        g = N('ShaderNodeNewGeometry'); s = N('ShaderNodeSeparateXYZ'); l.new(g.outputs['Normal'], s.inputs[0]); q = N('ShaderNodeMapRange'); l.new(s.outputs[2], q.inputs[0])
        q.inputs[1].default_value = -.6; q.inputs[2].default_value = 1; f = N('ShaderNodeMath', operation='MULTIPLY'); l.new(q.outputs[0], f.inputs[0]); l.new(ao.outputs['AO'], f.inputs[1])
        mix.inputs[6].default_value = (*[c * .3 for c in rgb[:3]], 1); mix.inputs[7].default_value = (*[c * .97 + .03 for c in rgb[:3]], 1)
        if MODE['studio']:   # 정면은 밝고 가장자리로 갈수록 짙은 색을 남겨 흰 덩어리가 되지 않게 한다
            deep = (*[c ** 1.5 for c in rgb[:3]], 1); hot = (*[min(1, c * .82 + .1) for c in rgb[:3]], 1); lw = N('ShaderNodeLayerWeight'); lw.inputs[0].default_value = .45
            mx = N('ShaderNodeMix', data_type='RGBA'); mx.inputs[6].default_value = hot; mx.inputs[7].default_value = deep; l.new(lw.outputs['Facing'], mx.inputs[0]); l.new(mx.outputs[2], em.inputs[0])
            em.inputs[1].default_value = MODE.get('lamp', 1.5); m['glow'] = 1; _mats[name] = m; return m
        l.new(f.outputs[0], mix.inputs[0]); l.new(mix.outputs[2], em.inputs[0]); m['glow'] = 1
        _mats[name] = m; return m
    geo = N('ShaderNodeNewGeometry'); tc = N('ShaderNodeTexCoord')
    sep = N('ShaderNodeSeparateXYZ'); l.new(tc.outputs['Object'], sep.inputs[0])
    nsep = N('ShaderNodeSeparateXYZ'); l.new(geo.outputs['True Normal'], nsep.inputs[0])
    ab = []
    for i in range(3):
        a = N('ShaderNodeMath', operation='ABSOLUTE'); l.new(nsep.outputs[i], a.inputs[0]); ab.append(a)
    def comb(a, b):
        c = N('ShaderNodeCombineXYZ'); l.new(sep.outputs[a], c.inputs[0]); l.new(sep.outputs[b], c.inputs[1]); return c
    top, side, front = comb(1, 0), comb(1, 2), comb(0, 2)
    gx = N('ShaderNodeMath', operation='GREATER_THAN'); l.new(ab[0].outputs[0], gx.inputs[0]); l.new(ab[1].outputs[0], gx.inputs[1])
    m1 = N('ShaderNodeMix', data_type='VECTOR'); l.new(gx.outputs[0], m1.inputs[0]); l.new(front.outputs[0], m1.inputs[4]); l.new(side.outputs[0], m1.inputs[5])
    gz = N('ShaderNodeMath', operation='GREATER_THAN'); l.new(ab[2].outputs[0], gz.inputs[0]); gz.inputs[1].default_value = .6
    m2 = N('ShaderNodeMix', data_type='VECTOR'); l.new(gz.outputs[0], m2.inputs[0]); l.new(m1.outputs[1], m2.inputs[4]); l.new(top.outputs[0], m2.inputs[5])
    def brick(sc, w, h, mortar, c1, c2, mo, offset=.5):
        b = N('ShaderNodeTexBrick', offset=offset); l.new(m2.outputs[1], b.inputs['Vector'])
        b.inputs['Scale'].default_value = sc * scale; b.inputs['Brick Width'].default_value = w; b.inputs['Row Height'].default_value = h
        b.inputs['Mortar Size'].default_value = mortar; b.inputs['Mortar Smooth'].default_value = .2; b.inputs['Bias'].default_value = 0
        b.inputs['Color1'].default_value = (c1,) * 3 + (1,); b.inputs['Color2'].default_value = (c2,) * 3 + (1,); b.inputs['Mortar'].default_value = (mo, mo, mo * 1.08, 1)
        return b
    big = brick(.52, 1.0, .62, .0055, 1.1, .82, .34, .37); small = brick(1.7, .7, .9, .011, 1.1, .84, .45, .21)
    def mul(a, b, f=1.0):
        x = N('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); x.inputs[0].default_value = f
        l.new(a, x.inputs[6]) if not isinstance(a, tuple) else setattr(x.inputs[6], 'default_value', a)
        l.new(b, x.inputs[7]); return x.outputs[2]
    c = mul(rgb, big.outputs[0])
    zone = N('ShaderNodeTexNoise'); zone.inputs['Scale'].default_value = .9 * scale; l.new(tc.outputs['Object'], zone.inputs['Vector'])
    zs = N('ShaderNodeMapRange'); l.new(zone.outputs[0], zs.inputs[0]); zs.inputs[1].default_value = .52; zs.inputs[2].default_value = .55
    x = N('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); l.new(zs.outputs[0], x.inputs[0]); l.new(c, x.inputs[6]); l.new(small.outputs[0], x.inputs[7]); c = x.outputs[2]
    if len(PAL[name]) > 3:   # 위험 표시 줄무늬
        d = N('ShaderNodeVectorMath', operation='DOT_PRODUCT'); l.new(tc.outputs['Object'], d.inputs[0]); d.inputs[1].default_value = (2.1, 2.1, 2.1)
        fr = N('ShaderNodeMath', operation='FRACT'); l.new(d.outputs['Value'], fr.inputs[0]); gt = N('ShaderNodeMath', operation='GREATER_THAN'); l.new(fr.outputs[0], gt.inputs[0]); gt.inputs[1].default_value = .5
        x = N('ShaderNodeMix', data_type='RGBA'); l.new(gt.outputs[0], x.inputs[0]); l.new(c, x.inputs[6]); x.inputs[7].default_value = (.012, .011, .01, 1); c = x.outputs[2]
    noise = N('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 5; noise.inputs['Detail'].default_value = 5; l.new(tc.outputs['Object'], noise.inputs['Vector'])
    nr = N('ShaderNodeMapRange'); l.new(noise.outputs[0], nr.inputs[0]); nr.inputs[1].default_value = .3; nr.inputs[2].default_value = .72; nr.inputs[3].default_value = .72; nr.inputs[4].default_value = 1.14
    c = mul(c, nr.outputs[0])
    # 닳은 모서리
    bev = N('ShaderNodeBevel'); bev.samples = 8; bev.inputs['Radius'].default_value = .045
    dot = N('ShaderNodeVectorMath', operation='DOT_PRODUCT'); l.new(bev.outputs[0], dot.inputs[0]); l.new(geo.outputs['True Normal'], dot.inputs[1])
    er = N('ShaderNodeMapRange'); l.new(dot.outputs['Value'], er.inputs[0]); er.inputs[1].default_value = .985; er.inputs[2].default_value = .86; er.inputs[3].default_value = 0; er.inputs[4].default_value = .62
    n2 = N('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 13; l.new(tc.outputs['Object'], n2.inputs['Vector'])
    wr = N('ShaderNodeMapRange'); l.new(n2.outputs[0], wr.inputs[0]); wr.inputs[1].default_value = .36; wr.inputs[2].default_value = .6
    wm = N('ShaderNodeMath', operation='MULTIPLY'); l.new(er.outputs[0], wm.inputs[0]); l.new(wr.outputs[0], wm.inputs[1])
    edge = N('ShaderNodeMix', data_type='RGBA'); l.new(wm.outputs[0], edge.inputs[0]); l.new(c, edge.inputs[6]); edge.inputs[7].default_value = (*[min(1, v * 1.5 + .2) for v in rgb[:3]], 1); c = edge.outputs[2]
    if MODE['studio']:
        b = N('ShaderNodeBsdfPrincipled'); l.new(c, b.inputs['Base Color']); b.inputs['Metallic'].default_value = .95 if name.startswith('gold') else .55; l.new(bev.outputs[0], b.inputs['Normal'])
        q = N('ShaderNodeMapRange'); l.new(noise.outputs[0], q.inputs[0]); q.inputs[1].default_value = .3; q.inputs[2].default_value = .7; q.inputs[3].default_value = .24; q.inputs[4].default_value = .5; l.new(q.outputs[0], b.inputs['Roughness'])
        l.new(b.outputs[0], out.inputs[0]); _mats[name] = m; return m
    # 틈 그늘과 아랫면
    ao = N('ShaderNodeAmbientOcclusion'); ao.samples = 16; ao.inputs['Distance'].default_value = .7
    ar = N('ShaderNodeMapRange'); l.new(ao.outputs['AO'], ar.inputs[0]); ar.inputs[1].default_value = .25; ar.inputs[2].default_value = .95; ar.inputs[3].default_value = .2; ar.inputs[4].default_value = 1.05
    c = mul(c, ar.outputs[0])
    # 빛: 위·왼쪽 앞의 따뜻한 주광과 뒤쪽 찬 역광을 색에 섞는다
    sym = N('ShaderNodeAttribute', attribute_type='OBJECT', attribute_name='sym')
    def lit(vec, vs, col, lo, power):
        d = N('ShaderNodeVectorMath', operation='DOT_PRODUCT'); l.new(bev.outputs[0], d.inputs[0])
        v = N('ShaderNodeMix', data_type='VECTOR'); l.new(sym.outputs['Fac'], v.inputs[0]); v.inputs[4].default_value = Vector(vec).normalized(); v.inputs[5].default_value = Vector(vs).normalized(); l.new(v.outputs[1], d.inputs[1])
        q = N('ShaderNodeMapRange'); l.new(d.outputs['Value'], q.inputs[0]); q.inputs[1].default_value = lo; q.inputs[2].default_value = 1; q.inputs[3].default_value = 0; q.inputs[4].default_value = 1
        w = N('ShaderNodeMath', operation='POWER'); l.new(q.outputs[0], w.inputs[0]); w.inputs[1].default_value = power
        s = N('ShaderNodeMix', data_type='RGBA'); l.new(w.outputs[0], s.inputs[0]); s.inputs[6].default_value = (0, 0, 0, 1); s.inputs[7].default_value = (*col, 1); return s.outputs[2]
    def add(a, b):
        x = N('ShaderNodeMix', data_type='RGBA', blend_type='ADD'); x.inputs[0].default_value = 1; x.clamp_result = False
        l.new(a, x.inputs[6]); l.new(b, x.inputs[7]); return x.outputs[2]
    amb = N('ShaderNodeMix', data_type='RGBA'); l.new(nsep.outputs[2], amb.inputs[0]); amb.inputs[6].default_value = (.16, .19, .3, 1); amb.inputs[7].default_value = (.4, .46, .62, 1)
    light = add(add(amb.outputs[2], lit((-.5, -.55, .75), (0, -.3, .95), (1.25, 1.13, .98), -.05, 1.5)), lit((.75, .6, .35), (0, .8, .3), (.34, .3, .62), .1, 1.6))
    c = mul(c, light)
    l.new(c, em.inputs[0]); _mats[name] = m; return m


def _node(nodes, t, kw):
    x = nodes.new(t)
    for k, v in kw.items(): setattr(x, k, v)
    return x


def _obj(bm, mats, bev=.03, seg=1, smooth=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('p'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('p', me); bpy.context.collection.objects.link(o)
    for m in mats: me.materials.append(mat(m))
    if smooth:
        for p in me.polygons: p.use_smooth = True
    if bev:
        b = o.modifiers.new('b', 'BEVEL'); b.width = bev; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(28); b.harden_normals = True
        b.material = -1
    _parts.append(o); return o


# 다각형을 안으로 줄여도 변이 뒤집히지 않는 가장 큰 두께
def _fit(pts, want):
    P = [Vector(p) for p in pts]; n = len(P); area = sum(P[i].x * P[(i + 1) % n].y - P[(i + 1) % n].x * P[i].y for i in range(n)); s = 1 if area > 0 else -1
    def off(d):
        L = []
        for i in range(n):
            e = (P[(i + 1) % n] - P[i]).normalized(); L.append((P[i] + Vector((-e.y, e.x)) * s * d, e))
        Q = []
        for i in range(n):
            (a, u), (b, v) = L[i - 1], L[i]; k = u.x * v.y - u.y * v.x
            Q.append(b if abs(k) < 1e-5 else a + u * (((b.x - a.x) * v.y - (b.y - a.y) * v.x) / k))
        return Q
    d = want
    for _ in range(24):
        Q = off(d)
        if all((Q[(i + 1) % n] - Q[i]).dot(P[(i + 1) % n] - P[i]) > 0 for i in range(n)): return d
        d *= .85
    return 0


# 외곽선을 깎아 올린 장갑판. trim을 주면 윗면에 홈(발광 또는 어두운 띠)을 판다.
def plate(pts, z0, z1, m='main', ch=.12, trim=None, rim=.14, gw=.045, bev=.025, drop=.05, inner=None):
    bm = bmesh.new(); f = bm.faces.new([bm.verts.new((x, y, z0)) for x, y in pts]); f.normal_update()
    if f.normal.z < 0: f.normal_flip()
    r = bmesh.ops.extrude_face_region(bm, geom=[f]); vs = [g for g in r['geom'] if isinstance(g, bmesh.types.BMVert)]
    top = [g for g in r['geom'] if isinstance(g, bmesh.types.BMFace)]
    total = ch + (rim + gw + .012 if trim else 0); k = min(1, _fit(pts, total * 1.12) / (total * 1.12)); ch, rim, gw = ch * k, rim * k, gw * max(k, .55)
    if trim and k < .3: trim = None
    h = z1 - z0; bmesh.ops.translate(bm, verts=vs, vec=(0, 0, h * .55))
    bmesh.ops.inset_region(bm, faces=top, thickness=ch, depth=h * .45, use_even_offset=True)
    mats = [m]
    if trim:
        mats.append(trim); bmesh.ops.inset_region(bm, faces=top, thickness=rim, depth=0, use_even_offset=True)
        r = bmesh.ops.inset_region(bm, faces=top, thickness=gw, depth=-drop, use_even_offset=True)
        for q in r['faces']: q.material_index = 1
        if inner:
            mats.append(inner); bmesh.ops.inset_region(bm, faces=top, thickness=.012, depth=drop * .9, use_even_offset=True)
            for q in top: q.material_index = 2
    return _obj(bm, mats, bev, 2)


# 앞뒤 단면을 잇는 선체. sec = [(y, 반폭, 위, 아래, 어깨비율)]
def hull(sec, m='main', panel=None, inset=.05, depth=-.03, bev=.03, every=1, x=0):
    bm = bmesh.new(); rings = []
    for y, w, t, b, s in sec:
        prof = [(0, t), (w * s, t * .86 + b * .14), (w, t * .35 + b * .65), (w * .8, b * .85 + t * .15), (0, b), (-w * .8, b * .85 + t * .15), (-w, t * .35 + b * .65), (-w * s, t * .86 + b * .14)]
        rings.append([bm.verts.new((px + x, y, pz)) for px, pz in prof])
    sides = []
    for a, b in zip(rings, rings[1:]):
        for i in range(8): sides.append(bm.faces.new((a[i], a[(i + 1) % 8], b[(i + 1) % 8], b[i])))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mats = [m]
    if panel:
        mats.append(panel); pick = [f for i, f in enumerate(sides) if (i % 8) not in (3, 4) and f.calc_area() > .04 and i % every == 0]
        r = bmesh.ops.inset_individual(bm, faces=pick, thickness=inset, depth=depth, use_even_offset=True)
        for f in r['faces']: f.material_index = 1
    return _obj(bm, mats, bev)


def box(c, s, m='main', bev=.03, rot=(0, 0, 0), taper=1.0, seg=1):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        k = taper if v.co.z > 0 else 1
        v.co = Vector((v.co.x * s[0] * k, v.co.y * s[1] * k, v.co.z * s[2]))
    o = _obj(bm, [m], bev, seg); return place(o, c, rot)


def cyl(c, r, h, m='main', axis='Z', seg=12, bev=.03, r2=None, rot=(0, 0, 0), caps=None):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    mats = [m]
    if caps:
        mats.append(caps); fs = [f for f in bm.faces if len(f.verts) > 4 and f.normal.z > .5]
        bmesh.ops.inset_region(bm, faces=fs, thickness=r * .18, depth=0); bmesh.ops.inset_region(bm, faces=fs, thickness=r * .06, depth=-r * .22)
        for f in fs: f.material_index = 1
    o = _obj(bm, mats, bev)
    a = {'Z': (0, 0, 0), 'Y': (math.pi / 2, 0, 0), '-Y': (math.pi / 2, 0, 0), 'X': (0, math.pi / 2, 0), 'B': (-math.pi / 2, 0, 0)}[axis]
    o.data.transform(Matrix.Rotation(a[0], 4, 'X') @ Matrix.Rotation(a[1], 4, 'Y'))
    return place(o, c, rot)


def ball(c, s, m='main', seg=16, rot=(0, 0, 0), bev=0, ico=None):
    bm = bmesh.new()
    if ico is not None: bmesh.ops.create_icosphere(bm, subdivisions=ico, radius=1)
    else: bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg // 2 + 1), radius=1)
    s = (s,) * 3 if isinstance(s, (int, float)) else s
    for v in bm.verts: v.co = Vector((v.co.x * s[0], v.co.y * s[1], v.co.z * s[2]))
    return place(_obj(bm, [m], bev, smooth=bev == 0), c, rot)


def ring(c, R, r, m='main', seg=32, rseg=6, rot=(0, 0, 0), arc=TAU, start=0, sq=1):
    bm = bmesh.new(); full = arc > TAU - .01; n = seg if full else seg + 1; rows = []
    for i in range(n):
        a = start + arc * i / seg
        rows.append([bm.verts.new(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * sq * math.sin(b))) for b in [TAU * (j + .5) / rseg for j in range(rseg)]])
    for i in range(seg):
        A, B = rows[i], rows[(i + 1) % n]
        for j in range(rseg): bm.faces.new((A[j], A[(j + 1) % rseg], B[(j + 1) % rseg], B[j]))
    if not full: bm.faces.new(rows[0]); bm.faces.new(rows[-1])
    return place(_obj(bm, [m], 0 if rseg > 6 else .02), c, rot)


def tube(pts, r, m='mech', seg=8):
    bm = bmesh.new(); P = [Vector(p) for p in pts]; rows = []
    for i, p in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized(); u = d.cross(Vector((0, 0, 1)))
        u = (u if u.length > .01 else d.cross(Vector((1, 0, 0)))).normalized(); w = d.cross(u); k = r[i] if isinstance(r, (list, tuple)) else r
        rows.append([bm.verts.new(p + (u * math.cos(a) + w * math.sin(a)) * k) for a in [TAU * j / seg for j in range(seg)]])
    for A, B in zip(rows, rows[1:]):
        for j in range(seg): bm.faces.new((A[j], A[(j + 1) % seg], B[(j + 1) % seg], B[j]))
    bm.faces.new(rows[0]); bm.faces.new(rows[-1])
    return _obj(bm, [m], 0)


def bezier(a, b, c, n=8):
    a, b, c = map(Vector, (a, b, c)); return [a * (1 - t) ** 2 + b * 2 * t * (1 - t) + c * t * t for t in [i / n for i in range(n + 1)]]


# 끝이 뾰족한 휘어진 날. 단면은 위가 볼록한 마름모다.
def blade(path, w, h, m='main', edge=None, flip=1):
    P = [Vector(p) for p in path]; bm = bmesh.new(); rows = []; n = len(P)
    for i, p in enumerate(P):
        d = (P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized(); s = d.cross(Vector((0, 0, 1))).normalized() * flip; t = i / (n - 1)
        ww, hh = w(t), h(t); rows.append([bm.verts.new(p + s * ww), bm.verts.new(p + s * ww * .25 + Vector((0, 0, hh))), bm.verts.new(p - s * ww * .8), bm.verts.new(p - Vector((0, 0, hh * .7)))])
    for A, B in zip(rows, rows[1:]):
        for j in range(4):
            f = bm.faces.new((A[j], A[(j + 1) % 4], B[(j + 1) % 4], B[j]))
            if edge and j == 0: f.material_index = 1
    bm.faces.new(rows[0]); bm.faces.new(rows[-1])
    return _obj(bm, [m] + ([edge] if edge else []), .015)


def vent(c, w, d, n, m='mech', g='glow', rot=(0, 0, 0), h=.06):
    out = [box(c, (w, d, h), m, .012, rot)]; R = _rot(rot)
    for i in range(n):
        o = Vector((0, (i - (n - 1) / 2) * d / n, h * .55)); out.append(box(Vector(c) + R @ o, (w * .78, d / n * .38, h * .3), g, 0, rot))
    return out


def cannon(c, r, L, m='mech', tip='light', g='glow', seg=12):
    x, y, z = c
    return [cyl((x, y, z), r, L, m, 'Y', seg, .015), cyl((x, y - L * .5, z), r * 1.35, L * .22, tip, 'Y', seg, .02, caps=g), cyl((x, y + L * .22, z), r * 1.3, L * .16, tip, 'Y', seg, .02), ring((x, y - L * .15, z), r * 1.12, r * .16, g, 12, 4, (math.pi / 2, 0, 0))]


def greeble(x0, x1, y0, y1, z, n, seed=1, m='mech', hi=.16):
    R = random.Random(seed); out = []
    for _ in range(n):
        w, d, h = R.uniform(.06, .24), R.uniform(.06, .3), R.uniform(.03, hi); x, y = R.uniform(x0, x1), R.uniform(y0, y1)
        out.append(cyl((x, y, z + h / 2), w * .45, h, m, 'Z', 8, .008) if R.random() < .25 else box((x, y, z + h / 2), (w, d, h), m, .01))
    return out


def _rot(r):
    return (Matrix.Rotation(r[2], 4, 'Z') @ Matrix.Rotation(r[1], 4, 'Y') @ Matrix.Rotation(r[0], 4, 'X'))


def place(o, c, rot=(0, 0, 0)):
    o.data.transform(Matrix.Translation(Vector(c)) @ _rot(rot)); return o


def flat_list(x):
    r = []
    for i in x: r.extend(flat_list(i)) if isinstance(i, (list, tuple)) else r.append(i)
    return r


def dup(objs, M):
    out = []
    for o in flat_list(objs if isinstance(objs, (list, tuple)) else [objs]):
        me = o.data.copy(); me.transform(M)
        if M.determinant() < 0: me.flip_normals()
        n = bpy.data.objects.new('p', me); bpy.context.collection.objects.link(n)
        for md in o.modifiers:
            b = n.modifiers.new('b', 'BEVEL')
            for k in ('width', 'segments', 'limit_method', 'angle_limit', 'harden_normals', 'material'): setattr(b, k, getattr(md, k))
        _parts.append(n); out.append(n)
    return out


def mirror(*objs): return dup(flat_list(objs), Matrix.Scale(-1, 4, (1, 0, 0)))
def spin(objs, a): return dup(objs, Matrix.Rotation(a, 4, 'Z'))
def move(objs, v): return dup(objs, Matrix.Translation(Vector(v)))


# 지금까지 만든 부품을 물체 하나로 합친다. 원점은 회전축이다.
def finish(name, origin=(0, 0, 0)):
    objs = list(_parts); _parts.clear(); dg = bpy.context.evaluated_depsgraph_get(); bm = bmesh.new(); mats = []; 
    for o in objs:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg); idx = []
        for m in me.materials:
            if m not in mats: mats.append(m)
            idx.append(mats.index(m))
        for p in me.polygons: p.material_index = idx[p.material_index] if idx else 0
        bm.from_mesh(me); bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    me.transform(Matrix.Translation(-Vector(origin)))
    out = bpy.data.objects.new(name, me); out.location = origin; bpy.context.collection.objects.link(out)
    for o in objs: bpy.data.objects.remove(o)
    return out
