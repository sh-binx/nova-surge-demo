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
# 기존 묶음의 조각 시작점은 유지한다. 새 스침 세 가지와 경험치만 끝에 추가한다.
out = np.pad(data[:663139], (0, 21661))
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
    body = ring(176+9*i, .025, 580, .006) + .54*ring(395, .024, 330, .008)
    vent = air(820, 3800, .014)*.52 + late(air(450, 1200, .025), .009+i*.003)*.35
    put(at, [.18, .20][i], body + vent + .28*ring(1180-i*85, .027, 160), -1)
put(1.29, .1, air(970, 4950, .009) + ring(730, .016, 1100, .004)
    + late(ring(1160, .015), .006) + .45*ring(2130, .012), -1)
# 격추의 파열과 멀어지는 파편
put(1.42, .38, 1.1*air(280, 1440, .056) + .5*air(1550, 5400, .027)
    + 1.3*ring(93, .082, 210, .013) + .7*late(air(360, 2300, .058), .045)
    + .55*late(air(1350, 4400, .016), .091), -1)
# 기체 양옆을 지나는 공기와 유리 같은 잔향. 충전 완료음과 같은 A·E 음군을 사용한다.
for i, f in enumerate([1320, 1480, 1760]):
    wind = air(1900, 5600, .033, .018) + .74*air(630, 1750, .05, .012)
    glint = ring(f, .037, -270, .012, .011) + .35*ring(f*1.503, .024, -190)
    put(20.75+i*.17, .15, wind + late(glint, .009), -1)
put(21.26, .12, ring(880, .025) + .28*ring(1757, .018) + .17*air(1200, 3000, .013), -1)
# 완충은 E에서 A로 걸린다. 꼬리에만 짧은 두 번의 반사음을 둔다.
chime = .68*ring(659, .077) + .27*ring(1322, .044) + .17*air(1800, 5100, .023)
chime += late(ring(880, .095, 10) + .43*ring(1762, .058) + .32*ring(440, .086), .084)
put(14.1481, .476, chime + .19*late(chime, .057) + .1*late(chime, .128), -1)
# 서지의 첫 압력파에 이어 공기층의 중심 대역이 내려가고 낮은 A로 풀린다.
front = ring(60, .16, 245, .023) + .53*ring(115, .19, 370, .035)
front += .52*air(800, 4500, .052) + .61*late(air(350, 1700, .107, .016), .022)
tail = .55*air(120, 540, .15, .06) + .32*ring(220, .18, 660, .13, .04)
tail += .31*ring(110, .23, 220, .14, .041) + .2*ring(660, .18, 660, .16, .05)
put(10, 1, front + late(tail, .063) + .2*late(front, .177), -1)
put(19.7831, .12, ring(540, .018, 180) + .45*air(800, 3200, .008)
    + late(.54*ring(1050, .014), .008), -1)
wavfile.write(path, sr, out)
