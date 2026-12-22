# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2", "scipy>=1.14", "soundfile>=0.13"]
# ///
"""NOVA SURGE 효과음 묶음을 만든다.

  uv run tools/sounds/make.py            slice/sfx.mp3 와 index.html 의 소리 표를 새로 쓴다
  uv run tools/sounds/make.py --check    지금 파일이 이 제작법과 같은 소리인지 대조한다
  uv run tools/sounds/make.py --out 폴더 [이름…]   낱개 WAV 만 뽑아 듣거나 잰다

음정이 있는 소리는 두 벌을 굽는다. 전투 음악은 내림마단조(D#·A#), 격납고와 보스 음악은 가단조(A·E)다.
"""
import argparse, json, re, subprocess, sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import kit
from kit import *

ROOT = HERE.parents[1]
KEY = {'': 77.782, 'A': 110.0 / 2 ** (0 / 12)}   # 전투는 D#2, 보스·격납고는 A2. 5도는 1.498배
S, TONAL, LOOP = {}, set(), set()


def sound(name, count=1, tonal=False, loop=False):
    def deco(f):
        if tonal: TONAL.add(name)
        if loop: LOOP.add(name)
        for i in range(count): S[name + (str(i) if count > 1 else '')] = (f, i)
        return f
    return deco


def pad(root, sec, attack, decay, top, voices=6, ratios=(1, 1.498, 2, 2.997), hold=0):
    """화음 받침. 낮은 근음과 5도만 써서 밝은 멜로디로 들리지 않게 한다."""
    drift = lambda: 1 + .004 * (wander(sec, 5, 1) - 1).clip(-1, 1) # 줄마다 조금씩 흔들려 한 줄 전자음처럼 굳지 않는다
    x = sum(saw(root * r * drift(), sec, voices, .0085) / (i + 1) ** .5 for i, r in enumerate(ratios)); x = unit(x) + .16 * np.stack([bp(noise(sec, .6), 500, 5200) for _ in (0, 1)], 1); f = curve(sec, [(0, 160), (attack + .01, top), (attack + decay * 1.4, max(220, top * .22)), (sec, 170)])
    return unit(np.stack([svf(x[:, c], f, .75, 'lp') for c in (0, 1)], 1)) * env(sec, attack, decay, hold)[:, None]


def braam(root, sec, attack, decay, top, grit=2.2):
    """극장 예고편의 낮은 금관. 근음 아래위로 겹친 톱니파를 눌러 거칠게 만든다."""
    t = T(sec); f = root * (1 + .012 * np.exp(-t / .09)); x = saw(f, sec, 7, .008) + .8 * saw(f * 1.498, sec, 5, .007) + .7 * saw(f * 2, sec, 5, .009) + .35 * saw(f * .5, sec, 3, .003)
    c = curve(sec, [(0, 240), (attack, top), (attack + decay * .9, top * .4), (sec, 210)]) * wander(sec, 9, .12)
    y = np.stack([svf(x[:, i], c, 1.1, 'lp') for i in (0, 1)], 1); return unit(drive(unit(y), grit)) * env(sec, attack, decay)[:, None]


def whoosh(sec, up, peak, down, q=1.3, at=.5, width=.22, tilt=.5):
    """지나가는 공기. 다가올 때 높고 멀어지며 낮아진다."""
    t = T(sec); f = curve(sec, [(0, up), (at * sec, peak), (sec, down)]); g = np.exp(-((t - at * sec) / (width * sec)) ** 2 / 2)
    return np.stack([svf(noise(sec, tilt), f * (1 + d), q) for d in (-.03, .03)], 1) * (g * wander(sec, 38, .22))[:, None]


def zap(sec, hi, lo, glide, ratio=1.41, index=5, decay=.06):
    """플라스마. 배음이 맞지 않는 변조음이라 삑 소리가 되지 않는다."""
    t = T(sec); f = lo + (hi - lo) * np.exp(-t / glide); m = np.sin(phase(f * ratio) + 2.1); return np.sin(phase(f) + index * np.exp(-t / (glide * 1.6)) * m + .8 * np.sin(phase(f * 2.63))) * np.exp(-t / decay)


# ── 사격과 명중 ──
@sound('shot', 4)
def shot(i, k): # 약실의 압력, 갈라지는 공기, 멀어지는 탄
    p = (1, .955, 1.045, .98)[i]
    return verb(mix(.26, (0, .6, hp(noise(.02), 1500) * np.exp(-T(.02) / .003)), (0, .95, drive(rec('blast', 2.1 * p), 2.4)[:n(.16)] * np.exp(-T(.16) / .032)), (0, .55, drive(rec('strike', 1.05 * p), 2)), (0, .42, thump(.12, 520 * p, 150 * p, .012, .03, 3.4)),
        (.008, .42, unit(whoosh(.2, 3600 * p, 2500 * p, 800, 1.5, .1, .15, .5)))), 'space', .1)[:n(.26)], dict(k=1.9, lo=110, loss=3)


