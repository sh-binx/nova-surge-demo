"""NOVA SURGE의 단발 효과음을 미리 합성한다. uv run scripts/design-sfx.py"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2", "scipy>=1.14"]
# ///
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

path = Path(__file__).resolve().parents[1] / 'slice' / 'sfx.wav'
sr, data = wavfile.read(path)
assert sr == 32000 and data.dtype == np.int16 and data.ndim == 1 and len(data) >= 663139
# 기존 묶음의 조각 시작점은 유지한다. 기존 파일 뒤에 전투·경고용 레이어를 더한다.
out = np.pad(data[:663139], (0, 113661))
rng = np.random.default_rng(1216)
t = np.arange(sr) / sr


def env(decay, attack=.002):
    return (1 - np.exp(-t / attack)) * np.exp(-t / decay)


def ring(hz, decay, bend=0, glide=.014, attack=.002):
    phase = 2 * np.pi * (hz*t + bend*glide*(1 - np.exp(-t/glide)))
    return np.sin(phase) * env(decay, attack)


def air(low, high, decay, attack=.002):
    band = butter(3, [low, high], fs=sr, btype='bandpass', output='sos')
    noise = sosfilt(band, rng.standard_normal(sr))
    return noise / noise.std() * env(decay, attack)


def late(x, sec):
    n = round(sec * sr)
    return np.pad(x[:-n], (n, 0))


def put(at, duration, sound, peak_db):
    start, n = round(at * sr), round(duration * sr)
    x = sound[:n].copy()
    # 앞쪽 클릭과 긴 잔향 잘림을 막는다.
    x *= np.minimum(1, t[:n] / .001)
    fade = min(n//4, 900)
    x[-fade:] *= np.cos(np.linspace(0, np.pi/2, fade))**2
    x = np.tanh(1.75*x / abs(x).max())
    x *= 32767 * 10**(peak_db/20) / abs(x).max()
    assert np.all(np.isfinite(x)) and abs(x).max() < 32767
    out[start:start+n] = np.rint(x)


# 주포의 압력과 탄피처럼 짧은 금속성 여운. 두 음의 타격 시점을 조금 다르게 둔다.
for i, at in enumerate([.02, .23]):
    # 약실 압력, 짧은 방전, 왕복하는 노리쇠. 긴 음높이 변화는 남기지 않는다.
    body = ring(124+8*i, .038, 118, .003) + .58*air(160, 590, .026)
    crack = .41*air(1010, 6450, .011) + .54*air(460, 1980, .016)
    body += .42*air(280, 950, .041, .008) + .23*ring(326, .036, 196, .018)
    body += late(.48*air(160, 710, .035, .009), .017)
    latch = .39*air(1740, 3800, .007) + .25*ring(816+23*i, .012)
    put(at, [.18, .20][i], body + crack + late(latch, .028+i*.005)*.56, -1)
put(1.04, .22, air(700, 2350, .036, .008) + .63*air(280, 810, .026)
    + .33*ring(412, .03, 92, .007) + .38*late(air(1950, 5100, .016), .019), -1)
put(1.29, .1, air(1400, 5100, .008) + .65*air(500, 1470, .011)
    + .47*ring(914, .013) + .22*ring(1477, .017), -1)
put(1.83, .22, air(430, 1930, .029) + .57*ring(142, .032, 103, .005)
    + .52*late(air(1750, 4300, .011), .012), -1)
# 격추의 파열과 멀어지는 파편
put(1.42, .38, 1.1*air(280, 1440, .056) + .5*air(1550, 5400, .027)
    + 1.3*ring(93, .082, 210, .013) + .7*late(air(360, 2300, .058), .045)
    + .55*late(air(1350, 4400, .016), .091), -1)
# 기체 양옆을 지나는 공기와 유리 같은 잔향. 충전 완료음과 같은 A·E 음군을 사용한다.
for i, f in enumerate([1320, 1480, 1760]):
    wind = air(1900, 5600, .033, .018) + .74*air(630, 1750, .05, .012)
    glint = ring(f, .037, -270, .012, .011) + .35*ring(f*1.503, .024, -190)
    put(20.75+i*.17, .15, wind + late(glint, .009), -1)
# 자석 걸림, 회수한 금속 조각의 짧은 공명. 연속 수집에도 음계가 되지 않는다.
snap = air(2330, 6810, .012, .004) + .32*air(640, 1860, .016)
snap += .31*ring(1647, .026, -68, .015) + .17*ring(2334, .021)
put(21.26, .12, snap + .58*air(810, 1700, .031, .011) + .29*late(snap, .022), -1)
put(13.3885, .0995, snap + .6*late(air(2200, 6050, .014), .018) + .53*ring(1560, .024), -1)
put(13.1263, .2322, snap + .86*late(air(540, 1790, .024) + .48*ring(661, .049), .034), -1)
put(21.41, .19, air(1780, 7200, .014) + .81*air(460, 1850, .028)
    + .53*late(ring(1545, .035) + .37*ring(2397, .02), .012), -1)
# 연쇄는 한 번의 격발과 좌우로 흩어지는 잔향으로 구별한다.
lock = air(400, 2600, .019) + .88*ring(145, .058, 94, .011)
lock += late(.66*air(720, 4900, .022) + .23*ring(661, .055), .034)
lock += late(.34*air(1200, 3600, .069, .01) + .17*ring(996, .072), .066)
lock += late(.48*air(230, 730, .11, .027) + .24*ring(330, .097, -14, .025, .033), .025)
put(21.63, .43, lock, -1)
# 비상 경고는 기계식 이중 펄스. 심박은 두꺼운 저역에 작은 스피커용 마찰을 얹는다.
# 거친 무전 경보. 낮은 맥동 위에 대역이 좁은 잡음을 겹쳐 음정이 튀지 않게 한다.
pulse = .66*air(755, 920, .092, .006) + .44*air(1130, 1830, .079, .007)
pulse += .85*ring(407, .087, 12, .021, .006) + .43*ring(816, .071, 23, .022, .008)
pulse *= .72 + .28*np.cos(2*np.pi*32*t)
pulse += .7*air(173, 663, .049) + .45*air(2170, 4180, .017)
put(22.09, .235, pulse, -1)
beat = ring(66, .058, 21, .016, .008) + .49*air(100, 410, .043, .013) + .22*air(470, 1080, .026, .01)
put(22.35, .44, beat + .76*late(beat, .18), -1)
# 파열은 전기 접점이 끊어지는 두 번의 충격, 빔은 압력이 오르는 세 번의 점화로 나눈다.
fault = air(550, 2640, .04) + .52*air(1600, 4950, .025) + ring(126, .068, 130, .007)
put(22.82, .42, fault + .85*late(fault, .083) + .48*late(air(280, 910, .053), .094), -1)
charge = .7*air(410, 1510, .055, .008) + .5*air(2450, 5100, .046, .032)
charge += .74*air(180, 390, .086, .015) + .55*air(840, 1090, .065, .041)
charge += .35*ring(245, .081, -52, .042, .021) + .26*ring(1204, .054, -211, .045, .026)
put(23.28, .235, charge, -1)
# 완충은 축전기가 닫히는 저역과 서서히 열리는 고역으로 알린다.
latch = air(500, 3500, .022) + .77*ring(198, .073, 41, .009)
chime = .6*ring(440, .108, -10, .04, .02) + .32*ring(660, .092, 0, .01, .02)
chime += .22*ring(1335, .094, -55, .06, .028) + .49*air(1010, 2750, .078, .042)
put(14.1481, .476, latch + late(chime, .053) + .26*late(latch, .1), -1)
# 서지의 첫 압력파에 이어 공기층의 중심 대역이 내려가고 낮은 A로 풀린다.
front = ring(60, .16, 245, .023) + .53*ring(115, .19, 370, .035)
front += .52*air(800, 4500, .052) + .61*late(air(350, 1700, .107, .016), .022)
tail = .55*air(120, 540, .15, .06) + .32*ring(220, .18, 660, .13, .04)
tail += .31*ring(110, .23, 220, .14, .041) + .2*ring(660, .18, 660, .16, .05)
put(10, 1, front + late(tail, .063) + .2*late(front, .177), -1)
put(19.7831, .12, ring(540, .018, 180) + .45*air(800, 3200, .008)
    + late(.54*ring(1050, .014), .008), -1)
# 장갑판이 꺾이는 첫 균열과 저역 충격을 분리하고 잔해를 흩뿌린다.
rupture = .91*air(450, 3040, .021) + 1.2*ring(87, .094, 129, .013)
rupture += late(air(210, 740, .067) + .54*air(1120, 4570, .029), .018)
for i in range(6):
    rupture += late(.33*air(910, 4300, .014) + .18*ring(906+i*130, .021), .047+.018*i+.002*i*i)
put(9.63, .34, rupture, -1)
wavfile.write(path, sr, out)
