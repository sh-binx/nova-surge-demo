# 보스 초상과 아이콘 렌더: blender -b -P studio.py -- <출력 폴더> <이름|icons>
import sys, os, subprocess; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit; from kit import *
import bosses, foes
from view import assemble, stage
kit.MODE['studio'] = True
out, name = sys.argv[sys.argv.index('--') + 1:][:2]; os.makedirs(out, exist_ok=True)
RIM = {'warden': (0xff3a5e, 0x4a7dff), 'elite': (0xff2c62, 0xa06bff), 'monarch': (0xff5cc0, 0x55e8ff), 'hive': (0xa8ff3c, 0x2fd0a0), 'twin': (0x3df2ff, 0xff8a3c), 'minelayer': (0xff9d2e, 0xff4a22), 'aegis': (0x46d9ff, 0x6a8cff), 'gatekeeper': (0xb45cff, 0xff5cc0)}


def lamp(loc, col, power, size, aim=(0, 0, 0)):
    d = bpy.data.lights.new('l', 'AREA'); d.energy = power; d.size = size; d.color = srgb(col); o = bpy.data.objects.new('l', d); bpy.context.collection.objects.link(o)
    o.location = loc; o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o


def world(v):
    w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (*v, 1)


def shoot(path, lamps, bloom=16):
    s = bpy.context.scene; s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'; s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'
    s.render.filepath = path + '.a.png'; bpy.ops.render.render(write_still=True)
    # 발광부만 다시 그려 번짐을 만든다
    for o in lamps: o.hide_render = True
    bg = s.world.node_tree.nodes['Background']; keep = tuple(bg.inputs[0].default_value); bg.inputs[0].default_value = (0, 0, 0, 1); n = s.cycles.samples; s.cycles.samples = 16; s.view_settings.look = 'None'; s.view_settings.view_transform = 'Standard'
    s.render.filepath = path + '.e.png'; bpy.ops.render.render(write_still=True); s.cycles.samples = n; bg.inputs[0].default_value = keep
    for o in lamps: o.hide_render = False
    subprocess.run(['magick', path + '.a.png', '(', path + '.e.png', '-background', 'black', '-flatten', '-blur', f'0x{bloom}', '-evaluate', 'multiply', '1.7', '(', '+clone', '-colorspace', 'gray', '-evaluate', 'multiply', '1.4', ')', '-alpha', 'off', '-compose', 'CopyOpacity', '-composite', ')', '-compose', 'screen', '-composite', path + '.png'], check=True)
    os.remove(path + '.a.png'); os.remove(path + '.e.png')


if name in bosses.BOSSES:
    parts, info = bosses.BOSSES[name](); assemble(parts, info)
    if 'viper' in parts:   # 한 척은 앞, 한 척은 뒤에서 기울여 편대를 보인다
        v = [o for o in bpy.data.objects if o.name.startswith('viper')]; v[0].location = (1.5, -1.2, .3); v[0].rotation_euler = (0, -.35, .1); v[1].location = (-1.7, 1.2, -.3); v[1].rotation_euler = (0, .4, -.12)
        for o in list(bpy.data.objects):
            if o.name.startswith('core'): bpy.data.objects.remove(o)
    bpy.context.view_layer.update()
    bb = [o.matrix_world @ Vector(c) for o in bpy.data.objects if o.type == 'MESH' for c in o.bound_box]; R = max(max(abs(v.x), abs(v.y)) for v in bb)
    a, b = RIM[name]; world((.012, .016, .03)); cam = stage((1500, 840), samples=160)
    lamps = [lamp((-R * 1.6, -R * 2.2, R * 2.6), 0xfff0dc, 95 * R * R, R * 1.4), lamp((R * 2.2, R * 1.2, R * 1.3), a, 190 * R * R, R * 1.3), lamp((-R * 2.3, R * 1.3, R * .7), b, 150 * R * R, R * 1.3), lamp((0, -R * 2, -R * 1.6), b, 22 * R * R, R * 2), lamp((0, R * .4, R * 3), 0xcfe0ff, 40 * R * R, R * 2.4)]
    zoom = {'minelayer': 1.24, 'aegis': 1.2, 'gatekeeper': 1.06, 'twin': .84, 'warden': 1.02}.get(name, 1)
    cam.data.lens = 52; t = Vector((0, -R * .12, R * {'minelayer': .2, 'twin': .0}.get(name, .06))); az = {'warden': .3, 'twin': .15, 'minelayer': .42, 'gatekeeper': .28}.get(name, .36); el = {'aegis': .62, 'elite': .72, 'hive': .42, 'monarch': .46}.get(name, .44); d = R * 3.55 * zoom
    cam.location = t + Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))) * d; cam.rotation_euler = (t - cam.location).to_track_quat('-Z', 'Y').to_euler()
    shoot(f'{out}/{name}', lamps, 20); print('SHOT', name); sys.exit()

