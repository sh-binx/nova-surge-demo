# 일반 적과 획득물. 한 장의 질감을 나눠 쓰므로 색 이름을 모두 한 표에 둔다.
from kit import *

P = {'mech': (0x141825, 0, 2), 'steel': (0x66728c, 0, 2), 'dark': (0x2a1a33, 0, 2), 'bone': (0xe6dccb, 0, 2), 'navy': (0x25345a, 0, 2),
     'mag': (0xc22a72, 0, 2), 'magd': (0x6a1746, 0, 2), 'red': (0xcf3a22, 0, 2), 'redd': (0x64190f, 0, 2), 'org': (0xe0702a, 0, 2), 'orgd': (0x74330f, 0, 2),
     'amb': (0xd99322, 0, 2), 'ambd': (0x6d4810, 0, 2), 'vio': (0x7a45cf, 0, 2), 'viod': (0x37206b, 0, 2), 'grn': (0x3f8a3a, 0, 1), 'grnd': (0x1c3f20, 0, 1), 'crim': (0xb52a50, 0, 2),
     'gold': (0xf2b63a, 0, 1), 'goldd': (0xa86a14, 0, 1), 'haz': (0xe8a820, 0, 2, 1), 'teal': (0x1c6f86, 0, 2), 'cry': (0x35c8f0, 0, .2), 'blade': (0x9a6be8, 0, 2),
     'gmag': (0xff3d9a, 1), 'gred': (0xff5236, 1), 'gorg': (0xff8a3d, 1), 'gamb': (0xffb52e, 1), 'gvio': (0xb06bff, 1), 'ggrn': (0x7dff5a, 1), 'gcy': (0x3fe4ff, 1), 'gwht': (0xfff0c8, 1), 'glav': (0xb9a8ff, 1)}


def taper(a, b, k=.8): return (lambda t: a * (1 - t) ** k + b)


def chaff():
    hull([(-.72, .03, .03, -.02, .5), (-.35, .13, .15, -.08, .55), (.12, .19, .2, -.1, .55), (.46, .12, .12, -.07, .5)], 'mag', 'magd', .025, -.015, .012)
    w = plate([(.12, -.18), (.34, -.02), (.62, .5), (.42, .42), (.12, .34)], -.04, .07, 'magd', .03, 'gmag', .04, .02, .01, .015); mirror(w)
    b = blade([(.14, -.3, .04), (.4, -.12, .08), (.68, .56, .05)], lambda t: .06 * (1 - t) + .01, lambda t: .05 * (1 - t) + .008, 'mag'); mirror(b)
    box((0, .02, .2), (.05, .42, .05), 'gmag', 0); cyl((0, .5, .02), .08, .08, 'gwht', 'Y', 8, 0)
    return {'chaff': finish('chaff')}


def drone():
    cyl((0, 0, 0), .42, .26, 'mag', 'Z', 6, .035, .33, (0, 0, TAU / 12)); cyl((0, 0, -.14), .34, .12, 'mech', 'Z', 6, .02, .42, (0, 0, TAU / 12)); ring((0, 0, .13), .3, .035, 'magd', 24, 6)
    ball((0, -.08, .13), (.18, .18, .13), 'gmag', 12); box((0, .24, .16), (.24, .16, .08), 'magd', .02)
    a = box((.46, .02, .0), (.2, .14, .1), 'steel', .02); b = box((.63, -.04, 0), (.17, .66, .2), 'magd', .035); c = box((.63, -.04, .11), (.08, .5, .05), 'mag', .015)
    d = cyl((.63, -.4, 0), .07, .16, 'mech', 'Y', 8, .01); e = cyl((.63, -.485, 0), .045, .02, 'gmag', 'Y', 8, 0); f = cyl((.63, .31, 0), .06, .06, 'gmag', 'Y', 8, 0); mirror(a, b, c, d, e, f)
    return {'drone': finish('drone')}


