# 예고편용 모델: 게임과 같은 모양에 실제 금속 재질(판 이음새, 긁힘, 그을음, 닳은 모서리)을 입혀 .blend 로 저장한다.
# 사용: blender -b -P tools/film/real.py -- <저장 폴더> <보스 이름|A~F|drone|chaff…|dock>
import sys, os, math, colorsys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '../..'); sys.path[:0] = [os.path.join(HERE, '../models'), HERE]
import bpy, kit
from mathutils import Vector

GLOW = {}


def metal(name, rgb, glow=0, tex=None, fine=1.0, metallic=.82, rough=.42, windows=0, plain=False):
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    def N(t, i=None, **k):
        x = n.new(t)
        for a, v in k.items(): setattr(x, a, v)
        for a, v in (i or {}).items():
            if hasattr(v, 'is_output'): l.new(v, x.inputs[a])
            else: x.inputs[a].default_value = v
        return x
    out = N('ShaderNodeOutputMaterial')
    if glow:
        e = N('ShaderNodeEmission', {0: (*rgb, 1), 1: glow}); l.new(e.outputs[0], out.inputs[0]); return m
    M = lambda op, a, b=0.0: N('ShaderNodeMath', {0: a, 1: b}, operation=op).outputs[0]
    R = lambda v, a, b, c, d: N('ShaderNodeMapRange', {0: v, 1: a, 2: b, 3: c, 4: d}).outputs[0]
    geo, tc = N('ShaderNodeNewGeometry'), N('ShaderNodeTexCoord'); P = tc.outputs['Object']
    s, t = N('ShaderNodeSeparateXYZ', {0: P}), N('ShaderNodeSeparateXYZ', {0: geo.outputs['True Normal']})
    ab = [M('ABSOLUTE', t.outputs[i]) for i in range(3)]
    C = lambda a, b: N('ShaderNodeCombineXYZ', {0: s.outputs[a], 1: s.outputs[b]}).outputs[0]
    V = lambda f, a, b: N('ShaderNodeMix', {0: f, 4: a, 5: b}, data_type='VECTOR').outputs[1]
    uv = V(M('GREATER_THAN', ab[2], .6), V(M('GREATER_THAN', ab[0], ab[1]), C(0, 2), C(1, 2)), C(1, 0))
    def panels(sc, w, h, mo, off):
        b = N('ShaderNodeTexBrick', {'Vector': uv, 'Scale': sc * fine, 'Brick Width': w, 'Row Height': h, 'Mortar Size': mo, 'Mortar Smooth': .3, 'Bias': 0, 'Color1': (0, 0, 0, 1), 'Color2': (1, 1, 1, 1), 'Mortar': (.5, .5, .5, 1)}, offset=off, squash=1.4, squash_frequency=3)
        return b.outputs['Color'], b.outputs['Fac']
    c1, f1 = panels(.62, *((.8, .62) if PLATE else (1.5, .4)), .0035, .28); c2, f2 = panels(2.3, *((1.1, .8) if PLATE else (1.9, .3)), .006, .13); c3, f3 = panels(8.3, 2.3, .34, .018, .19)
    noise = lambda sc, de, v=P: N('ShaderNodeTexNoise', {'Vector': v, 'Scale': sc * fine, 'Detail': de, 'Roughness': .62}).outputs[0]
    big, mid, tiny = noise(.8, 4), noise(4.5, 7), noise(38, 4)
    streak = noise(6, 5, N('ShaderNodeVectorMath', {0: P, 1: (4.5, .35, 4.5)}, operation='MULTIPLY').outputs[0])
    zone = R(noise(1.1, 1), .52, .56, 0, 1)          # 잔 판이 모인 구역
    line = M('MAXIMUM', f1, M('MULTIPLY', M('MULTIPLY', f2, R(noise(.9, 1), .46, .5, 0, 1)), .7)); line = M('MAXIMUM', line, M('MULTIPLY', M('MULTIPLY', f3, zone), .55))
    val = M('MULTIPLY', R(c1, 0, 1, *((.93, 1.05) if PLATE else (.82, 1.14))), R(c2, 0, 1, *((.95, 1.04) if PLATE else (.9, 1.08)))); val = M('MULTIPLY', val, R(big, .3, .7, .86, 1.1)); val = M('MULTIPLY', val, R(streak, .34, .66, 1.0 if PLATE else .84, 1.0 if PLATE else 1.06))
    val = M('MULTIPLY', val, R(line, 0, 1, 1, .34))
    if plain: val = M('MULTIPLY', R(big, .3, .7, .8, 1.12), R(noise(9, 6, N('ShaderNodeVectorMath', {0: P, 1: (2.5, 2.5, .3)}, operation='MULTIPLY').outputs[0]), .35, .68, .72, 1.08)); line = 0.0   # 칠한 화물칸: 판 이음새 대신 아래로 흐른 때
    if tex:
        im = N('ShaderNodeTexImage'); im.image = tex; h = N('ShaderNodeHueSaturation', {'Saturation': .3, 'Value': 1.15, 'Color': im.outputs[0]}); base = h.outputs[0]
    else: base = (*rgb, 1)
    grey = N('ShaderNodeCombineColor', {0: val, 1: val, 2: val}).outputs[0]
    col = N('ShaderNodeMix', {0: 1.0, 6: base, 7: grey}, data_type='RGBA', blend_type='MULTIPLY').outputs[2]
    bev = N('ShaderNodeBevel', {'Radius': .02 / fine}, samples=6)
    edge = R(N('ShaderNodeVectorMath', {0: bev.outputs[0], 1: geo.outputs['True Normal']}, operation='DOT_PRODUCT').outputs['Value'], .99, .88, 0, 1)
    wear = M('MULTIPLY', edge, R(mid, .42, .62, 0, .85))
    chip = M('MULTIPLY', R(mid, .66, .7, 0, .5), R(tiny, .45, .6, 0, .45)); wear = M('MAXIMUM', wear, chip)
    col = N('ShaderNodeMix', {0: wear, 6: col, 7: (.42, .42, .43, 1)}, data_type='RGBA').outputs[2]
    ao = N('ShaderNodeAmbientOcclusion', {'Distance': .35 / fine}, samples=6); soot = R(ao.outputs['AO'], .3, .95, .3, 1)
    col = N('ShaderNodeMix', {0: 1.0, 6: col, 7: N('ShaderNodeCombineColor', {0: soot, 1: soot, 2: soot}).outputs[0]}, data_type='RGBA', blend_type='MULTIPLY').outputs[2]
    ro = M('ADD', R(mid, .3, .7, rough - .13, rough + .2), R(c2, 0, 1, -.07, .07)); ro = M('ADD', ro, M('MULTIPLY', wear, -.12)); ro = M('ADD', ro, R(tiny, .3, .7, -.05, .05))
    hgt = M('ADD', M('MULTIPLY', line, -1.0), M('ADD', R(c1, 0, 1, 0, .35), M('ADD', R(c2, 0, 1, 0, .2), M('MULTIPLY', mid, .16))))
    bump = N('ShaderNodeBump', {'Strength': .5, 'Distance': .012 / fine, 'Height': hgt, 'Normal': bev.outputs[0]})
    b = N('ShaderNodeBsdfPrincipled', {'Base Color': col, 'Metallic': M('MAXIMUM', M('MULTIPLY', wear, .9), metallic * (.5 if PLATE else .22)), 'Roughness': ro, 'Normal': bump.outputs[0], 'Coat Weight': .12, 'Coat Roughness': .28})
    if windows:
        c4, f4 = panels(19, .5, .5, .3, .5); lit = M('MULTIPLY', M('GREATER_THAN', c4, .955), M('LESS_THAN', f4, .5)); lit = M('MULTIPLY', lit, M('MULTIPLY', R(noise(1.7, 2), .5, .56, 0, 1), M('LESS_THAN', ab[2], .5)))
        b.inputs['Emission Color'].default_value = (1, .72, .42, 1); l.new(M('MULTIPLY', lit, windows), b.inputs['Emission Strength'])
    l.new(b.outputs[0], out.inputs[0]); return m


