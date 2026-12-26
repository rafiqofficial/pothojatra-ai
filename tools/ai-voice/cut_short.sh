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
cut_clip go_search search_on 0.56   # "থামুন। | আশপাশেও বাধা, ছড়ি দিয়ে পথ খুঁজুন"
cut_clip safety_ok okay 0 0.52       # "ঠিক আছে | , অ্যাপ আবার চলছে"
cut_clip footpath_none not_seen 0.46 # "ফুটপাত | দেখতে পাচ্ছি না"
# ছোট দিক: "ছড়ি দিয়ে দেখে | একটু বামে চাপুন"
cut_clip go_left left_now 0.90
cut_clip go_right right_now 0.885
cut_clip go_middle middle_now 0.83
# শুধু নাম ("বাম পাশেই" + "ডাস্টবিন" জোড়া দিয়ে বলতে): "মনে হচ্ছে | চেয়ার"
cut_clip obstacle_mid name_obstacle 0.605
cut_clip what_stall name_stall 0.56
cut_clip what_barrier name_barrier 0.595
cut_clip what_potted_plant name_plant 0.57
cut_clip what_chair name_chair 0.64
cut_clip what_bench name_bench 0.595
# "টবের | গাছ": শেষ শব্দটা আস্তে, তাই একটু জোরে
ffmpeg -v error -y -ss 0.885 -i what_potted_plant.mp3 -af "volume=7dB,afade=t=in:d=0.015,adelay=30:all=1" -b:a 64k name_tree.mp3
# ---------- সংস্করণ ৮: নতুন রেকর্ড আসা পর্যন্ত, আলাদা ক্লিপের টুকরো জোড়া দিয়ে ----------
# join_clip <নতুন নাম> <ক্লিপ:শুরু:শেষ:জোর_dB:পরের_ফাঁক_ms> ...
join_clip() {
  local out=$1 in=() f="" n=0 c a b g p; shift
  for x in "$@"; do IFS=: read -r c a b g p <<< "$x"
    in+=(-i "$c.mp3"); f+="[$n:a]atrim=$a:$b,asetpts=PTS-STARTPTS,volume=${g:-0}dB,afade=t=in:d=0.012,areverse,afade=t=in:d=0.02,areverse,apad=pad_dur=${p:-0}ms[a$n];"; n=$((n+1)); done
  for ((i=0;i<n;i++)); do f+="[a$i]"; done
  ffmpeg -v error -y "${in[@]}" -filter_complex "${f}concat=n=$n:v=0:a=1,adelay=30:all=1" -b:a 64k "$out.mp3"
}
join_clip cut_scan hold_upright:0:0.52:0:80 right_now:0:0.56:0:200 left_now:0:0.565:0:90 money_wait:1.49:1.84:8   # "ফোনটা | একটু ডানে, | একটু বামে | ধরুন"
join_clip cut_look_left hold_upright:0:0.52:0:80 left_now:0:0.565:0:90 money_wait:1.49:1.84:8    # "ফোনটা | একটু বামে | ধরুন"
join_clip cut_look_right hold_upright:0:0.52:0:80 right_now:0:0.56:0:90 money_wait:1.49:1.84:8
join_clip cut_walk go_on:0:0.985:0:0 go_middle:1.435:2.15:2     # "ছড়ি দিয়ে দেখে | সোজা হাঁটুন"
join_clip cut_slow go_on:0:0.985:0:30 wait_slow:0.61:1.33        # "ছড়ি দিয়ে দেখে | ধীরে এগোন"
join_clip cut_dark low_light:0:0.92                              # "আলো খুব কম"
join_clip cut_tap safety_ask:3.24:4.16:2                         # "পর্দায় ট্যাপ করুন"
