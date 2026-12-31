"""효과음 제작 도구. 실제 녹음에서 질감을, 합성에서 무게와 움직임을 얻는다. 모든 신호는 (표본, 좌우) 배열이다."""
from pathlib import Path
import zlib
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt, sosfiltfilt, resample_poly, fftconvolve

SR = 44100
HERE = Path(__file__).resolve().parent
_src = {}


class Dice: # 소리마다 이름으로 씨앗을 정해 언제 구워도 같은 결과가 나온다
    g = np.random.default_rng(1)
    def __getattr__(self, k): return getattr(Dice.g, k)


R = Dice()
def seed(name): Dice.g = np.random.default_rng(zlib.crc32(name.encode()))


def n(sec): return round(sec * SR)
def T(sec): return np.arange(n(sec)) / SR
def db(v): return 10 ** (v / 20)
def st(x): return x if x.ndim == 2 else np.stack([x, x], 1)


def rec(name, rate=1.0, start=0.0, dur=None):
    """녹음 재료. rate 가 1보다 작으면 느리고 낮아져 덩치가 커진다."""
    if name not in _src:
        x, sr = sf.read(HERE / 'src' / f'{name}.wav')
        x = resample_poly(x, 441, 320); _src[name] = x / np.abs(x).max()
    x = _src[name][n(start):]
    m = int(len(x) / rate); y = np.interp(np.arange(m) * rate, np.arange(len(x)), x)
    if dur: y = y[:n(dur)] * fall(min(len(y), n(dur)), .3)
    return y


def cut(x, sec, decay): x = x[:n(sec)]; e = np.exp(-np.arange(len(x)) / SR / decay); return x * (e if x.ndim == 1 else e[:, None])
def fall(k, part): # 끝 부분만 부드럽게 닫는다
    e = np.ones(k); f = max(1, int(k * part)); e[-f:] = np.cos(np.linspace(0, np.pi / 2, f)) ** 2; return e


def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo, min(hi, SR * .49)], 'bandpass', fs=SR, output='sos'), x, axis=0)
def lp(x, f, o=2): return sosfilt(butter(o, min(f, SR * .49), 'lowpass', fs=SR, output='sos'), x, axis=0)
def hp(x, f, o=2): return sosfilt(butter(o, f, 'highpass', fs=SR, output='sos'), x, axis=0)


def curve(sec, pts):
    """[(시각, 값)…] 을 지수 곡선으로 잇는다."""
    t = T(sec); a, b = zip(*pts); return np.exp(np.interp(t, a, np.log(np.maximum(b, 1e-6))))


def env(sec, attack, decay, hold=0.0):
    t = T(sec); a = 1 - np.exp(-t / max(attack, 1e-4) * 3); d = np.exp(-np.maximum(0, t - attack - hold) / decay); return a * d


def noise(sec, tilt=0.0):
    """tilt 0 흰 잡음, 1 분홍, 2 갈색. 폭발은 1.2 안팎, 공기는 .4 안팎이 자연스럽다."""
    k = n(sec); F = np.fft.rfft(R.standard_normal(k)); f = np.fft.rfftfreq(k, 1 / SR); f[0] = f[1]
    x = np.fft.irfft(F * (np.maximum(f, 25) / 1000) ** (-tilt / 2), k); return x / x.std()


def wander(sec, rate, depth): # 난류. 고르지 않은 흔들림이 합성 티를 지운다
    k = max(4, int(sec * rate) + 3); p = R.standard_normal(k); t = np.linspace(0, k - 2, n(sec)); i = t.astype(int); f = t - i; f = f * f * (3 - 2 * f)
    return np.exp(depth * (p[i] * (1 - f) + p[np.minimum(i + 1, k - 1)] * f))


def svf(x, fc, q=.8, mode='bp'):
    """시간에 따라 움직이는 필터"""
    g = np.tan(np.pi * np.minimum(fc, SR * .45) / SR).tolist(); k = 1 / q; a = b = 0.0; out = np.empty(len(x)); X = x.tolist()
    for i, v in enumerate(X):
        G = g[i]; h = 1 / (1 + G * (G + k)); v3 = v - b; v1 = h * (a + G * v3); v2 = b + G * v1; a = 2 * v1 - a; b = 2 * v2 - b
        out[i] = v1 * k if mode == 'bp' else v2 if mode == 'lp' else v - k * v1 - v2
    return out