@sound('rail')
def rail(i, k):
    return verb(mix(1.1, (0, .8, hp(noise(.05), 1200) * np.exp(-T(.05) / .007)), (0, .9, drive(rec('blast', 1.35), 2)), (0, .85, thump(.6, 300, 46, .03, .13, 3)), (.001, .5, zap(.5, 5200, 170, .05, 1.52, 7, .11)),
        (.01, .4, unit(crackle(.9, 170, 1400, 8000, .2))), (.02, .38, unit(whoosh(.7, 5200, 2600, 380, 1.1, .12, .2)))), 'space', .34)[:n(1.1)], dict(k=1.8, lo=45)


@sound('eshot', 2)
def eshot(i, k): # 적의 탄은 더 낮고 둔하다
    p = (1, .93)[i]
    return verb(mix(.3, (0, .95, drive(rec('pulse', .78 * p), 2)), (0, .5, zap(.2, 520 * p, 150, .03, 1.27, 4, .045)), (0, .55, unit(whoosh(.24, 1700 * p, 1200, 420, 1.1, .12, .17, .8)))), 'space', .12)[:n(.3)], dict(k=1.5, lo=110, hi=4200, loss=3)


@sound('hit', 3)
def hit(i, k): # 장갑에 탄이 박힌다
    p = (1, 1.12, .91)[i]
    return verb(mix(.17, (0, .5, hp(noise(.012), 1800) * np.exp(-T(.012) / .002)), (0, 1, drive(rec('frame', 1.5 * p), 2.2)[:n(.12)] * np.exp(-T(.12) / .03)), (0, .5, rec('strike', 1.4 * p)), (.001, .2, metal(.1, 980 * p, .84, .016, 12)), (0, .3, unit(crackle(.1, 320, 2000, 9000, .02)))), 'deck', .12)[:n(.17)], dict(k=1.7, lo=200)


@sound('crit')
def crit(i, k):
    return verb(mix(.42, (0, .6, hp(noise(.03), 1500) * np.exp(-T(.03) / .005)), (0, .95, drive(rec('frame', 1.25), 2.1)), (.001, .5, thump(.2, 380, 95, .018, .055, 3)), (.002, .34, metal(.38, 620, .85, .07, 12)), (.01, .26, unit(crackle(.25, 150, 1800, 8000, .06)))), 'space', .13)[:n(.42)], dict(k=1.8, lo=90)


# ── 격추와 폭발 ──
@sound('pop', 3)
def pop(i, k):
    p = (1, .9, 1.1)[i]
    return verb(mix(.36, (0, .5, hp(noise(.02), 1100) * np.exp(-T(.02) / .004)), (0, .9, cut(drive(rec('blast', 1.75 * p), 1.7), .33, .11)), (0, .5, thump(.2, 260 * p, 74, .02, .05, 2.8)), (.02, .3, grains(.33, ['strike', 'relay'], 5, 1, (1.1, 2), .06, .02))), 'space', .1)[:n(.36)], dict(k=1.6, lo=120)


@sound('kill', 3)
def kill(i, k): return cut(boom(.86, (.62, .7, .56)[i], 1.05, 9, wet=.18), .86, .34), dict(k=1.7, lo=95) # 자주 나는 소리라 가장 낮은 자리는 폭탄과 보스에 비워 둔다
@sound('blastS')
def blastS(i, k): return boom(.72, .8, .9, 8, wet=.2), dict(k=1.7, lo=55)
@sound('boom', 2)
def boom_(i, k): return boom(1.25, (1.15, 1.3)[i], .95, 14, wet=.26), dict(k=1.8, lo=42)
@sound('bigKill')
def bigKill(i, k): return mix(1.7, (0, 1, boom(1.7, 1.6, 1.05, 24, wet=.3)), (.085, .55, boom(1.4, 1.1, .8, 6, wet=.2))), dict(k=1.9, lo=38)


@sound('bomb')
def bomb(i, k): # 빨아들인 다음 터진다
    return mix(2.5, (0, .34, unit(whoosh(.2, 400, 1500, 3200, 1, .93, .3))), (.15, 1, boom(2.3, 2.3, 1.1, 26, 'vast', .34)), (.27, .6, boom(2, 1.5, .8, 10, 'vast', .25)), (.16, .5, unit(svf(noise(2.2, 1.5), curve(2.2, [(0, 900), (.5, 420), (2.2, 120)]), .7, 'lp')) * env(2.2, .05, .6))), dict(k=2, lo=34)


