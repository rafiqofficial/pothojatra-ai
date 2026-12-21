#!/bin/bash
# ব্যবহার: voice.sh <input> <output.mp3>
# ১) ৮০Hz-এর নিচে কাটা  ২) হালকা নয়েজ কমানো (afftdn)
# ৩) নীরবতা কাটা: কথা শুরুর ১২০ms আগে থেকে, শেষের ১৫০ms পর পর্যন্ত (নরম "স" যেন না কাটে;
#    শুরু/শেষের ছোট বোতাম-টক বা নিঃশ্বাস বাদ)
# ৪) ৩kHz +২.৫dB  ৫) হালকা compressor  ৬) fade-in ১০ms / fade-out ৩০ms
# ৭) দুই ধাপে loudnorm −১৬ LUFS (linear; pitch/গতি অপরিবর্তিত, echo/reverb নেই)  ৮) mono 44.1k 64kbps MP3
set -euo pipefail
IN="$1"; OUT="$2"
CLEAN="highpass=f=80:poles=2,afftdn=nr=10:nf=-55:tn=1"
# কথার শুরু/শেষ খোঁজা (নয়েজ কমানোর পরের শব্দে)
# কথার শুরু/শেষ খোঁজা (নয়েজ কমানোর পরের শব্দে, ১০ms ধাপে):
#  -50dB-এর ওপরের অংশগুলো খুঁজি; সবচেয়ে জোরালো অংশ থেকে শুরু করে পাশের অংশ যোগ করি
#  শুধু যদি ফাঁক ≤0.6s আর শব্দটা মূল কথার চেয়ে 25dB-এর বেশি নিচু না হয়
#  (ফলে শেষের বোতাম-টক/নিঃশ্বাস বাদ যায়, কিন্তু কমার বিরতি থাকে)। তারপর আগে 120ms, পরে 150ms।
read ST EN < <(ffmpeg -hide_banner -loglevel error -i "$IN" -af "$CLEAN" -ac 1 -ar 16000 -f s16le - | python3 -I -c "
import sys,array,math
a=array.array('h',sys.stdin.buffer.read());w=160
db=[20*math.log10((math.sqrt(sum(x*x for x in a[i:i+w])/w) or 1)/32768) for i in range(0,len(a)-w,w)]
segs=[]
for i,d in enumerate(db):
  if d>-50:
    if segs and i-segs[-1][1]<=8: segs[-1][1]=i
    else: segs.append([i,i])
pk=[max(db[s:e+1]) for s,e in segs]
m=pk.index(max(pk)); top=pk[m]; lo=hi=m
ok=lambda k: pk[k]>=top-25 and segs[k][1]-segs[k][0]>=5
while lo>0 and segs[lo][0]-segs[lo-1][1]<=60 and ok(lo-1): lo-=1
while hi<len(segs)-1 and segs[hi+1][0]-segs[hi][1]<=60 and ok(hi+1): hi+=1
n=len(db)
print(max(0,segs[lo][0]*0.01-0.12), min(n*0.01,(segs[hi][1]+1)*0.01+0.15))")
PRE="${CLEAN},atrim=start=${ST}:end=${EN},asetpts=N/SR/TB,equalizer=f=3000:t=q:w=1.0:g=2.5,acompressor=threshold=-22dB:ratio=3:attack=5:release=80:makeup=1,afade=t=in:d=0.01,areverse,afade=t=in:d=0.03,areverse"
M=$(ffmpeg -hide_banner -nostats -i "$IN" -af "${PRE},loudnorm=I=-16:TP=-1.5:LRA=7:print_format=json" -f null - 2>&1 | sed -n '/^{/,/^}/p')
g(){ echo "$M" | python3 -I -c "import json,sys;print(json.load(sys.stdin)['$1'])"; }
LN="loudnorm=I=-16:TP=-1.5:LRA=7:measured_I=$(g input_i):measured_TP=$(g input_tp):measured_LRA=$(g input_lra):measured_thresh=$(g input_thresh):offset=$(g target_offset):linear=true"
ffmpeg -hide_banner -loglevel error -y -i "$IN" -af "${PRE},${LN},aresample=44100" -ac 1 -ar 44100 -c:a libmp3lame -b:a 64k "$OUT"
echo "$(basename "$IN"): কাটা ${ST}s → ${EN}s"
