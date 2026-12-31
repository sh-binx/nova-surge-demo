"""실제 게임 엔진이 낸 소리를 재서 level.json 을 고친다. 사용: python level.py <렌더 폴더> [--write]

기준 0dB 는 전투 음악의 큰 구간(90백분위). 휴대폰 스피커 근사와 귀 가중을 거친 125ms 크기로 잰다.
"""
import json, sys
from pathlib import Path
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt

TARGET = dict(hit=-4, hitB=-2, xp=-4, shot=-2, graze=8, coin=2, crit=4, eshot=2, ui=2, mine=4, heart=3, streak=7, kill=5, dash=6, blastS=6, hatch=5, release=7, pop=2, pick=4, magnet=8, blink=7, wave=7, rail=8, reroll=5,
    block=11, barUp=8, shieldDown=11, heal=8, buy=7, crate=7, ready=7, boom=9, lvl=9, epic=9, bigKill=10, surge=10, bomb=11, warn=9, charge=8, leak=12, evolve=10, revive=10, best=7, death=11, bossDown=11, boss=10, bossP2=9, hurt=12, lasLoop=-1, beamLoop=2)
ALIAS = {'hitB': 'hit', 'tele': 'charge', '_sweep': 'charge', '_streak': 'streak'}


def ear(x, sr):
    m = sosfilt(butter(4, 500, 'highpass', fs=sr, output='sos'), x.mean(1)); f = np.maximum(np.fft.rfftfreq(len(m), 1 / sr), 1)
    a = 1.2589 * 12194 ** 2 * f ** 4 / ((f * f + 20.6 ** 2) * np.sqrt((f * f + 107.7 ** 2) * (f * f + 737.9 ** 2)) * (f * f + 12194 ** 2)); y = np.fft.irfft(np.fft.rfft(m) * a, len(m)); k = round(.125 * sr); c = np.cumsum(np.pad(y, (k, 0)) ** 2)
    return 10 * np.log10((c[k:] - c[:-k])[:: sr // 100] / k + 1e-12)


d = Path(sys.argv[1]); here = Path(__file__).resolve().parent; L = here / 'level.json'
q, sr = sf.read(d / 'music-play.wav'); ref = np.percentile(ear(q, sr), 90); got, peak = {}, {}
for p in sorted(d.glob('solo*.json')):
    x, sr = sf.read(p.with_suffix('.wav')); e = ear(x, sr)
    for i, k in enumerate(json.loads(p.read_text())): a = .25 + i * 3.6; got[k] = e[int(a * 100):int((a + 3.55) * 100)].max() - ref; peak[k] = 20 * np.log10(np.abs(x[int(a * sr):int((a + 3.55) * sr)]).max() + 1e-9)
for k, w in (('laser', 'lasLoop'), ('beam', 'beamLoop')): x, sr = sf.read(d / f'{k}.wav'); got[w] = np.median(ear(x, sr)[80:300]) - ref; peak[w] = 20 * np.log10(np.abs(x).max())
level = json.loads(L.read_text()) if L.exists() else {}; far = []
for k, v in got.items():
    if k in ALIAS and k != '_streak' : continue
    n = ALIAS.get(k, k); err = TARGET[n] - v
    if abs(err) > .7: far.append(f'{n}{err:+.1f}')
    level[n] = round(min(.95, level.get(n, .1) * 10 ** (np.clip(err, -20, 20) / 20)), 5)
rel = {'release': 'warn', 'charge': 'tele'} # 경고 안에서 울리는 소리는 그 사건에서 잰 값으로 맞춘다
if 'tele' in got: level['charge'] = round(min(.95, level.get('charge', .1) * 10 ** ((TARGET['charge'] - got['tele']) / 20)), 5)
level['release'] = round(level['warn'] * .85, 5)
print('기준', round(ref, 1), '| 벗어남', ' '.join(far) or '없음', '| 큰 피크', ' '.join(f'{k}{v:.0f}' for k, v in peak.items() if v > -5))
if '--write' in sys.argv: L.write_text(json.dumps(dict(sorted(level.items())), indent=1))