@sound('bossDown')
def bossDown(i, k): # 선체가 꺾이고, 연쇄로 터지고, 노심이 무너진다
    return mix(3.4, (0, .8, boom(1.4, 1.1, 1.1, 14)), (.04, .55, drive(rec('buckling', .72), 1.7)), (.3, .6, boom(1.3, .9, 1, 10), -.4), (.52, .65, boom(1.3, 1, 1, 10), .4), (.72, .3, unit(whoosh(.3, 300, 1400, 2800, 1, .95, .3))),
        (.98, 1.15, boom(2.4, 2.4, 1.1, 34, 'vast', .4)), (1.05, .5, drive(rec('breakup', .6), 1.6)), (1.1, .35, unit(crackle(2, 110, 900, 6500, .7)))), dict(k=2, lo=32)


@sound('death')
def death(i, k): # 내 기체가 부서지고 엔진이 꺼진다. 내려가는 전자음은 쓰지 않는다
    t = T(2.1); spin = saw(46 + 210 * np.exp(-t / .5), 2.1, 6, .012); spin = np.stack([svf(spin[:, c] + .5 * noise(2.1, .8), curve(2.1, [(0, 2600), (.6, 900), (2.1, 130)]), .9, 'lp') for c in (0, 1)], 1) * env(2.1, .02, .62)[:, None]
    return verb(mix(2.6, (0, .95, boom(1.8, 1.5, 1, 26, 'vast', .3)), (.03, .75, drive(rec('breakup', .8), 1.8)), (.1, .42, unit(spin) * wander(2.1, 15, .3)[:, None]), (.34, .6, drive(rec('buckling', .62), 1.5)), (.62, .42, boom(1.6, 1.2, .7, 10, 'vast', .3))), 'vast', .1)[:n(2.6)], dict(k=1.9, lo=36)


# ── 피격과 방어 ──
@sound('hurt', 2)
def hurt(i, k): # 조종석 안에서 듣는 충격
    p = (1, .92)[i]
    return verb(mix(.75, (0, .55, hp(noise(.03), 900) * np.exp(-T(.03) / .006)), (0, 1, drive(rec('frame', .82 * p), 2.4)), (.002, .85, thump(.4, 230 * p, 52, .028, .1, 3)), (.012, .5, cut(drive(rec('buckling', 1.25 * p), 1.8), .6, .2)), (.03, .3, unit(crackle(.5, 150, 1500, 7000, .12))), (.06, .22, metal(.5, 330, .8, .1, 10))), 'deck', .2)[:n(.75)], dict(k=1.9, lo=48)


@sound('block')
def block(i, k): # 역장이 탄을 튕겨 낸다
    t = T(.5); field = (.6 * noise(.5, .4) * (.5 + .5 * np.sin(2 * np.pi * 93 * t)) ** 2); field = np.stack([svf(field, curve(.5, [(0, 3600), (.12, 1700), (.5, 600)]) * d, 1.6) for d in (.97, 1.03)], 1) * env(.5, .002, .12)[:, None]
    return verb(mix(.6, (0, .6, hp(noise(.02), 1500) * np.exp(-T(.02) / .004)), (0, .8, unit(field)), (0, .6, thump(.25, 340, 88, .02, .07, 2.6)), (.001, .45, zap(.3, 2300, 330, .045, 1.61, 6, .07)), (.004, .5, unit(crackle(.4, 240, 1600, 8000, .1))), (.002, .4, rec('strike', .9))), 'space', .2)[:n(.6)], dict(k=1.6, lo=80)


@sound('barUp', tonal=True)
def barUp(i, k): # 역장이 부풀어 오르며 기체를 감싼다
    return verb(mix(1.1, (0, .5, rec('relay', 1)), (.03, .8, pad(k * 2, 1, .16, .26, 2300)), (.02, .32, unit(whoosh(.6, 500, 2900, 1500, 1.1, .4, .24))), (.05, .24, unit(crackle(.7, 130, 2000, 8500, .22))), (.15, .5, thump(.35, 170, 62, .03, .1, 2.2))), 'space', .28)[:n(1.1)], dict(k=1.3, lo=70)


@sound('shieldDown')
def shieldDown(i, k): # 유리처럼 깨지고 전원이 꺼진다
    out = np.zeros((n(.9), 2))
    for _ in range(46):
        at = R.exponential(.085); f = R.uniform(1500, 6800); L = n(.12); i0 = n(at)
        if i0 + L > len(out): continue
        out[i0:i0 + L] += modal(.12, [(f, 1, R.uniform(.008, .028)), (f * 1.47, .6, .012), (f * 2.13, .35, .008)], .002) * np.exp(-at / .12) * np.array([R.uniform(.2, 1), R.uniform(.2, 1)])
    t = T(.8); down = saw(48 + 330 * np.exp(-t / .16), .8, 5, .01)[:, 0]; down = svf(down, curve(.8, [(0, 2600), (.3, 700), (.8, 120)]), .9, 'lp') * env(.8, .003, .22)
    return verb(mix(1, (0, .6, hp(noise(.03), 1300) * np.exp(-T(.03) / .006)), (0, .62, unit(out)), (0, .7, drive(rec('frame', 1.05), 1.8)), (.01, .55, unit(down)), (0, .6, thump(.4, 260, 58, .03, .1, 2.6)), (.02, .32, unit(crackle(.6, 190, 1500, 8000, .15)))), 'space', .24)[:n(1)], dict(k=1.6, lo=60)