def lancer():
    hull([(-1.15, .02, .03, -.02, .5), (-.5, .12, .15, -.08, .55), (.15, .2, .22, -.11, .55), (.62, .13, .13, -.08, .5)], 'red', 'redd', .025, -.015, .012)
    w = plate([(.14, .0), (.36, .22), (.62, .76), (.4, .68), (.13, .54)], -.03, .07, 'redd', .025, 'gred', .035, .018, .01, .012); mirror(w)
    f = blade([(.12, -.42, .02), (.28, -.62, .03), (.2, -1.0, .02)], lambda t: .05 * (1 - t) + .008, lambda t: .04 * (1 - t) + .006, 'bone'); mirror(f)
    f = blade([(.14, .4, .12), (.22, .62, .26), (.26, .84, .42)], lambda t: .08 * (1 - t) + .01, lambda t: .03 * (1 - t) + .006, 'red', 'gred'); mirror(f)
    box((0, -.15, .2), (.045, .7, .04), 'gred', 0); cyl((0, .66, .01), .09, .08, 'gwht', 'Y', 8, 0)
    return {'lancer': finish('lancer')}


def big():
    cyl((0, 0, -.1), .92, .5, 'viod', 'Z', 8, .06, .74); cyl((0, 0, -.4), .5, .3, 'mech', 'Z', 8, .04, .8)
    for i in range(4):
        a = TAU * i / 4 + TAU / 8
        o = [plate([(-.36, -.48), (.36, -.48), (.46, -.86), (.22, -1.22), (-.22, -1.22), (-.46, -.86)], .02, .4, 'vio', .07, 'gvio', .08, .03, .02, .025), box((0, -1.12, -.02), (.3, .34, .3), 'steel', .03), cyl((0, -1.32, -.02), .09, .16, 'mech', 'Y', 8, .01), cyl((0, -1.41, -.02), .06, .02, 'gvio', 'Y', 8, 0)]
        for q in o: q.data.transform(Matrix.Rotation(a, 4, 'Z'))
    ring((0, 0, .24), .44, .06, 'steel', 24, 6)
    return {'big': finish('big')}


def stinger():
    hull([(-.7, .03, .04, -.03, .5), (-.3, .2, .24, -.14, .55), (.2, .24, .26, -.15, .55), (.5, .1, .1, -.08, .5)], 'mag', 'magd', .03, -.02, .015)
    b = blade([(.2, .1, .02), (.42, -.12, .05), (.46, -.44, .04)], lambda t: .11 * (1 - t) + .01, lambda t: .08 * (1 - t) + .01, 'bone', 'gmag'); mirror(b)
    ball((0, -.12, .2), (.1, .16, .09), 'gmag', 10); body = finish('stinger')
    ring((0, 0, 0), .68, .055, 'magd', 32, 6)
    for i in range(6): a = TAU * i / 6; box((math.cos(a) * .7, math.sin(a) * .7, 0), (.12, .26, .15), 'mag', .02, (0, 0, a)); box((math.cos(a) * .7, math.sin(a) * .7, .08), (.05, .16, .03), 'gmag', 0, (0, 0, a))
    return {'stinger': body, 'stinger_ring': finish('stinger_ring')}


def diver():
    hull([(-.8, .03, .04, -.03, .5), (-.3, .16, .19, -.1, .55), (.2, .22, .23, -.12, .55), (.5, .16, .14, -.09, .5)], 'org', 'orgd', .03, -.018, .012)
    w = plate([(.14, -.28), (.42, .0), (.78, .38), (.72, .54), (.4, .42), (.14, .44)], -.05, .08, 'org', .035, 'gorg', .05, .02, .012, .015); mirror(w)
    c = [cyl((.3, .4, .06), .1, .3, 'mech', 'Y', 10, .012), cyl((.3, .56, .06), .075, .03, 'gwht', 'Y', 10, 0), box((.3, .2, .12), (.13, .28, .06), 'orgd', .02)]; mirror(c)
    ball((0, -.22, .17), (.07, .16, .06), 'gorg', 10)
    return {'diver': finish('diver')}


def splitter():
    for i in range(3):
        a = TAU * i / 3
        o = [plate([(0, -.86), (.26, -.52), (.3, -.2), (.1, -.06), (-.1, -.06), (-.3, -.2), (-.26, -.52)], -.14, .22, 'vio', .06, 'gvio', .06, .025, .018, .02), box((.18, -.12, .0), (.1, .16, .2), 'steel', .02), box((-.18, -.12, .0), (.1, .16, .2), 'steel', .02)]
        for q in o: q.data.transform(Matrix.Rotation(a, 4, 'Z'))
    ball((0, 0, .06), .17, 'gvio', 12)
    return {'splitter': finish('splitter')}


