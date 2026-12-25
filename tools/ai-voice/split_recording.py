# এক ফাইলে পরপর বলা অনেক কথা কেটে আলাদা ক্লিপ বানানো (Google AI Studio-র "Enzo" কণ্ঠ, বা মানুষের রেকর্ড)।
# কোন টুকরো কোন কথা, তা একটি বাংলা speech-recognition মডেল দিয়ে মেলানো হয়। না মিললে সেটা বাদ, আর "আবার" বলে দেখায়।
#   python split_recording.py <parts.json> <ভাগ নম্বর, বা 2-9> <অডিও ফাইল> <asr ফোল্ডার> <আউটপুট> [জোর করে কাটার সময়, সেকেন্ডে ...]
import difflib, functools, json, math, multiprocessing, os, re, subprocess, sys, tempfile
import numpy as np, soundfile as sf, sherpa_onnx

parts, no, audio, asr_dir, out = sys.argv[1:6]
CUTS = [float(t) for t in sys.argv[6:]]  # দুই বাক্য প্রায় না থেমে বলা হলে, মাঝের সময়
MIN_SCORE, SR = 0.84, 24000
SPOKEN = [('৯৯৯', 'ট্রিপল নাইন'), ('SOS', 'এস ও এস'), ('Send', 'সেন্ড')]

def norm(s): return s.replace('\u09a1\u09bc', '\u09dc').replace('\u09a2\u09bc', '\u09dd').replace('\u09af\u09bc', '\u09df')
def spoken(s):
    for a, b in SPOKEN: s = s.replace(a, b)
    return s
def letters(s):
    s = norm(spoken(s)).replace('ী', 'ি').replace('ূ', 'ু').replace('ণ', 'ন').replace('শ', 'স').replace('ষ', 'স')
    return ''.join(c for c in s if '\u0980' <= c <= '\u09ff' and c != 'ঁ')
asr = sherpa_onnx.OnlineRecognizer.from_transducer(tokens=f'{asr_dir}/tokens.txt', encoder=f'{asr_dir}/encoder.onnx', decoder=f'{asr_dir}/decoder.onnx',
                  joiner=f'{asr_dir}/joiner.onnx', num_threads=2, sample_rate=16000, feature_dim=80)
def hear(x, sr):
    s = asr.create_stream(); s.accept_waveform(sr, x); s.accept_waveform(sr, np.zeros(int(sr * .8), np.float32)); s.input_finished()
    while asr.is_ready(s): asr.decode_stream(s)
    return asr.get_result(s)
def pieces(x, sr, gap):
    w = int(sr * .02); e = np.array([np.sqrt((x[i:i + w] ** 2).mean()) for i in range(0, len(x) - w, w)])
    on = np.where(e > max(e.max() * .02, .0015))[0]; cuts = np.where(np.diff(on) > gap / .02)[0]
    return [(on[a] * w, (on[b] + 1) * w) for a, b in zip(np.r_[0, cuts + 1], np.r_[cuts, len(on) - 1])]
# প্রতিটি বাক্যকে কমা/দাঁড়িতে ভেঙে অংশ বানানো, তারপর পরপর টুকরোকে পরপর অংশে বসানো।
#  ছোট "থামুন" (~০.৩ সেকেন্ড) প্রায়ই কিছুই শোনা যায় না; তখন তার দৈর্ঘ্য দেখে বসানো হয়, যাতে পরের বাক্যে ঢুকে না পড়ে।
def split_parts(texts): return [(i, q.strip()) for i, t in enumerate(texts) for q in re.split(r'[,।:?]', spoken(t)) if q.strip()]
@functools.lru_cache(maxsize=None)
def score(text, got, sec):
    w, g = letters(text), letters(got); fit = math.exp(-abs(math.log(sec / (.12 + .055 * len(w)))))
    return .85 * difflib.SequenceMatcher(None, w, g, autojunk=False).ratio() + .15 * fit if g else (.55 * fit if len(w) <= 9 else 0)
def align(segs, texts, heard):  # লম্বা অডিওতে শুধু কোনাকুনি পথের কাছের ঘরগুলো দেখা হয় (band)
    P = split_parts(texts); n, m = len(segs), len(P); best = np.full((m + 1, n + 1), -1e9); back = {}; best[0, 0] = 0; band = max(60, n * .2); dur = [(b - a) / SR for a, b in segs]
    for i in range(m + 1):
        for j in range(n + 1):
            if abs(j - i * n / max(m, 1)) > band and (i or j) and (i < m or j < n): continue
            opts = []
            if i: opts.append((best[i - 1, j] - .5, ('part', 1, 0)))
            if j: opts.append((best[i, j - 1] - .5, ('seg', 0, 1)))
            for di in range(1, 7):                                       # একসাথে বলা একাধিক অংশ (একই বাক্যের)
                if i < di or P[i - di][0] != P[i - 1][0]: break
                for dj in range(1, 5 if di == 1 else 2):                 # বা এক অংশ একাধিক টুকরোয়
                    if j < dj: break
                    t, h = ''.join(q for _, q in P[i - di:i]), heard[j - dj:j]; v = score(t, ''.join(h), sum(dur[j - dj:j]))
                    v -= .1 * (dj - 1) + (.6 * sum(not q for q in h) if dj > 1 else 0)          # না-চেনা টুকরো অন্যের গায়ে জোড়া নয়
                    if di > 1 and not letters(h[0]).endswith(letters(P[i - 1][1])[:4]) and letters(P[i - 1][1])[:4] not in letters(h[0]): v -= .6   # শেষ অংশ শোনা না গেলে "একসাথে বলা" ধরা নয়
                    opts.append((best[i - di, j - dj] + di * v, ('ok', di, dj)))
            opts = [o for o in opts if o[0] > -1e8]
            if opts: best[i, j], back[i, j] = max(opts, key=lambda o: o[0])
    own, lost, i, j = [[] for _ in texts], [], m, n                      # বাক্য → তার টুকরোগুলো; হারানো অংশ
    while i or j:
        k, di, dj = back[i, j]
        if k == 'ok': own[P[i - 1][0]] = list(range(j - dj, j)) + own[P[i - 1][0]]
        elif k == 'part': lost.append(P[i - 1])
        i -= di; j -= dj
    return best[m, n], own, lost