@sound('leak')
def leak(i, k): # 방벽이 두 번 끊어진다
    a = mix(.5, (0, .9, drive(rec('stamp', .72), 2)), (0, .8, thump(.4, 250, 60, .03, .11, 3)), (.004, .4, unit(crackle(.4, 170, 1100, 6000, .1))))
    return verb(mix(.95, (0, 1, a), (.13, .8, np.stack([np.interp(np.arange(len(a) * 1.15) / 1.15, np.arange(len(a)), a[:, c]) for c in (0, 1)], 1)), (.02, .3, rec('buckling', 1.1)[:n(.8)])), 'space', .2)[:n(.95)], dict(k=1.8, lo=52)


@sound('heart')
def heart(i, k): # 막 너머로 듣는 심장
    b = lambda p: unit(thump(.28, 130 * p, 48 * p, .03, .07, 4) + .5 * unit(drive(rec('stamp', .5 * p), 2)[:n(.28)] * np.exp(-T(.28) / .06)))
    return st(mix(.6, (0, 1, b(1.12)), (.19, .75, b(.92)))), dict(k=2.2, lo=42, hi=2200, loss=8)


# ── 스치기와 기동 ──
@sound('graze', 3)
def graze(i, k): # 탄이 귓가를 스친다
    p = (1, 1.13, .9)[i]
    return verb(mix(.34, (0, .95, unit(whoosh(.32, 4300 * p, 3100 * p, 850 * p, 2.1, .13, .14, .3))), (0, .4, unit(whoosh(.32, 1300 * p, 1000 * p, 300, 1.4, .17, .17, .8))), (.05, .22, unit(whoosh(.2, 7400, 6200, 2600, 1, .3, .14, 0)))), 'space', .12)[:n(.34)], dict(k=1.3, lo=220)


@sound('dash')
def dash(i, k): # 후연기가 한 번 터진다
    roar = np.stack([svf(noise(.6, 1), curve(.6, [(0, 700), (.06, 2900), (.25, 1100), (.6, 260)]), .8, 'lp') for _ in (0, 1)], 1) * (env(.6, .018, .15) * wander(.6, 60, .3))[:, None]
    return verb(mix(.7, (0, .9, unit(roar)), (0, .6, drive(rec('rush', 1.05), 1.7)), (0, .6, thump(.3, 190, 58, .03, .09, 2.4)), (.02, .4, unit(whoosh(.55, 1100, 3300, 700, 1.2, .24, .17)))), 'space', .17)[:n(.7)], dict(k=1.5, lo=60)


@sound('blink')
def blink(i, k): # 공간이 접혔다 펴진다
    return verb(mix(.66, (0, .6, unit(whoosh(.17, 500, 2200, 5200, 1.1, .95, .28))), (.15, .85, thump(.3, 320, 66, .02, .08, 2.6)), (.15, .5, hp(noise(.03), 1600) * np.exp(-T(.03) / .005)), (.152, .5, zap(.3, 3400, 240, .04, 1.73, 6, .06)), (.17, .32, unit(crackle(.4, 170, 1800, 8000, .1)))), 'space', .3)[:n(.66)], dict(k=1.5, lo=70)


# ── 획득 ──
@sound('coin', 3)
def coin(i, k): # 금속 화폐가 손안에서 부딪힌다. 한 음이 길게 남지 않게 촘촘한 고유음을 짧게 울린다
    p = (1, 1.07, .95)[i]; ring = lambda s: unit(modal(.14, [(f * p * s * (1 + .012 * R.standard_normal()), R.uniform(.5, 1), R.uniform(.009, .026)) for f in (2210, 2870, 3340, 4120, 4790, 5630, 6580, 7490, 8820, 10400)], .004))
    tick = unit(hp(rec('switch', 1.35 * p, .2), 900))[:n(.09)] * np.exp(-T(.09) / .02)
    return verb(mix(.28, (0, .9, tick), (0, .5, ring(1)), (.026, .3, ring(1.13)), (.05, .16, ring(.94)), (0, .5, rec('relay', 1.5 * p)[:n(.1)] * np.exp(-T(.1) / .03))), 'deck', .16)[:n(.28)], dict(k=1.4, lo=260)


@sound('xp', 3)
def xp(i, k): # 결정 조각이 기체로 빨려 든다
    p = (1, .92, 1.1)[i]
    return verb(mix(.24, (0, .9, unit(whoosh(.17, 700 * p, 1700 * p, 2600, 1, .6, .2, .6))), (.07, .75, rec('desk', 1.1 * p)[:n(.1)] * np.exp(-T(.1) / .03)), (.05, .25, unit(crackle(.1, 260, 2200, 7500, .04)))), 'deck', .16)[:n(.24)], dict(k=1.3, lo=240, hi=7000)


