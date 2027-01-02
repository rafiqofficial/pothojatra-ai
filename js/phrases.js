// সব বাংলা বাক্য এক জায়গায়। phrases.md এই তালিকার সাথে মিল রাখতে হবে।
// প্রতিটি বাক্যের জন্য audio/<file> থাকলে সেটি বাজবে, না থাকলে speechSynthesis বলবে।
'use strict';

// বস্তুর দল (মডেলের শ্রেণি → বাংলা নাম)
const GROUPS = {
  person:     { bn: 'মানুষ',        vehicle: false },
  car:        { bn: 'গাড়ি',         vehicle: true },
  bigvehicle: { bn: 'বাস বা ট্রাক',  vehicle: true },
  motorcycle: { bn: 'মোটরসাইকেল',  vehicle: true },
  bicycle:    { bn: 'সাইকেল',       vehicle: true },
  dog:        { bn: 'কুকুর',        vehicle: false },
  cow:        { bn: 'গরু',          vehicle: false },
  animal:     { bn: 'প্রাণী',        vehicle: false },
  obstacle:   { bn: 'বাধা',         vehicle: false, stop: true },
  // ঢাকার রাস্তার মডেল (js/street.js)। ground: মাটিতে লাগানো, দূরত্ব নিচের প্রান্ত দেখে; stop: সামনে কাছে হলে "থামুন"
  rickshaw:   { bn: 'রিকশা',        vehicle: true },
  cng:        { bn: 'সিএনজি',       vehicle: true },
  auto:       { bn: 'অটোরিকশা',     vehicle: true, later: 'rickshaw' }, // ইজিবাইক; রেকর্ড না থাকলে "রিকশা"
  van:        { bn: 'ভ্যানগাড়ি',     vehicle: true },
  pole:       { bn: 'খুঁটি',         vehicle: false, stop: true, ground: true },
  stairs:     { bn: 'সিঁড়ি',         vehicle: false, stop: true, ground: true },
  hole:       { bn: 'গর্ত',          vehicle: false, stop: true, ground: true },
  // সাধারণ মডেলের পথের জিনিস। join: নামের একটাই ক্লিপ (name_*), দিক আর দূরত্বের ক্লিপের সাথে জোড়া দিয়ে বলা হয়।
  // foot: দূরত্ব বাক্সের নিচের প্রান্ত দেখে (গাছ বা সাইনবোর্ড দূর থেকেও বড় দেখায়)
  dustbin:    { bn: 'ডাস্টবিন',      vehicle: false, join: true, foot: true },
  bucket:     { bn: 'বালতি বা ড্রাম', vehicle: false, join: true, foot: true },
  box:        { bn: 'বাক্স',         vehicle: false, join: true, foot: true },
  cone:       { bn: 'ট্রাফিক কোন',   vehicle: false, join: true, foot: true },
  sign:       { bn: 'সাইনবোর্ড',     vehicle: false, join: true, foot: true },
  tree:       { bn: 'গাছ',          vehicle: false, join: true, foot: true },
  stall:      { bn: 'রাস্তার দোকান', vehicle: false, join: true, foot: true },
  chair:      { bn: 'চেয়ার',         vehicle: false, join: true, foot: true },
  bench:      { bn: 'বেঞ্চ',         vehicle: false, join: true, foot: true },
  plant:      { bn: 'টবের গাছ',     vehicle: false, join: true, foot: true },
  barrier:    { bn: 'বেড়া বা রেলিং', vehicle: false, join: true, foot: true },
  // মাটির বিপদের মাথা (js/street.js groundBoxes)
  broken:     { bn: 'ভাঙা রাস্তা',     vehicle: false, join: true, ground: true },
  heap:       { bn: 'ময়লা বা মালের স্তূপ', vehicle: false, join: true, foot: true },
};

// মডেলের ক্লাসের নাম → দল। তালিকায় না থাকলে উপেক্ষা করা হয়।
const CLASS_TO_GROUP = {
  person: 'person',
  car: 'car',
  bus: 'bigvehicle', truck: 'bigvehicle',
  motorcycle: 'motorcycle',
  bicycle: 'bicycle',
  dog: 'dog',
  cow: 'cow',
  cat: 'animal', horse: 'animal', sheep: 'animal', elephant: 'animal',
  // আসবাব ও বড় জিনিস → "বাধা"
  bench: 'bench', chair: 'chair', couch: 'obstacle', bed: 'obstacle',
  'dining table': 'obstacle', toilet: 'obstacle', tv: 'obstacle',
  refrigerator: 'obstacle', oven: 'obstacle', microwave: 'obstacle', sink: 'obstacle',
  'potted plant': 'plant', suitcase: 'obstacle',
  'fire hydrant': 'obstacle', 'parking meter': 'obstacle',
  // ঢাকার রাস্তার মডেল
  rickshaw: 'rickshaw', cng: 'cng', van: 'van', auto: 'auto', pole: 'pole', pillar: 'pole', stairs: 'stairs', hole: 'hole',
  broken: 'broken', heap: 'heap',
  stall: 'stall', barrier: 'barrier', obstacle: 'obstacle', bump: 'obstacle',
  // সাধারণ মডেলে আমাদের যোগ করা জিনিস
  dustbin: 'dustbin', bucket: 'bucket', box: 'box', cone: 'cone', sign: 'sign', tree: 'tree',
};