PAUSE = .06  # বাক্যের ভেতরের বিরতি ছোট করা (আগে-পিছের বাড়তি মিলে ~০.২ সেকেন্ড), যাতে "থামুন" তাড়াতাড়ি শোনা যায়
def join(x, segs, ks, calm=False):  # calm: লম্বা নির্দেশনা, সেখানে স্বাভাবিক বিরতি থাকে
    out = []
    for q, k in enumerate(ks):
        a, b = max(0, segs[k][0] - int(SR * .03)), min(len(x), segs[k][1] + int(SR * .12)); y = x[a:b].copy(); f = int(SR * .03); y[-f:] *= np.linspace(1, 0, f); y[:f // 3] *= np.linspace(0, 1, f // 3)
        rest = min((segs[ks[q + 1]][0] - segs[k][1]) / SR, .5) - .15 if calm and q < len(ks) - 1 else 0
        out += [y] + ([np.zeros(int(SR * max(PAUSE, rest)), np.float32)] if q < len(ks) - 1 else [])
    return np.concatenate(out)

def load(f): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ar', str(SR), '-ac', '1', '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32)
def hear_many(job): f, spans = job; x = load(f); return [hear(x[max(0, a - 480):b + 1200], SR) for a, b in spans]

if __name__ == '__main__':
    os.makedirs(out, exist_ok=True)
    lo, hi = (int(v) for v in (no.split('-') * 2)[:2]); todo = [dict(p, part=k) for k, ps in enumerate(json.load(open(parts, encoding='utf8')), 1) if lo <= k <= hi for p in ps]; texts = [p['text'] for p in todo]
    x = load(audio); best = None; pool = multiprocessing.get_context('spawn').Pool(3)
    for gap in ((0.5, 0.34, 0.22) if hi == lo else (0.22,)):  # কতটা নীরবতায় কাটলে সবচেয়ে ভালো মেলে
        segs = pieces(x, SR, gap)
        for t in CUTS: segs = [v for a, b in segs for v in ([(a, int((t - .06) * SR)), (int((t + .04) * SR), b)] if a < t * SR < b else [(a, b)])]
        q = [segs[k:k + 25] for k in range(0, len(segs), 25)]; heard = [h for hs in pool.imap(hear_many, [(audio, v) for v in q]) for h in hs]; total, own, lost = align(segs, texts, heard)
        if best is None or total > best[0] + .05: best = (total, segs, heard, own, lost, gap)
    _, segs, heard, own, lost, gap = best; used = {k for ks in own for k in ks}
    print(f'{len(x) / SR:.0f} সেকেন্ড, {len(segs)} টুকরো, নীরবতা {gap}, অব্যবহৃত টুকরো {[k for k in range(len(segs)) if k not in used]}, না পাওয়া অংশ {lost}')
    tmp = tempfile.mkdtemp(); report = []
    for n, (p, ks) in enumerate(zip(todo, own)):
        got = ' '.join(heard[k] for k in ks); w = letters(p['text']); r = difflib.SequenceMatcher(None, w, letters(got), autojunk=False).ratio() if ks else 0
        if ks and r < MIN_SCORE:                                         # একটু ধীরে বা জোরে শুনিয়ে আবার চেষ্টা
            for f in (.88, 1.12):
                tries = [hear(np.interp(np.arange(0, b - a + 8400, f), np.arange(b - a + 8400), np.pad(x, (0, 9000))[max(0, a - 3600):max(0, a - 3600) + b - a + 8400]).astype(np.float32), SR) for a, b in (segs[k] for k in ks)]
                q = difflib.SequenceMatcher(None, w, letters(' '.join(tries)), autojunk=False).ratio()
                if q > r: r, got = q, ' '.join(tries)
        silent = [k for k in ks if not heard[k]]; ok = bool(ks) and not any(i == n for i, _ in lost) and bool(r >= MIN_SCORE or (silent and r >= .6))
        report.append(dict(part=p['part'], id=p['id'], ok=ok, score=round(r, 2), text=p['text'], heard=got, segs=[[round(segs[k][0] / SR, 2), round(segs[k][1] / SR, 2)] for k in ks], silent=len(silent)))
        print('ঠিক ' if ok else 'আবার', p['id'], round(r, 2), p['text'], '|', got, f'| {len(silent)}টি টুকরো চেনা যায়নি' if silent else '')
        if not ok: continue
        sf.write(tmp + '/a.wav', join(x, segs, ks, calm=len(p['text']) > 60), SR)
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', tmp + '/a.wav', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=7,aresample=44100,adelay=15,apad=pad_dur=0.04',
                        '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '64k', f"{out}/{p['file']}"], check=True)
    odd = [r['id'] for r in report if len(r['segs']) != len(split_parts([r['text']]))]; print('টুকরো আর কমার অংশের সংখ্যা মেলেনি:', odd)
    json.dump(report, open(f'{out}/report{no}.json', 'w'), ensure_ascii=False, indent=1)
    print(f"ঠিক {sum(r['ok'] for r in report)}/{len(todo)}")