@sound('pick')
def pick(i, k): # 장비가 걸쇠에 물린다
    return verb(mix(.52, (0, .8, rec('kit', 1.02)), (.115, .85, drive(rec('rack', 1.1, .1), 1.7)), (.118, .55, thump(.22, 260, 88, .02, .06, 2.4)), (.12, .24, unit(whoosh(.3, 1400, 3400, 1800, 1, .3, .2)))), 'deck', .16)[:n(.52)], dict(k=1.5, lo=90)


@sound('crate')
def crate(i, k): # 잠금이 풀리고 기압이 빠지며 열린다
    return verb(mix(1.15, (0, .8, rec('rack', .9)), (.16, .95, drive(rec('stamp', .85), 1.7)), (.17, .7, thump(.35, 190, 60, .03, .1, 2.5)), (.2, .42, unit(whoosh(.8, 2600, 3800, 900, .8, .16, .15, .2))), (.24, .3, unit(whoosh(.7, 500, 1100, 300, .9, .3, .2, .9)))), 'deck', .24)[:n(1.15)], dict(k=1.5, lo=60)


@sound('heal', tonal=True)
def heal(i, k): # 수리 도구가 물리고 선체가 다시 숨을 쉰다
    return verb(mix(1.1, (0, .7, rec('kit', .95)), (.06, .4, unit(whoosh(.5, 1500, 2700, 900, .9, .3, .2, .3))), (.1, .75, pad(k * 2, .95, .13, .27, 1500, ratios=(1, 1.498, 2, 2.245))), (.28, .4, rec('charge', 1.1))), 'space', .26)[:n(1.1)], dict(k=1.3, lo=80)


@sound('magnet')
def magnet(i, k): # 끌어당기는 힘이 커지다 철컥 붙는다
    t = T(.36); f = 62 + 150 * (t / .36) ** 2; hum = saw(f, .36, 5, .01); hum = np.stack([svf(hum[:, c], curve(.36, [(0, 280), (.36, 2400)]), 1.2, 'lp') for c in (0, 1)], 1) * ((t / .36) ** 1.6 * (.75 + .25 * np.sin(phase(18 + 40 * t))))[:, None]
    return verb(mix(.8, (0, .6, unit(hum)), (.02, .32, unit(whoosh(.34, 500, 1500, 3800, 1.1, .96, .3))), (.33, .95, drive(rec('stamp', 1.05), 1.8)), (.33, .7, thump(.3, 240, 70, .02, .08, 2.6))), 'deck', .2)[:n(.8)], dict(k=1.5, lo=70)


# ── 강화 ──
@sound('ready', tonal=True)
def ready(i, k): # 서지 축전 완료
    return verb(mix(1.05, (0, .34, unit(whoosh(.2, 600, 1800, 4200, 1.1, .95, .3))), (.17, .9, drive(rec('stamp', .95), 1.8)), (.17, .7, thump(.35, 230, 64, .025, .1, 2.6)), (.19, .75, pad(k * 2, .85, .03, .24, 2600)), (.19, .25, unit(crackle(.6, 150, 2000, 8500, .16)))), 'space', .28)[:n(1.05)], dict(k=1.5, lo=65)


@sound('surge')
def surge(i, k): # 충격파가 화면을 쓸고 간다
    return mix(2, (0, 1, boom(1.9, 1.8, 1.15, 8, 'vast', .32)), (.01, .6, unit(whoosh(1.2, 5200, 2600, 260, .8, .1, .16, .4))), (0, .45, zap(.7, 2600, 70, .12, 1.33, 6, .2)), (.03, .32, unit(crackle(1.2, 160, 1200, 7500, .3)))), dict(k=1.9, lo=36)


@sound('lvl', tonal=True)
def lvl(i, k): # 시간이 멎고 무기고가 열린다. 멜로디 없이 충격과 화음만 남긴다
    return verb(mix(1.9, (0, .4, unit(whoosh(.24, 500, 1700, 4600, 1, .95, .3))), (.21, .85, thump(.7, 210, 48, .035, .2, 2.6)), (.21, .62, drive(rec('ignition', .85), 1.6)), (.2, .9, pad(k * 2, 1.65, .05, .5, 2500, 7, (1, 1.498, 2, 2.997, 4))), (.22, .4, pad(k, 1.6, .04, .45, 900, 5)), (.24, .2, unit(whoosh(1.1, 5200, 6400, 3200, .7, .2, .2, 0)))), 'vast', .26)[:n(1.9)], dict(k=1.5, lo=45)


