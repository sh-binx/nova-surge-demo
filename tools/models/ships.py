# 새 기체 3종과 호위기. 미리보기: blender -b -P ships.py -- view <폴더> <D|E|F>
#                      굽기:     blender -b -P ships.py -- bake <폴더> <D|E|F>
# 블렌더 좌표: 기수 = -Y, 위 = +Z. glTF로 내보내면 게임의 +Z, +Y가 된다.
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

BASE = {'mech': (0x141a28, 0, 2), 'steel': (0x66748f, 0, 2), 'dark': (0x20263a, 0, 1.6), 'glass': (0x3fb4dc, 1), 'pane': (0x0d2233, 0, 3), 'white': (0xfff4dc, 1)}


def canopy(y, z, w, L, h):
    out = [ball((0, y, z - h * .15), (w * 1.22, L * 1.12, h * .8), 'pane', 22), ball((0, y, z), (w, L, h), 'glass', 26)]
    for t in (-.5, -.05, .42):
        k = (1 - t * t) ** .5; out.append(place(ring((0, 0, 0), 1, .06, 'pane', 20, 4, (math.pi / 2, 0, 0)), (0, 0, 0)))
        out[-1].data.transform(Matrix.Translation((0, y + t * L, z)) @ Matrix.Diagonal((w * k * 1.02, L * .7, h * k * 1.04, 1)))
    return out


def nozzle(x, y, z, r, L, m='steel', g='jet'):
    fins = [box((x + math.cos(a) * r * .98, y + L * .16, z + math.sin(a) * r * .98), (r * .1, L * .5, r * .34), 'dark', .006, (0, -a, 0)) for a in [TAU * i / 10 for i in range(10)]]
    return fins + [cyl((x, y, z), r, L, m, 'B', 20, .025, r * .84), cyl((x, y - L * .1, z), r * 1.04, L * .16, 'dark', 'Y', 20, .015), ring((x, y - L * .3, z), r * 1.02, r * .1, 'dark', 20, 6, (math.pi / 2, 0, 0)),
            cyl((x, y + L * .5, z), r * .8, .1, 'mech', 'Y', 20, .02), cyl((x, y + L * .5 + .045, z), r * .62, .05, g, 'Y', 20, 0)]


# 고리의 한 조각을 판으로 뜬다
def arc(R0, R1, a, b, n=8, c=(0, 0)):
    P = [(c[0] + math.sin(a + (b - a) * i / n) * R1, c[1] - math.cos(a + (b - a) * i / n) * R1) for i in range(n + 1)]
    return P + [(c[0] + math.sin(b - (b - a) * i / n) * R0, c[1] - math.cos(b - (b - a) * i / n) * R0) for i in range(n + 1)]


def tilt(objs, a, pivot=(0, 0, 0)):
    M = Matrix.Translation(Vector(pivot)) @ Matrix.Rotation(a, 4, 'Y') @ Matrix.Translation(-Vector(pivot))
    for o in flat_list([objs]): o.data.transform(M)
    return objs