def tame(rgb, sat=.09, val=.17):
    h, s, v = colorsys.rgb_to_hsv(*rgb); v = .075 + v * val
    return colorsys.hsv_to_rgb(h, min(s * sat, .5), min(v, .34))


FINE = 1.0; WIN = 0; PLATE = False   # PLATE: 길쭉한 판 대신 네모난 큰 판
def mat(name):
    if name in kit._mats: return kit._mats[name]
    if name.startswith('box'): kit._mats[name] = m = metal(name, tame(kit.srgb(kit.PAL[name][0]), .62, .5), 0, None, FINE, .5, .5, plain=True); return m
    c, g = kit.PAL[name][:2]; rgb = kit.srgb(c)
    if g:
        # 장식용으로 빛나던 넓은 면은 어두운 장갑으로 바꾸고, 분사구와 핵만 빛나게 남긴다
        h, s, v = colorsys.rgb_to_hsv(*rgb)
        if name in ('glass', 'pane'): m = glass(name)
        elif name.startswith('lamp'): m = metal(name, rgb, 14)
        elif name == 'jet': m = metal(name, colorsys.hsv_to_rgb(h, min(1, s * 1.1), 1), 30)
        else: m = ember(name, colorsys.hsv_to_rgb(h, min(1, s * .8), 1))
    elif name == 'pane': m = glass(name)
    else: m = metal(name, tame(rgb), 0, None, FINE, *((1.0, .3) if name.startswith('gold') else (.55, .5) if name == 'mech' else (.8, .42)), windows=WIN)
    kit._mats[name] = m; return m


