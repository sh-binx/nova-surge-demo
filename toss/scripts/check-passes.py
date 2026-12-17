"""qa-cues.mjs <경로 접두어> --passes로 녹음한 게임 출력 검사. NumPy와 SciPy가 필요하다."""
from pathlib import Path
import sys
import numpy as np
from scipy import signal
from scipy.io import wavfile

rate = 44100
hp = signal.butter(4, 500, 'highpass', fs=rate, output='sos')
poles = [-2*np.pi*20.6]*2 + [-2*np.pi*12194]*2 + [-2*np.pi*107.7, -2*np.pi*737.9]
gain = (2*np.pi*12194)**2 * 10**.1
b, a = signal.bilinear(*signal.zpk2tf([0]*4, poles, gain), rate)


def load(name):
    sr, samples = wavfile.read(Path(sys.argv[1] + '-' + name + '.wav'))
    assert sr == rate and samples.shape == (14*rate, 2)
    assert np.abs(samples.astype(float)).max() < .999*32768
    return samples / 32768


def windows(audio):
    # 같은 음악·연사에 스침만 더한 쌍이다. 필터를 자르기 전 전체 파형에 적용한다.
    channels = np.column_stack([audio, audio.mean(axis=1)])
    weighted = signal.lfilter(b, a, signal.sosfilt(hp, channels, axis=0), axis=0)
    power = np.vstack([np.zeros(3), np.cumsum(weighted**2, axis=0)])
    length = int(.125*rate)
    start = np.arange(0, len(audio)-length, rate//100)
    return 10*np.log10((power[start+length]-power[start])/length + 1e-14)


reference = load('control')
passed = load('pass')
assert np.array_equal(reference[:15000], passed[:15000])
base, mixed, dense = map(windows, [reference, passed, load('dense')])
direction, mono = [], []
for index in range(18):
    start = 70 + index*67
    cue = mixed[start:start+7].max(axis=0)
    control = base[start:start+7].max(axis=0)
    direction.append((cue[1]-cue[0]) * (1 if index % 2 else -1))
    mono.append(cue[2]-control[2])
change = np.median(dense[:, 2]) - np.median(base[:, 2])
print('좌우 차 최소·중앙값, 모노 증가 중앙값, 연속 스침의 전체 중앙값 변화(dB)',
      np.round([min(direction), np.median(direction), np.median(mono), change], 2))
assert min(direction) > .8 and np.median(mono) > .8 and change < 1.1