# D. 아이언 타이드: 두꺼운 충각 두 장으로 앞을 여는 돌격함
def tide():
    reset({**BASE, 'main': (0x223654, 0, 1.3), 'bone': (0x8f94a3, 0, 1.6), 'gold': (0xa8661c, 0, 1.7), 'glow': (0xffa638, 1), 'jet': (0xffc877, 1)})
    hull([(-1.62, .2, .2, -.16, .6), (-.9, .5, .4, -.3, .62), (.1, .74, .52, -.36, .62), (1.05, .7, .5, -.32, .6), (1.62, .5, .36, -.22, .56)], 'main', 'dark', .06, -.04)
    # 충각: 앞으로 뻗은 두 장이 턱처럼 갈라진다
    a = plate([(.13, -2.5), (.4, -2.42), (.86, -1.62), (1.06, -.7), (.98, .02), (.6, .3), (.42, -.4), (.36, -1.35)], -.12, .5, 'bone', .13, 'glow', .13, .045, .03); mirror(a)
    b = plate([(.44, -1.5), (.72, -1.42), (.9, -.7), (.84, -.12), (.62, .06), (.52, -.6)], .44, .62, 'gold', .06, 'dark', .07, .03); mirror(b)
    plate([(0, -2.05), (.15, -1.6), (.2, -.75), (-.2, -.75), (-.15, -1.6)], .0, .46, 'dark', .06, 'glow', .06, .03)
    # 어깨: 앞으로 젖힌 넓은 날개와 덧댄 장갑
    w = [plate([(.8, -.3), (1.5, -.62), (2.1, -1.42), (2.34, -1.5), (2.4, -.55), (2.12, .5), (1.55, 1.12), (.8, 1.05)], -.2, .16, 'main', .12, 'glow', .14, .045),
         plate([(1.0, -.12), (1.52, -.36), (2.0, -.92), (2.12, -.42), (1.86, .34), (1.42, .74), (1.0, .7)], .12, .36, 'bone', .09, 'gold', .12, .05),
         plate([(2.2, -1.95), (2.42, -1.75), (2.5, -.7), (2.4, .28), (2.22, .3), (2.14, -.8)], -.26, .3, 'gold', .06, 'dark', .06, .03),
         *vent((1.42, .92, .13), .5, .26, 4, 'mech', 'glow', (0, 0, -.5))]
    tilt(w, .1, (.8, 0, 0)); mirror(*w)
    # 등: 조종석과 척추
    canopy(-.32, .5, .2, .52, .19)
    plate([(-.24, .3), (.24, .3), (.34, .9), (.22, 1.6), (-.22, 1.6), (-.34, .9)], .42, .72, 'bone', .08, 'glow', .08, .035)
    box((0, 1.2, .84), (.07, .8, .3), 'gold', .02, (-.12, 0, 0), .5)
    f = [plate([(.52, .7), (.66, .62), (.74, 1.5), (.62, 1.95), (.52, 1.5)], .3, .92, 'main', .05)]; tilt(f, .38, (.6, 1, .3)); mirror(*f)
    e = nozzle(.38, 1.75, .04, .3, .56) + nozzle(1.12, 1.24, .0, .24, .5); mirror(*e)
    g = cannon((1.72, -1.2, -.06), .085, .8, 'mech', 'bone'); mirror(g)
    mirror(*greeble(.3, .62, .35, 1.3, .44, 14, 4, 'steel', .1)); mirror(*greeble(1.0, 1.5, .1, .7, .3, 8, 6, 'dark', .08)); mirror(*greeble(.6, .95, -1.2, -.2, .44, 5, 9, 'steel', .07))
    mirror(tube(bezier((.66, .3, .4), (.95, .55, .55), (1.12, .95, .16)), .045, 'steel')); mirror(tube(bezier((.6, .5, .42), (.85, .8, .5), (1.05, 1.1, .16)), .035, 'gold'))
    for i in range(3): mirror(box((.9 - i * .02, -.95 + i * .3, .2), (.32, .05, .16), 'dark', 0, (0, 0, -.2)))
    return finish('ship')


# E. 헤일로 하이브: 고리 갑판 양옆에 호위기를 매단 소형 모함
def drone(x=0, y=0, z=0, k=1, g='glow'):
    o = [hull([(-.62, .03, .05, -.03, .5), (-.2, .13, .13, -.09, .6), (.26, .15, .13, -.1, .6), (.44, .09, .08, -.06, .5)], 'bone', 'dark', .02, -.015, .012),
         plate([(.08, -.16), (.42, .12), (.56, .5), (.44, .46), (.1, .32)], -.03, .05, 'main', .03, g, .05, .025, .01), ball((0, -.12, .12), (.055, .16, .05), g, 12), cyl((0, .46, .01), .08, .08, 'jet', 'Y', 14, 0)]
    o += mirror(o[1]); M = Matrix.Translation((x, y, z)) @ Matrix.Scale(k, 4)
    for q in o: q.data.transform(M)
    return o