def weaver():
    w = plate([(0, -.34), (.3, -.22), (.86, .3), (.78, .4), (.32, .2), (0, .26)], -.04, .12, 'red', .04, 'gred', .045, .02, .012, .015); mirror(w)
    hull([(-.42, .05, .06, -.04, .5), (-.1, .14, .18, -.08, .55), (.3, .1, .12, -.07, .5)], 'bone', 'redd', .02, -.012, .01)
    c = [cyl((.42, .18, .04), .06, .22, 'mech', 'Y', 8, .01), cyl((.42, .3, .04), .04, .02, 'gred', 'Y', 8, 0)]; mirror(c); ball((0, -.16, .13), (.05, .1, .05), 'gred', 8)
    return {'weaver': finish('weaver')}


def bomber():
    ball((0, .06, 0), (.62, .56, .4), 'amb', 16); ring((0, .06, .02), .62, .07, 'ambd', 28, 6); cyl((0, .1, .38), .26, .12, 'steel', 'Z', 12, .02, caps='gamb')
    for i in range(6): a = TAU * i / 6; box((math.cos(a) * .55, .06 + math.sin(a) * .5, .16), (.1, .24, .18), 'ambd', .02, (0, 0, a))
    a = box((.5, -.3, -.02), (.12, .46, .16), 'steel', .03); mirror(a); ball((0, -.56, -.02), .27, 'redd', 14); ring((0, -.56, -.02), .27, .035, 'gred', 20, 6); cyl((0, -.8, -.02), .09, .08, 'gred', 'Y', 10, 0)
    return {'bomber': finish('bomber')}


def shielded():
    hull([(-.62, .3, .22, -.16, .7), (-.2, .5, .38, -.24, .68), (.35, .48, .4, -.24, .66), (.72, .28, .24, -.16, .6)], 'crim', 'dark', .04, -.03, .02)
    a = plate([(.36, -.62), (.76, -.42), (.86, .2), (.6, .5), (.44, .1)], -.1, .24, 'crim', .05, 'gcy', .06, .025, .015, .02); mirror(a)
    c = cannon((.24, -.68, .0), .07, .42, 'mech', 'steel', 'gred', 8); mirror(c); e = [cyl((.18, .74, .02), .11, .1, 'gred', 'Y', 10, .01)]; mirror(e); box((0, .1, .42), (.2, .4, .1), 'steel', .03); ball((0, -.32, .34), .1, 'gcy', 10)
    return {'shielded': finish('shielded')}


def mine():
    ball((0, 0, 0), .3, 'ambd', 14); ring((0, 0, 0), .3, .04, 'gred', 20, 6)
    for v in [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (.7, .7, .2), (-.7, .7, .2), (.7, -.7, .2), (-.7, -.7, .2)]:
        d = Vector(v).normalized(); r = d.to_track_quat('Z', 'Y').to_euler(); cyl(d * .36, .055, .16, 'steel', 'Z', 8, .01, .03, tuple(r))
    cyl((0, 0, .27), .1, .06, 'gamb', 'Z', 10, 0); body = finish('mine'); ring((0, 0, 0), .5, .035, 'haz', 28, 6)
    for i in range(3): a = TAU * i / 3; box((math.cos(a) * .5, math.sin(a) * .5, 0), (.1, .16, .1), 'gred', .01, (0, 0, a))
    return {'mine': body, 'mine_ring': finish('mine_ring')}


def turret():
    cyl((0, 0, -.12), .84, .22, 'ambd', 'Z', 8, .04, .74); cyl((0, 0, .1), .56, .3, 'amb', 'Z', 12, .05, .42); ring((0, 0, .02), .6, .05, 'steel', 28, 6)
    for i in range(4): a = TAU * i / 4 + TAU / 8; box((math.cos(a) * .72, math.sin(a) * .72, -.02), (.26, .3, .2), 'steel', .04, (0, 0, a)); box((math.cos(a) * .72, math.sin(a) * .72, .1), (.1, .14, .04), 'gamb', 0, (0, 0, a))
    c = cannon((.15, -.62, .16), .085, .78, 'mech', 'bone', 'gamb', 10); mirror(c); box((0, -.24, .2), (.46, .3, .2), 'steel', .04); cyl((0, .1, .28), .16, .1, 'gamb', 'Z', 12, 0)
    return {'turret': finish('turret')}


