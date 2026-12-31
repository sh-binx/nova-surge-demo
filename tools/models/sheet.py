# 일반 적과 획득물을 한 화면에 줄지어 그린다
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
import foes; from view import stage
reset(foes.P); objs = []
for f in foes.FOES.values():
    for n, o in f()[0].items(): objs.append((n, o))
for i, (n, o) in enumerate(objs): o.location = ((i % 7 - 3) * 2.5, (i // 7) * 2.6, 0); print('MODEL', n, sum(len(p.vertices) - 2 for p in o.data.polygons))
cam = stage((1680, 1120)); cam.data.lens = 60; t = Vector((0, 3.8, 0)); cam.location = t + Vector((0, -20, 16)); cam.rotation_euler = (t - cam.location).to_track_quat('-Z', 'Y').to_euler()
s = bpy.context.scene; s.view_settings.view_transform = 'Standard'; s.render.film_transparent = False; w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.004, .007, .016, 1)
s.render.filepath = sys.argv[-1]; bpy.ops.render.render(write_still=True)