const ZONES = {
  near: 'কাছে',
  mid:  'মাঝারি',
  far:  'দূরে',
};

const PHRASES = {};
// রেকর্ড বাকি এমন বাক্য: ক্লিপ না আসা পর্যন্ত instead-এর ক্লিপগুলো বাজে, যাতে সবসময় একটাই কণ্ঠ থাকে।
// ক্লিপ audio/ai/-তে এলে (আর gen-phrases চালালে) নিজে থেকেই নতুনটা বাজবে।
const LATER = (id, text, instead) => { PHRASES[id] = { file: id + '.mp3', text, danger: false, instead }; };
// নিজের ক্লিপ আছে এমন বাক্য
const SAY = (id, text) => { PHRASES[id] = { file: id + '.mp3', text, danger: false }; };
// জোড়া বাক্য: নিজের ক্লিপ নেই, সবসময় parts-এর ক্লিপগুলো পরপর ("বাম পাশেই" + "ডাস্টবিন")
const JOIN = (id, text, parts) => { PHRASES[id] = { file: null, text, danger: false, parts }; };

// বস্তু × দূরত্ব-অঞ্চল (৯ × ৩ = ২৭টি)
for (const [g, info] of Object.entries(GROUPS)) {
  if (info.join) continue;
  const danger = info.vehicle; // কাছে যানবাহন = বিপদ
  PHRASES[`${g}_near`] = {
    file: `${g}_near.mp3`,
    text: danger || (info.stop && g !== 'obstacle') ? `একদম সামনে ${info.bn}, থামুন` : `একদম সামনে ${info.bn}`,
    danger,
  };
  PHRASES[`${g}_mid`] = { file: `${g}_mid.mp3`, text: `একটু সামনে ${info.bn}`, danger: false };
  PHRASES[`${g}_far`] = { file: `${g}_far.mp3`, text: `সামনে দূরে ${info.bn}`, danger: false };
}

// দিক: ছবির বাম ⅓, সামনে (মাঝের ⅓), ডান ⅓ — বস্তুর বাক্সের মাঝখান দিয়ে ঠিক হয়।
// "সামনে"-র বাক্য উপরেরগুলোই (আগের ফাইল নাম বদলায়নি)।
// বাম/ডান শুধু তথ্য: কখনো বিপদ নয়, "থামুন" নেই, কোনো আদেশ নেই।
// বাম/ডানে "দূরে" বলা হয় না (হাঁটার জন্য দরকারি নয়), তাই সেই বাক্য নেই।
const DIRECTIONS = { center: 'সামনে', left: 'বামে', right: 'ডানে' };
const SIDE_NEAR = { left: 'বাম পাশেই', right: 'ডান পাশেই' };
for (const side of ['left', 'right']) {
  for (const [g, info] of Object.entries(GROUPS)) {
    if (info.join) continue;
    PHRASES[`${g}_${side}_near`] = { file: `${g}_${side}_near.mp3`, text: `${SIDE_NEAR[side]} ${info.bn}`, danger: false };
    PHRASES[`${g}_${side}_mid`] = { file: `${g}_${side}_mid.mp3`, text: `${DIRECTIONS[side]} একটু সামনে ${info.bn}`, danger: false };
  }
}

// যানবাহন দ্রুত কাছে চলে আসছে (ছবিতে বাক্স দ্রুত বড় হচ্ছে)। গাড়িটা চলছে, না আপনি এগোচ্ছেন — ছবি
// থেকে আলাদা করা যায় না, তাই "কাছে চলে আসছে"। সামনে হলে বিপদ; পাশে হলে শুধু তথ্য।
for (const [g, info] of Object.entries(GROUPS)) {
  if (!info.vehicle) continue;
  PHRASES[`${g}_coming`] = { file: `${g}_coming.mp3`, text: `সামনে ${info.bn} কাছে চলে আসছে, থামুন`, danger: true };
  for (const side of ['left', 'right']) {
    PHRASES[`${g}_${side}_coming`] = { file: `${g}_${side}_coming.mp3`, text: `${DIRECTIONS[side]} ${info.bn} কাছে চলে আসছে`, danger: false };
  }
}

// প্রশ্নের উত্তর: "বামে কাছে" + "মনে হচ্ছে চেয়ার" — দুটো ক্লিপ পরপর বাজে
const atId = (dir, zone) => `at_${dir}_${zone}`;
// মুখের ভাষায়: কাছে = "একদম সামনে / বাম পাশেই", মাঝারি = "একটু সামনে", দূরে = "দূরে"। মিটার কখনো নয়।
const AT_TEXT = {
  center: { near: 'একদম সামনে', mid: 'একটু সামনে', far: 'সামনে দূরে' },
  left: { near: 'বাম পাশেই', mid: 'বামে একটু সামনে', far: 'বামে দূরে' },
  right: { near: 'ডান পাশেই', mid: 'ডানে একটু সামনে', far: 'ডানে দূরে' },
};
for (const dir of ['center', 'left', 'right']) {
  for (const zone of ['near', 'mid', 'far']) {
    PHRASES[atId(dir, zone)] = { file: atId(dir, zone) + '.mp3', text: AT_TEXT[dir][zone], danger: false };
  }
}

