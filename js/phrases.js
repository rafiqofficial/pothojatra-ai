// সব বাংলা বাক্য এক জায়গায়। phrases.md এই তালিকার সাথে মিল রাখতে হবে।
// প্রতিটি বাক্যের জন্য audio/<file> থাকলে সেটি বাজবে, না থাকলে speechSynthesis বলবে।
'use strict';

// বস্তুর দল (COCO-SSD ক্লাস → বাংলা নাম)
const GROUPS = {
  person:     { bn: 'মানুষ',        vehicle: false },
  car:        { bn: 'গাড়ি',         vehicle: true },
  bigvehicle: { bn: 'বাস বা ট্রাক',  vehicle: true },
  motorcycle: { bn: 'মোটরসাইকেল',  vehicle: true },
  bicycle:    { bn: 'সাইকেল',       vehicle: true },
  dog:        { bn: 'কুকুর',        vehicle: false },
  cow:        { bn: 'গরু',          vehicle: false },
  animal:     { bn: 'প্রাণী',        vehicle: false },
  obstacle:   { bn: 'বাধা',         vehicle: false },
};

// COCO-SSD ক্লাসের নাম → দল। তালিকায় না থাকলে উপেক্ষা করা হয়।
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
  bench: 'obstacle', chair: 'obstacle', couch: 'obstacle', bed: 'obstacle',
  'dining table': 'obstacle', toilet: 'obstacle', tv: 'obstacle',
  refrigerator: 'obstacle', oven: 'obstacle', microwave: 'obstacle', sink: 'obstacle',
  'potted plant': 'obstacle', suitcase: 'obstacle',
  'fire hydrant': 'obstacle', 'parking meter': 'obstacle',
};

const ZONES = {
  near: 'কাছে',
  mid:  'মাঝারি',
  far:  'দূরে',
};

const PHRASES = {};

// বস্তু × দূরত্ব-অঞ্চল (৯ × ৩ = ২৭টি)
for (const [g, info] of Object.entries(GROUPS)) {
  const danger = info.vehicle; // কাছে যানবাহন = বিপদ
  PHRASES[`${g}_near`] = {
    file: `${g}_near.mp3`,
    text: danger ? `সামনে কাছে ${info.bn}, থামুন` : `সামনে কাছে ${info.bn}`,
    danger,
  };
  PHRASES[`${g}_mid`] = { file: `${g}_mid.mp3`, text: `সামনে মাঝারি দূরত্বে ${info.bn}`, danger: false };
  PHRASES[`${g}_far`] = { file: `${g}_far.mp3`, text: `সামনে দূরে ${info.bn}`, danger: false };
}