def phase(f): return 2 * np.pi * np.cumsum(f) / SR


def thump(sec, hi, lo, glide, decay, drive=2.2):
    """가슴에 닿는 저역. 배음을 일부러 만들어 휴대폰 스피커에서도 무게가 남게 한다."""
    t = T(sec); f = lo + (hi - lo) * np.exp(-t / glide); x = np.sin(phase(f)) * np.exp(-t / decay) * np.minimum(1, t / .0015)
    y = np.tanh(drive * x + .25 * drive * x * x); return y / np.abs(y).max()


def saw(f, sec, voices=5, spread=.006, tone=None):
    """여러 대가 살짝 어긋나 울리는 두꺼운 음. 한 줄 전자음을 쓰지 않는다. 좌우로 넓게 퍼진다."""
    t = T(sec); out = np.zeros((len(t), 2)); f = np.broadcast_to(f, t.shape)
    for i in range(voices):
        d = 1 + spread * (2 * i / max(1, voices - 1) - 1) + .0007 * R.standard_normal(); ph = (np.cumsum(f * d) / SR + R.random()) % 1
        inc = np.maximum(f * d / SR, 1e-6); s = 2 * ph - 1 # 계단에서 생기는 겹침 잡음을 눌러 둔다
        lo = ph < inc; u = ph[lo] / inc[lo]; s[lo] -= 2 * u - u * u - 1; hi_ = ph > 1 - inc; u = (ph[hi_] - 1) / inc[hi_]; s[hi_] -= u * u + 2 * u + 1
        p = (i / max(1, voices - 1) - .5) * 1.5; out += s[:, None] * np.array([np.cos((p + 1) * np.pi / 4), np.sin((p + 1) * np.pi / 4)])
    return out / voices ** .5


def modal(sec, modes, spread=.0):
    """두드린 물체의 고유 진동. [(주파수, 세기, 감쇠초)…]"""
    t = T(sec); out = np.zeros((len(t), 2))
    for f, a, d in modes:
        for c in (0, 1): out[:, c] += a * np.sin(2 * np.pi * f * (1 + spread * R.standard_normal()) * t + R.random() * 6.28) * np.exp(-t / d)
    return out * np.minimum(1, t / .0006)[:, None]


def metal(sec, base, bright=1.0, decay=.08, k=14):
    """두꺼운 금속판. 배음이 맞지 않아 음으로 들리지 않는다."""
    m = [(base * (1 + .93 * i ** 1.23 + .21 * R.random()), bright ** i * (.55 + .45 * R.random()), decay / (1 + .3 * i)) for i in range(k)]
    return modal(sec, [q for q in m if q[0] < 16000], .0015)


def grains(sec, names, count, amp, rate=(.7, 1.6), decay=.5, t0=.02, hi=6000):
    """파편. 녹음 조각을 여러 높이와 방향으로 흩뿌린다."""
    out = np.zeros((n(sec), 2))
    for _ in range(count):
        at = t0 + R.exponential(decay)
        if at > sec - .04: continue
        g = rec(names[R.integers(len(names))], R.uniform(*rate), R.uniform(0, .02), R.uniform(.04, .16)); g = lp(g, R.uniform(.35, 1) * hi)
        i = n(at); g = g[:len(out) - i] * amp * R.uniform(.3, 1) * np.exp(-at / decay * .7); p = R.uniform(.12, .88)
        out[i:i + len(g)] += g[:, None] * np.array([np.sqrt(1 - p), np.sqrt(p)]) * 1.3
    return out


def crackle(sec, rate, lo, hi, decay=None, sharp=.0009):
    """전기 방전과 불티"""
    k = n(sec); out = np.zeros((k, 2)); m = R.poisson(rate * sec); at = np.sort(R.uniform(0, sec, m))
    for a in at:
        i = int(a * SR); L = min(k - i, n(R.uniform(.001, .007))); v = R.lognormal(0, .7) * (np.exp(-a / decay) if decay else 1); g = R.standard_normal(L) * np.exp(-np.arange(L) / (sharp * SR)); p = R.uniform(.15, .85)
        out[i:i + L] += v * g[:, None] * np.array([np.sqrt(1 - p), np.sqrt(p)])
    return bp(out, lo, hi)


