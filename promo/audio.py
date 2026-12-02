# 配樂與音效：全部用程式合成（不用外部音檔），音效時間來自畫面同一份事件表 events.json
import json, wave, numpy as np
SR = 48000; DUR = 60.0; N = int(SR * DUR)
rng = np.random.default_rng(3)
L = np.zeros(N); R = np.zeros(N)       # 乾聲
rvL = np.zeros(N); rvR = np.zeros(N)   # 送去殘響的量
def t_(d): return np.arange(int(d * SR)) / SR
def add(buf_pair, start, sig, pan=0.0, gain=1.0, rev=0.0):
    i = int(start * SR)
    if i >= N or i < 0: return
    sig = sig[: N - i]
    l = np.cos((pan + 1) * np.pi / 4) * gain; r = np.sin((pan + 1) * np.pi / 4) * gain
    L[i:i+len(sig)] += sig * l; R[i:i+len(sig)] += sig * r
    if rev: rvL[i:i+len(sig)] += sig * l * rev; rvR[i:i+len(sig)] += sig * r * rev
def lp(x, fc):
    a = np.exp(-2 * np.pi * fc / SR); y = np.zeros_like(x); s = 0.0
    for i in range(len(x)): s = (1 - a) * x[i] + a * s; y[i] = s
    return y
def lp_fast(x, fc):   # FFT 版低通（快）
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); X *= 1 / (1 + (f / fc) ** 4); return np.fft.irfft(X, len(x))
def hp_fast(x, fc):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); X *= (f / fc) ** 4 / (1 + (f / fc) ** 4); return np.fft.irfft(X, len(x))
def bp_fast(x, lo, hi): return lp_fast(hp_fast(x, lo), hi)
def midi(m): return 440 * 2 ** ((m - 69) / 12)
def env_ad(n, a, d):
    t = np.arange(n) / SR; return np.minimum(t / max(a, 1e-4), 1) * np.exp(-t / d)

BPM = 120; BEAT = 60 / BPM; BAR = 4 * BEAT
CH = [(48, [0, 4, 7, 11]), (45, [0, 3, 7, 10]), (53, [0, 4, 7, 11]), (55, [0, 4, 7, 9])]   # Cmaj7 Am7 Fmaj7 G6
PENT = [0, 2, 4, 7, 9]
# ---- 音色
def ep(m, dur, vel=1.0):
    f = midi(m); t = t_(dur); idx = 2.2 * np.exp(-t / .25) + .3
    mod = np.sin(2 * np.pi * f * 1.0 * t) * idx
    s = np.sin(2 * np.pi * f * t + mod) * np.exp(-t / (dur * .55))
    s += .25 * np.sin(2 * np.pi * f * 2 * t + mod * .5) * np.exp(-t / .18)
    s *= np.minimum(t / .004, 1) * np.minimum((dur - t) / .05, 1); return s * vel
def pad(ms, dur):
    t = t_(dur); s = np.zeros_like(t)
    for m in ms:
        f = midi(m)
        for dt in (-.004, 0, .004):
            s += np.sin(2 * np.pi * f * (1 + dt) * t + rng.random() * 6) * .5
            s += (2 * ((f * (1 + dt) * t) % 1) - 1) * .12
    s = lp_fast(s, 1100)
    e = np.minimum(t / .9, 1) * np.minimum((dur - t) / .9, 1); return s * e * .14
def bass(m, dur):
    f = midi(m); t = t_(dur); s = np.sin(2 * np.pi * f * t) + .3 * np.sin(2 * np.pi * f * 2 * t)
    return s * np.exp(-t / (dur * .8)) * np.minimum(t / .006, 1) * np.minimum((dur - t) / .03, 1) * .55
def kick():
    t = t_(.35); f = 48 + 90 * np.exp(-t / .035); ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-t / .11) * .9