@sound('epic', tonal=True)
def epic(i, k): # 희귀 획득. 금고문 같은 충격 위로 넓은 화음이 열린다
    return verb(mix(2.2, (0, .8, drive(rec('stamp', .62), 1.8)), (0, .85, thump(.8, 190, 44, .04, .24, 2.6)), (.02, .85, braam(k, 1.7, .06, .5, 1700, 1.8)), (.06, .6, pad(k * 4, 2, .22, .55, 3600, 7)), (.05, .2, unit(whoosh(1.5, 3600, 6200, 3000, .7, .3, .2, 0))), (.02, .2, metal(1.2, 410, .84, .28, 12))), 'vast', .3)[:n(2.2)], dict(k=1.6, lo=42)


@sound('evolve', tonal=True)
def evolve(i, k): # 차오르고, 부딪히고, 새 무기가 울린다
    t = T(.42); up = saw(k * 2 * 2 ** (t / .42 * .9), .42, 6, .012); up = np.stack([svf(up[:, c], curve(.42, [(0, 260), (.42, 4200)]), 1.1, 'lp') for c in (0, 1)], 1) * ((t / .42) ** 1.8)[:, None]
    return verb(mix(2.4, (0, .55, unit(up)), (0, .4, unit(whoosh(.43, 500, 1900, 6000, 1, .96, .3))), (.4, .9, boom(1.3, 1.1, 1, 6, wet=.1)), (.4, .8, drive(rec('stamp', .7), 1.8)), (.41, .8, braam(k * 2, 1.7, .03, .48, 2400, 2)), (.43, .5, pad(k * 4, 1.9, .1, .5, 3800, 7)), (.42, .22, unit(crackle(1.2, 130, 1800, 8500, .3)))), 'vast', .26)[:n(2.4)], dict(k=1.7, lo=42)


@sound('revive', tonal=True)
def revive(i, k): # 꺼졌던 동력이 다시 돈다
    t = T(1.3); f = 38 + 190 * (1 - np.exp(-t / .5)); sp = saw(f, 1.3, 6, .012); sp = np.stack([svf(sp[:, c] + .4 * noise(1.3, .8), curve(1.3, [(0, 160), (.6, 1900), (1.3, 700)]), .9, 'lp') for c in (0, 1)], 1) * env(1.3, .3, .5)[:, None]
    return verb(mix(2, (0, .8, drive(rec('ignition', .8), 1.8)), (0, .7, thump(.4, 150, 46, .03, .11, 2.8)), (.24, .85, thump(.4, 170, 50, .03, .12, 2.8)), (.05, .6, unit(sp)), (.42, .75, pad(k * 2, 1.5, .16, .42, 2400, 7)), (.42, .6, boom(1, .9, .9, 4, wet=.1))), 'vast', .22)[:n(2)], dict(k=1.6, lo=42)


@sound('best', tonal=True)
def best(i, k): return verb(mix(2.2, (0, .6, drive(rec('ignition', .75), 1.6)), (0, .7, thump(.7, 160, 46, .04, .2, 2.4)), (.03, .9, pad(k * 2, 2.1, .2, .6, 2100, 7, (1, 1.498, 2, 2.997, 4))), (.05, .4, braam(k, 1.8, .16, .55, 1000, 1.5))), 'vast', .28)[:n(2.2)], dict(k=1.4, lo=42)


# ── 격납고. 한 벌의 조작 소리만 쓴다 ──
@sound('ui')
def ui(i, k): return verb(mix(.15, (0, .9, rec('desk', .96)), (0, .35, thump(.08, 300, 140, .01, .018, 1.8))), 'deck', .07)[:n(.15)], dict(k=1.2, lo=150, hi=6000)
@sound('buy')
def buy(i, k): return verb(mix(.95, (0, .8, rec('selector', .95)), (.1, .95, drive(rec('stamp', .9), 1.7)), (.1, .7, thump(.35, 190, 58, .03, .1, 2.5)), (.13, .42, drive(rec('ignition', .95), 1.4)), (.14, .24, unit(whoosh(.6, 2200, 3300, 900, .8, .15, .15, .3)))), 'deck', .24)[:n(.95)], dict(k=1.5, lo=60)
@sound('reroll')
def reroll(i, k): return verb(mix(.42, (0, .7, rec('selector', 1.25)), (.075, .75, rec('selector', 1.12)), (.15, .95, rec('rack', 1.25, .1)), (.02, .22, unit(whoosh(.3, 1200, 3200, 1500, 1, .45, .22, .3)))), 'deck', .14)[:n(.42)], dict(k=1.4, lo=130)


# ── 경고와 전환 ──
def growl(f0, f1, sec, attack, decay, top):
    t = T(sec); f = f0 * (f1 / f0) ** (t / sec); x = saw(f, sec, 5, .016) + .7 * saw(f * 1.06, sec, 3, .01); x = x * (.6 + .4 * np.sin(phase(np.full(len(t), 31.0))))[:, None]
    return unit(np.stack([svf(x[:, c], curve(sec, [(0, top * .4), (attack, top), (sec, top * .3)]), 1.5, 'lp') for c in (0, 1)], 1)) * env(sec, attack, decay)[:, None]


