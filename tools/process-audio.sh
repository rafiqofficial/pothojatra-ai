#!/bin/bash
# নতুন রেকর্ডিং প্রসেস করা: audio/ ফোল্ডারের .m4a/.wav/.aac ফাইল → প্রফেশনাল মানের .mp3
# ব্যবহার (প্রজেক্ট ফোল্ডার থেকে):   ./tools/process-audio.sh
#  - মূল ফাইল আগে audio-backup/<তারিখ>/ ফোল্ডারে কপি হয় (কখনো মোছা হয় না)
#  - নয়েজ কমানো, শুরু-শেষের নীরবতা কাটা, ভলিউম সমান (−১৬ LUFS), mono 64kbps — tools/voice.sh দেখুন
#  - শুধু phrases.js-এর তালিকার নামগুলো প্রসেস হয়; ভুল নাম হলে জানায়
#  - mp3 আগেই থাকলে আর মূল ফাইল তার চেয়ে পুরনো হলে বাদ দেয়
set -euo pipefail
cd "$(dirname "$0")/.."
command -v ffmpeg >/dev/null || { echo "ffmpeg নেই। ইনস্টল করুন:  brew install ffmpeg"; exit 1; }
KNOWN=$(node -e 'const fs=require("fs"),vm=require("vm");const c={};vm.createContext(c);vm.runInContext(fs.readFileSync("js/phrases.js","utf8")+";this.P=PHRASES",c);console.log(Object.values(c.P).map(p=>p.file.replace(/\.mp3$/,"")).join(" "))')
BK="audio-backup/$(date +%Y-%m-%d)-originals"
done_n=0; skip_n=0; bad=()
shopt -s nullglob
for f in audio/*.m4a audio/*.wav audio/*.aac; do
  b=$(basename "${f%.*}")
  if [[ " $KNOWN " != *" $b "* ]]; then bad+=("$(basename "$f")"); continue; fi
  if grep -qE "^$b([[:space:]]|$)" tools/audio-hold.txt 2>/dev/null; then echo "⏸ $b আটকে রাখা (tools/audio-hold.txt দেখুন)"; continue; fi
  out="audio/$b.mp3"
  if [[ -f "$out" && "$out" -nt "$f" ]]; then skip_n=$((skip_n+1)); continue; fi
  mkdir -p "$BK"; [[ -f "$BK/$(basename "$f")" ]] || cp -p "$f" "$BK/"
  ./tools/voice.sh "$f" "$out"
  done_n=$((done_n+1))
done
echo "প্রসেস হলো: $done_n | আগেই ছিল: $skip_n"
if ((${#bad[@]})); then echo "⚠️ phrases.md-তে নেই এমন নাম (ভুল নাম?):"; printf '   %s\n' "${bad[@]}"; fi
node tools/gen-phrases.js