def hat(op=False):
    d = .2 if op else .05; t = t_(d); n = hp_fast(rng.standard_normal(len(t)), 6500); return n * np.exp(-t / (.07 if op else .012)) * .16
def snare():
    t = t_(.25); n = bp_fast(rng.standard_normal(len(t)), 1200, 6000) * np.exp(-t / .07)
    return (n * .5 + np.sin(2 * np.pi * 190 * t) * np.exp(-t / .05) * .25) * .55
# ---- 音效（寬頻雜訊為主，不帶玻璃感的高頻叮聲）
def sfx_stone():
    t = t_(.18); n = bp_fast(rng.standard_normal(len(t)), 500, 3200) * np.exp(-t / .018)
    return n * .9 + np.sin(2 * np.pi * 170 * t) * np.exp(-t / .03) * .55
def sfx_card():
    t = t_(.12); n = hp_fast(rng.standard_normal(len(t)), 1800) * np.exp(-t / .016) * np.minimum(t / .002, 1); return n * .55
def sfx_whoosh(d=1.0, a=250, b=3500):
    t = t_(d); n = rng.standard_normal(len(t)); out = np.zeros_like(n)
    # 分段掃頻：用幾個固定頻帶的包絡拼出上掃再下收
    for k, c in enumerate(np.geomspace(a, b, 6)):
        band = bp_fast(n, c * .6, c * 1.5)
        center = .35 + .1 * k / 5; w = .22
        out += band * np.exp(-((t / d - center) ** 2) / (2 * w * w)) * (.7 + .08 * k)
    return out * np.minimum(t / .05, 1) * np.minimum((d - t) / .15, 1) * .45
def sfx_pop(f0=300, f1=520):
    t = t_(.13); f = f0 + (f1 - f0) * np.minimum(t / .05, 1); return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / .035) * .6
def sfx_tick(): t = t_(.06); return (np.sin(2 * np.pi * 760 * t) * .4 + bp_fast(rng.standard_normal(len(t)), 1500, 5000) * .5) * np.exp(-t / .007)
def sfx_thump(): t = t_(.3); return np.sin(2 * np.pi * (70 + 60 * np.exp(-t / .03)) * t) * np.exp(-t / .09) * .9
def sfx_slide(): t = t_(.22); n = bp_fast(rng.standard_normal(len(t)), 800, 4000); return n * np.sin(np.pi * t / .22) ** 2 * .35
def sfx_hit():
    t = t_(.5); n = bp_fast(rng.standard_normal(len(t)), 200, 5000) * np.exp(-t / .05)
    return n * .9 + np.sin(2 * np.pi * (55 + 80 * np.exp(-t / .05)) * t) * np.exp(-t / .16) * 1.1
def sfx_click(): t = t_(.05); return (np.sin(2 * np.pi * 520 * t) * .35 + bp_fast(rng.standard_normal(len(t)), 900, 3500) * .6) * np.exp(-t / .008)
def sfx_slash(): t = t_(.16); n = hp_fast(rng.standard_normal(len(t)), 2500); return n * np.exp(-t / .05) * .5
def sfx_rise(): return sfx_whoosh(.35, 600, 4000) * .5
def sfx_win():
    out = np.zeros(int(1.2 * SR))
    for k, m in enumerate([72, 76, 79, 84]):
        s = ep(m, .9, .7); i = int(k * .08 * SR); out[i:i+len(s)] += s[:len(out)-i]
    return out * .6