def scout():
    hull([(-.5, .06, .07, -.05, .5), (-.15, .17, .2, -.1, .55), (.25, .19, .2, -.11, .55), (.45, .1, .1, -.07, .5)], 'amb', 'ambd', .025, -.016, .012)
    w = plate([(.14, -.1), (.34, .04), (.56, .36), (.4, .44), (.14, .36)], -.03, .08, 'ambd', .03, 'gamb', .04, .02, .01, .015); mirror(w)
    cannon((0, -.62, .02), .07, .5, 'mech', 'bone', 'gamb', 10); ball((0, -.02, .18), (.07, .12, .06), 'gamb', 10); cyl((0, .47, .01), .07, .05, 'gamb', 'Y', 8, 0)
    return {'scout': finish('scout')}


def crab():
    b = ball((0, .06, .02), (.66, .46, .28), 'org', 16); ring((0, .06, 0), .6, .06, 'orgd', 24, 6)
    p = plate([(-.3, -.22), (.3, -.22), (.42, .1), (.24, .42), (-.24, .42), (-.42, .1)], .2, .36, 'orgd', .05, 'gorg', .05, .022, .015); e = ball((.16, -.32, .16), .08, 'gorg', 8); mirror(e)
    a = tube([(.5, -.1, .04), (.82, -.2, .1), (.88, -.42, .06)], .08, 'steel'); c = blade([(.86, -.38, .05), (1.08, -.66, .07), (.96, -1.02, .04)], lambda t: .17 * (1 - t) ** .7 + .012, lambda t: .12 * (1 - t) + .01, 'org', 'gorg'); d = blade([(.8, -.42, .05), (.7, -.66, .06), (.8, -.94, .03)], lambda t: .1 * (1 - t) + .01, lambda t: .08 * (1 - t) + .01, 'org'); mirror(a, c, d)
    for y in (.02, .24, .44): mirror(tube([(.5, y, 0), (.84, y + .1, .14), (1.0, y + .24, -.12)], [.06, .05, .015], 'orgd', 6))
    return {'crab': finish('crab')}


def worm():
    ball((0, 0, 0), (.44, .46, .36), 'grn', 14); ring((0, .12, 0), .4, .09, 'grnd', 22, 6, (math.pi / 2 * .0, 0, 0)); j = blade([(.18, -.34, 0), (.34, -.56, .02), (.16, -.8, 0)], lambda t: .11 * (1 - t) + .01, lambda t: .09 * (1 - t) + .01, 'bone'); mirror(j)
    e = ball((.17, -.28, .2), .085, 'ggrn', 8); mirror(e); 
    for i in range(3): blade([(0, .02 + i * .13, .3), (0, .1 + i * .13, .42), (0, .22 + i * .13, .5 - i * .04)], lambda t: .08 * (1 - t) + .01, lambda t: .06 * (1 - t) + .01, 'bone')
    head = finish('worm'); ball((0, 0, 0), (.4, .38, .32), 'grn', 12); ring((0, 0, 0), .37, .07, 'grnd', 20, 6); ball((0, 0, .28), (.13, .13, .07), 'ggrn', 10)
    s = blade([(.32, 0, .06), (.5, .06, .1), (.64, .2, .04)], lambda t: .08 * (1 - t) + .01, lambda t: .06 * (1 - t) + .01, 'bone'); mirror(s)
    return {'worm': head, 'worm_seg': finish('worm_seg')}


def lamprey():
    tube([(0, -.6, 0), (0, -.34, .02), (0, .1, .05), (.0, .5, .02), (0, .95, 0)], [.24, .31, .27, .17, .03], 'vio', 10); ring((0, -.62, 0), .24, .06, 'viod', 20, 6, (math.pi / 2, 0, 0)); cyl((0, -.6, 0), .18, .06, 'gvio', 'Y', 12, 0)
    for i in range(6): a = TAU * i / 6; blade([(math.cos(a) * .24, -.62, math.sin(a) * .24), (math.cos(a) * .22, -.76, math.sin(a) * .22), (math.cos(a) * .1, -.9, math.sin(a) * .1)], lambda t: .05 * (1 - t) + .006, lambda t: .04 * (1 - t) + .006, 'bone')
    f = plate([(.2, -.1), (.52, .16), (.46, .4), (.16, .5)], .0, .06, 'viod', .02, 'gvio', .03, .016, .008, .01); mirror(f)
    for i in range(3): ball((0, -.2 + i * .26, .3 - i * .06), (.06, .09, .05), 'gvio', 8)
    return {'lamprey': finish('lamprey')}


