import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
import dock
from view import stage
out = sys.argv[sys.argv.index('--') + 1]
reset(dock.P); parts, _ = dock.dock(); print('면', {k: sum(len(p.vertices) - 2 for p in o.data.polygons) for k, o in parts.items()})
for i, k in enumerate(('rock0', 'rock1', 'rock2')): parts[k].location = (-4.5, -4 + i * 3.2, 1); 
o = parts['wall'].copy(); o.location = (0, 12, 0); bpy.context.collection.objects.link(o)
c = stage((1500, 900), samples=32); bpy.context.scene.render.film_transparent = False; w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.004, .008, .02, 1)
c.location = (-11, -14, 10); c.rotation_euler = (Vector((.2, 2, 0)) - c.location).to_track_quat('-Z', 'Y').to_euler(); c.data.lens = 42
s = bpy.context.scene; s.view_settings.view_transform = 'Standard'; s.render.filepath = out; bpy.ops.render.render(write_still=True)