# 어두운 유리 속에서 가운데만 달아오른 빛. 가장자리로 갈수록 꺼진다.
def ember(name, rgb):
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']; b.inputs['Base Color'].default_value = (.02, .02, .024, 1); b.inputs['Roughness'].default_value = .22; b.inputs['Metallic'].default_value = .6
    # 넓은 면은 달궈진 틈처럼 낮게만 빛난다. 비스듬히 볼수록 어둡다.
    lw = n.new('ShaderNodeLayerWeight'); lw.inputs[0].default_value = .5; tc = n.new('ShaderNodeTexCoord'); z = n.new('ShaderNodeTexNoise'); z.inputs['Scale'].default_value = 26; z.inputs['Detail'].default_value = 6; l.new(tc.outputs['Object'], z.inputs['Vector'])
    r = n.new('ShaderNodeMapRange'); l.new(z.outputs[0], r.inputs[0]); r.inputs[1].default_value = .35; r.inputs[2].default_value = .7; r.inputs[3].default_value = .0; r.inputs[4].default_value = .22
    q = n.new('ShaderNodeMapRange'); l.new(lw.outputs['Facing'], q.inputs[0]); q.inputs[1].default_value = 0; q.inputs[2].default_value = .85; q.inputs[3].default_value = 1; q.inputs[4].default_value = 0; k = n.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; l.new(r.outputs[0], k.inputs[0]); l.new(q.outputs[0], k.inputs[1])
    b.inputs['Emission Color'].default_value = (1, .2, .045, 1); l.new(k.outputs[0], b.inputs['Emission Strength']); return m


