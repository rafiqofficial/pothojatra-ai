# এক ফাইলে পরপর বলা অনেক কথা কেটে আলাদা ক্লিপ বানানো (Google AI Studio-র "Enzo" কণ্ঠ, বা মানুষের রেকর্ড)।
# কোন টুকরো কোন কথা, তা একটি বাংলা speech-recognition মডেল দিয়ে মেলানো হয়। না মিললে সেটা বাদ, আর "আবার" বলে দেখায়।
#   python split_recording.py <parts.json> <ভাগ নম্বর> <অডিও ফাইল> <asr ফোল্ডার> <আউটপুট>
import difflib, json, os, subprocess, sys, tempfile
import numpy as np, soundfile as sf, sherpa_onnx

parts, no, audio, asr_dir, out = sys.argv[1:6]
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
# পরপর টুকরোগুলো পরপর বাক্যে ভাগ করা (একটা বাক্যে ১-১২ টুকরো), মোট মিল সবচেয়ে বেশি যেভাবে হয়
def align(segs, texts, heard):
    n, m = len(segs), len(texts); best = np.full((m + 1, n + 1), -1e9); back = {}
    best[0, :] = 0
    for i in range(1, m + 1):
        for j in range(n + 1):
            opts = [(best[i - 1, j], None)] + ([(best[i, j - 1], 'skip')] if j else [])
            for k in range(max(0, j - 12), j):
                got = letters(''.join(heard[k:j])); r = difflib.SequenceMatcher(None, letters(texts[i - 1]), got, autojunk=False).ratio()
                opts.append((best[i - 1, k] + r, (k, r)))
            best[i, j], back[i, j] = max(opts, key=lambda o: o[0])
    res, i, j = [None] * m, m, n
    while i:
        b = back[i, j]
        if b == 'skip': j -= 1; continue
        if b: res[i - 1] = (b[0], j, b[1]); j = b[0]
        i -= 1
    return res

os.makedirs(out, exist_ok=True)
todo = json.load(open(parts, encoding='utf8'))[int(no) - 1]
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', audio, '-ar', str(SR), '-ac', '1', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
x = np.frombuffer(raw, np.float32); best = None
for gap in (0.5, 0.34, 0.22):  # কতটা নীরবতায় কাটলে সবচেয়ে ভালো মেলে
    segs = pieces(x, SR, gap); heard = [hear(x[a:b], SR) for a, b in segs]; res = align(segs, [p['text'] for p in todo], heard)
    total = sum(r[2] for r in res if r)
    if best is None or total > best[0] + .05: best = (total, segs, heard, res, gap)
_, segs, heard, res, gap = best; bad = []
print(f'{len(x) / SR:.0f} সেকেন্ড, {len(segs)} টুকরো, নীরবতা {gap}')
tmp = tempfile.mkdtemp()
for p, r in zip(todo, res):
    if not r or r[2] < MIN_SCORE: bad.append(p['id']); print('আবার', p['id'], r and round(r[2], 2), p['text'][:60], '|', r and ' '.join(heard[r[0]:r[1]])[:60]); continue
    a, b = max(0, segs[r[0]][0] - int(SR * .03)), min(len(x), segs[r[1] - 1][1] + int(SR * .08))
    y = x[a:b].copy(); f = int(SR * .04); y[-f:] *= np.linspace(1, 0, f); sf.write(tmp + '/a.wav', y, SR)
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', tmp + '/a.wav', '-af',
        'silenceremove=stop_periods=-1:stop_duration=0.4:stop_threshold=-45dB,loudnorm=I=-16:TP=-1.5:LRA=7,aresample=44100,adelay=15,apad=pad_dur=0.04',
        '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '64k', f"{out}/{p['file']}"], check=True)
print(f'ঠিক {len(todo) - len(bad)}/{len(todo)}')
