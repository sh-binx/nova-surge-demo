# 항로 끝의 문 렌더: blender -b -P door.py -- <출력 폴더> [한 변 픽셀]
# 열린 틀과 닫는 조각 여덟을 같은 카메라로 따로 그린다. 화면에서는 버틴 횟수만큼 조각 그림을 부채꼴로 드러낸다.
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
arg = sys.argv[sys.argv.index('--') + 1:]
out, size = arg[0], int(arg[1]) if len(arg) > 1 else 1040
sys.argv = sys.argv[:sys.argv.index('--')] + ['--', out, 'icons']   # studio 의 조명과 촬영 함수만 쓴다
import kit; from kit import *
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'studio.py')).read().split("if name in bosses.BOSSES:")[0]
exec(compile(src, 'studio.py', 'exec'))
PAL = {'main': (0x34406a, 0), 'light': (0xa9b6d8, 0), 'dark': (0x141a30, 0), 'steel': (0x59657f, 0), 'mech': (0x2a3146, 0), 'gold': (0xd8a95a, 0), 'glow': (0xffa94a, 1), 'cold': (0x7fd8ff, 1), 'red': (0xa8402c, 0)}
A = TAU / 8


def polar(r, a): return (math.sin(a) * r, math.cos(a) * r)


def wedge(r0, r1, half, n=4):   # 바깥은 둥글고 안쪽은 뾰족한 조각
    return [polar(r1, -half + 2 * half * i / n) for i in range(n + 1)] + [polar(r0, half * .6), polar(r0, -half * .6)]


def frame():
    reset(PAL)
    ring((0, 0, 0), 3.72, .42, 'main', 64, 10); ring((0, 0, .34), 3.72, .13, 'light', 64, 8); ring((0, 0, .1), 3.24, .09, 'gold', 64, 8); ring((0, 0, .2), 3.17, .035, 'glow', 96, 6); ring((0, 0, -.1), 4.2, .12, 'dark', 64, 8)
    o = [plate([(-.62, 3.3), (-.46, 4.55), (.46, 4.55), (.62, 3.3), (.3, 3.12), (-.3, 3.12)], .12, .74, 'main', .12, 'glow', .1, .04), plate([(-.3, 3.5), (-.24, 4.2), (.24, 4.2), (.3, 3.5)], .7, .98, 'light', .07, 'gold', .06, .025), box((0, 4.62, .3), (.6, .22, .5), 'gold', .05), cyl((.4, 3.52, .78), .07, .1, 'steel', 'Z', 12, .02), cyl((-.4, 3.52, .78), .07, .1, 'steel', 'Z', 12, .02)]
    for k in range(1, 8): spin(o, A * k)
    g = [box(polar(3.72, A * .5) + (.44,), (.5, .34, .22), 'steel', .04, (0, 0, -A * .5)), box(polar(3.74, A * .36) + (.42,), (.2, .3, .2), 'mech', .03, (0, 0, -A * .36)), box(polar(3.74, A * .64) + (.42,), (.2, .3, .2), 'mech', .03, (0, 0, -A * .64)), cyl(polar(4.18, A * .5) + (.1,), .16, .34, 'gold', 'Z', 16, .03)]
    for k in range(1, 8): spin(g, A * k)
    finish('frame')


def leaves():
    reset(PAL)
    c, h = A / 2, A / 2 - .012
    turn = lambda pts: [(x * math.cos(c) + y * math.sin(c), -x * math.sin(c) + y * math.cos(c)) for x, y in pts]
    o = [plate(turn(wedge(.1, 3.14, h, 6)), -.12, .2, 'main', .07, 'cold', .05, .03),
         plate(turn(wedge(1.02, 2.9, h * .78, 5)), .16, .4, 'mech', .09, 'gold', .07, .03)]
    # 겹쳐 내려온 철판 세 줄. 안쪽일수록 좁다.
    for r, w in ((2.52, .8), (2.06, .62), (1.6, .44)): x, y = polar(r, c); o.append(box((x, y, .44), (w * 1.9, .3, .2), 'steel', .05, (0, 0, -c))); o.append(box((x, y, .56), (w * 1.5, .06, .04), 'cold', .01, (0, 0, -c)))
    for r, s in ((2.98, .2), (2.98, -.2)): x, y = polar(r, c + s); o.append(cyl((x, y, .24), .06, .1, 'light', 'Z', 12, .02))
    x, y = polar(.86, c); o.append(box((x, y, .24), (.26, .42, .12), 'gold', .03, (0, 0, -c)))
    for k in range(1, 8): spin(o, -A * k)
    finish('leaves')


def light():
    return [lamp((-5.5, 6.5, 8), 0xfff0dc, 1900, 4), lamp((7, -2, 3), 0xff9a3c, 1500, 4), lamp((-7, -5, 2.4), 0x5a8cff, 1500, 4), lamp((0, 0, 11), 0xcfe0ff, 420, 7)]


for name, build in (('door', frame), ('door-shut', leaves)):
    build(); world((.012, .016, .03)); cam = stage((size, size), samples=128); lamps = light()
    cam.data.lens = 60; cam.location = (0, 0, 17.4); cam.rotation_euler = (0, 0, 0); shoot(f'{out}/{name}', lamps, size // 60); print('SHOT', name)