def hive():
    reset({**BASE, 'main': (0x17474c, 0, 1.5), 'bone': (0x97a5ab, 0, 1.7), 'gold': (0x55676b, 0, 2), 'glow': (0x5cffb4, 1), 'jet': (0x9dffe0, 1)})
    hull([(-2.05, .05, .08, -.05, .5), (-1.5, .22, .25, -.15, .6), (-.6, .42, .44, -.26, .62), (.35, .46, .46, -.28, .62), (1.15, .34, .34, -.2, .58), (1.6, .2, .2, -.12, .5)], 'bone', 'dark', .05, -.03)
    canopy(-.86, .36, .17, .5, .18); plate([(-.16, -.15), (.16, -.15), (.24, .5), (.14, 1.3), (-.14, 1.3), (-.24, .5)], .38, .62, 'main', .06, 'glow', .06, .035)
    # 고리: 끊긴 장갑 조각 사이로 안쪽 빛이 보인다
    C = (0, .22); ring((0, .22, .02), 1.42, .1, 'mech', 72, 8, sq=.8); ring((0, .22, .04), 1.27, .035, 'glow', 72, 6)
    for i in range(8):
        a = TAU * (i + .5) / 8; plate(arc(1.32, 1.68, a - .33, a + .33, 8, C), -.12, .2, 'bone' if i in (1, 2, 5, 6) else 'main', .06, 'dark' if i in (1, 2, 5, 6) else 'glow', .07, .03, .02)
    for i in range(8):
        a = TAU * i / 8; box((math.sin(a) * 1.5, .22 - math.cos(a) * 1.5, .06), (.12, .36, .26), 'gold', .02, (0, 0, a))
    # 선체와 고리를 잇는 팔
    s = [plate([(.3, -.5), (.44, -.62), (1.34, -.42), (1.36, -.2), (.4, -.1)], -.08, .14, 'dark', .04, 'glow', .05, .025), plate([(.32, .55), (1.3, .7), (1.24, .92), (.3, 1.05)], -.08, .14, 'dark', .04, 'glow', .05, .025)]; mirror(*s)
    # 고리 바깥 격납 팔
    d = [plate([(1.6, -.12), (1.98, -.02), (2.0, .4), (1.6, .56)], -.1, .1, 'gold', .04)]; mirror(*d)   # 호위기는 게임이 따로 붙인다
    n = [plate([(.5, -1.3), (.62, -1.36), (.86, -.95), (.74, -.86)], .0, .1, 'main', .02)]; mirror(*n)
    e = nozzle(.62, 1.86, .02, .2, .46); mirror(*e); nozzle(0, 1.72, .04, .2, .44)
    f = [plate([(.1, .95), (.2, .9), (.28, 1.7), (.18, 1.95), (.1, 1.6)], .25, .86, 'main', .03)]; tilt(f, .5, (.14, 1.2, .25)); mirror(*f)
    for i in range(24):
        a = TAU * (i + .5) / 24; box((math.sin(a) * 1.46, .22 - math.cos(a) * 1.46, .2), (.05, .14, .05), 'steel', 0, (0, 0, a))
    for i in range(8):
        a = TAU * (i + .5) / 8; box((math.sin(a) * 1.7, .22 - math.cos(a) * 1.7, .02), (.22, .05, .1), 'glow', 0, (0, 0, a))
    mirror(*greeble(.26, .42, -.3, .9, .36, 12, 5, 'steel', .09)); mirror(*greeble(1.62, 1.95, .02, .4, .09, 6, 2, 'steel', .08))
    mirror(tube(bezier((.3, -.2, .3), (.8, -.1, .5), (1.3, .1, .14)), .035, 'steel')); mirror(tube(bezier((.3, .5, .3), (.8, .42, .46), (1.3, .34, .14)), .035, 'gold'))
    return finish('ship')


# F. 라스트 코멧: 바늘 선체 양옆에 긴 칼날을 세운 경주기
def comet():
    reset({**BASE, 'main': (0x5e0f2c, 0, 1.4), 'bone': (0xa09cae, 0, 1.5), 'gold': (0x2c1a36, 0, 1.6), 'glow': (0xff4a94, 1), 'jet': (0xffb0d8, 1)})
    hull([(-2.9, .02, .03, -.02, .5), (-2.0, .13, .14, -.08, .6), (-1.0, .25, .28, -.15, .62), (.1, .32, .36, -.2, .62), (1.0, .3, .32, -.18, .6), (1.7, .2, .2, -.1, .5)], 'bone', 'gold', .04, -.025)
    plate([(0, -2.3), (.07, -1.7), (.1, -1.1), (-.1, -1.1), (-.07, -1.7)], .12, .3, 'main', .03, 'glow', .025, .02)
    canopy(-.46, .3, .14, .52, .16); plate([(-.1, .1), (.1, .1), (.18, .7), (.08, 1.6), (-.08, 1.6), (-.18, .7)], .3, .5, 'main', .05, 'glow', .045, .03)
    # 옆 칼날: 선체보다 뒤로 길게 빠진 추진기
    def spar(x):
        return [hull([(-1.75, .015, .03, -.02, .5), (-1.0, .1, .13, -.08, .6), (.2, .16, .2, -.13, .6), (1.4, .14, .17, -.11, .6), (2.0, .08, .1, -.06, .5)], 'main', 'gold', .025, -.02, .02, 1, x),
                plate([(x - .02, -1.5), (x + .06, -1.0), (x + .07, .3), (x + .04, 1.5), (x - .06, 1.5), (x - .08, .3), (x - .07, -1.0)], .14, .27, 'bone', .03, 'glow', .02, .025)] + nozzle(x, 2.05, .02, .15, .34)
    a = spar(1.02)
    # 앞뒤 버팀 날개. 뒤쪽이 바깥으로 길게 뻗는다
    a += [plate([(.22, -.62), (.94, .08), (.94, .36), (.24, .0)], -.05, .07, 'bone', .03, 'glow', .05, .025), plate([(.26, .55), (.92, .92), (.92, 1.36), (.26, 1.3)], -.05, .08, 'gold', .03, 'glow', .06, .025),
          plate([(1.12, .1), (1.95, 1.35), (2.12, 2.15), (1.96, 2.2), (1.62, 1.55), (1.12, 1.2)], -.05, .08, 'bone', .04, 'glow', .08, .03), plate([(1.14, -.75), (1.38, -.45), (1.32, -.1), (1.14, -.1)], -.04, .06, 'main', .02)]
    q = [plate([(1.0, .9), (1.06, .86), (1.08, 1.75), (1.02, 2.3), (.98, 1.8)], .12, .72, 'main', .02)]; tilt(q, -.28, (1.02, 1.4, .12)); a += q
    tilt(a, .06); mirror(*a)
    nozzle(0, 1.86, .04, .25, .5); ring((0, 1.62, .04), .3, .05, 'main', 30, 6, (math.pi / 2, 0, 0))
    mirror(*greeble(.18, .28, .1, 1.4, .26, 12, 7, 'steel', .07))
    mirror(tube(bezier((.28, .3, .22), (.62, .5, .4), (.96, .5, .2)), .03, 'steel')); mirror(tube(bezier((.28, .5, .22), (.62, .75, .36), (.96, .75, .2)), .025, 'main'))
    c = [plate([(.1, -1.75), (.46, -1.3), (.46, -1.16), (.14, -1.3)], -.02, .05, 'main', .015)]; mirror(*c)
    return finish('ship')