# ---- 아이콘 ----
P = {**foes.P, 'cyan': (0x1d7fb8, 0, 2), 'cyand': (0x123a5c, 0, 2), 'white': (0xe4eaf4, 0, 2), 'orange': (0xe07a22, 0, 2), 'green': (0x2f9e5a, 0, 2), 'violet': (0x6a45c8, 0, 2), 'glow': (0x3fe4ff, 1), 'light': (0xe4eaf4, 0, 2), 'gyel': (0xffd24a, 1), 'cry2': (0x2fc6f2, 0, .2)}
rz = lambda objs, a, at=(0, 0, 0): [o.data.transform(Matrix.Translation(Vector(at)) @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Translation(-Vector(at))) for o in flat_list([objs])]
def hexa(r, n=6, ph=0): return [(math.sin(TAU * i / n + ph) * r, math.cos(TAU * i / n + ph) * r) for i in range(n)]
def gun(x, y0, y1, r, g='gcy', m='steel'): return [cyl((x, (y0 + y1) / 2, .3), r, y1 - y0, m, 'Y', 18, .015), cyl((x, y1, .3), r * 1.4, .2, 'white', 'Y', 18, .03), cyl((x, y1 + .1, .3), r * .8, .04, g, 'Y', 18, 0), ring((x, y0 + (y1 - y0) * .45, .3), r * 1.15, r * .18, g, 18, 6, (math.pi / 2, 0, 0))]
def bolt_shape(k=1): return [(x * k, y * k) for x, y in ((.16, .95), (-.5, -.12), (-.06, -.12), (-.2, -.95), (.5, .16), (.07, .16))]
def chevron(y, m, g):
    return plate([(0, y + .42), (.72, y - .14), (.72, y - .46), (0, y + .08), (-.72, y - .46), (-.72, y - .14)], 0, .34, m, .06, g, .07, .035, .02)

def i_pulse(): plate([(-.42, -.95), (.42, -.95), (.56, -.4), (.42, .06), (-.42, .06), (-.56, -.4)], .02, .6, 'cyan', .1, 'glow', .1, .04); gun(.2, 0, .82, .12); gun(-.2, 0, .82, .12); box((0, -.52, .62), (.3, .4, .12), 'cyand', .03)
def i_spread():
    for a in (.5, 0, -.5): rz(gun(0, -.2, .82, .11), a, (0, -.62, 0))
    plate(hexa(.46, 6), .02, .62, 'cyan', .09, 'glow', .08, .035)
    for o in _last(1): o.data.transform(Matrix.Translation((0, -.56, 0)))
def _last(n): return kit._parts[-n:]
def i_laser():
    ring((0, -.42, .3), .5, .12, 'steel', 40, 10); ring((0, -.42, .42), .5, .03, 'glow', 40, 6); ball((0, -.42, .32), (.32, .32, .24), 'gcy', 20); s = blade([(.36, -.2, .28), (.42, .3, .3), (.2, .86, .26)], lambda t: .15 * (1 - t) + .02, lambda t: .14 * (1 - t) + .02, 'white', 'glow'); mirror(s); box((0, .36, .3), (.12, 1.1, .1), 'gcy', .03)
