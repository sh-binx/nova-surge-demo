# 모양 확인용 빠른 미리보기: blender -b -P view.py -- <출력 폴더> [이름...]
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
import bosses
import importlib
try: import foes
except ImportError: foes = None


def assemble(parts, info):
    objs = list(parts.values())
    for new, src in info.get('mirror', {}).items():
        s = parts[src]; o = s.copy(); o.data = s.data.copy(); o.data.transform(Matrix.Scale(-1, 4, (1, 0, 0))); o.data.flip_normals(); o.location = (-s.location.x, *s.location[1:]); bpy.context.collection.objects.link(o); objs.append(o)
    if 'spin' in info:
        k, n, _ = info['spin']
        for i in range(1, n): o = parts[k].copy(); o.rotation_euler.z = TAU * i / n; bpy.context.collection.objects.link(o); objs.append(o)
    if 'seg' in parts:
        s = parts['seg']; n = 6
        for i in range(n):
            o = s if i == 0 else s.copy(); a = TAU * i / n; o.location = (math.sin(a) * 2.7, -math.cos(a) * 2.7, 0); o.rotation_euler.z = a
            if i: bpy.context.collection.objects.link(o); objs.append(o)
    if 'viper' in parts:
        v = parts['viper']; v.location.x = 1.9; o = v.copy(); o.location.x = -1.9; bpy.context.collection.objects.link(o); objs.append(o)
    for c in [info['core']] + info.get('pylons', []):
        x, y, z, r = c
        for dx in ((1.9, -1.9) if 'viper' in parts else (0,)):
            ball((x + dx, y, z), (r, r, r * .8), 'glow', 20); objs.append(finish('core'))
    return objs


def stage(res=(900, 600), hero=False, samples=24):
    sc = bpy.context.scene; bpy.ops.preferences.addon_enable(module='cycles') if 'cycles' not in bpy.context.preferences.addons else None
    sc.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices()
    for d in p.devices: d.use = True
    sc.cycles.device = 'GPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.render.resolution_x, sc.render.resolution_y = res; sc.render.film_transparent = True
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; return cam


if __name__ == '__main__':
    av = sys.argv[sys.argv.index('--') + 1:]; out = av[0]; allm = {**bosses.BOSSES, **(foes.FOES if foes else {})}
    for name in av[1:] or list(bosses.BOSSES):
        parts, info = allm[name](); assemble(parts, info) if 'core' in info else None
        tris = sum(len(p.vertices) - 2 for o in parts.values() for p in o.data.polygons); cam = stage((960, 640))
        bb = [o.matrix_world @ Vector(c) for o in bpy.data.objects if o.type == 'MESH' for c in o.bound_box]; R = max(max(abs(v.x), abs(v.y)) for v in bb)
        # 게임 카메라와 같은 내려다보는 각도
        d = R * 3.4; cam.data.lens = 60; cam.location = (0, -d * .8, d * .62); cam.rotation_euler = (Vector((0, -R * .06, 0)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.scene.view_settings.view_transform = 'Standard'; bpy.context.scene.render.film_transparent = False
        w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.004, .007, .016, 1)
        bpy.context.scene.render.filepath = f'{out}/{name}.png'; bpy.ops.render.render(write_still=True); print('MODEL', name, 'tris', tris, 'R', round(R, 2))