# ---- 配樂
bars = int(DUR / BAR)
for b in range(bars + 1):
    t0 = b * BAR; root, ints = CH[b % 4]
    ms = [root + 12 + i for i in ints]
    if b < bars - 1: add(0, t0, pad(ms, BAR + .5), 0, 1.0, .5)
    if b >= 1 and b < bars - 1:
        for beat in range(4):
            if beat in (0, 2) or b >= 4: add(0, t0 + beat * BEAT, kick(), 0, .7 if beat else .85)
    if b >= 2 and b < bars - 2:
        for e in range(8):
            sw = (BEAT / 2) * (.14 if e % 2 else 0)
            add(0, t0 + e * BEAT / 2 + sw, hat(e == 7), (e % 3 - 1) * .3, .8 if e % 2 else .6)
        if b >= 3:
            add(0, t0 + BEAT, snare(), 0, .6); add(0, t0 + 3 * BEAT, snare(), 0, .65)
        add(0, t0, bass(root - 12, BEAT * 1.4), 0, 1.0); add(0, t0 + 2.5 * BEAT, bass(root - 12 + (7 if b % 2 else 0), BEAT * .9), 0, .8)
    # 電鋼琴和弦刷一下＋分解
    if b < bars - 1:
        for k, m in enumerate(ms):
            add(0, t0 + k * .018, ep(m + 12, BEAT * 1.8, .22), -.3 + k * .2, 1.0, .35)
    if b >= 3 and b < bars - 2:
        r2 = np.random.default_rng(100 + b)
        for e in range(8):
            if r2.random() < .62:
                m = 72 + PENT[r2.integers(0, 5)] + (12 if r2.random() < .15 else 0); sw = (BEAT / 2) * (.14 if e % 2 else 0)
                add(0, t0 + e * BEAT / 2 + sw, ep(m, .4, .36), .35 * (1 if e % 2 else -1), 1.0, .4)
# 結尾和弦
add(0, (bars - 1) * BAR, ep(60, 3.0, .5), 0, 1, .5); add(0, (bars - 1) * BAR, ep(64, 3.0, .4), -.2, 1, .5); add(0, (bars - 1) * BAR, ep(67, 3.0, .4), .2, 1, .5); add(0, (bars - 1) * BAR, ep(71, 3.0, .35), 0, 1, .5)
# ---- 音效
ev = json.load(open('events.json'))
for e in ev:
    t, ty, pan, v = e['t'], e['type'], e['pan'], e['vel']
    f = {'stone': (sfx_stone, 1.1), 'card': (sfx_card, 1.0), 'whoosh': (lambda: sfx_whoosh(1.0), 1.0), 'whoosh2': (lambda: sfx_whoosh(.9, 200, 2500), 1.0),
         'pop': (sfx_pop, .8), 'tick': (sfx_tick, .5), 'thump': (sfx_thump, .8), 'slide': (sfx_slide, .8), 'hit': (sfx_hit, 1.0), 'click': (sfx_click, .9),
         'slash': (sfx_slash, .8), 'rise': (sfx_rise, .6), 'win': (sfx_win, .9), 'tilt': (lambda: sfx_whoosh(.7, 200, 1800), .8)}.get(ty)
    if f: add(0, t, f[0](), pan, f[1] * v, .12)
# ---- 殘響
irn = int(1.6 * SR); ti = np.arange(irn) / SR
ir = rng.standard_normal(irn) * np.exp(-ti / .45); ir = lp_fast(ir, 4500); ir /= np.abs(ir).sum() ** .5 * 6
def conv(x):
    n = 1 << int(np.ceil(np.log2(len(x) + irn))); return np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(ir, n), n)[:len(x)]
L += conv(rvL) * .55; R += conv(rvR) * .55
# ---- 母帶：頭尾淡入淡出、軟限幅
fi = np.minimum(np.arange(N) / (.03 * SR), 1); fo = np.clip((N - np.arange(N)) / (2.2 * SR), 0, 1) ** 1.5
L *= fi * fo; R *= fi * fo
pk = max(np.abs(L).max(), np.abs(R).max()); L, R = np.tanh(L / pk * 1.6) * .9, np.tanh(R / pk * 1.6) * .9
st = (np.stack([L, R], 1) * 32767).astype(np.int16)
w = wave.open('build/audio.wav', 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(st.tobytes()); w.close()
print('audio ok', N / SR)
