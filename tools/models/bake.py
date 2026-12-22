# 모델을 질감 한 장과 작은 이진 파일로 굽는다: blender -b -P bake.py -- <출력 폴더> <이름|foes>
import sys, os, json, struct, array; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
import bosses, foes, dock
from view import stage
from mathutils.bvhtree import BVHTree

out, name = sys.argv[sys.argv.index('--') + 1:][:2]; SIZE = 2048 if name == 'foes' else 1536
info = {}
if name == 'foes':
    reset(foes.P); parts = {}
    for f in foes.FOES.values(): parts.update(f()[0])
    for i, o in enumerate(parts.values()): o.location = ((i % 6) * 5, (i // 6) * 5, 0); o['sym'] = 1.0 if o.name in ('big', 'splitter', 'mine', 'mine_ring', 'stinger_ring', 'coin', 'crate', 'bomb', 'heal', 'barrier', 'magnet', 'gem') else .35
else:
    if name in dock.SETS: reset(dock.P)
    parts, info = {**bosses.BOSSES, **dock.SETS}[name]()
    for k, o in parts.items(): o['sym'] = 1.0 if k in ('fin', 'ring', 'seg', 'wall') else .5 if k.startswith('rock') else 0.0
bpy.context.view_layer.update()

# 게임 카메라가 볼 수 없는 면은 지운다(질감과 삼각형을 아낀다)
if name != 'foes':
    for k, o in parts.items():
        if k.startswith('rock'): continue   # 구르는 물체는 모든 면이 보인다
        me = o.data; bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces); bvh = BVHTree.FromBMesh(bm)
        dirs = []
        for el in (8, 28, 48, 68, 88):
            for az in range(0, 360, 30):
                a, e = math.radians(az - 90), math.radians(el); dirs.append(Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))))
        dead = []
        for f in bm.faces:
            c = f.calc_center_median(); pts = [c] + [c.lerp(v.co, .8) for v in f.verts]; n = f.normal
            if not any(n.dot(d) > .02 and bvh.ray_cast(p + n * .004, d)[0] is None for d in dirs for p in pts): dead.append(f)
        total = len(bm.faces); bmesh.ops.delete(bm, geom=dead, context='FACES'); bm.to_mesh(me); bm.free(); print('CULL', k, total, '->', total - len(dead))
bpy.ops.object.select_all(action='DESELECT')
for o in parts.values():
    o.select_set(True); bpy.context.view_layer.objects.active = o
    for p in o.data.polygons: p.use_smooth = True
    m = o.modifiers.new('wn', 'WEIGHTED_NORMAL'); m.weight = 80; m.keep_sharp = True
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=.0012, area_weight=.2, correct_aspect=True, scale_to_bounds=False)
bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.0016, rotate=True, margin_method='FRACTION')
bpy.ops.object.mode_set(mode='OBJECT')
img = bpy.data.images.new('bake', SIZE, SIZE, alpha=False, float_buffer=False); img.colorspace_settings.name = 'sRGB'
for m in bpy.data.materials:
    if m.node_tree:
        n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img; n.select = True; m.node_tree.nodes.active = n
cam = stage(samples=96); s = bpy.context.scene; s.view_settings.view_transform = 'Standard'; s.render.bake.margin = 6; s.render.bake.margin_type = 'EXTEND'
for i, o in enumerate(parts.values()):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='EMIT', use_clear=i == 0, margin=6)
os.makedirs(out, exist_ok=True); s.render.image_settings.file_format = 'PNG'; img.filepath_raw = f'{out}/{name}.png'; img.file_format = 'PNG'; img.save()

# 꼭짓점: 위치 u16x3, 법선 i8x3 + 발광 i8, 질감 좌표 u16x2 / 면: u16
blob = bytearray(); meta = {'parts': {}}
for k, o in parts.items():
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg); me.calc_loop_triangles(); uv = me.uv_layers.active.data; nor = me.corner_normals
    glow = [bool(m.get('glow')) for m in me.materials]; V, I = {}, []
    co = [(v.co.x, v.co.z, -v.co.y) for v in me.vertices]; lo = [min(c[i] for c in co) for i in range(3)]; hi = [max(c[i] for c in co) for i in range(3)]; sz = [max(1e-5, hi[i] - lo[i]) for i in range(3)]
    for t in me.loop_triangles:
        g = 127 if glow[t.material_index] else 0
        for li in t.loops:
            c = co[me.loops[li].vertex_index]; n = nor[li].vector; q = uv[li].uv
            key = (*(round((c[i] - lo[i]) / sz[i] * 65535) for i in range(3)), round(n.x * 127), round(n.z * 127), round(-n.y * 127), g, min(65535, max(0, round(q.x * 65535))), min(65535, max(0, round((1 - q.y) * 65535))))
            I.append(V.setdefault(key, len(V)))
    assert len(V) < 65536
    meta['parts'][k] = {'o': len(blob), 'v': len(V), 'i': len(I), 'lo': [round(x, 4) for x in lo], 'sz': [round(x, 4) for x in sz], 'at': [round(o.location.x, 3), round(o.location.z, 3), round(-o.location.y, 3)] if name != 'foes' else [0, 0, 0]}
    P = array.array('H'); N = array.array('b'); U = array.array('H')
    for v in V: P.extend(v[:3]); N.extend(v[3:7]); U.extend(v[7:])
    for a in (P, U, array.array('H', I), N): blob += a.tobytes()
    while len(blob) % 4: blob.append(0)
flip = lambda c: [c[0], c[2], -c[1], *c[3:]]
if info.get('core'): meta['core'] = flip(info['core'])
if info.get('pylons'): meta['pylons'] = [flip(c) for c in info['pylons']]
open(f'{out}/{name}.json', 'w').write(json.dumps(meta)); open(f'{out}/{name}.bin', 'wb').write(blob)
print('BAKED', name, {k: (v['v'], v['i'] // 3) for k, v in meta['parts'].items()}, len(blob) // 1024, 'KB')
