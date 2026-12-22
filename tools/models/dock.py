# 전장 양옆의 정거장 외벽 한 칸(길이 12)과 떠다니는 운석. 왼쪽 벽은 같은 칸을 반 바퀴 돌려 쓴다.
from kit import *

P = {'mech': (0x141b2a, 0, 2), 'steel': (0x6c7a94, 0, 1.4), 'deck': (0x2f4059, 0, 1), 'deckd': (0x182336, 0, 1.4), 'hullb': (0x3f5878, 0, .8), 'rust': (0x8a5a3c, 0, 1.4), 'haz': (0xd89a24, 0, 2, 1), 'bone': (0xb9c2cf, 0, 1.6),
     'rock': (0x59617c, 0, .02), 'gcy': (0x46d8ff, 1), 'gwin': (0xffc27a, 1), 'gred': (0xff4a36, 1), 'gorg': (0xff9448, 1)}


# (x, z) 단면을 길이 방향으로 잇는다
def beam(prof, y0, y1, m, cuts=1, panel=None, inset=.08, depth=-.05, bev=.03, pick=None):
    bm = bmesh.new(); n = len(prof); rows = [[bm.verts.new((x, y0 + (y1 - y0) * i / cuts, z)) for x, z in prof] for i in range(cuts + 1)]; sides = []
    for A, B in zip(rows, rows[1:]):
        for j in range(n): sides.append((j, bm.faces.new((A[j], A[(j + 1) % n], B[(j + 1) % n], B[j]))))
    bm.faces.new(rows[0]); bm.faces.new(rows[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); mats = [m]
    if panel:
        mats.append(panel); fs = [f for j, f in sides if j in pick]
        bmesh.ops.inset_individual(bm, faces=fs, thickness=inset, depth=depth, use_even_offset=True)
        for f in fs: f.material_index = 1
    return _obj_(bm, mats, bev)


def _obj_(bm, mats, bev):
    import kit
    return kit._obj(bm, mats, bev)


def wall():
    # 안쪽(-x)이 전장을 향한다. 경사면에 창과 유도등, 위에는 격납 갑판과 배관이 놓인다.
    beam([(-1.3, -1.5), (1.7, -1.5), (1.7, .1), (1.2, .42), (-1.02, .42), (-1.62, -.12), (-1.62, -.62)], -6, 6, 'hullb', 6, 'deckd', .1, -.06, 0, (5, 3))
    for i in range(3):
        y = -4 + i * 4
        plate([(-.86, y - 1.72), (.62, y - 1.72), (.62, y + 1.72), (-.86, y + 1.72)], .4, .58, 'deck', .1, 'mech', .16, .06, .02, .05)
        for s in (-1, 1): box((-.1, y + s * 1.86, .47), (2.1, .13, .16), 'steel', 0)
        # 갑판 위 유도 화살과 해치
        for k in range(3): box((-.62, y - .9 + k * .9, .585), (.09, .46, .025), 'gcy', 0)
        cyl((.16, y + (.72 if i != 1 else -1.1), .6), .42, .1, 'steel', 'Z', 12, 0, caps='mech')
        # 경사면 갈빗대와 창
        for s in (-1.9, -.65, .65): box((-1.36, y + s, .13), (.16, .2, .86), 'steel', 0, (0, .84, 0))
        for k in range(4): box((-1.655, y - 1.3 + k * .62 + (.42 if k > 1 else 0), -.36), (.05, .34, .13), 'gwin', 0)
    # 안쪽 난간을 따라 이어지는 빛. 끊어진 마디가 속도를 읽게 한다.
    for i in range(6): box((-1.03, -5 + i * 2, .47), (.085, 1.62, .085), 'gcy', 0)
    # 바깥 배관 두 줄과 고정쇠
    for x, r, m in ((.88, .11, 'bone'), (1.14, .075, 'rust')): tube([(x, -6, .52), (x, 6, .52)], r, m, 7)
    for i in range(6): box((1.0, -5.2 + i * 2.08, .5), (.56, .17, .3), 'mech', 0)
    greeble(.78, 1.35, -5.8, -1.6, .55, 5, 5, 'steel', .22); greeble(.78, 1.35, 1.8, 5.8, .55, 5, 9, 'steel', .22); greeble(-.7, .5, -5.4, 5.4, .55, 6, 3, 'deckd', .14)
    return finish('wall')


def tower():
    # 관제탑
    plate([(-.72, -.95), (.72, -.95), (.95, -.5), (.95, .5), (.72, .95), (-.72, .95), (-.95, .5), (-.95, -.5)], .5, .86, 'steel', .1, bev=.02)
    box((0, 0, .9), (1.72, 1.72, .1), 'haz', .015)
    plate([(-.56, -.78), (.56, -.78), (.76, -.4), (.76, .4), (.56, .78), (-.56, .78), (-.76, .4), (-.76, -.4)], .9, 1.7, 'hullb', .16, bev=.03)
    for s in (-1, 1): box((0, s * .7, 1.3), (.8, .1, .2), 'gwin', 0, (s * .2, 0, 0)); box((s * .69, 0, 1.3), (.1, .62, .2), 'gwin', 0, (0, -s * .2, 0))
    cyl((0, 0, 1.78), .44, .16, 'steel', 'Z', 12, .02); box((-.06, 0, 1.92), (.7, .2, .14), 'gorg', 0)
    cyl((.34, .3, 2.55), .035, 1.5, 'bone', 'Z', 6, 0); cyl((.34, .3, 3.32), .07, .13, 'gred', 'Z', 8, 0); box((.34, .3, 2.75), (.5, .03, .03), 'bone', 0); box((.34, .3, 2.98), (.3, .03, .03), 'bone', 0)
    # 접시 안테나
    d = [cyl((0, 0, .06), .36, .16, 'bone', 'Z', 14, .01, .16), cyl((0, 0, .18), .02, .24, 'steel', 'Z', 5, 0), ball((0, 0, .32), .045, 'gred', 6)]
    for o in d: place(o, (-.32, -.3, 2.04), (.7, -.5, .3))
    # 바깥으로 뻗은 크레인. 위에서 볼 때 격자가 보인다.
    a = []
    for s in (-1, 1): a.append(box((2.7, s * .28, .1), (4.4, .1, .13), 'steel', .012))
    for i in range(7):
        x = .8 + i * .58; a.append(box((x, 0, .1), (.07, .56, .08), 'steel', 0)); a.append(box((x + .29, 0, .1), (.72, .05, .05), 'mech', 0, (0, 0, .74 if i % 2 else -.74)))
    a += [box((4.75, 0, .06), (.62, .86, .36), 'haz', .025), box((4.75, 0, .27), (.34, .4, .08), 'mech', .01), cyl((4.75, 0, -.4), .05, .8, 'mech', 'Z', 6, 0), box((4.75, 0, -.86), (.5, .5, .22), 'rust', .02), box((5.09, 0, .1), (.05, .5, .1), 'gred', 0)]
    for o in a: place(o, (0, .1, .62), (0, 0, .42))
    return finish('tower')


def depot():
    # 연료 탱크와 화물 상자, 갑판을 비추는 등대
    for s, m in ((-1, 'bone'), (1, 'hullb')):
        y = s * .62 - .5; cyl((.12, y, 1.02), .44, 1.5, m, 'X', 16, .05)
        for x in (-.42, .12, .66): cyl((x, y, 1.02), .465, .09, 'steel', 'X', 16, .01)
        for x in (-.3, .54): box((x, y, .66), (.16, .7, .24), 'mech', .015)
        box((-.69, y, 1.02), (.06, .3, .3), 'haz', .01); box((-.725, y, 1.02), (.02, .12, .12), 'gorg', 0)
    tube([(.92, -1.1, .7), (1.05, -1.1, 1.3), (1.05, .1, 1.3), (.92, .12, .7)], .06, 'rust', 6)
    for x, y, z, m in ((-.28, 1.35, .84, 'haz'), (.52, 1.3, .84, 'rust'), (-.24, 2.15, .84, 'deck'), (.5, 2.12, .84, 'hullb'), (.1, 1.7, 1.36, 'deckd')):
        box((x, y, z), (.7, .68, .5), m, .03)
        for k in (-.2, 0, .2): box((x + k, y, z + .02), (.05, .72, .48), 'mech', 0)
    cyl((.2, 2.95, .72), .2, .4, 'steel', 'Z', 10, .02); cyl((.2, 2.95, 1.6), .05, 1.6, 'steel', 'Z', 6, 0); box((-.06, 2.95, 2.38), (.7, .16, .12), 'mech', .01); box((-.2, 2.95, 2.31), (.36, .11, .04), 'gwin', 0); cyl((.2, 2.95, 2.5), .06, .12, 'gred', 'Z', 6, 0)
    # 뒤쪽 난간 밖으로 나온 방열판
    for k in range(4): box((2.35, -1.5 + k * .95, .1), (1.5, .72, .07), 'deck', .012); box((2.35, -1.5 + k * .95, .15), (1.36, .05, .04), 'steel', 0); box((3.12, -1.5 + k * .95, .12), (.06, .74, .12), 'rust', 0)
    box((1.62, -.08, .08), (.16, 3.7, .2), 'steel', .02)
    return finish('depot')


def rock(k, seed, squash):
    from mathutils import noise
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1); R = random.Random(seed); off = Vector((seed * 7.3, seed * 1.9, seed * 3.1))
    pits = [(Vector((R.gauss(0, 1), R.gauss(0, 1), R.gauss(0, 1))).normalized(), R.uniform(.22, .5)) for _ in range(9)]
    for v in bm.verts:
        n = v.co.normalized(); d = 1 + .42 * noise.noise(n * 1.1 + off) + .2 * abs(noise.noise(n * 2.6 + off)) + .07 * noise.noise(n * 7 + off)
        for c, w in pits:
            q = (n - c).length / w
            if q < 1.25: d += -.17 * w * 2 * (1 - q * q) if q < 1 else .05 * (1.25 - q) * 4
        v.co = Vector((n.x * squash[0], n.y * squash[1], n.z * squash[2])) * d
    o = _obj_(bm, ['rock'], 0); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = .13
    return finish(k)


def dock():
    parts = {'wall': wall(), 'tower': tower(), 'depot': depot()}
    for i, q in enumerate([(1, .78, .7), (.72, 1.05, .8), (.9, .9, .62)]): parts['rock%d' % i] = rock('rock%d' % i, 11 + i * 5, q)
    for i, o in enumerate(parts.values()): o.location = (i * 14, 0, 0)
    return parts, {}


SETS = {'dock': dock}
