# অ্যাপের সব বাক্যের AI কণ্ঠ বানানো (অফলাইন, খোলা মডেল; লাইসেন্স CREDITS.md-তে)।
# প্রতিটি বাক্যের কয়েকটি নমুনা বানিয়ে একটি বাংলা speech-recognition মডেলকে শোনানো হয়;
# যেটি সবচেয়ে ঠিকভাবে শোনা যায় সেটি রাখা হয়। ব্যবহার:
#   python generate.py <phrases.json> <tts-মডেল ফোল্ডার> <asr-মডেল ফোল্ডার> <আউটপুট ফোল্ডার> [ভাগ/মোট]
import difflib, json, os, re, subprocess, sys, tempfile
import numpy as np, sherpa_onnx, soundfile as sf

phr, tts_dir, asr_dir, out = sys.argv[1:5]
part, parts = map(int, (sys.argv[5] if len(sys.argv) > 5 else '0/1').split('/'))
here = os.path.dirname(os.path.abspath(__file__))
TAKES = 7
GAP = 0.26   # বাক্যের মাঝে নীরবতা, সেকেন্ড
SPOKEN = [('৯৯৯', 'ট্রিপল নাইন'), ('SOS', 'এসওএস'), ('Send', 'সেন্ড'), ('(', ', '), (')', ''), (':', ','), ('"', '')]
NUKTA = [('\u09dc', '\u09a1\u09bc'), ('\u09dd', '\u09a2\u09bc'), ('\u09df', '\u09af\u09bc')]
YYA = '\u09af\u09bc'

def norm(s):
    for a, b in NUKTA: s = s.replace(a, b)
    return s
# এই TTS মডেল "য়" অক্ষরটা ঠিক উচ্চারণ করে না ("হয়নি" শোনায় "হোসনি"), তাই শুধু কণ্ঠের জন্য
# যেমন শোনায় তেমন বানানে লেখা হয়: হয়েছে → হএছে, দিয়ে → দিএ, নয় → নোএ, দেয়াল → দেআল।
def respell(s):
    s = norm(s)
    s = re.sub('(?<![\u0980-\u09ff])ন' + YYA + '(?![\u0980-\u09ff])', 'নোএ', s)
    for a, b in ((YYA + 'ে', 'এ'), (YYA + 'া', 'আ'), (YYA + 'ো', 'ও'), (YYA + 'ি', 'ই'), (YYA, 'এ')): s = s.replace(a, b)
    return s.replace('\u09a1\u09bc', '\u09dc').replace('\u09a2\u09bc', '\u09dd')
# বাক্যের শেষে দাঁড়ি দিলে মডেল শেষে বাড়তি শব্দ জোড়ে ("মানুষও"), তাই দাঁড়িতে ভেঙে আলাদা আলাদা বলানো হয়
def sentences(s):
    s = norm(s)
    for a, b in SPOKEN: s = s.replace(a, norm(b))
    return [x.strip(' ,') for x in s.split('।') if x.strip(' ,')]
def letters(s):
    # বানানভেদ (কী/কি, ণ/ন, ঁ) বাদ দিয়ে তুলনা
    s = norm(s).replace('ী', 'ি').replace('ূ', 'ু').replace('ণ', 'ন').replace('শ', 'স').replace('ষ', 'স')
    return ''.join(c for c in s if '\u0980' <= c <= '\u09ff' and c not in 'ঁ\u09bc')

tts = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(
    vits=sherpa_onnx.OfflineTtsVitsModelConfig(model=f'{tts_dir}/model.onnx', tokens=f'{tts_dir}/tokens.txt', lexicon='', data_dir=''), num_threads=1)))
asr = sherpa_onnx.OnlineRecognizer.from_transducer(tokens=f'{asr_dir}/tokens.txt', encoder=f'{asr_dir}/encoder.onnx',
    decoder=f'{asr_dir}/decoder.onnx', joiner=f'{asr_dir}/joiner.onnx', num_threads=1, sample_rate=16000, feature_dim=80)
def hear(x, sr):
    s = asr.create_stream(); s.accept_waveform(sr, x); s.accept_waveform(sr, np.zeros(int(sr * .8), np.float32)); s.input_finished()
    while asr.is_ready(s): asr.decode_stream(s)
    return asr.get_result(s)
def trim(x, sr):
    # শেষের ফিসফিস/লেজ কাটা: ২০ms ধাপে শক্তি; শেষ জোরালো অংশের ৯০ms পরে থামা
    w = int(sr * .02); e = np.array([np.sqrt((x[i:i+w] ** 2).mean()) for i in range(0, len(x) - w, w)])
    on = np.where(e > e.max() * .045)[0]
    a, b = max(0, on[0] * w - int(sr * .03)), min(len(x), (on[-1] + 1) * w + int(sr * .09))
    y = x[a:b].copy(); f = int(sr * .06); y[-f:] *= np.linspace(1, 0, f); return y

os.makedirs(out, exist_ok=True)
items = sorted(json.load(open(phr, encoding='utf8')).items())[part::parts]
for pid, p in items:
    parts_, scores, heard = [], [], []
    for sent in sentences(p['text']):
        best = None
        for _ in range(TAKES):
            r = tts.generate(respell(sent), sid=0, speed=1.02); sr = r.sample_rate
            x = trim(np.array(r.samples, np.float32), sr)
            got = hear(x, sr)
            score = difflib.SequenceMatcher(None, letters(sent), letters(got)).ratio()
            if best is None or score > best[0]: best = (score, x, got)
            if score > .975: break
        if parts_: parts_.append(np.zeros(int(sr * GAP), np.float32))
        parts_.append(best[1]); scores.append(best[0]); heard.append(best[2])
    x = np.concatenate(parts_)
    with tempfile.TemporaryDirectory() as d:
        sf.write(d + '/a.wav', x, sr)
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', d + '/a.wav', '-af',
            'highpass=f=70,equalizer=f=250:t=q:w=1:g=1.2,equalizer=f=3200:t=q:w=1.1:g=2,acompressor=threshold=-20dB:ratio=2.2:attack=6:release=90,'
            'loudnorm=I=-16:TP=-1.5:LRA=7,aresample=44100,adelay=15,apad=pad_dur=0.04', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '64k', f"{out}/{p['file']}"], check=True)
    print(json.dumps({'id': pid, 'score': round(min(scores), 3), 'sec': round(len(x) / sr, 2), 'text': p['text'], 'heard': ' । '.join(heard)}, ensure_ascii=False), flush=True)