# 획득물
def coin():
    cyl((0, 0, 0), .3, .085, 'gold', 'Y', 28, .02); r = ring((0, 0, 0), .285, .035, 'gold', 28, 6, (math.pi / 2, 0, 0))
    star = [(0, .19), (.125, 0), (0, -.19), (-.125, 0)]   # 화면 곳곳에서 쓰는 화폐 기호 ◆
    for s in (0, math.pi):
        o = plate(star, .035, .08, 'gwht', .03, bev=.006); o.data.transform(Matrix.Rotation(s, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    return {'coin': finish('coin')}


def crate():
    box((0, 0, 0), (.78, .78, .6), 'navy', .05); box((0, 0, 0), (.84, .3, .66), 'haz', .03); 
    for sx in (-1, 1):
        for sy in (-1, 1): box((sx * .36, sy * .36, 0), (.16, .16, .7), 'steel', .03)
    cyl((0, 0, .34), .2, .08, 'steel', 'Z', 16, .02); cyl((0, 0, .39), .13, .05, 'gcy', 'Z', 16, 0); 
    for s in (0, math.pi / 2, math.pi, -math.pi / 2): box((math.sin(s) * .4, -math.cos(s) * .4, .05), (.3, .03, .1), 'gcy', 0, (0, 0, s))
    return {'crate': finish('crate')}


def items():
    out = {}
    plate([(-.12, -.36), (.12, -.36), (.12, -.12), (.36, -.12), (.36, .12), (.12, .12), (.12, .36), (-.12, .36), (-.12, .12), (-.36, .12), (-.36, -.12), (-.12, -.12)], -.12, .14, 'bone', .04, 'ggrn', .035, .03, .02); out['heal'] = finish('heal')
    ring((0, .06, 0), .24, .1, 'teal', 20, 8, arc=math.pi, start=0); a = [box((.24, -.1, 0), (.19, .3, .19), 'teal', .03), box((.24, -.29, 0), (.2, .13, .2), 'bone', .02), box((.24, -.37, 0), (.13, .04, .13), 'gcy', 0)]; mirror(a); out['magnet'] = finish('magnet')
    ball((0, 0, 0), .29, 'redd', 14); ring((0, 0, 0), .29, .05, 'steel', 22, 6); ring((0, 0, 0), .29, .035, 'gred', 22, 6, (math.pi / 2, 0, 0)); cyl((0, 0, .3), .09, .1, 'gred', 'Z', 10, .01); out['bomb'] = finish('bomb')
    plate([(0, -.4), (.3, -.24), (.32, .1), (.18, .3), (0, .38), (-.18, .3), (-.32, .1), (-.3, -.24)], -.09, .1, 'navy', .04, 'glav', .05, .035, .02); cyl((0, -.01, .1), .1, .06, 'glav', 'Z', 6, 0); out['barrier'] = finish('barrier')
    cyl((0, -.0, 0), .09, .42, 'bone', 'Y', 10, .015); cyl((0, .28, 0), .09, .16, 'org', 'B', 10, .005, .01); cyl((0, -.22, 0), .07, .04, 'gorg', 'Y', 10, 0); f = plate([(.07, -.02), (.2, -.2), (.2, -.26), (.07, -.18)], -.015, .015, 'org', .004, bev=.004); mirror(f); out['missile'] = finish('missile')
    return out


def gem():
    # 육각 결정. 면마다 밝기가 달라 회전할 때 반짝인다
    for s in (1, -1): cyl((0, 0, s * .17), .2, .34, 'cry', 'Z', 6, 0, .0, (0 if s > 0 else math.pi, 0, 0))
    ring((0, 0, 0), .2, .022, 'gcy', 6, 4)
    out = {'gem': finish('gem')}
    # 궤도 칼날: 앞뒤로 뾰족한 초승달
    b = blade([(.02, -.62, 0), (-.1, -.3, 0), (-.13, 0, 0), (-.1, .3, 0), (.02, .62, 0)], lambda t: .2 * math.sin(math.pi * min(.98, max(.02, t))) + .012, lambda t: .09 * math.sin(math.pi * min(.98, max(.02, t))) + .01, 'blade', 'gvio')
    cyl((-.1, 0, .05), .09, .1, 'steel', 'Z', 10, .01); cyl((-.1, 0, .11), .055, .03, 'glav', 'Z', 10, 0); out['orb'] = finish('orb')
    return out


FOES = {f.__name__: (lambda f=f: (f(), {})) for f in (chaff, drone, lancer, big, stinger, diver, splitter, weaver, bomber, shielded, mine, turret, scout, crab, worm, lamprey, coin, crate, items, gem)}