# 핵: 두꺼운 유리 속 깊은 곳이 타오른다. 가운데는 희고 가장자리는 짙다.
def lens(rgb):
    m = bpy.data.materials.new('lens'); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']; b.inputs['Base Color'].default_value = (.01, .01, .012, 1); b.inputs['Roughness'].default_value = .07; b.inputs['Coat Weight'].default_value = 1
    lw = n.new('ShaderNodeLayerWeight'); lw.inputs[0].default_value = .5; q = n.new('ShaderNodeValToRGB'); l.new(lw.outputs['Facing'], q.inputs[0]); e = q.color_ramp.elements; e[0].color = (*[.2 + .8 * c for c in rgb], 1); e[1].color = (0, 0, 0, 1); e[1].position = .5; k = e.new(.1); k.color = (*[c ** 1.8 * .42 for c in rgb], 1)
    tc = n.new('ShaderNodeTexCoord'); z = n.new('ShaderNodeTexNoise'); z.inputs['Scale'].default_value = 7; z.inputs['Detail'].default_value = 8; z.inputs['Distortion'].default_value = 1.5; l.new(tc.outputs['Object'], z.inputs['Vector']); r = n.new('ShaderNodeMapRange'); l.new(z.outputs[0], r.inputs[0]); r.inputs[1].default_value = .3; r.inputs[2].default_value = .7; r.inputs[3].default_value = 1.0; r.inputs[4].default_value = 1.25
    l.new(q.outputs[0], b.inputs['Emission Color']); l.new(r.outputs[0], b.inputs['Emission Strength']); return m