for (const [g, info] of Object.entries(GROUPS)) {
  if (!info.join) continue;
  LATER('name_' + g, info.bn, ['name_obstacle']); // নামের ক্লিপ না থাকলে "বাধা"
  for (const dir of ['center', 'left', 'right']) {
    for (const zone of dir === 'center' ? ['near', 'mid', 'far'] : ['near', 'mid']) {
      JOIN(dir === 'center' ? `${g}_${zone}` : `${g}_${dir}_${zone}`, `${AT_TEXT[dir][zone]} ${info.bn}`, [atId(dir, zone), 'name_' + g]);
    }
  }
}
PHRASES.name_obstacle = { file: 'name_obstacle.mp3', text: 'বাধা', danger: false };

// "এটা কী?": সাধারণ মডেলের (COCO) ৮০টি বস্তুর বাংলা নাম। মডেলের অনুমান, তাই "মনে হচ্ছে …"।
const COCO_BN = {
  person: 'মানুষ', bicycle: 'সাইকেল', car: 'গাড়ি', motorcycle: 'মোটরসাইকেল', airplane: 'বিমান',
  bus: 'বাস', train: 'ট্রেন', truck: 'ট্রাক', boat: 'নৌকা', 'traffic light': 'ট্রাফিক বাতি',
  'fire hydrant': 'পানির কল (হাইড্রেন্ট)', 'stop sign': 'থামার চিহ্ন', 'parking meter': 'পার্কিং মিটার',
  bench: 'বেঞ্চ', bird: 'পাখি', cat: 'বিড়াল', dog: 'কুকুর', horse: 'ঘোড়া', sheep: 'ভেড়া', cow: 'গরু',
  elephant: 'হাতি', bear: 'ভালুক', zebra: 'জেব্রা', giraffe: 'জিরাফ', backpack: 'ব্যাকপ্যাক',
  umbrella: 'ছাতা', handbag: 'হ্যান্ডব্যাগ', tie: 'টাই', suitcase: 'সুটকেস', frisbee: 'ফ্রিসবি',
  skis: 'স্কি', snowboard: 'স্নোবোর্ড', 'sports ball': 'বল', kite: 'ঘুড়ি', 'baseball bat': 'ব্যাট',
  'baseball glove': 'দস্তানা', skateboard: 'স্কেটবোর্ড', surfboard: 'সার্ফবোর্ড', 'tennis racket': 'র‍্যাকেট',
  bottle: 'বোতল', 'wine glass': 'গ্লাস', cup: 'কাপ', fork: 'কাঁটাচামচ', knife: 'ছুরি', spoon: 'চামচ',
  bowl: 'বাটি', banana: 'কলা', apple: 'আপেল', sandwich: 'স্যান্ডউইচ', orange: 'কমলা',
  broccoli: 'ব্রকলি', carrot: 'গাজর', 'hot dog': 'হট ডগ', pizza: 'পিৎজা', donut: 'ডোনাট', cake: 'কেক',
  chair: 'চেয়ার', couch: 'সোফা', 'potted plant': 'টবের গাছ', bed: 'খাট', 'dining table': 'টেবিল',
  toilet: 'টয়লেট', tv: 'টিভি', laptop: 'ল্যাপটপ', mouse: 'মাউস', remote: 'রিমোট', keyboard: 'কিবোর্ড',
  'cell phone': 'মোবাইল ফোন', microwave: 'মাইক্রোওয়েভ', oven: 'ওভেন', toaster: 'টোস্টার',
  sink: 'বেসিন', refrigerator: 'ফ্রিজ', book: 'বই', clock: 'ঘড়ি', vase: 'ফুলদানি', scissors: 'কাঁচি',
  'teddy bear': 'পুতুল', 'hair drier': 'হেয়ার ড্রায়ার', toothbrush: 'টুথব্রাশ',
};
// ঢাকার রাস্তার মডেলের বাড়তি নাম
Object.assign(COCO_BN, {
  rickshaw: 'রিকশা', cng: 'সিএনজি', van: 'ভ্যানগাড়ি', pole: 'খুঁটি', pillar: 'পিলার', stairs: 'সিঁড়ি', hole: 'গর্ত',
  stall: 'রাস্তার দোকান', obstacle: 'কোনো বাধা', barrier: 'বেড়া বা রেলিং', bump: 'উঁচু ধাপ', footpath: 'ফুটপাত',
});
const whatId = (cls) => 'what_' + cls.replace(/ /g, '_');
for (const [cls, bn] of Object.entries(COCO_BN)) {
  PHRASES[whatId(cls)] = { file: whatId(cls) + '.mp3', text: `মনে হচ্ছে ${bn}`, danger: false };
}
// আমাদের যোগ করা জিনিস: আলাদা "মনে হচ্ছে…" ক্লিপ নেই, শুধু নামটা
for (const cls of ['dustbin', 'bucket', 'box', 'cone', 'sign', 'tree', 'broken', 'heap']) {
  COCO_BN[cls] = GROUPS[cls].bn;
  JOIN(whatId(cls), GROUPS[cls].bn, ['name_' + cls]);
}
// ইজিবাইক/অটো: নিজের ক্লিপ এখনো নেই, তাই "গাড়ি" বলা হয় (আগে প্রায়ই "বাস" বা "ট্রাক" বলত)
COCO_BN.auto = 'অটোরিকশা';
LATER(whatId('auto'), 'মনে হচ্ছে অটোরিকশা', [whatId('rickshaw')]);