SHIPS = {'D': tide, 'E': hive, 'F': comet}


def escort():
    reset({**BASE, 'main': (0x17474c, 0, 1.5), 'bone': (0x97a5ab, 0, 1.7), 'glow': (0x5cffb4, 1), 'jet': (0x9dffe0, 1)}); drone(); return finish('ship')


SHIPS['drone'] = escort
if __name__ == '__main__':
    from view import stage
    mode, out, name = sys.argv[sys.argv.index('--') + 1:][:3]; os.makedirs(out, exist_ok=True); o = SHIPS[name](); o['sym'] = .6
    s = bpy.context.scene; print('SHIP', name, 'tris', sum(len(p.vertices) - 2 for p in o.data.polygons), 'size', [round(v, 2) for v in o.dimensions])
    if mode == 'view':
        cam = stage((900, 700)); s.view_settings.view_transform = 'Standard'; s.render.film_transparent = False; w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.006, .009, .02, 1)
        for tag, loc in (('top', (0, 1.2, 9)), ('hero', (4.6, -5.2, 4.4)), ('back', (-3.6, 6.4, 3.8))):
            cam.data.lens = 50; cam.location = loc; cam.rotation_euler = (Vector((0, 0, 0)) - cam.location).to_track_quat('-Z', 'Y').to_euler(); s.render.filepath = f'{out}/{name}-{tag}.png'; bpy.ops.render.render(write_still=True)
    else:
        SIZE = 512 if name == 'drone' else 1536; bpy.context.view_layer.objects.active = o; o.select_set(True)
        for p in o.data.polygons: p.use_smooth = True
        m = o.modifiers.new('wn', 'WEIGHTED_NORMAL'); m.weight = 80; m.keep_sharp = True
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=.0012, area_weight=.2, correct_aspect=True, scale_to_bounds=False)
        bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.0016, rotate=True, margin_method='FRACTION'); bpy.ops.object.mode_set(mode='OBJECT')
        img = bpy.data.images.new('bake', SIZE, SIZE, alpha=False); img.colorspace_settings.name = 'sRGB'
        for mt in bpy.data.materials:
            if mt.node_tree: n = mt.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img; n.select = True; mt.node_tree.nodes.active = n
        stage(samples=96); s.view_settings.view_transform = 'Standard'; s.render.bake.margin = 6; s.render.bake.margin_type = 'EXTEND'; bpy.ops.object.bake(type='EMIT', use_clear=True, margin=6)
        img.filepath_raw = f'{out}/{name}.png'; img.file_format = 'PNG'; img.save(); img.pack()
        # 게임의 기존 기체와 같은 약속: 기본색은 검고 도장은 발광 맵에 있다
        nm = bpy.data.materials.new('hull'); nm.use_nodes = True; b = nm.node_tree.nodes['Principled BSDF']; t = nm.node_tree.nodes.new('ShaderNodeTexImage'); t.image = img; nm.node_tree.links.new(t.outputs[0], b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = 1; b.inputs['Base Color'].default_value = (.02, .025, .035, 1); b.inputs['Metallic'].default_value = .2; b.inputs['Roughness'].default_value = .38
        o.data.materials.clear(); o.data.materials.append(nm)
        for p in o.data.polygons: p.material_index = 0
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.export_scene.gltf(filepath=f'{out}/{name}.glb', export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_image_format='AUTO', export_attributes=False, export_animations=False)
        print('GLB', os.path.getsize(f'{out}/{name}.glb') // 1024, 'KB')