@sound('warn')
def warn(i, k): # 달려들기 직전 엔진이 낮게 으르렁거린다
    return verb(mix(.34, (0, .8, drive(growl(92, 150, .32, .05, .13, 2400), 1.8)), (0, .7, rec('relay', .8)), (0, .6, thump(.24, 210, 70, .03, .08, 2.6)), (.02, .4, unit(whoosh(.3, 500, 1700, 1200, 1, .5, .24, .5)))), 'space', .13)[:n(.34)], dict(k=1.7, lo=70)
@sound('release')
def release(i, k): return verb(mix(.42, (0, .9, unit(whoosh(.4, 2600, 1900, 420, .9, .1, .16, .6))), (0, .5, drive(rec('rush', 1.2), 1.4)), (0, .4, thump(.2, 150, 60, .03, .07, 2.2))), 'space', .16)[:n(.42)], dict(k=1.4, lo=80)
@sound('charge')
def charge(i, k): # 빔을 모으는 한 박
    return verb(mix(.36, (0, .9, drive(rec('charge', .95, .12), 1.6)), (0, .7, drive(growl(110, 210, .27, .1, .09, 2600), 1.7)), (0, .7, drive(rec('pulse', .7), 1.8)), (.01, .45, unit(whoosh(.28, 600, 2300, 3200, 1, .62, .22, .4)))), 'space', .16)[:n(.36)], dict(k=1.7, lo=85)
@sound('mine')
def mine(i, k): return verb(mix(.36, (0, .8, rec('selector', .82)), (.07, .8, drive(growl(150, 105, .26, .012, .08, 1500), 1.4)), (.07, .5, thump(.2, 180, 72, .02, .06, 2.2))), 'space', .12)[:n(.36)], dict(k=1.5, lo=80)
@sound('hatch')
def hatch(i, k): return verb(mix(.5, (0, .7, rec('rack', .8)), (.05, .8, drive(rec('rush', .95), 1.6)), (.06, .42, unit(whoosh(.4, 2300, 3000, 700, .9, .14, .14, .3))), (.05, .5, thump(.25, 170, 62, .03, .08, 2.2))), 'space', .15)[:n(.5)], dict(k=1.4, lo=80)


def drum(f, sec, decay): # 큰북. 막의 진동 비율을 그대로 쓴다
    return unit(modal(sec, [(f, 1, decay), (f * 1.594, .6, decay * .6), (f * 2.136, .42, decay * .45), (f * 2.65, .3, decay * .34), (f * 3.5, .2, decay * .2)], .001) + .5 * st(unit(lp(noise(sec, .8), 2600)) * np.exp(-T(sec) / .018)) + .5 * st(thump(sec, f * 2.2, f, .02, decay * .7, 2.4)))


@sound('streak')
def streak(i, k): # 연쇄 격추. 큰북 한 번과 흩어지는 압력
    return verb(mix(1, (0, .9, drum(74, .8, .13)), (0, .55, drive(rec('blast', 1.1), 1.8)), (.01, .4, unit(whoosh(.7, 3800, 2400, 500, .9, .14, .16, .4))), (.03, .22, unit(crackle(.6, 130, 1500, 7500, .14)))), 'space', .26)[:n(1)], dict(k=1.8, lo=52)


@sound('wave', tonal=True)
def wave(i, k): # 다음 편대가 온다
    return verb(mix(1.6, (0, .3, unit(whoosh(.26, 400, 1300, 3000, 1, .95, .3))), (.22, .95, drum(k, 1, .19)), (.36, .6, drum(k * 1.02, .9, .15)), (.22, .55, braam(k, 1.25, .05, .32, 1300, 1.8)), (.22, .35, drive(rec('blast', .8), 1.4))), 'vast', .24)[:n(1.6)], dict(k=1.7, lo=42)


@sound('boss', tonal=True)
def boss(i, k): # 거대한 것이 온다. 낮은 금관 두 번과 쇠가 우는 소리
    return verb(mix(3.3, (0, .95, boom(1.7, 1.7, .8, 8, 'vast', .2)), (0, 1, braam(k * .5, 1.5, .05, .5, 1500, 2.6)), (0, .7, braam(k, 1.5, .05, .42, 1900, 2.2)), (.1, .42, drive(rec('buckling', .5), 1.6)), (1.1, .95, drum(k * .75, 1.2, .24)),
        (1.1, 1, braam(k * .5 * 1.0595, 2, .06, .62, 1900, 2.8)), (1.1, .7, braam(k * 1.0595, 2, .06, .55, 2200, 2.2)), (1.15, .3, unit(whoosh(1.6, 700, 1600, 300, .8, .2, .2, .8)))), 'vast', .26)[:n(3.3)], dict(k=2, lo=32)