// গর্ত: মডেল নিশ্চিত নয়, তাই ছড়ি দিয়ে দেখতে বলা
if (GROUPS.hole) {
  PHRASES.hole_near.text = 'একদম সামনে গর্ত মনে হচ্ছে, থামুন, ছড়ি দিয়ে দেখুন';
  PHRASES.hole_mid.text = 'সামনে গর্ত মনে হচ্ছে, থামুন, ছড়ি দিয়ে দেখুন';
}

// পাশ ধরে খোলা ড্রেন (js/engine.js: drainLong)। ক্লিপ না থাকলে "বামে/ডানে গর্ত"
LATER('drain_left', 'বামে খোলা ড্রেন', ['hole_left_near']);
LATER('drain_right', 'ডানে খোলা ড্রেন', ['hole_right_near']);

// টাকার নোট
const NOTE_BN = { 2: 'দুই', 5: 'পাঁচ', 10: 'দশ', 20: 'বিশ', 50: 'পঞ্চাশ', 100: 'একশ', 200: 'দুইশ', 500: 'পাঁচশ', 1000: 'এক হাজার' };
for (const [n, bn] of Object.entries(NOTE_BN)) {
  PHRASES['note_' + n] = { file: `note_${n}.mp3`, text: `মনে হচ্ছে ${bn} টাকার নোট`, danger: false };
}

// কোন দিকে যাবেন। শুধু যা চেনা গেছে তার ওপর ভর করে, তাই প্রতিবার ছড়ি দিয়ে দেখতে বলা হয়।
// "নিরাপদ" বা "পিছিয়ে যান" কখনো নয়: ক্যামেরা পেছনে দেখে না, আর সব গর্ত চেনে না।
Object.assign(PHRASES, {
  go_left:   { file: 'go_left.mp3',   text: 'ছড়ি দিয়ে দেখে একটু বামে চাপুন', danger: false },
  go_right:  { file: 'go_right.mp3',  text: 'ছড়ি দিয়ে দেখে একটু ডানে চাপুন', danger: false },
  go_middle: { file: 'go_middle.mp3', text: 'ছড়ি দিয়ে দেখে মাঝখান দিয়ে সোজা হাঁটুন', danger: false },
  // ছোট করে (পুরোটা একটু আগেই বলা হয়ে থাকলে, js/engine.js createQuickGo)
  left_now:   { file: 'left_now.mp3',   text: 'একটু বামে চাপুন', danger: false },
  right_now:  { file: 'right_now.mp3',  text: 'একটু ডানে চাপুন', danger: false },
  middle_now: { file: 'middle_now.mp3', text: 'মাঝখান দিয়ে সোজা হাঁটুন', danger: false },
  go_ahead:  { file: 'go_ahead.mp3',  text: 'সামনে চেনা বাধা নেই, ছড়ি দিয়ে দেখে সোজা এগোন', danger: false },
  go_search: { file: 'go_search.mp3', text: 'থামুন। আশপাশেও বাধা, ছড়ি দিয়ে পথ খুঁজুন', danger: false },
  // আগের ক্লিপ থেকে কাটা ছোট অংশ (tools/ai-voice/cut_short.sh)
  go_on:     { file: 'go_on.mp3',     text: 'ছড়ি দিয়ে দেখে সোজা এগোন', danger: false },
  stop_now:  { file: 'stop_now.mp3',  text: 'থামুন', danger: false },
  search_on: { file: 'search_on.mp3', text: 'আশপাশেও বাধা, ছড়ি দিয়ে পথ খুঁজুন', danger: false },
  wait_slow: { file: 'wait_slow.mp3', text: 'থামুন, ধীরে এগোন', danger: false },
});