// দিক: ছবির বাম ⅓, সামনে (মাঝের ⅓), ডান ⅓ — বস্তুর বাক্সের মাঝখান দিয়ে ঠিক হয়।
// "সামনে"-র বাক্য উপরেরগুলোই (আগের ফাইল নাম বদলায়নি)।
// বাম/ডান শুধু তথ্য: কখনো বিপদ নয়, "থামুন" নেই, কোনো আদেশ নেই।
// বাম/ডানে "দূরে" বলা হয় না (হাঁটার জন্য দরকারি নয়), তাই সেই বাক্য নেই।
const DIRECTIONS = { center: 'সামনে', left: 'বামে', right: 'ডানে' };
for (const side of ['left', 'right']) {
  for (const [g, info] of Object.entries(GROUPS)) {
    PHRASES[`${g}_${side}_near`] = { file: `${g}_${side}_near.mp3`, text: `${DIRECTIONS[side]} কাছে ${info.bn}`, danger: false };
    PHRASES[`${g}_${side}_mid`] = { file: `${g}_${side}_mid.mp3`, text: `${DIRECTIONS[side]} মাঝারি দূরত্বে ${info.bn}`, danger: false };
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
const ZONE_WORDS = { near: 'কাছে', mid: 'মাঝারি দূরত্বে', far: 'দূরে' };
for (const dir of ['center', 'left', 'right']) {
  for (const zone of ['near', 'mid', 'far']) {
    PHRASES[atId(dir, zone)] = { file: atId(dir, zone) + '.mp3', text: `${DIRECTIONS[dir]} ${ZONE_WORDS[zone]}`, danger: false };
  }
}

// "এটা কী?": COCO-SSD-এর ৮০টি বস্তুর বাংলা নাম। মডেলের অনুমান, তাই "মনে হচ্ছে …"।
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
const whatId = (cls) => 'what_' + cls.replace(/ /g, '_');
for (const [cls, bn] of Object.entries(COCO_BN)) {
  PHRASES[whatId(cls)] = { file: whatId(cls) + '.mp3', text: `মনে হচ্ছে ${bn}`, danger: false };
}

// অন্যান্য বাক্য
Object.assign(PHRASES, {
  // প্রশ্নের উত্তরে কিছু না পেলে। "পথ পরিষ্কার" বা "নিরাপদ" কখনো নয় — মডেল গর্ত/ড্রেন/দেয়াল চেনে না।
  none_left:   { file: 'none_left.mp3',   text: 'বামে চেনা কিছু দেখছি না, ছড়ি দিয়ে দেখে নিন', danger: false },
  none_right:  { file: 'none_right.mp3',  text: 'ডানে চেনা কিছু দেখছি না, ছড়ি দিয়ে দেখে নিন', danger: false },
  none_center: { file: 'none_center.mp3', text: 'সামনে চেনা কোনো বাধা দেখছি না। তবে গর্ত, ড্রেন বা দেয়াল আমি চিনি না। ছড়ি দিয়ে দেখে ধীরে এগোন।', danger: false },
  // কণ্ঠে প্রশ্ন
  ask_fail:    { file: 'ask_fail.mp3',    text: 'বুঝতে পারিনি, আবার বলুন', danger: false },
  ask_help:    { file: 'ask_help.mp3',    text: 'আপনি বলতে পারেন: সামনে কী আছে, বামে কী আছে, ডানে কী আছে, এটা কী, লোকেশন পাঠাও, অথবা সাহায্য।', danger: false },
  ask_money:   { file: 'ask_money.mp3',   text: 'টাকার নোট চেনা এখনো তৈরি হয়নি', danger: false },
  ask_no_mic:  { file: 'ask_no_mic.mp3',  text: 'মাইক্রোফোন চালু হয়নি। পর্দার বামে, মাঝখানে বা ডানে ট্যাপ করলেও উত্তর পাবেন।', danger: false },
  ask_not_ready: { file: 'ask_not_ready.mp3', text: 'কণ্ঠে প্রশ্ন এখনো চালু করা হয়নি। পর্দার বামে, মাঝখানে বা ডানে ট্যাপ করলেও উত্তর পাবেন।', danger: false },
  // ক্যামেরা ঠিকমতো দেখছে তো?
  low_light:   { file: 'low_light.mp3',   text: 'আলো খুব কম, আমি ঠিকমতো দেখতে পাচ্ছি না। ছড়ির ওপর ভরসা রাখুন।', danger: false },
  cam_covered: { file: 'cam_covered.mp3', text: 'ক্যামেরা ঢাকা পড়েছে মনে হচ্ছে, ফোনটা ঠিক করে ধরুন', danger: false },
  hold_upright: { file: 'hold_upright.mp3', text: 'ফোনটা সোজা করে সামনের দিকে ধরুন', danger: false },
  // ব্যবহার শেখানো
  how_to:      { file: 'how_to.mp3',      text: 'পর্দার বাম দিকে ট্যাপ করলে বামে কী আছে শুনবেন। মাঝখানে ট্যাপ করলে সামনে কী আছে। ডান দিকে ট্যাপ করলে ডানে কী আছে। দুবার দ্রুত ট্যাপ করলে মাঝখানের জিনিসের নাম। আর তিন সেকেন্ড চেপে ধরলে এসওএস বার্তা তৈরি হবে।', danger: false },
  voice_sample: { file: 'voice_sample.mp3', text: 'আমি এই কণ্ঠে কথা বলব', danger: false },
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
  safety_ask:   { file: 'safety_ask.mp3',   text: 'আপনি কি ঠিক আছেন? ঠিক থাকলে স্ক্রিনে ট্যাপ করুন', danger: false },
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
