"""NOVA SURGE의 단발 효과음을 미리 합성한다. uv run scripts/design-sfx.py"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2", "scipy>=1.14"]
# ///
import argparse
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import subprocess

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

# 11월 보정 직후의 묶음에서 시작한다. 완성본을 재료로 읽으면 보존 구간의 손상까지 복사된다.
BASE = 'd2f7138bf23124282376747f3df0941785537b1e:slice/sfx.wav'
BASE_SHA256 = '32f5fc5b1d29e4d593b37b365318557383b2a81dfcaed642419de77dd1e03a7b'
root = Path(__file__).resolve().parents[1]
path = root / 'slice' / 'sfx.wav'
parser = argparse.ArgumentParser(description='NOVA SURGE 단발 효과음 제작')
parser.add_argument('--source', type=Path, help='Git 이력이 없는 경우의 11월 보정 원본')
parser.add_argument('--check', action='store_true', help='완성본을 덮어쓰지 않고 재현 결과와 대조')
args = parser.parse_args()
if args.source:
    source = args.source.read_bytes()
else:
    try:
        source = subprocess.check_output(['git', 'cat-file', 'blob', BASE], cwd=root, stderr=subprocess.PIPE)
    except (OSError, subprocess.CalledProcessError):
        parser.error('원본 이력이 없습니다. --source로 ' + BASE + ' 파일을 지정하세요.')
if sha256(source).hexdigest() != BASE_SHA256:
    parser.error('11월 보정 원본의 SHA-256이 다릅니다.')
sr, data = wavfile.read(BytesIO(source))
assert sr == 32000 and data.dtype == np.int16 and data.shape == (663139,)
out = np.pad(data, (0, 113661))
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
    assert n == len(x) and start+n <= len(out)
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
# 돌진 전 하중이 걸리는 첫 마찰. 같은 난수 소비량으로 뒤의 독립된 음색은 보존한다.
load = air(495, 1630, .094, .007) + .56*air(1130, 2670, .055, .013)
load *= .77 + .23*np.cos(2*np.pi*(42*t - 54*t*t))
load += .93*air(167, 585, .09, .006) + .59*air(2100, 3980, .02)
load += .91*ring(121, .089, 190, .036, .006) + .46*ring(203, .073, 245, .021, .004)
put(22.09, .235, load, -1)
# 심박의 저역에 작은 스피커용 마찰을 얹는다.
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

# 전자음 대신 기체의 접점, 잠금쇠, 가압부 소리를 쓴다. 아래부터는 기존 전투음과 독립된 시드.
rng = np.random.default_rng(1220)
out = np.pad(out, (0, round(27.6*sr)-len(out)))


def contact(f, weight=1):
    # 재질마다 다른 비정수 배음과 아주 짧은 반동
    metal = sum(ring(f*r, .013/r**.4, f*.16, .002) / r**.6
                for r in (1, 1.43, 2.19, 3.82))
    return (air(790, 3900, .006, .0007) + .45*metal +
            weight*(.9*air(300, 1040, .016) + .69*ring(174, .022, 160, .005)))


def vent(low, high, decay, attack):
    # 밸브가 열리며 넓어지는 공기층. 가장 높은 대역은 먼저 사라진다.
    return (air(low, high, decay, attack) +
            .56*air(high, high*2.4, decay*.52, attack*1.36) +
            .68*air(low*.38, low, decay*1.28, attack*.73))


def motor(root, decay, attack, detune=1):
    # 한 음씩 연주하지 않고 느슨하게 맞물리는 저역 공명과 진동을 겹친다.
    return sum(ring(root*r, decay/(1+.15*r), root*.29*detune,
                    decay*.58, attack)/r**.65 for r in (1, 1.49, 2.02, 3.04, 4.57))


def chamber(x):
    return x + .18*late(x, .027) + .11*late(x, .043) + .07*late(x, .071)


# 짧은 조작에는 긴 잔향을 넣지 않는다. 연속 회수 때는 고역이 쌓이지 않도록 한다.
put(19.7831, .12, contact(470) + .35*late(contact(355), .021), -1)
put(13.1263, .2322, contact(371) + late(.48*contact(572) + .41*vent(520, 1390, .035, .005), .032), -1)
put(13.3885, .0995, contact(733, .56) + .47*late(contact(463), .017), -1)
put(21.26, .12, air(530, 1840, .023, .006) + .55*late(contact(591, .44), .011), -1)
put(21.41, .19, air(820, 3750, .019) + .68*late(contact(473), .018)
    + .88*ring(153, .039, 140, .004), -1)
for i in range(3):
    fly = vent(800+110*i, 2580+170*i, .034, .023)
    put(20.75+i*.17, .15, fly + .7*late(air(430, 1410, .024, .012), .048), -1)

# 보급품은 같은 계열 안에서도 잠금 해제, 회복, 방어막 전개와 붕괴를 구분한다.
put(13.5181, .60, chamber(contact(430) + .84*late(contact(276), .087)
    + late(.72*vent(560, 1890, .11, .033) + motor(110, .15, .021), .102)), -1)
put(18.0762, .539, contact(552) + .8*late(contact(367), .057)
    + late(.57*vent(545, 1430, .081, .012) + motor(147, .12, .015, -1), .066), -1)
put(18.6452, .3, sum(late(.68*contact(f), at) for f, at in
    [(674, .003), (503, .044), (475, .076), (303, .105)]) + .51*vent(343, 1230, .069, .017), -1)
put(12.1999, .46, .6*contact(427) + .54*vent(465, 1310, .104, .027)
    + .72*motor(165, .146, .044, -1) + .45*late(air(970, 2380, .09, .038), .08), -1)
put(11.46, .3599, chamber(motor(147, .094, .014, -2) + vent(694, 2160, .058, .016)
    + .76*late(contact(330), .088)), -1)
put(11.8499, .32, air(1230, 4880, .045) + .88*air(422, 1130, .039)
    + .45*late(contact(779), .053) + late(motor(92, .086, .004, 3), .038), -1)
put(12.6899, .4064, motor(137, .11, .022, -1.8) + vent(407, 1170, .086, .028)
    + .65*late(contact(405), .134), -1)
put(19.9331, .36, vent(668, 2000, .068, .033) + late(air(183, 610, .063), .052), -1)
put(20.3231, .37, vent(940, 2350, .037, .018) + late(vent(344, 1030, .055, .005), .107), -1)

# 희귀 획득은 공기압의 여운, 진화는 회전 후 체결, 부활은 다시 뛰는 두 번의 점화.
put(15.8219, 1, chamber(.73*contact(564) + .7*vent(630, 1950, .16, .026)
    + motor(165, .31, .036, -1) + .43*late(vent(490, 1260, .14, .074), .176)), -1)
put(16.9781, 1, chamber(vent(395, 1280, .129, .081) + motor(110, .265, .076, -2)
    + late(.94*contact(320) + 1.2*motor(82, .18, .004) + .78*vent(638, 2470, .094, .018), .214)), -1)
put(18.9752, .7779, chamber(motor(87, .12, .008) + .51*vent(335, 1240, .081, .004)
    + late(motor(147, .175, .026, -1) + .72*vent(620, 1540, .12, .037), .183)), -1)
# 잔여 구간에 원본 멜로디가 남지 않도록 한다.
for start, end in [(16.8219, 16.9781), (17.9781, 18.0762)]:
    out[round(start*sr):round(end*sr)] = 0

# 전투 전환. 엔진이 차오르는 소리와 보스의 감속, 두 번째 단계의 거친 재점화를 구분한다.
put(24.3, .53, chamber(motor(110, .14, .027, -1.5) + .81*vent(482, 1380, .095, .041)
    + .57*late(contact(330), .091)), -1)
put(24.86, .23, contact(618) + .8*late(air(222, 890, .046), .029), -1)
put(25.12, .32, air(776, 2550, .056) + .81*late(contact(270), .058)
    + .37*late(air(320, 825, .044), .116), -1)
put(25.47, .84, chamber(1.25*motor(82, .28, .029, 3) + .52*vent(356, 1030, .21, .039)
    + .74*late(motor(63, .16, .008) + .63*vent(421, 1450, .094, .012), .218)), -1)
put(26.34, .60, chamber(vent(478, 1710, .079, .008) + motor(84, .16, .005)
    + late(motor(120, .149, .016, -2) + .85*vent(358, 970, .123, .015), .139)), -1)
put(26.97, .60, chamber(contact(412) + late(motor(165, .174, .025, -1)
    + .66*vent(510, 1500, .114, .04), .045)), -1)
# 280 ms 뒤에는 새로 점화하지 않고, 추진부에서 압력이 빠지는 여운으로 끝낸다.
out = np.pad(out, (0, round(27.84*sr)-len(out)))
release = vent(565, 1820, .077, .014) + .62*motor(107, .09, .009)
release += .46*late(air(271, 1010, .058, .009), .036)
put(27.6, .225, release, -1)
buffer = BytesIO()
wavfile.write(buffer, sr, out)
result = buffer.getvalue()
if args.check:
    if not path.is_file() or path.read_bytes() != result:
        raise SystemExit('slice/sfx.wav가 원본에서 합성한 결과와 다릅니다.')
    print('효과음 재현 일치', len(result), sha256(result).hexdigest()[:12])
else:
    path.write_bytes(result)