// অন্যান্য বাক্য
Object.assign(PHRASES, {
  // প্রশ্নের উত্তরে কিছু না পেলে। "পথ পরিষ্কার" বা "নিরাপদ" কখনো নয় — মডেল গর্ত/ড্রেন/দেয়াল চেনে না।
  none_left:   { file: 'none_left.mp3',   text: 'বামে চেনা কিছু দেখছি না, ছড়ি দিয়ে দেখে নিন', danger: false },
  none_right:  { file: 'none_right.mp3',  text: 'ডানে চেনা কিছু দেখছি না, ছড়ি দিয়ে দেখে নিন', danger: false },
  none_center: { file: 'none_center.mp3', text: 'সামনে চেনা কোনো বাধা দেখছি না। তবে সব গর্ত, ড্রেন বা দেয়াল আমি চিনতে পারি না। ছড়ি দিয়ে দেখে ধীরে এগোন।', danger: false },
  // কণ্ঠে প্রশ্ন
  ask_fail:    { file: 'ask_fail.mp3',    text: 'বুঝতে পারিনি, আবার বলুন', danger: false },
  okay:        { file: 'okay.mp3',        text: 'ঠিক আছে', danger: false },
  not_seen:    { file: 'not_seen.mp3',    text: 'দেখতে পাচ্ছি না', danger: false }, // নামের পরে: "চেয়ার" + …
  ask_on:      { file: 'ask_on.mp3',      text: 'আপনি বলতে পারেন', danger: false },
  ask_off:     { file: 'ask_off.mp3',     text: 'বন্ধ হয়েছে', danger: false },
  ask_help:    { file: 'ask_help.mp3',    text: 'আপনি বলতে পারেন: সামনে কী আছে, বামে কী আছে, ডানে কী আছে, এটা কী, কত টাকার নোট, ফুটপাত কোথায়, লোকেশন পাঠাও, অথবা সাহায্য।', danger: false },
  // টাকার নোট
  money_wait:  { file: 'money_wait.mp3',  text: 'নোটটা মেলে ক্যামেরার সামনে ধরুন', danger: false },
  note_unknown: { file: 'note_unknown.mp3', text: 'নোটটা বুঝতে পারছি না। একটু দূরে ধরে আবার জিজ্ঞেস করুন।', danger: false },
  note_many:   { file: 'note_many.mp3',   text: 'একাধিক নোট দেখছি, একটা একটা করে ধরুন', danger: false },
  // ফুটপাত কোথায়? (তথ্য; "নিরাপদ" নয়)
  footpath_left:   { file: 'footpath_left.mp3',   text: 'ফুটপাত বামে মনে হচ্ছে', danger: false },
  footpath_center: { file: 'footpath_center.mp3', text: 'ফুটপাত সামনে মনে হচ্ছে', danger: false },
  footpath_right:  { file: 'footpath_right.mp3',  text: 'ফুটপাত ডানে মনে হচ্ছে', danger: false },
  footpath_none:   { file: 'footpath_none.mp3',   text: 'ফুটপাত দেখতে পাচ্ছি না', danger: false },
  ask_no_mic:  { file: 'ask_no_mic.mp3',  text: 'মাইক্রোফোন চালু হয়নি। পর্দার বামে, মাঝখানে বা ডানে ট্যাপ করলেও উত্তর পাবেন।', danger: false },
  ask_not_ready: { file: 'ask_not_ready.mp3', text: 'কণ্ঠে প্রশ্ন এখনো চালু করা হয়নি। পর্দার বামে, মাঝখানে বা ডানে ট্যাপ করলেও উত্তর পাবেন।', danger: false },
  // ক্যামেরা ঠিকমতো দেখছে তো?
  low_light:   { file: 'low_light.mp3',   text: 'আলো খুব কম, আমি ঠিকমতো দেখতে পাচ্ছি না। ছড়ির ওপর ভরসা রাখুন।', danger: false },
  cam_covered: { file: 'cam_covered.mp3', text: 'ক্যামেরা ঢাকা পড়েছে মনে হচ্ছে, ফোনটা ঠিক করে ধরুন', danger: false },
  hold_upright: { file: 'hold_upright.mp3', text: 'ফোনটা সোজা করে সামনের দিকে ধরুন', danger: false },
  // ব্যবহার শেখানো
  how_to:      { file: 'how_to.mp3',      text: 'পর্দার বাম দিকে ট্যাপ করলে বামে কী আছে শুনবেন। মাঝখানে ট্যাপ করলে সামনে কী আছে। ডান দিকে ট্যাপ করলে ডানে কী আছে। দুবার দ্রুত ট্যাপ করলে মাঝখানের জিনিসের নাম। আর তিন সেকেন্ড চেপে ধরলে এসওএস বার্তা তৈরি হবে।', danger: false },
  // আশপাশের মানুষের জন্য (নিরাপত্তা চেকের অ্যালার্ম)
  help_public: { file: 'help_public.mp3', text: 'একটু শুনুন। আমি চোখে দেখি না। আমার সাহায্য দরকার।', danger: false },
  loc_ready:   { file: 'loc_ready.mp3',   text: 'লোকেশনের বার্তা তৈরি, পাঠাতে সেন্ড চাপুন', danger: false },
  what_unknown: { file: 'what_unknown.mp3', text: 'চিনতে পারছি না', danger: false },
  // সামনে কাছে বাধা (আসবাব/বড় জিনিস) — সাধারণ কথা থামিয়ে বলা হয়
  blocked_ahead: { file: 'blocked_ahead.mp3', text: 'সামনে বাধা, থামুন', danger: false },
  // বাম আর ডান দুই পাশে বাধা, সামনে কাছে কিছু নেই — তথ্য, আদেশ নয়
  sides_both:   { file: 'sides_both.mp3',   text: 'দুই পাশে বাধা, ধীরে চলুন', danger: false },
  crowd_some:   { file: 'crowd_some.mp3',   text: 'সামনে কয়েকজন মানুষ', danger: false },
  crowd_many:   { file: 'crowd_many.mp3',   text: 'অনেক ভিড়, থামুন, ধীরে এগোন', danger: false },
  // আগে বলা বস্তু সব চলে গেলে (২ সেকেন্ড পরে) একবার। "পথ পরিষ্কার" নয়।
  obstacle_gone: { file: 'obstacle_gone.mp3', text: 'বাধা সরে গেছে', danger: false },
  // পর্দায় ট্যাপ করলে, কিছু দেখা না গেলে
  status_none:  { file: 'status_none.mp3',  text: 'সামনে কোনো বস্তু দেখা যাচ্ছে না, লাঠি দিয়ে দেখে এগোন', danger: false },
  // SOS
  sos_ready:      { file: 'sos_ready.mp3',      text: 'বার্তা তৈরি, পাঠাতে নিচের ডানে Send চাপুন। এটি ৯৯৯ নয়।', danger: false },
  sos_no_contact: { file: 'sos_no_contact.mp3', text: 'জরুরি নম্বর সেট করা নেই, কাউকে দিয়ে সেটিংসে নম্বর যোগ করান', danger: false },
  // নিরাপত্তা চেক ও টিপস
  safety_ask:   { file: 'safety_ask.mp3',   text: 'আপনি কি ঠিক আছেন? ঠিক থাকলে ফোনটা একটু নাড়ুন, অথবা পর্দায় ট্যাপ করুন', danger: false },
  safety_count: { file: 'safety_count.mp3', text: 'সাড়া পাচ্ছি না। একটু পরেই জোরে অ্যালার্ম বাজবে।', danger: false },
  help_needed:  { file: 'help_needed.mp3',  text: 'সাহায্য দরকার', danger: false },
  safety_ok:    { file: 'safety_ok.mp3',    text: 'ঠিক আছে, অ্যাপ আবার চলছে', danger: false },
  tips_emergency: { file: 'tips_emergency.mp3', text: 'জরুরি সাহায্যের টিপস। আইফোনে: পাশের বোতাম দ্রুত পাঁচবার চাপলে ইমার্জেন্সি এসওএস, এটি ৯৯৯-এ ফোন করে। আগে সেটিংসে ইমার্জেন্সি এসওএস-এ কল উইথ ফাইভ বাটন প্রেসেস চালু রাখুন। সিরিকে ইংরেজিতে বলুন: হেই সিরি, টেক্সট মা, আই নিড হেল্প। অ্যান্ড্রয়েডে: সেটিংসে সেফটি অ্যান্ড ইমার্জেন্সি থেকে ইমার্জেন্সি এসওএস চালু রাখুন, তারপর পাওয়ার বোতাম দ্রুত পাঁচবার চাপুন। গুগল অ্যাসিস্ট্যান্টকে বলুন: হেই গুগল, কল মা, অথবা হেই গুগল, সেন্ড আ মেসেজ টু মা। এই অ্যাপের এসওএস ৯৯৯ নয়।', danger: false },
  volume_sample: { file: 'volume_sample.mp3', text: 'এই ভলিউমে কথা শোনা যাবে', danger: false },
  feedback_saved: { file: 'feedback_saved.mp3', text: 'ধন্যবাদ, ভুলটা লিখে রাখা হলো', danger: false },
  app_started:  { file: 'app_started.mp3',  text: 'পথযাত্রা চালু হয়েছে। এটি সাদা ছড়ির বিকল্প নয়।', danger: false },
  app_stopped:  { file: 'app_stopped.mp3',  text: 'পথযাত্রা বন্ধ হয়েছে', danger: false },
  loading:      { file: 'loading.mp3',      text: 'অপেক্ষা করুন, প্রস্তুত হচ্ছে', danger: false },
  camera_error: { file: 'camera_error.mp3', text: 'ক্যামেরা চালু হয়নি', danger: false },
  model_error:  { file: 'model_error.mp3',  text: 'বস্তু চেনার ব্যবস্থা চালু হয়নি', danger: false },
  verbosity_low:    { file: 'verbosity_low.mp3',    text: 'কথার মাত্রা: কম', danger: false },
  verbosity_normal: { file: 'verbosity_normal.mp3', text: 'কথার মাত্রা: স্বাভাবিক', danger: false },
  verbosity_high:   { file: 'verbosity_high.mp3',   text: 'কথার মাত্রা: বেশি', danger: false },
});
SAY('ask_unknown', 'এটা আমি জানি না');
SAY('cross_help', 'গাড়ির শব্দ শুনুন, কাউকে সাথে নিয়ে রাস্তা পার হোন');
// থামার পর আবার চলা (js/engine.js "থামা")। "নিরাপদ" নয়: প্রতিবার ছড়ি দিয়ে দেখতে বলা হয়।
SAY('scan_ask', 'ফোনটা ধীরে ডানে, তারপর বামে ঘোরান');
SAY('scan_open', 'এদিকে খোলা দেখছি। ছড়ি দিয়ে দেখে এবার হাঁটুন');
SAY('scan_none', 'এখনো খোলা পথ পাইনি। আবার ধীরে ঘোরান');
SAY('scan_left', 'বাম দিকটা খোলা দেখেছি, ধীরে বামে ঘুরুন');
SAY('scan_right', 'ডান দিকটা খোলা দেখেছি, ধীরে ডানে ঘুরুন');
SAY('walk_now', 'সামনের বাধা সরে গেছে। ছড়ি দিয়ে দেখে এবার হাঁটুন');
SAY('walk_foot', 'গর্তটা আর দেখছি না। ছড়ি দিয়ে মাটি দেখে ধীরে এগোন');
SAY('walk_car', 'গাড়িটা আর সামনে নেই। শব্দ শুনে, ছড়ি দিয়ে দেখে এগোন');
SAY('go_rough', 'রাস্তাটা ভাঙা। ছড়ি দিয়ে মাটি দেখে ধীরে এগোন');
SAY('go_slow', 'বাধা একটু দূরে। ছড়ি দিয়ে দেখে ধীরে এগোন');
SAY('cut_slow', 'ছড়ি দিয়ে দেখে ধীরে এগোন'); // go_slow-এর শেষ অংশ (tools/ai-voice/cut_short.sh)
// ফোনের বাতি (js/torch.js)
SAY('torch_on', 'অন্ধকার, তাই ফোনের বাতি জ্বালিয়ে দিলাম');
SAY('torch_off', 'ফোনের বাতি নিভিয়ে দিলাম');
SAY('torch_no', 'এই ফোনে আমি বাতি জ্বালাতে পারছি না');
// মুখে বলে কাজ (js/act.js)। "পাঠিয়ে দিয়েছি" কখনো নয়: অ্যাপ জানে না বার্তা পৌঁছেছে কি না।
SAY('tap_call', 'কল করতে পর্দার যেকোনো জায়গায় ট্যাপ করুন');
SAY('tap_loc', 'লোকেশন তৈরি। পর্দার যেকোনো জায়গায় ট্যাপ করুন, তারপর সেন্ড চাপুন');
SAY('tap_msg', 'মেসেজ তৈরি। পর্দার যেকোনো জায়গায় ট্যাপ করুন, তারপর সেন্ড চাপুন');
// বিপদে সাহায্য (js/aid.js)। ক্লিপ না থাকলে সবচেয়ে কাছের কথা; পুরোটা পর্দায়ও লেখা থাকে
LATER('tap_help', 'সাহায্যের খবর পাঠাতে পর্দার যেকোনো জায়গায় ট্যাপ করুন', ['help_needed', 'tap_call']);
LATER('help_soon', 'সাহায্যের খবর যাচ্ছে। না চাইলে পর্দায় ট্যাপ করুন', ['help_needed']);
LATER('help_tried', 'খবর পাঠানোর চেষ্টা করেছি। এবার কল করতে পর্দার যেকোনো জায়গায় ট্যাপ করুন', ['tap_call']);
LATER('tap_send', 'বার্তা পাঠাতে পর্দার যেকোনো জায়গায় ট্যাপ করুন', ['tap_msg']);
LATER('send_soon', 'বার্তা যাচ্ছে। না চাইলে পর্দায় ট্যাপ করুন', ['okay']);
LATER('send_tried', 'বার্তা পাঠানোর চেষ্টা করেছি', ['okay']);
SAY('act_cancel', 'বাদ দিলাম');
SAY('loc_wait', 'লোকেশন খুঁজছি, একটু দাঁড়ান');
SAY('loc_fail', 'লোকেশন পেলাম না, খোলা জায়গায় আবার বলুন');
LATER('loc_denied', 'ফোনে লোকেশনের অনুমতি বন্ধ আছে। কাউকে দিয়ে সেটিংস থেকে চালু করিয়ে নিন', ['loc_fail']);
// কোন দিকে যাবেন, মোড় আর গলি (js/where.js)
SAY('look_left', 'ফোনটা ধীরে বামে ঘোরান, আমি দেখে বলছি');
SAY('look_right', 'ফোনটা ধীরে ডানে ঘোরান, আমি দেখে বলছি');
SAY('junction_3', 'সামনে তিন রাস্তার মোড়');
SAY('junction_4', 'সামনে চার রাস্তার মোড়');
SAY('junction_many', 'সামনে বড় মোড়, অনেক রাস্তা');
SAY('way_both', 'বামে আর ডানে, দুই দিকেই রাস্তা');
SAY('way_left_lane', 'বামে গলি আছে');
SAY('way_right_lane', 'ডানে গলি আছে');
SAY('way_left_road', 'বামে রাস্তা আছে');
SAY('way_right_road', 'ডানে রাস্তা আছে');
SAY('bridge_left', 'বামে ফুটওভার ব্রিজ আছে');
SAY('bridge_right', 'ডানে ফুটওভার ব্রিজ আছে');
SAY('bridge_near', 'কাছেই ফুটওভার ব্রিজ আছে');
SAY('signal_near', 'এখানে ট্রাফিক সিগন্যাল আছে');
SAY('zebra_near', 'কাছেই রাস্তা পারাপারের জায়গা আছে');
SAY('zebra_ahead', 'সামনে জেব্রা ক্রসিং দেখছি');
SAY('zebra_none', 'জেব্রা ক্রসিং দেখতে পাচ্ছি না');
SAY('which_way', 'কোন দিকে যাবেন? পর্দার বামে, মাঝে বা ডানে ট্যাপ করুন');
SAY('where_none', 'এই জায়গার মোড় বা গলি আমি চিনতে পারছি না');