def room(kind):
    """같은 우주에 있게 하는 울림. 정비실, 조종석 밖, 멀리 터지는 큰 공간."""
    keep = Dice.g; seed('room' + kind); rt, lo, hi, pre = {'deck': (.26, 260, 6500, .004), 'space': (.85, 190, 5200, .011), 'vast': (1.7, 130, 3800, .022)}[kind]
    k = n(rt * 1.15); t = np.arange(k) / SR; out = np.zeros((k, 2))
    for c in (0, 1): # 높은 소리가 먼저 사라진다
        w = R.standard_normal(k); a, b, d = lp(w, 700), bp(w, 700, 2600), hp(w, 2600); out[:, c] = a * np.exp(-6.9 * t / rt) + .8 * b * np.exp(-6.9 * t / (rt * .74)) + .5 * d * np.exp(-6.9 * t / (rt * .4))
        for _ in range(9): i = n(pre + R.uniform(0, rt * .09)); out[i, c] += R.uniform(-1, 1) * 7
    out = hp(lp(out, hi), lo); out[:n(pre)] = 0; Dice.g = keep
    return out / np.sqrt((out ** 2).sum(0).mean())


_room = {}
def verb(x, kind, wet, dry=1.0, tail=None):
    if kind not in _room: _room[kind] = room(kind)
    x = st(x); h = _room[kind]; m = x.mean(1); y = np.stack([fftconvolve(.7 * m + .3 * x[:, c], h[:, c]) for c in (0, 1)], 1)
    k = len(y) if tail is None else min(len(y), len(x) + n(tail)); out = np.zeros((k, 2)); out[:min(k, len(x))] = x[:k] * dry; return out + y[:k] * wet


def mix(sec, *layers):
    """(시작초, 세기, 소리[, 좌우 -1~1])"""
    out = np.zeros((n(sec), 2))
    for L in layers:
        at, g, x = L[:3]; x = st(np.asarray(x)); i = n(at); k = min(len(x), len(out) - i)
        if k <= 0: continue
        p = L[3] if len(L) > 3 else 0; out[i:i + k] += x[:k] * g * np.array([min(1, 1 - p), min(1, 1 + p)])
    return out


def unit(x): return x / (np.abs(x).max() + 1e-9)
def drive(x, k): return np.tanh(x * k) / np.tanh(k)


def shelf(x, f, gain):
    """저음 선반 필터"""
    a = 10 ** (gain / 40); w = 2 * np.pi * f / SR; c, s = np.cos(w), np.sin(w) / 2 * 2 ** .5; q = 2 * a ** .5 * s
    b = np.array([a * ((a + 1) - (a - 1) * c + q), 2 * a * ((a - 1) - (a + 1) * c), a * ((a + 1) - (a - 1) * c - q)]); d = np.array([(a + 1) + (a - 1) * c + q, -2 * ((a - 1) + (a + 1) * c), (a + 1) + (a - 1) * c - q])
    return sosfilt(np.r_[b, d][None] / d[0], x, axis=0)


def loud(x): # 125ms 창에서 가장 큰 순간
    k = n(.125); c = np.cumsum(np.pad(x, k) ** 2); return 10 * np.log10((c[k:] - c[:-k]).max() / k + 1e-12)


def small(x):
    """휴대폰 스피커 근사(500Hz 아래가 사라진다)에서 잃는 크기"""
    m = x.mean(1); F = np.fft.rfft(sosfilt(butter(4, 500, 'highpass', fs=SR, output='sos'), m)); f = np.maximum(np.fft.rfftfreq(len(m), 1 / SR), 1)
    a = 1.2589 * 12194 ** 2 * f ** 4 / ((f * f + 20.6 ** 2) * np.sqrt((f * f + 107.7 ** 2) * (f * f + 737.9 ** 2)) * (f * f + 12194 ** 2)); return loud(m) - loud(np.fft.irfft(F * a, len(m)))


def plasma(sec, lo, hi, rate=420, depth=.8):
    """타오르는 가스. 세기가 빠르게 뒤집히며 불꽃의 결이 생긴다."""
    return bp(np.stack([noise(sec, .5) * wander(sec, rate, depth) for _ in (0, 1)], 1), lo, hi)