def i_rail():
    s = [box((.27, .05, .3), (.2, 1.75, .34), 'steel', .05), box((.27, .05, .5), (.09, 1.5, .06), 'gamb', .01)] + [box((.27, -.5 + k * .42, .3), (.32, .14, .44), 'goldd', .03) for k in range(4)]; mirror(s); cyl((0, .35, .3), .1, .62, 'gold', 'Y', 14, .02); cyl((0, .76, .3), .1, .26, 'gyel', 'B', 14, 0, .005); box((0, -.72, .25), (.5, .32, .4), 'cyand', .06)
def i_orbit():
    ring((0, 0, .1), .74, .035, 'gvio', 60, 6); ball((0, 0, .2), .26, 'glav', 18); 
    for k in range(3):
        b = blade([(.68, -.36, .2), (.86, 0, .22), (.68, .42, .2)], lambda t: .17 * math.sin(math.pi * min(.97, max(.03, t))) + .015, lambda t: .13 * math.sin(math.pi * min(.97, max(.03, t))) + .015, 'violet', 'gvio'); rz(b, TAU * k / 3 + .4)
def i_homing():
    ring((0, 0, .02), .8, .04, 'gred', 60, 6)
    for k in range(4): b = box((0, .8, .04), (.1, .28, .08), 'gred', .01); rz(b, TAU * k / 4 + TAU / 8)
    m = [cyl((0, 0, .36), .2, .8, 'white', 'Y', 20, .02), cyl((0, .58, .36), .2, .38, 'orange', 'B', 20, .01, .02), cyl((0, -.44, .36), .15, .1, 'mech', 'Y', 16, .01), cyl((0, -.6, .36), .13, .3, 'gorg', 'Y', 16, 0, .02)]; f = plate([(.16, -.02), (.52, -.4), (.52, -.56), (.16, -.38)], .3, .42, 'orange', .02, bev=.01); m += [f, mirror(f)]; rz(m, -.6)
def i_rapid(): chevron(.42, 'orange', 'gyel'); chevron(-.06, 'orange', 'gorg'); chevron(-.54, 'orgd', 'gred')
def i_power(): plate(hexa(.95, 6), -.2, .1, 'redd', .08, 'gred', .06, .035); o = plate(bolt_shape(.92), .14, .5, 'gold', .07, 'gyel', .05, .06, .015)
def i_thr():
    s = [cyl((.36, .32, .3), .27, .62, 'cyan', 'Y', 22, .04), cyl((.36, -.1, .3), .32, .3, 'steel', 'Y', 22, .03, .24), cyl((.36, -.27, .3), .23, .06, 'gcy', 'Y', 22, 0), cyl((.36, -.58, .3), .21, .62, 'gcy', 'Y', 18, 0, .01), ring((.36, .3, .3), .28, .04, 'glow', 24, 6, (math.pi / 2, 0, 0)), cyl((.36, .72, .3), .27, .22, 'white', 'B', 22, .02, .12)]; mirror(s); box((0, .3, .3), (.24, .4, .24), 'cyand', .04)
def i_mag():
    ring((0, .14, .25), .5, .2, 'red', 30, 12, arc=math.pi); s = [cyl((.5, -.14, .25), .2, .56, 'red', 'Y', 18, .01), cyl((.5, -.5, .25), .205, .24, 'white', 'Y', 18, .02), cyl((.5, -.64, .25), .15, .04, 'gcy', 'Y', 18, 0)]; mirror(s)
    for k in (-1, 0, 1): o = box((k * .22, -.82 - (.08 if k == 0 else 0), .25), (.06, .2, .06), 'gcy', .01)
def i_hull():
    plate(hexa(.92, 6), -.05, .3, 'green', .12, 'ggrn', .1, .04); plate([(-.14, -.44), (.14, -.44), (.14, -.14), (.44, -.14), (.44, .14), (.14, .14), (.14, .44), (-.14, .44), (-.14, .14), (-.44, .14), (-.44, -.14), (-.14, -.14)], .26, .52, 'white', .05, bev=.02)
    for x, y in hexa(.72, 6): cyl((x, y, .32), .06, .08, 'steel', 'Z', 10, .01)
def i_crit():
    ring((0, 0, .2), .7, .1, 'red', 60, 8); ring((0, 0, .3), .7, .03, 'gred', 60, 6)
    for k in range(4): b = plate([(-.1, 1.0), (.1, 1.0), (.045, .42), (-.045, .42)], .1, .34, 'white', .02, bev=.01); rz(b, TAU * k / 4)
    ball((0, 0, .26), (.2, .2, .2), 'gred', ico=0)