// ---------- সংস্করণ ১২: এক কথায় পুরো নির্দেশ (js/engine.js) ----------
// অটোরিকশার নিজের ক্লিপ না থাকলে "রিকশা"
for (const id of Object.keys(PHRASES)) {
  if (/^auto_/.test(id)) PHRASES[id].instead = [id.replace(/^auto/, 'rickshaw')];
}
LATER('wall_ahead', 'সামনে দেয়াল, থামুন', ['blocked_ahead']);
LATER('block_turn', 'সামনে বাধা আছে, থামুন। একবার ডানে, একবার বামে ঘুরে দেখুন', ['blocked_ahead', 'scan_ask']);
LATER('side_blocked', 'এদিকেও বাধা আছে', ['blocked_ahead']);
LATER('right_open', 'ডানে বাধা দেখছি না। ছড়ি দিয়ে দেখে এবার হাঁটুন', ['scan_open']);
LATER('left_open', 'বামে বাধা দেখছি না। ছড়ি দিয়ে দেখে এবার হাঁটুন', ['scan_open']);
LATER('many_wait', 'সামনে অনেক বাধা। একটু অপেক্ষা করুন', ['stop_now']);
LATER('no_way', 'সামনে আর পথ নেই, থামুন', ['blocked_ahead']);
LATER('bad_road', 'এই রাস্তাটা আপনার জন্য নিরাপদ মনে হচ্ছে না। অন্য রাস্তা দিয়ে যান', ['search_on']);
LATER('free_center', 'সামনে পথ খোলা দেখছি। ছড়ি দিয়ে এগিয়ে যান', ['go_on']);
LATER('block_cr', 'সামনে আর ডানে বাধা, বামে পথ খোলা দেখছি। ছড়ি দিয়ে একটু বামে চাপুন', ['obstacle_mid', 'go_left']);
LATER('block_cl', 'সামনে আর বামে বাধা, ডানে পথ খোলা দেখছি। ছড়ি দিয়ে একটু ডানে চাপুন', ['obstacle_mid', 'go_right']);
LATER('block_lr', 'ডানে আর বামে বাধা, মাঝখানে পথ খোলা দেখছি। ছড়ি দিয়ে সোজা হাঁটুন', ['sides_both', 'go_middle']);
LATER('free_left', 'বামে পথ খোলা দেখছি। ছড়ি দিয়ে একটু বামে চাপুন', ['go_left']);
LATER('free_right', 'ডানে পথ খোলা দেখছি। ছড়ি দিয়ে একটু ডানে চাপুন', ['go_right']);
LATER('gone_far', 'এখন আর বাধা দেখছি না। ছড়ি দিয়ে সামনে হাঁটুন', ['go_on']);
LATER('came_near', 'বাধাটা কাছে চলে এসেছে। সাবধানে হাঁটুন', ['obstacle_mid']);
LATER('wall_left', 'বাম পাশে দেয়াল', ['obstacle_left_near']);
LATER('wall_right', 'ডান পাশে দেয়াল', ['obstacle_right_near']);
LATER('crowd_few', 'সামনে কয়েকজন মানুষ। ছড়ি দিয়ে ধীরে এগোন', ['crowd_some', 'cut_slow']);
LATER('crowd_slow', 'সামনে অনেক মানুষ। ছড়ি দিয়ে ধীরে ধীরে এগোন', ['crowd_some', 'cut_slow']);
LATER('step_up', 'সামনে উঁচু ধাপ। ছড়ি দিয়ে দেখে পা তুলে উঠুন', ['obstacle_mid', 'cut_slow']);
LATER('step_down', 'সামনে নিচু ধাপ। ছড়ি দিয়ে দেখে সাবধানে নামুন', ['obstacle_mid', 'cut_slow']);
LATER('step_any', 'সামনে ধাপ আছে। ছড়ি দিয়ে দেখে সাবধানে পা ফেলুন', ['obstacle_mid', 'cut_slow']);
LATER('uneven', 'সামনে রাস্তা একটু উঁচু-নিচু। সাবধানে পা ফেলুন', ['cut_slow']);
LATER('hole_big', 'সামনে বড় গর্ত, থামুন। এদিকে যাবেন না', ['hole_near']);
LATER('road_left', 'বাম পাশে গাড়ির রাস্তা। বামে চাপবেন না', ['car_left_mid']);
LATER('road_right', 'ডান পাশে গাড়ির রাস্তা। ডানে চাপবেন না', ['car_right_mid']);
LATER('voice_on', 'ভয়েস চালু হয়েছে, বলুন', ['ask_on']);
LATER('voice_off', 'ভয়েস বন্ধ হয়েছে', ['ask_off']);
LATER('which_off', 'লাইট বন্ধ করব, নাকি ভয়েস', ['ask_fail']);
LATER('light_on', 'লাইট জ্বালিয়ে দিলাম', ['torch_on']);
LATER('light_off', 'লাইট বন্ধ করে দিলাম', ['torch_off']);
LATER('note_shot', 'ছবি নিয়েছি, দেখে বলছি', ['okay']);
LATER('note_flip', 'নোটটা উল্টে আবার ধরুন', ['money_wait']);
LATER('tap_loc_any', 'লোকেশন পাঠাতে পর্দার যেকোনো জায়গায় ট্যাপ করুন', ['tap_loc']);
LATER('tip_three', 'বিপদে পড়লে পর্দায় দ্রুত তিনবার ট্যাপ করুন, সাহায্যের ব্যবস্থা খুলবে', []);
LATER('allow_ask', 'এবার ক্যামেরা আর মাইক্রোফোনের অনুমতি দিন', []);
LATER('start_soon', 'পাঁচ সেকেন্ড পর শুরু হচ্ছে', []);
['এক', 'দুই', 'তিন', 'চার', 'পাঁচ'].forEach((w, i) => LATER('num_' + (i + 1), w, [])); // রেকর্ড না থাকলে বিপ