def rubble(sec, count, peak, spread, rate=(1, 2.3), hi=11000):
    """돌가루와 파편. 한 덩이가 아니라 수십 조각이 peak 둘레에 몰려 부서진다."""
    out = np.zeros((n(sec), 2)); names = ('breakup', 'strike', 'frame', 'stamp', 'relay', 'buckling')
    for _ in range(count):
        at = abs(R.normal(peak, spread))
        if at > sec - .02: continue
        g = rec(names[R.integers(len(names))], R.uniform(*rate), R.uniform(0, .06), R.uniform(.01, .06)); g = hp(lp(g, R.uniform(.4, 1) * hi), 260)
        i = n(at); g = unit(g)[:len(out) - i] * R.lognormal(-.9, .6) * np.exp(-np.arange(min(len(g), len(out) - i)) / SR / .016); p = R.uniform(.08, .92)
        out[i:i + len(g)] += g[:, None] * np.array([np.sqrt(1 - p), np.sqrt(p)])
    return out


def fracture(sec, base, count=5, decay=.014):
    """단단한 것이 갈라지는 순간. 아주 짧은 파열과 서로 맞지 않는 울림 몇 개."""
    m = [(base * R.uniform(1, 7.5), R.uniform(.35, 1), decay * R.uniform(.5, 1.6)) for _ in range(count)]
    snap = hp(noise(.02), 1800) * np.exp(-T(.02) / .0016)
    return mix(sec, (0, .8, unit(modal(sec, m, .004))), (0, .75, unit(snap)))


def airy(x, amount, lo=2400, hi=10500):
    """소리의 크기를 따라가는 고운 입자. 먹먹한 저음 덩어리에 불꽃과 먼지의 결을 입힌다."""
    k = len(x); w = np.hanning(n(.008)); e = np.sqrt(np.convolve((x ** 2).mean(1), w / w.sum(), 'same')); g = plasma(k / SR + .01, lo, hi, 520, .7)[:k]
    return x + .65 * amount * np.tanh(g / g.std() / 2.5)[:, :] * 2.5 * e[:, None]


def glue(x, k=1.3, lo=None, hi=None, loss=4.5, air=0., tail=.22):
    """마무리. 층을 한 덩어리로 묶고 앞뒤를 깨끗이 닫는다. 저음이 휴대폰에서 다 사라지지 않도록 배음을 채운다."""
    x = unit(x)
    if lo: x = hp(x, lo)
    if hi: x = lp(x, hi)
    x = drive(unit(x), k); low = unit(bp(x, 110, 420)); extra = unit(bp(np.tanh(5 * low + .8), 480, 2600)) # 저음의 배음
    for _ in range(12):
        if small(x) <= loss: break
        x = unit(shelf(x, 330, -1.1) + .035 * extra)
    if air: x = unit(airy(x, air))
    f = n(.0008); x[:f] *= np.linspace(0, 1, f)[:, None]; x *= fall(len(x), tail)[:, None]; return unit(x)


def boom(sec, size, bright=1.0, debris=10, vast='space', wet=.3):
    """폭발 하나. 갈라짐, 몸통, 불덩이, 저역, 잔해, 울림이 시간차를 두고 겹친다."""
    crack = hp(noise(.03), 900) * np.exp(-T(.03) / .004); core = drive(rec('blast', 1.12 / size ** .55), 1.6)
    fire = svf(noise(sec, 1.1), curve(sec, [(0, 7200 * bright), (.05 * size, 2600 * bright), (.3 * size, 620), (sec, 190)]), .6, 'lp') * wander(sec, 34 / size, .5) * env(sec, .006 * size, .15 * size, .02 * size)
    wide = np.stack([fire, svf(noise(sec, 1.1), curve(sec, [(0, 6000 * bright), (.06 * size, 2100 * bright), (.3 * size, 520), (sec, 170)]), .6, 'lp') * wander(sec, 30 / size, .5) * env(sec, .009 * size, .17 * size, .02 * size)], 1)
    sub = thump(min(sec, .9 * size), 165 / size ** .4, 41 / size ** .25, .035 * size, .16 * size, 2.6)
    x = mix(sec, (0, .5 * bright, unit(crack)), (.002, .95, unit(core)), (.004, .62, unit(wide)), (.001, .7, sub))
    if debris: x += .42 * grains(sec, ['frame', 'strike', 'relay', 'stamp'], debris, 1, (.55, 1.5), .12 * size, .05 * size) + .12 * unit(crackle(sec, 90, 900, 6000, .22 * size))
    return verb(x, vast, wet)[:n(sec)]