def i_regen():
    for k in range(2): a = [ring((0, 0, .12), .78, .085, 'green', 40, 8, arc=2.3, start=.35), plate([(.62, -.02), (1.04, -.02), (.82, -.34)], .02, .24, 'ggrn', .02, bev=.01)]; rz(a, math.pi * k)
    plate([(-.15, -.46), (.15, -.46), (.15, -.15), (.46, -.15), (.46, .15), (.15, .15), (.15, .46), (-.15, .46), (-.15, .15), (-.46, .15), (-.46, -.15), (-.15, -.15)], .06, .44, 'white', .06, 'ggrn', .045, .03, .015)
SH = [(0, -1.0), (.55, -.62), (.78, -.05), (.74, .62), (.34, .7), (0, .88), (-.34, .7), (-.74, .62), (-.78, -.05), (-.55, -.62)]
def i_barrier(): plate(SH, -.05, .34, 'violet', .12, 'glav', .1, .045); plate([(x * .42, y * .42) for x, y in SH], .28, .5, 'white', .05, 'glav', .05, .03)
def i_edge():
    ball((.52, .5, .24), .17, 'gred', 16); ring((.52, .5, .24), .26, .025, 'gred', 24, 6)
    for k, r in enumerate((.62, .8, .98)): ring((.52, .5, .2), r, .032 - k * .006, 'gcy', 40, 6, arc=1.7, start=math.pi * .96)
    b = [plate([(0, .7), (.12, .1), (.5, -.3), (.46, -.46), (.12, -.28), (0, -.4), (-.12, -.28), (-.46, -.46), (-.5, -.3), (-.12, .1)], .1, .42, 'white', .05, 'glow', .035, .025, .015)]; [o.data.transform(Matrix.Translation((-.3, -.36, 0)) @ Matrix.Rotation(.5, 4, 'Z')) for o in b]
def i_blast():
    ball((0, 0, .2), .3, 'gorg', 16)
    for k in range(8): a = TAU * k / 8; r = 1.0 if k % 2 == 0 else .82; b = plate([(-.13, .4), (.13, .4), (.2, .56), (0, r), (-.2, .56)], .04, .32, 'orange' if k % 2 == 0 else 'redd', .035, 'gyel', .03, .025, .012, .015); rz(b, a)
def i_amp():
    ball((0, 0, .26), .27, 'gcy', 20); ring((0, 0, .18), .5, .06, 'white', 48, 8); ring((0, 0, .12), .74, .05, 'glow', 48, 8); ring((0, 0, .04), .95, .05, 'cyan', 48, 8)
    for k in range(4): b = box((0, .72, .2), (.16, .42, .16), 'cyan', .03); rz(b, TAU * k / 4 + TAU / 8)
def coin_at(x, y, z, r=.5, rot=(0, 0, 0)):
    o = [cyl((0, 0, 0), r, r * .24, 'gold', 'Z', 36, .03), ring((0, 0, r * .12), r * .86, r * .07, 'gold', 40, 8)]; st = [(0, r * .6), (r * .4, 0), (0, -r * .6), (-r * .4, 0)]; o.append(plate(st, r * .1, r * .27, 'goldd', r * .1, 'gyel', r * .07, r * .05, .01)); M = Matrix.Translation((x, y, z)) @ kit._rot(rot); [q.data.transform(M) for q in o]
def i_greed():
    for k in range(4): coin_at(.36 + (k % 2) * .03, -.36, .1 + k * .13, .44)
    for k in range(2): coin_at(-.4, -.3 - (k % 2) * .03, .1 + k * .13, .44)
    coin_at(-.06, .3, .5, .54, (.5, .1, 0))