@sound('bossP2', tonal=True)
def bossP2(i, k): # 장갑이 터져 나가고 다시 불이 붙는다
    return verb(mix(2.1, (0, .9, boom(1.4, 1.3, 1.1, 18)), (.02, .6, drive(rec('breakup', .85), 1.7)), (.14, .9, braam(k, 1.8, .22, .5, 2600, 2.8)), (.14, .5, drive(growl(k * .5, k, 1.5, .4, .5, 1900), 1.8)), (.05, .25, unit(crackle(1.2, 150, 1300, 7500, .35)))), 'vast', .22)[:n(2.1)], dict(k=1.9, lo=36)


# ── 끊기지 않는 소리. 앞뒤를 겹쳐 이음매를 없앤다 ──
def seamless(x, over=.35): m = n(over); w = np.sin(np.linspace(0, np.pi / 2, m))[:, None]; y = x[m:].copy(); y[-m:] = y[-m:] * np.sqrt(1 - w ** 2) + x[:m] * w; return y


@sound('lasLoop', loop=True)
def lasLoop(i, k): # 플라스마 절단기. 흔들리는 방전과 낮은 떨림
    d = 2.35; t = T(d); core = saw(63 * wander(d, 7, .012), d, 6, .02); core = np.stack([svf(core[:, c], 1150 * wander(d, 11, .3), 1.3, 'lp') for c in (0, 1)], 1)
    arc = np.stack([svf(noise(d, .3), 2300 * wander(d, 14, .35), 1.4) for _ in (0, 1)], 1) * ((.55 + .45 * np.sin(phase(np.full(len(t), 47.0)))) * wander(d, 24, .4))[:, None]
    return seamless(mix(d, (0, .75, unit(drive(unit(core), 1.8))), (0, .6, unit(arc)), (0, .3, unit(crackle(d, 210, 1700, 8000))))), dict(k=1.3, lo=90)


@sound('beamLoop', loop=True)
def beamLoop(i, k): # 전장을 쓸고 가는 굵은 광선
    d = 2.35; t = T(d); core = saw(46 * wander(d, 5, .015), d, 7, .025); core = np.stack([svf(core[:, c], 780 * wander(d, 9, .35), 1.2, 'lp') for c in (0, 1)], 1)
    roar = np.stack([svf(noise(d, 1), 1300 * wander(d, 12, .3), .8, 'lp') for _ in (0, 1)], 1) * ((.6 + .4 * np.sin(phase(np.full(len(t), 27.0)))) * wander(d, 18, .35))[:, None]
    return seamless(mix(d, (0, .8, unit(drive(unit(core), 2.2))), (0, .75, unit(roar)), (0, .3, unit(crackle(d, 170, 1500, 7000))))), dict(k=1.8, lo=130)


def render(name, key=''):
    f, i = S[name]; seed(name); x, o = f(i, KEY[key]); loop = name in LOOP
    if loop: x = drive(unit(hp(np.concatenate([x, x, x]), o['lo'])[len(x):2 * len(x)]), o['k']); return unit(x)
    x = glue(x, **o); mid = x.mean(1)[:, None]; side = (x[:, :1] - x[:, 1:]) / 2
    if stem(name) in SIDED: return unit(np.repeat(mid, 2, 1))
    side = hp(side, 420); return unit(np.concatenate([mid + side, mid - side], 1)) # 저음은 가운데로 모으고 위쪽만 넓힌다


# 좌우 위치로 위험을 알리는 소리는 양쪽 파형이 같아야 방향이 정확하다. 나머지도 가운데에 놓는다
SIDED = {'shot', 'eshot', 'hit', 'crit', 'pop', 'xp', 'coin', 'graze', 'warn', 'charge', 'release', 'leak', 'hurt', 'mine', 'hatch'}
def stem(name): return re.sub(r'\d$', '', name) if name not in ('bossP2',) else name
def names():
    out = []
    for q in S: out.append((q, ''));  out += [(q, 'A')] if stem(q) in TONAL or q in TONAL else []
    return out


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--out', type=Path); ap.add_argument('--check', action='store_true'); ap.add_argument('only', nargs='*'); a = ap.parse_args()
    from concurrent.futures import ProcessPoolExecutor
    todo = [q for q in names() if not a.only or stem(q[0]) in a.only or q[0] in a.only]
    with ProcessPoolExecutor(8) as ex: got = dict(zip([p + q for p, q in todo], ex.map(render, *zip(*todo))))
    if a.out:
        a.out.mkdir(parents=True, exist_ok=True)
        for k, x in got.items(): sf.write(a.out / f'{k}.wav', x * .89, SR, subtype='PCM_16')
        print(len(got), '개', round(sum(len(x) for x in got.values()) / SR, 1), '초'); sys.exit()
    import pack; pack.main(got, LOOP, a.check)