# 함체 표면에 잔 설비를 촘촘히 붙여 크기감을 만든다
def detail(count, seed=3):
    import bmesh, random; from mathutils import Matrix
    q = random.Random(seed); bm = bmesh.new(); F = []
    for o in [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith('core')]:
        me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); W = o.matrix_world
        for p in me.polygons:
            if p.area > .05 and not me.materials[p.material_index].name.startswith(('lamp', 'pane', 'glow', 'jet', 'hot', 'white', 'glass')): F.append((p.area, W @ p.center, (W.to_3x3() @ p.normal).normalized(), [W @ me.vertices[v].co for v in p.vertices]))
    w = [f[0] for f in F]
    for a, c, nn, vs in q.choices(F, w, k=count):
        i = q.randrange(len(vs)); u, v = sorted((q.random(), q.random())); A, B, Cc = c, vs[i], vs[(i + 1) % len(vs)]; pt = A * u + B * (v - u) + Cc * (1 - v); pt = pt.lerp(c, .12)
        ax = Vector((0, 1, 0)) - nn * nn.y
        if ax.length < .2: ax = Vector((1, 0, 0)) - nn * nn.x
        ax.normalize(); sd = nn.cross(ax); k = .007 + .03 * q.random() ** 4; L = k * q.uniform(1, 7); wd = k * q.uniform(.5, 1.6); h = k * q.uniform(.2, .7)
        M4 = Matrix((sd * wd, ax * L, nn * h)).transposed().to_4x4(); M4.translation = pt + nn * h * .4
        bmesh.ops.create_cube(bm, size=1, matrix=M4)
    me = bpy.data.meshes.new('detail'); bm.to_mesh(me); bm.free(); d = bpy.data.objects.new('detail', me); bpy.context.scene.collection.objects.link(d); me.materials.append(metal('bits', (.2, .205, .215), 0, None, 3, .85, .4)); me.materials.append(metal('bits2', (.1, .102, .11), 0, None, 3, .7, .5))
    for i, p in enumerate(me.polygons): p.material_index = (i // 6 * 7919) % 5 // 3


def glass(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (.012, .016, .022, 1); b.inputs['Metallic'].default_value = .2; b.inputs['Roughness'].default_value = .06; b.inputs['Coat Weight'].default_value = 1; return m


kit.mat = mat


def build(name):
    global FINE, WIN, PLATE
    import bosses, foes, ships, dock, view, convoy
    if name in 'ABC' and len(name) == 1:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'slice', {'A': 'ship.glb', 'B': 'ship-B.glb', 'C': 'ship-C.glb'}[name]))
        obs = [o for o in bpy.data.objects if o.type == 'MESH']; img = next((i for i in bpy.data.images if i.size[0] > 4), None)
        import mathutils
        for o in obs:
            o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = mathutils.Matrix(); o.data.materials.clear(); o.data.materials.append(metal('hull', (.3, .32, .35), 0, img, 1.6, .75, .36))
        lo = [min(v.co[i] for o in obs for v in o.data.vertices) for i in range(3)]; hi = [max(v.co[i] for o in obs for v in o.data.vertices) for i in range(3)]; turn = mathutils.Matrix.Rotation(math.pi if name != 'A' else 0, 4, 'Z'); k = 5 / max(hi[i] - lo[i] for i in range(3)); c = Vector([(a + b) / 2 for a, b in zip(lo, hi)])
        for o in obs: o.data.transform(turn @ mathutils.Matrix.Scale(k, 4) @ mathutils.Matrix.Translation(-c))
        for o in list(bpy.data.objects):
            if o.type != 'MESH': bpy.data.objects.remove(o)
        return obs
    if name in ships.SHIPS: FINE = 1.6; ships.SHIPS[name](); return
    if name in bosses.BOSSES:
        FINE = 2.6; WIN = 14; g0 = bosses.greeble
        if name == 'twin': bosses.greeble = lambda a, b, c, d, z, *r, **k: g0(a, b, c, d, .26, *r, **k)   # 등의 설비가 떠 보이지 않게 몸체에 붙인다
        p, i = bosses.BOSSES[name](); bosses.greeble = g0; view.assemble(p, i); bpy.context.view_layer.update(); L = lens((1, .3, .09))
        for o in bpy.data.objects:
            if o.name.startswith('core'): o.data.materials.clear(); o.data.materials.append(L); [setattr(q, 'use_smooth', True) for q in o.data.polygons]
        if name == 'monarch':   # 왕관 돌기의 밑동이 몸체에 닿도록 받침을 잇는다
            kit._parts.clear()
            for x, y in ((.42, 1.3), (.8, 1.15)): kit.mirror(kit.blade([(x * .3, y - .1, .3), (x * .75, y - .02, .48), (x * 1.06, y + .05, .62)], lambda t: .2 - .04 * t, lambda t: .15, 'gold'))
            kit.finish('stem')
        detail(9000); return
    if name == 'dock': FINE = 1.2; WIN = 10; kit.reset(dock.P); dock.dock(); return
    if name in convoy.SETS: PLATE = True; FINE = 1.9 if name == 'hauler' else 1.5; WIN = 0; kit.reset(convoy.P); convoy.SETS[name](); bpy.context.view_layer.update(); detail(18000); return
    if name in foes.FOES: FINE = 1.6; p, i = foes.FOES[name](); (view.assemble(p, i) if 'core' in i else None); return
    raise SystemExit('모르는 이름 ' + name)


if __name__ == '__main__':
    out, *names = sys.argv[sys.argv.index('--') + 1:]
    for name in names:
        WIN = 0; build(name); bpy.context.view_layer.update()
        root = bpy.data.objects.new('root', None); bpy.context.scene.collection.objects.link(root)
        for o in bpy.data.objects:
            if o.type == 'MESH' and not o.parent: o.parent = root
        col = bpy.data.collections.new(name); bpy.context.scene.collection.children.link(col)
        for o in list(bpy.data.objects):
            for c in o.users_collection: c.objects.unlink(o)
            col.objects.link(o)
        bpy.ops.file.pack_all(); bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(f'{out}/{name}.blend'), compress=True); bb = [o.matrix_world @ Vector(c) for o in col.objects if o.type == 'MESH' for c in o.bound_box]
        print('저장', name, '크기', [round(max(v[i] for v in bb) - min(v[i] for v in bb), 2) for i in range(3)], '면', sum(len(o.data.polygons) for o in col.objects if o.type == 'MESH'))