def i_luck():
    o = [box((0, 0, 0), (1.05, 1.05, 1.05), 'violet', .12, seg=3)]; pip = lambda c, n: o.append(cyl(c, .11, .04, 'gyel', {0: 'X', 1: 'Y', 2: 'Z'}[n], 16, 0))
    for x, y in ((-.28, -.28), (.28, .28), (0, 0), (-.28, .28), (.28, -.28)): pip((x, y, .53), 2)
    for x, z in ((-.25, .25), (0, 0), (.25, -.25)): pip((x, -.53, z), 1)
    for y, z in ((-.24, .24), (.24, -.24)): pip((.53, y, z), 0)
    M = Matrix.Translation((0, 0, .3)) @ kit._rot((-.15, .1, .62)); [q.data.transform(M) for q in o]
def i_overdrive():
    for k in range(10): b = box((0, .86, .1), (.24, .3, .3), 'goldd', .03); rz(b, TAU * k / 10)
    ring((0, 0, .1), .68, .16, 'gold', 48, 8); ring((0, 0, .24), .62, .03, 'gred', 48, 6); cyl((0, 0, .02), .6, .2, 'redd', 'Z', 40, .02); plate(bolt_shape(.62), .12, .44, 'gwht', .04, bev=.015)
def i_phoenix():
    for k, (L, a) in enumerate(((1.0, .95), (.92, .55), (.76, .15))): b = blade([(.1, -.1, .2), (.1 + L * .5 * math.cos(a), -.1 + L * .62 * math.sin(a) + .08, .26), (.08 + L * math.cos(a), -.1 + L * 1.05 * math.sin(a), .2)], lambda t: .17 * (1 - t) ** .7 + .015, lambda t: .12 * (1 - t) + .015, 'orange' if k % 2 == 0 else 'red', 'gyel'); mirror(b)
    plate([(0, .62), (.17, .2), (.12, -.3), (0, -.9), (-.12, -.3), (-.17, .2)], .1, .48, 'gold', .06, 'gorg', .04, .03, .015); ball((0, .12, .48), (.09, .14, .07), 'gwht', 12); s = blade([(.06, -.3, .2), (.24, -.62, .2), (.2, -.98, .16)], lambda t: .09 * (1 - t) + .01, lambda t: .08 * (1 - t) + .01, 'red', 'gorg'); mirror(s)
def i_crate(): foes.crate(); o = bpy.data.objects['crate']; o.data.transform(Matrix.Rotation(.6, 4, 'Z') @ Matrix.Scale(1.45, 4)); o.location.z = .3; kit._parts.append(o)
def i_coin(): coin_at(0, 0, .2, .92, (.12, .1, 0))
def i_gem():
    o = [cyl((0, 0, .42), .52, .84, 'cry2', 'Z', 6, .02, .02), cyl((0, 0, -.42), .52, .84, 'cry2', 'Z', 6, .02, .02, (math.pi, 0, 0)), ring((0, 0, 0), .53, .04, 'glow', 6, 6)]; M = Matrix.Rotation(-1.05, 4, 'X') @ Matrix.Rotation(.3, 4, 'Z'); [q.data.transform(M) for q in o]
ICONS = [i_pulse, i_spread, i_laser, i_rail, i_orbit, i_homing, i_rapid, i_power, i_thr, i_mag, i_hull, i_crit, i_regen, i_barrier, i_edge, i_blast, i_amp, i_greed, i_luck, i_overdrive, i_phoenix, i_crate, i_coin, i_gem]
which = sys.argv[sys.argv.index('--') + 3:] or [str(i) for i in range(len(ICONS))]
for i in map(int, which):
    reset(P); f = ICONS[i]; f(); finish('icon'); world((.05, .06, .09)); cam = stage((256, 256), samples=96)
    lamps = [lamp((-2.4, 1.2, 4.2), 0xfff2de, 420, 1.6), lamp((3, 1.6, 1.4), 0x9fd0ff, 300, 1.4), lamp((-2.6, -2.4, 1.2), 0xb48cff, 150, 1.6), lamp((.6, -3, 3), 0xffffff, 130, 2.4)]
    cam.data.lens = 85; t = Vector((0, -.02, .16)); cam.location = t + Vector((0, -math.sin(.52), math.cos(.52))) * 6.0; cam.rotation_euler = (t - cam.location).to_track_quat('-Z', 'Y').to_euler(); shoot(f'{out}/{i:02d}', lamps, 5)
print('ICONS done')
