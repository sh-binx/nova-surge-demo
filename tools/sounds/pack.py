"""낱개 소리를 MP3 하나로 묶고 index.html 의 위치 표를 새로 쓴다.

휴대폰 메모리를 아끼려고 32kHz 스테레오로 묶는다. MP3 는 디코더마다 앞에 붙는 빈 구간이 달라서,
맨 앞에 표식 충격음을 하나 두고 게임이 그 위치를 찾아 전체를 맞춘다.
"""
import re, subprocess, sys, tempfile
from pathlib import Path
import numpy as np, soundfile as sf
from scipy.signal import resample_poly

ROOT = Path(__file__).resolve().parents[2]; RATE = 32000; MARK = .05; GAP = .03
MP3, HTML, LEVEL = ROOT / 'slice/sfx.mp3', ROOT / 'slice/index.html', Path(__file__).resolve().parent / 'level.json'


def base(k): # 변주 번호와 조성 표시를 뗀 이름
    k = re.sub('A$', '', k); return k if k == 'bossP2' else re.sub(r'\d$', '', k)
def trim(x, loop): # 귀에 닿지 않는 꼬리를 자른다
    if loop: return x
    e = np.abs(x).max(1); last = np.nonzero(e > e.max() * 10 ** (-52 / 20))[0][-1] + 1; y = x[:last].copy(); f = min(len(y) // 5, 700); y[-f:] *= np.cos(np.linspace(0, np.pi / 2, f))[:, None] ** 2; return y


def build(got, loops):
    buf = [np.zeros((round(.12 * RATE), 2))]; buf[0][round(MARK * RATE)] = .9; at = len(buf[0]); table = {}
    for k, x in got.items():
        y = trim(resample_poly(x, 320, 441, axis=0), re.sub('A$', '', k) in loops); y = y / np.abs(y).max() * .89; m = len(y); lead = 0
        if k in loops: # 반복 재생은 앞뒤에 같은 소리를 덧대 압축 이음매를 피한다
            lead = round(.05 * RATE); y = np.concatenate([y[-lead:], y, y[:lead]])
        table[k] = [round((at + lead) / RATE - MARK, 5), round(m / RATE, 5)]; buf += [y, np.zeros((round(GAP * RATE), 2))]; at += len(y) + round(GAP * RATE)
    return np.concatenate(buf), table


def encode(x, out):
    with tempfile.TemporaryDirectory() as d:
        w = Path(d) / 'a.wav'; sf.write(w, x, RATE, subtype='PCM_16'); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', w, '-c:a', 'libmp3lame', '-b:a', '160k', '-ar', str(RATE), '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', out], check=True)


def aligned(p):
    x, sr = sf.read(p); i = int(np.argmax(np.abs(x[:round(.11 * sr)]).max(1))); return x, i


def main(got, loops, check):
    import json
    x, table = build(got, loops); level = json.loads(LEVEL.read_text()) if LEVEL.exists() else {}
    if check:
        y, mark = aligned(MP3); bad = []
        for k, (a, d) in table.items():
            s = round((a + MARK) * RATE); e = s + round(d * RATE); u = x[s:e].ravel(); v = y[s - round(MARK * RATE) + mark:][:e - s].ravel(); c = float(np.corrcoef(u[:len(v)], v)[0, 1])
            if c < .95: bad.append((k, round(c, 3)))
        t = HTML.read_text(); same = all(f"{k}:[{a:g},{d:g}," in t for k, (a, d) in table.items())
        print(len(table), '개 대조', '위치 표 일치' if same else '위치 표 다름', '소리 다름 ' + str(bad) if bad else '소리 일치'); sys.exit(bool(bad) or not same)
    encode(x, MP3); y, mark = aligned(MP3)
    rows, line = [], ''
    for k, (a, d) in table.items():
        c = f"{k}:[{a:g},{d:g},{level.get(base(k), .1):.4g}],"
        if len(line) + len(c) > 230: rows.append(line); line = ''
        line += c
    rows.append(line.rstrip(',')); t = HTML.read_text(); s = t.index(' SMP:{'); e = t.index('},', s)
    HTML.write_text(t[:s] + ' SMP:{' + '\n  '.join(rows) + t[e:]); print('묶음', round(len(x) / RATE, 1), '초', MP3.stat().st_size // 1024, 'KB 표식', mark, '표본')


if __name__ == '__main__': # 소리는 그대로 두고 level.json 의 음량만 표에 옮긴다
    import json
    level = json.loads(LEVEL.read_text()); t = HTML.read_text(); s = t.index(' SMP:{'); e = t.index('},', s)
    row = lambda m: f"{m[1]}:[{m[2]},{m[3]},{level[base(m[1])]:.4g}]"
    HTML.write_text(t[:s] + re.sub(r'(\w+):\[([\d.]+),([\d.]+),[\d.]+\]', row, t[s:e]) + t[e:])
