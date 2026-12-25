#!/bin/bash
# লম্বা Enzo ক্লিপের থামার জায়গা থেকে কেটে ছোট বাক্য বানানো (নতুন রেকর্ড লাগে না)।
# সময়গুলো কথা-চেনার মডেল আর নীরব জায়গা মেপে বসানো।  চালানো: bash tools/ai-voice/cut_short.sh
set -e; cd "$(dirname "$0")/../../audio/ai"
# cut_clip <কোন ক্লিপ> <নতুন নাম> <শুরু> [শেষ]
cut_clip() { ffmpeg -v error -y -ss "$3" ${4:+-to "$4"} -i "$1.mp3" -af "afade=t=in:d=0.015,adelay=30:all=1" -b:a 64k "$2.mp3"; }
cut_clip go_ahead go_on 1.24        # "সামনে চেনা বাধা নেই, | ছড়ি দিয়ে দেখে সোজা এগোন"
cut_clip crowd_many wait_slow 0.70  # "অনেক ভিড়, | থামুন, ধীরে এগোন"
cut_clip ask_help ask_on 0 1.05     # "আপনি বলতে পারেন | : সামনে কী আছে…"
cut_clip app_stopped ask_off 0.665  # "পথযাত্রা | বন্ধ হয়েছে"
cut_clip go_search stop_now 0 0.52  # "থামুন | । আশপাশেও বাধা…"
