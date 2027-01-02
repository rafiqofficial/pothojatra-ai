// সিদ্ধান্ত ইঞ্জিন: কী বলা হবে, কখন বলা হবে, কোন দিকে যেতে বলা হবে।
//
// পুরো ক্যামেরার ছবি তিন ভাগ: বাম | মাঝখান | ডান। কোনো ভাগের যেকোনো জায়গায় (উপরে, নিচে) বাধা এলেই সেই
// ভাগ "বন্ধ"। বাধা আসে দুই উৎস থেকে:
//  ১) নাম-জানা জিনিস (রাস্তার মডেল আর সাধারণ মডেলের বাক্স)
//  ২) "পথ খোলা?" মাপ (js/street.js, clear): নাম না জানলেও সামনে কত কাছে কিছু আছে। দেয়াল, দোকান, বালতি,
//     একদম গায়ের কাছে চলে আসা মানুষ এখান থেকেই ধরা পড়ে। নাম নিশ্চিত না হলে শুধু "বাধা" বলা হয়।
//
// কী বলা হয় (উপরেরটা আগে):
//  ১) সামনে কাছে বা ধেয়ে আসা যানবাহন → বিপ + "থামুন" (সব থামিয়ে)
//  ২) সামনে কাছে যেকোনো বাধা → কী বাধা + কোন দিকে চাপবেন (চলমান সাধারণ কথা থামিয়ে, সাথে সাথে)
//  ৩) পাশ থেকে গাড়ি কাছে আসছে
//  ৪) সামনে একটু দূরে বাধা → কী বাধা + কোন দিকে
//  ৫) আগের বলা দিকটা বন্ধ হয়ে গেলে, বা বাধা তখনো সামনে থাকলে → আবার দিক
//  ৬) দুই পাশে বাধা → "মাঝখান দিয়ে"; এক পাশে কাছে বাধা → অন্য পাশে চাপতে বলা
//  ৭) থামতে বলার পর সামনে খুলে গেলে → "এবার হাঁটুন" (থামার কথা কখনো ঝুলে থাকে না, নিচে "থামা" দেখুন)
//  ৮) কিছু না থাকলে ১৫ সেকেন্ডে একটা নরম "টিক"
//
// কোন দিকে: যে ভাগ খোলা শুধু সেদিকে; কাছের বা এগিয়ে আসা গাড়ির দিকে কখনো নয়; ফুটপাত দেখা গেলে শুধু ফুটপাতের দিকে।
//  তিন ভাগই বন্ধ হলে দিক বানিয়ে বলা হয় না: "থামুন"। "নিরাপদ", মিটার, "পিছিয়ে যান" কখনো নয়।
//
// থামা (st.halt): সামনে কাছে বাধার কথা বললেই শুরু, শেষ হয় শুধু "এবার হাঁটুন" বা "ধীরে এগোন" বললে।
//  কোনো পাশ খোলা না থাকলে ফোনটা ধীরে ডানে, তারপর বামে ঘোরাতে বলা হয়। যেদিকে সামনের পথ একটানা খোলা দেখা যায়
//  সেদিকেই "এবার হাঁটুন"। কম্পাস থাকলে ঘোরানোর সময় কোন দিক খোলা ছিল মনে রেখে সেদিকে ফিরতে বলা হয়।
//  গর্ত বা সিঁড়ির পরে ছবির নিচে আর না দেখা গেলেও পায়ের কাছে থাকতে পারে: ৮ সেকেন্ড, বা অন্য দিকে ঘোরা পর্যন্ত অপেক্ষা।
//
// নাম: এক ফ্রেমের ভুল নাম বলা হয় না। প্রতিটি বস্তুর জন্য ফ্রেমে ফ্রেমে ভোট জমে; সিঁড়ি আর খুঁটির
//  বেশি ভোট লাগে (রাস্তায় পরীক্ষায় ভাঙা ফুটপাতকে সিঁড়ি আর বালতিকে খুঁটি বলেছিল)।
//
// বিরক্তি কমানো: একই ভাগে একই বাধা থাকলে আবার বলা হয় না, শুধু আরও কাছে এলে বা দিক বদলালে। একই সাধারণ
//  কথা বারবার এলে ফাঁক ৮ → ১৬ → ৩২ সেকেন্ড। সাধারণ দুটো কথার মাঝে অন্তত ৩ সেকেন্ড।
'use strict';

const LANE_DIRS = ['left', 'center', 'right'];
const ENGINE_CFG = {
  leftEdge: 1 / 3,         // এর বামে = বাম
  rightEdge: 2 / 3,        // এর ডানে = ডান; মাঝখানে = সামনে
  dirMargin: 0.05,         // বাম↔ডান বদলাতে মাঝরেখা পেরিয়ে এতটা যেতে হবে
  corridor: 0.5,           // বস্তুর এতটা মাঝের ভাগে, বা মাঝের ভাগের এতটা ঢাকলে = সামনে
  corridorNear: 0.3,       // কাছের জিনিস মাঝের ভাগের এতটা ঢাকলেই সামনে (কাছে শরীর বেশি জায়গা নেয়)
  corridorMargin: 0.12,    // সামনে↔পাশ বদলাতে corridor-এর দুপাশে এই overlap
  cover: 0.35,             // বস্তু কোনো ভাগের এতটা ঢাকলে সেই ভাগ বন্ধ
  dirMinMs: 300,           // ২ ফ্রেম এতক্ষণ ধরে নতুন দিক দেখালেও বদল মানা হয়
  dirFrames: 3,
  appearFrames: 2,
  goneFrames: 3,
  zoneFrames: 2,
  clearUp: 2, clearDown: 3, // "পথ খোলা?" মাপ: বন্ধ মানতে ২ ফ্রেম, খোলা মানতে ৩ ফ্রেম
  matchIoU: 0.15,          // আগের ফ্রেমের বাক্সের সাথে এতটা মিললে একই বস্তু
  matchDist: 0.2,          // অথবা মাঝখানের দূরত্ব এর কম হলে
  renameIoU: 0.5,          // নাম আলাদা হলেও এতটা মিললে একই বস্তু (মডেল নাম বদলেছে)
  minGapMs: 3000,          // সাধারণ দুটো কথার শুরুর মাঝে অন্তত এতটা
  restMs: [1200, 600, 200, 0], // আগের কথা শেষ হওয়ার পর পরের কথার আগে বিরতি (জরুরি মাত্রা ০…৩)
  repeatMs: 8000,
  dangerRepeatMs: 4000,
  dangerTrackMs: 2500,
  crowdSome: 2,            // সামনে ২-৪ জন: "কয়েকজন মানুষ"
  crowdMany: 5,
  crowdCooldownMs: 10000,
  nameWaitMs: 400,         // নতুন জিনিস: নাম চেনার জন্য এতটুকু অপেক্ষা, যাতে "বাধা" আর নাম দুবার বলতে না হয়
  midWaitMs: 800,          // একটু দূরের নামহীন বাধা: এর মধ্যে কাছে চলে এলে দুটো কথার বদলে একটাই বলা হয়
  goAgainMs: 6000,         // বলা দিকটা এতক্ষণ ধরে রাখা, এর মধ্যে উল্টো দিক নয়
  goFlipMs: 5000,          // আগের বলা দিক বন্ধ হয়ে গেলে নতুন দিক বলার আগে
  againMs: [10000, 18000, 30000, 60000], // থেমে আছেন, বাধা তখনো সামনে: শেষ কথার এতক্ষণ পরে আবার (একদম চুপ নয়, ফাঁক বাড়ে)
  peopleAgainMs: [12000, 25000, 60000],   // সামনে শুধু মানুষ হলে
  aheadAgainMs: 12000,     // সামনে বন্ধ-খোলা দুললে "সামনে বাধা" আবার বলার আগে
  crampedMs: 5000,         // এতক্ষণ দুই-তিন ভাগেই বাধা থাকলে = ঘর বা সরু জায়গা: তখন শুধু একদম কাছের বাধা "কাছে" ধরা হয়
  alleyMs: 700,            // দুপাশে দেয়াল আর মাঝখানে পথ, এতক্ষণ একটানা দেখলে = গলি
  alleyAgainMs: 45000,     // একই গলিতে "মাঝখান দিয়ে হাঁটুন" আবার বলার আগে
  turnMin: 8,              // ফাঁকাটা সোজা সামনে থেকে এত ডিগ্রি সরে থাকলে "ধীরে বামে/ডানে ঘুরুন"
  laneFreeMs: 1500,        // এতক্ষণ খোলা থাকলে পাশের ভাগের "বলা হয়েছে" মুছে যায়
  clearMs: 1200,           // সামনে এতক্ষণ খোলা থাকলে "সোজা এগোন"
  aheadGapMs: 12000,
  walkMs: 700,             // থামার পর সামনে একটানা এতক্ষণ খোলা থাকলে "এবার হাঁটুন"
  walkGrow: 1.7,           // অল্প সময়ে বারবার খোলা-বন্ধ হলে প্রতিবার এত গুণ বেশি নিশ্চিত হওয়া
  walkCarMs: 2000,         // গাড়ির জন্য থামলে আরও বেশিক্ষণ (পেছনে আরেকটা থাকতে পারে)
  slowMs: 2200,            // থামার পর বাধা এতক্ষণ একটু দূরেই থাকলে "ধীরে এগোন"
  askMs: 6000,             // পাশের খোলা পথ বন্ধ হয়ে গেলে বা না নিলে এতক্ষণ পরে ফোন ঘোরাতে বলা
  sideDeg: 25,             // থামার সময় যেদিকে মুখ ছিল তার থেকে এত ডিগ্রি ঘুরলে "ডানে/বামে তাকিয়েছেন"
  steadyDeg: 12,           // পৌনে এক সেকেন্ডে এর কম নড়লে ফোন স্থির
  fastDeg: 30,             // এর বেশি নড়লে ঘুরছেন: ছবি ঝাপসা, তখন নতুন কথা নয়
  sideLookMs: 500,         // কোনো পাশে এতক্ষণ তাকিয়ে থাকলে সেদিকের উত্তর
  badRoadMs: 75000,        // মানুষ ছাড়া অন্য বাধায় এতক্ষণ সামনে বন্ধ: "এই রাস্তা আপনার জন্য নিরাপদ মনে হচ্ছে না"
  quietNearMs: 300,        // প্রশ্নের সময়ও সামনে একদম কাছে বাধা এলে ছোট করে একবার
  quietAgainMs: 8000,
  bigHole: 0.5,            // গর্ত ছবির চওড়ার এতটা জুড়ে হলে "বড় গর্ত"
  wallMs: 900,             // পাশে একটানা এতক্ষণ দেয়ালের মতো কিছু দেখলে "পাশে দেয়াল"
  roadMs: 20000, roadCars: 3, roadAgainMs: 120000, // পাশে এই সময়ে এতগুলো গাড়ি গেলে সেদিকে রাস্তা
  pathHalf: 0.75,          // হাঁটার পথের অর্ধেক চওড়া (মিটার, শুধু হিসাবে): দূরের গাড়ি এর ভেতরে হলে তবেই "সামনে"
  unevenMs: 600, unevenAgainMs: 25000,
  farQuietMs: 4000, farAgainMs: 20000, // দূরের কথা: এতক্ষণ চুপ থাকলে, আর একই কথা এতক্ষণ পরপর (ফাঁক বাড়ে)
  goSureMs: 350,           // "পথ খোলা" একটানা এতক্ষণ নিশ্চিত দেখলে তবেই হাঁটতে বলা
  goneMs: 2500,            // সামনে এতক্ষণ কিছুই না থাকলে "এখন আর বাধা দেখছি না"
  scanBin: 12,             // কম্পাসের ঘর (ডিগ্রি)
  scanSeenMs: 300,         // ঘোরানোর সময় কোনো দিক এতক্ষণ খোলা দেখা গেলে মনে রাখা হয়
  scanKeepMs: 20000,
  drainLong: 0.3,          // পাশের গর্ত ছবির উচ্চতার এতটা জুড়ে হলে "খোলা ড্রেন"
  footTurn: 35,            // গর্ত যেদিকে ছিল সেদিক থেকে এত ডিগ্রি ঘুরলে আর গর্তের জন্য অপেক্ষা নয়
  sideQuietMs: 5000,       // পাশে একটু দূরের জিনিস: এতক্ষণ চুপ থাকলে তবেই
  pathKeepMs: 1500,        // ফুটপাত শেষ দেখার পর এতক্ষণ মনে রাখা
  pathMin: 0.5,            // ফুটপাত দেখা গেলে পাশের অন্তত এতটা ফুটপাত হতে হবে
  doubtHole: 0.25,         // সামনের মাটিতে গর্তের এতটুকু সন্দেহ থাকলেও "হাঁটুন" নয় (আলাদা রাখা ছবিতে কাছের গর্তের ৯২% ধরে, ভালো রাস্তার ০-৪%)
  // নাম বলার মতো নিশ্চিত নয়, কিন্তু সামনের মাটিতে কিছু একটা আছে: চুপ না থেকে শুধু "বাধা"। আলাদা রাখা ছবিতে সামনের
  //  খোলা গর্তের ৮৭% ধরে, পরিষ্কার রাস্তার প্রায় ১%-এ মিথ্যা (এক ফ্রেমে; এখানে weakMs ধরে থাকতে হয়)
  weakHole: 0.35, weakHeap: 0.55, weakMs: 400,
  doubtStairs: 0.5,        // সিঁড়ির সন্দেহও তাই (নামার সিঁড়ি গর্তের মতোই বিপদ)
  doubtMs: 1200,           // সন্দেহটা শেষ কবে দেখা গেলে এখনো আছে ধরা হবে
  doubtRough: 0.4,         // ভাঙার এতটা সন্দেহে "হাঁটুন"-এর বদলে শুধু "ছড়ি দিয়ে দেখে ধীরে এগোন"
  surelyRough: 0.6,        // এতটা হলে "রাস্তাটা ভাঙা"-ও বলা হয়
  roughMs: 3500,           // ভাঙা রাস্তার পরে এতক্ষণ (গর্তের চেয়ে কম: পাশ কাটালেই আবার চলা যায়)
  footMs: 8000,            // গর্ত/সিঁড়ির কথা বলার পর এতক্ষণ "সোজা এগোন" নয় (পায়ের কাছে থাকতে পারে)
  tickMs: 15000,
  nearArea: 0.35,          // বাক্স ফ্রেমের এতটা ঢাকলে "কাছে"
  smooth: 0.65,            // বাক্সের কাঁপুনি কমানো: নতুন মাপের ওজন
  zoneSlack: 0.88,         // দূরের অঞ্চলে ফিরতে সীমার এতটা নিচে নামতে হবে (কাছে↔মাঝারি দোলা বন্ধ)
  approachTau: 3,          // সেকেন্ড: এর মধ্যে পৌঁছে যাবে মনে হলে "কাছে চলে আসছে"
  approachMinMs: 600,
  approachMinSize: 0.12,
  approachSideMs: 12000,
  habitWindowMs: 60000,
};
// নাম নিশ্চিত হতে কত ভোট (প্রতি ফ্রেমে পুরনো ভোট ২০% কমে, নতুন ভোট ১), আর কত score-এর ভোট পুরো ধরা হয়
//  ভুল নামের চেয়ে "বাধা" ভালো: মানুষ আর গাড়ি ছাড়া বাকি সবকিছুতে অন্তত দুটো স্পষ্ট ভোট লাগে
const NAME_VOTES = { default: [1.8, 0.45], person: [1.6, 0], car: [1.6, 0], bigvehicle: [1.6, 0], motorcycle: [1.6, 0], bicycle: [1.6, 0], stairs: [2.9, 0.5], pole: [2.4, 0.45], broken: [2.4, 0.5], heap: [2.4, 0.5], hole: [2.4, 0.4], rickshaw: [2.4, 0.5], cng: [2.4, 0.5], van: [2.4, 0.5] };
// ঘরের ভেতর এগুলো থাকে না: ক্যামেরার দৃশ্য ঘরের মতো হলে (scene, ০ বাইরে … ১ ঘর) এসব নাম নেওয়াই হয় না।
//  আসলেই কিছু থাকলে "পথ খোলা?" মাপ তবু "বাধা" বলে।
const STREET_ONLY = new Set(['rickshaw', 'auto', 'cng', 'van', 'car', 'bigvehicle', 'hole', 'pole', 'barrier', 'stall', 'broken', 'heap']);
const SOLID = { hole: 0.65, heap: 0.85, pole: 0.7 };

// দূরত্ব-অঞ্চল: বাক্সের উচ্চতা ও নিচের প্রান্ত (০–১) থেকে আনুমানিক। মাঠে মান ঠিক করতে হবে।
// ground: খুঁটি, সিঁড়ি, গর্তের মতো মাটিতে লাগানো জিনিস। খুঁটি লম্বা বলে দূর থেকেও বড় দেখায়, গর্ত
//  চ্যাপ্টা বলে কাছেও ছোট; তাই শুধু মাটি ছোঁয়ার জায়গা (নিচের প্রান্ত) দেখা হয়। বুকের উচ্চতায় সোজা
//  ধরা ফোনের জ্যামিতি থেকে হিসাব করা মান, ফোনে মেপে ঠিক করা হয়নি।
const byFoot = (g) => !!(GROUPS[g].ground || GROUPS[g].foot);
// গাড়ি আর মানুষ সমান উঁচু নয়: একই দূরত্বে বাস মোটরসাইকেলের দ্বিগুণের বেশি বড় দেখায়। তাই দলভেদে "কাছে" আর
//  "একটু সামনে" ধরার উচ্চতা (ছবির কত ভাগ), যাতে সবার জন্য দূরত্ব প্রায় একই হয়।
const ZONE_H = { default: [0.5, 0.25], motorcycle: [0.38, 0.18], bicycle: [0.38, 0.18], van: [0.44, 0.21], car: [0.46, 0.22], bigvehicle: [0.62, 0.3] };
// গড় উচ্চতা (মিটার) → আন্দাজ দূরত্ব। শুধু ভেতরের হিসাবে, কখনো বলা হয় না।
const REAL_H = { person: 1.65, motorcycle: 1.3, bicycle: 1.3, rickshaw: 1.8, auto: 1.8, cng: 1.75, van: 1.5, car: 1.5, bigvehicle: 3 };
const distOf = (group, h) => (REAL_H[group] || 1.5) / (1.374 * Math.max(h, 0.02));
// হাঁটার সোজা পথ থেকে পাশে কতটা দূরে (মিটার): বাক্সের কাছের কিনারা। পথের উপরে থাকলে ০, বামে ঋণাত্মক
const lateralOf = (box, d) => (box.x1 > 0.5 ? (box.x1 - 0.5) * d : box.x2 < 0.5 ? (box.x2 - 0.5) * d : 0);
// দূরের গাড়ি বা মানুষ হাঁটার পথের কতটা জুড়ে (০–১)। পথ দূরে গেলে ছবিতে সরু হয়, তাই পাশের রাস্তার গাড়ি "সামনে" নয়
function pathShare(box, group, cfg = ENGINE_CFG) {
  const hw = Math.min(0.5, cfg.pathHalf / distOf(group, box.y2 - box.y1));
  const ov = Math.max(0, Math.min(box.x2, 0.5 + hw) - Math.max(box.x1, 0.5 - hw));
  return Math.max(ov / (2 * hw), 0.5 * ov / Math.max(1e-6, box.x2 - box.x1)); // পথের অংশ ঢাকা, বা জিনিসটার অর্ধেক পথের ভেতরে
}
function zoneOf(box, k = 1, ground = false, group = 'default') {
  const [hn, hm] = ZONE_H[group] || ZONE_H.default;
  if (ground) return box.y2 >= 0.86 * k ? 'near' : box.y2 >= 0.7 * k ? 'mid' : 'far';
  const h = box.y2 - box.y1;
  const bottom = box.y2;
  const area = (box.x2 - box.x1) * h;
  if (h >= hn * k || (bottom >= 0.9 * k && h >= 0.5 * hn * k) || area >= ENGINE_CFG.nearArea * k) return 'near';
  if (h >= hm * k || bottom >= 0.75 * k) return 'mid';
  return 'far';
}
// দূরে সরার সময় একটু ছাড়, যাতে সীমানায় অঞ্চল দোল না খায়
function zoneWithSlack(box, current, cfg = ENGINE_CFG, ground = false, group = 'default') {
  const z = zoneOf(box, 1, ground, group);
  if (!current || ZONE_RANK[z] >= ZONE_RANK[current]) return z;
  const relaxed = zoneOf(box, ground ? 0.95 : cfg.zoneSlack, ground, group);
  return ZONE_RANK[relaxed] >= ZONE_RANK[current] ? current : relaxed;
}

// বাক্সের মাপ বাড়ার হার থেকে পৌঁছাতে আনুমানিক সময় (সেকেন্ড); বড় না হলে Infinity
function timeToReach(hist, key = 'h', cfg = ENGINE_CFG) {
  const n = hist.length;
  if (n < 3 || hist[n - 1].t - hist[0].t < cfg.approachMinMs) return Infinity;
  let st = 0, sy = 0, stt = 0, sty = 0;
  for (const p of hist) { const t = (p.t - hist[0].t) / 1000, y = Math.log(p[key]); st += t; sy += y; stt += t * t; sty += t * y; }
  const rate = (n * sty - st * sy) / (n * stt - st * st);
  return rate > 0 ? 1 / rate : Infinity;
}

// বস্তু হাঁটার পথ (মাঝের ভাগ) কতটা জুড়ে আছে: ০–১
//  = সর্বোচ্চ(বস্তুর কত অংশ মাঝের ভাগে, মাঝের ভাগের কত অংশ বস্তু ঢেকেছে)
function corridorShare(box, cfg = ENGINE_CFG) {
  const w = Math.max(1e-6, box.x2 - box.x1), ov = laneCover(box, 'center', cfg) * (cfg.rightEdge - cfg.leftEdge);
  return Math.max(ov / w, ov / (cfg.rightEdge - cfg.leftEdge));
}
// কোনো ভাগের কত অংশ বস্তু ঢেকেছে
function laneCover(box, d, cfg = ENGINE_CFG) {
  const a = d === 'left' ? 0 : d === 'center' ? cfg.leftEdge : cfg.rightEdge;
  const b = d === 'left' ? cfg.leftEdge : d === 'center' ? cfg.rightEdge : 1;
  return Math.max(0, Math.min(box.x2, b) - Math.max(box.x1, a)) / (b - a);
}

// প্রথমবারের দিক (overlap ছাড়া): 'left' | 'center' | 'right'
function dirOf(box, cfg = ENGINE_CFG) {
  if (corridorShare(box, cfg) >= cfg.corridor) return 'center';
  return (box.x1 + box.x2) / 2 < 0.5 ? 'left' : 'right';
}

// overlap সহ দিক: এখনকার দিক থেকে বের হতে সীমানা পেরিয়ে একটু বেশি যেতে হয়
function dirWithHysteresis(box, current, cfg = ENGINE_CFG) {
  const share = corridorShare(box, cfg);
  const cx = (box.x1 + box.x2) / 2;
  const m = cfg.corridorMargin;
  if (current === 'center') {
    if (share >= cfg.corridor - m) return 'center';
    return cx < 0.5 ? 'left' : 'right';
  }
  if (current === 'left' || current === 'right') {
    if (share >= cfg.corridor + m) return 'center';
    if (current === 'left') return cx > 0.5 + cfg.dirMargin ? 'right' : 'left';
    return cx < 0.5 - cfg.dirMargin ? 'left' : 'right';
  }
  return dirOf(box, cfg);
}

// দূরের গাড়ি আর মানুষের দিক: সামনের হাঁটার পথে পড়লে তবেই 'center'
function dirAt(box, group, zone, current = null, cfg = ENGINE_CFG) {
  if (zone === 'near' || !REAL_H[group]) return current ? dirWithHysteresis(box, current, cfg) : dirOf(box, cfg);
  const share = pathShare(box, group, cfg), cx = (box.x1 + box.x2) / 2;
  if (share >= (current === 'center' ? 0.15 : current ? 0.35 : 0.25)) return 'center';
  if (current && current !== 'center' && Math.abs(cx - 0.5) < cfg.dirMargin) return current;
  return cx < 0.5 ? 'left' : 'right';
}

const WAY_OF = { go_left: 'left', go_right: 'right', go_middle: 'middle', free_left: 'left', free_right: 'right', block_cr: 'left', block_cl: 'right', block_lr: 'middle' };

function phraseId(group, dir, zone) {
  return dir === 'center' ? `${group}_${zone}` : `${group}_${dir}_${zone}`;
}

const ZONE_RANK = { none: 0, far: 1, mid: 2, near: 3 };

function iou(a, b) {
  const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
  const h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  if (w <= 0 || h <= 0) return 0;
  const i = w * h;
  return i / ((a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - i);
}
function centerDist(a, b) {
  return Math.hypot((a.x1 + a.x2 - b.x1 - b.x2) / 2, (a.y1 + a.y2 - b.y1 - b.y2) / 2);
}

// detections: [{cls, score, box:{x1,y1,x2,y2} (০–১)}]
// hooks: { say(id | [id, ...], {danger, urgent}), isBusy(), tick() }
function createEngine(hooks, cfg = ENGINE_CFG) {
  let st;
  let nextId = 1;
  function freshState() {
    return {
      verbosity: st ? st.verbosity : 'normal',
      tracks: [],
      lanes: Object.fromEntries(LANE_DIRS.map((d) => [d, { zone: 'none', group: null, track: null, since: 0, freeSince: 0 }])),
      told: { left: null, center: null, right: null }, // কোন ভাগে শেষ কী বলা হয়েছে: { rank, group, at }
      clear: null,              // নামহীন বাধার মাপ, একটু মসৃণ করে: { left: {zone, cand, n}, ... }
      startAt: null,
      lastSpeakAt: -Infinity, lastRank: 0, // শেষ কথা কখন, কত জরুরি ছিল
      lastSoundAt: null,        // শেষ কথা বা টিক (প্রথম ফ্রেমে শুরু)
      lastSaidAt: {},
      habit: {},                // কথা → সম্প্রতি কতবার বলা হয়েছে
      go: null,                 // শেষ বলা দিক: { dir: 'left'|'right'|'middle'|'search', at }
      guiding: false,           // সামনে বাধার কথা বলা হয়েছে, কেটে গেলে "সোজা এগোন" বলতে হবে
      footAt: -Infinity,        // গর্ত/সিঁড়ির কথা শেষ কখন বলা বা দেখা হয়েছে
      footFor: 0,               // তার পর কতক্ষণ সাবধান
      footHead: null,           // তখন ফোন কোন দিকে ছিল (কম্পাস)
      holeAt: -Infinity, rough: 0, brokenAt: -Infinity, lastNow: 0, doubtAt: null, weak: { ms: 0, n: 0, zone: null, sides: null }, // সামনের মাটিতে গর্ত/ভাঙার সন্দেহ (noteDoubt)
      halt: null,               // থামতে বলা হয়েছে: { at, foot, car, asks, askAt }
      walks: [],                // "এবার হাঁটুন" শেষ কখন কখন
      heads: new Map(),         // কম্পাসের কোন ঘর কতক্ষণ খোলা দেখা গেছে: { ms, at }
      pose: null, poseAt: null, midSince: 0,
      sidesTold: false,
      turns: [],                // দিকের কথা কখন কখন বলা হয়েছে (শেষ ৪০ সেকেন্ড)
      aheadAt: -Infinity,       // সামনের বাধার কথা শেষ কখন
      nudged: false, nudgeAt: -Infinity,
      quiet: st ? st.quiet : false, hold: st ? st.hold : false, // প্রশ্নের সময়: নিজে থেকে শুধু আসন্ন বিপদ
      scene: null, cramped: false, crampedFor: 0, crampedAt: null,
      pass: null,               // পাশে সরে সত্যিই যাওয়া যায়? { left: {ok, n}, right: {ok, n}, seen: {left, right} } (js/path.js)
      goOk: true, goFor: 0,     // "পথ খোলা" বলার মতো নিশ্চিত, একটু সময় ধরে (js/path.js go)
      seen: { ok: true, n: 0 },  // সামনে খোলা মাটি নিজে দেখা যাচ্ছে? (js/path.js groundSeen); না দেখলে হাঁটতে বলা হয় না
      alley: false, alleyFor: 0, alleyAt: null, alleyTold: -Infinity,
      gap: { dir: null, n: 0 }, // সামনে বন্ধ, কিন্তু একটু ঘুরলেই ফাঁকা: কোন দিকে
      crowdAt: -Infinity,
      busyAt: -Infinity,        // শেষ কখন কোনো কথা চলছিল
      nearAt: null, emptyAt: -Infinity, farTold: null, hh: [],
      step: { id: null, told: false, at: -Infinity, n: 0, votes: {}, seenAt: -Infinity, gap: 100 }, // ফুটপাতের কিনারা বা ধাপ
      bumpy: { ms: 0, told: -Infinity, at: null },  // রাস্তা একটু উঁচু-নিচু
      road: { left: { ids: new Map(), on: false, told: -Infinity }, right: { ids: new Map(), on: false, told: -Infinity } },
      walls: { left: 0, right: 0 }, flat: 0,
      decision: '-',
      path: null,               // ফুটপাত কোন ভাগে কতটা (left/center/right, ০–১), না দেখলে null
      pathAt: -Infinity,
    };
  }
  st = freshState();

  // ---------- ট্র্যাকিং: প্রতিটি বস্তু ফ্রেম থেকে ফ্রেমে আলাদা করে অনুসরণ ----------
  function track(dets, now) {
    const obs = [];
    for (const d of dets) {
      const group = CLASS_TO_GROUP[d.cls];
      // দৃশ্য ঘরের মতো হলেও খুব নিশ্চিত গর্ত, স্তূপ বা খুঁটি পুরো বাদ নয়, নাম ছাড়া "বাধা" (রাতের রাস্তাকে ঘর ভাবতে পারে)
      if (indoors() && SOLID[group] && (d.score ?? 1) >= SOLID[group]) obs.push({ group: 'obstacle', cls: 'obstacle', score: d.score, box: d.box, held: d.held, floor: true });
      else if (group && !(indoors() && STREET_ONLY.has(group))) obs.push({ group, cls: d.cls, score: d.score ?? 1, box: d.box, held: d.held });
    }
    const pairs = [];
    obs.forEach((o, oi) => st.tracks.forEach((t, ti) => {
      const s = iou(t.box, o.box), dist = centerDist(t.box, o.box), same = t.group === o.group;
      if (same ? s >= cfg.matchIoU || dist <= cfg.matchDist : s >= cfg.renameIoU) pairs.push({ oi, ti, score: s - dist + (same ? 0.5 : 0) });
    }));
    pairs.sort((a, b) => b.score - a.score);
    const usedO = new Set(), usedT = new Set();
    for (const p of pairs) {
      if (usedO.has(p.oi) || usedT.has(p.ti)) continue;
      usedO.add(p.oi); usedT.add(p.ti);
      if (!obs[p.oi].held) updateTrack(st.tracks[p.ti], obs[p.oi], now); // held: আগের ফ্রেমের ফল, "এখনো আছে", নতুন দেখা নয়
    }
    st.tracks.forEach((t, ti) => { if (!usedT.has(ti)) missTrack(t); });
    obs.forEach((o, oi) => {
      if (usedO.has(oi) || o.held) return;
      const t = { id: nextId++, group: o.group, cls: o.cls, votes: {}, sure: false, box: null, hist: [], coming: 0, dangerAt: -Infinity, seen: 0, miss: 0, present: false,
        zone: null, zoneCand: null, zoneCount: 0, drift: 0, dir: null, dirCand: null, dirCount: 0, dirCandAt: 0 };
      updateTrack(t, o, now);
      st.tracks.push(t);
    });
    st.tracks = st.tracks.filter((t) => !t.dead);
  }

  // নামের ভোট: সবচেয়ে বেশি ভোটের নাম, যথেষ্ট ভোট আর স্পষ্ট এগিয়ে থাকলে তবেই নিশ্চিত
  function vote(t, o) {
    for (const g in t.votes) t.votes[g].n *= 0.8;
    const v = (t.votes[o.group] ||= { n: 0, cls: o.cls });
    const [need, full] = NAME_VOTES[o.group] || NAME_VOTES.default;
    const b = o.box, thin = o.group !== 'pole' || b.y2 - b.y1 >= 2 * (b.x2 - b.x1); // খুঁটি লম্বা আর সরু হতেই হবে
    v.n += o.score >= full && thin ? 1 : 0.3; v.cls = o.cls; v.need = need;
    const [top, next] = Object.entries(t.votes).sort((x, y) => y[1].n - x[1].n);
    t.group = top[0]; t.cls = top[1].cls;
    t.sure = top[1].n >= top[1].need && (!next || top[1].n >= 1.5 * next[1].n);
    t.wheels = Object.entries(t.votes).reduce((a, [g, x]) => a + (GROUPS[g].vehicle ? x.n : 0), 0);
  }

  function updateTrack(t, o, now) {
    const raw = o.box, a = cfg.smooth;
    vote(t, o);
    const box = t.box ? {
      x1: t.box.x1 + a * (raw.x1 - t.box.x1), y1: t.box.y1 + a * (raw.y1 - t.box.y1),
      x2: t.box.x2 + a * (raw.x2 - t.box.x2), y2: t.box.y2 + a * (raw.y2 - t.box.y2),
    } : raw;
    t.box = box; t.seen++; t.miss = 0;
    if (GROUPS[t.group].vehicle) {
      const h = raw.y2 - raw.y1, w = raw.x2 - raw.x1;
      t.hist.push({ t: now, h, w, cx: (raw.x1 + raw.x2) / 2, lat: lateralOf(raw, distOf(t.group, h)) });
      while (now - t.hist[0].t > 1500) t.hist.shift();
      // ছবির কিনারায় কাটা পড়লে সেই মাপ আর বাড়ে না: উচ্চতা পুরো দেখা গেলে উচ্চতা, নইলে চওড়া দিয়ে মাপা
      const key = raw.y2 < 0.985 || raw.x1 <= 0.015 || raw.x2 >= 0.985 ? 'h' : 'w';
      t.coming = Math.max(h, w) >= cfg.approachMinSize && timeToReach(t.hist, key, cfg) <= cfg.approachTau ? t.coming + 1 : 0;
      const a = t.hist[0]; t.drift = now - a.t >= 400 ? (raw.x1 + raw.x2 - 2 * a.cx) / 2 / ((now - a.t) / 1000) : 0; // সেকেন্ডে ছবির কতটা সরছে
    } else { t.hist = []; t.coming = 0; t.drift = 0; }
    t.floor = !!o.floor; // আসলে মাটির জিনিস: দূরত্ব নিচের প্রান্ত দেখে
    const rawZone = zoneWithSlack(box, t.zone, cfg, t.floor || byFoot(t.group), t.group);
    if (!t.present) {
      if (t.seen >= cfg.appearFrames) { t.present = true; t.zone = rawZone; t.dir = dirAt(box, t.group, rawZone, null, cfg); }
      return;
    }
    if (rawZone !== t.zone) {
      if (rawZone === t.zoneCand) t.zoneCount++; else { t.zoneCand = rawZone; t.zoneCount = 1; }
      if (t.zoneCount >= cfg.zoneFrames) { t.zone = rawZone; t.zoneCand = null; t.zoneCount = 0; }
    } else { t.zoneCand = null; t.zoneCount = 0; }
    const rawDir = dirAt(box, t.group, t.zone, t.dir, cfg);
    if (rawDir !== t.dir) {
      if (rawDir === t.dirCand) t.dirCount++; else { t.dirCand = rawDir; t.dirCount = 1; t.dirCandAt = now; }
      if (t.dirCount >= cfg.dirFrames || (t.dirCount >= 2 && now - t.dirCandAt >= cfg.dirMinMs)) {
        t.dir = rawDir; t.dirCand = null; t.dirCount = 0;
      }
    } else { t.dirCand = null; t.dirCount = 0; }
  }

  function missTrack(t) {
    t.miss++; t.seen = 0;
    if ((t.present && t.miss >= cfg.goneFrames) || (!t.present && t.miss >= 2)) t.dead = true;
  }

  // ---------- তিন ভাগের অবস্থা ----------
  // বলার মতো বস্তু: নাম নিশ্চিত, অথবা নাম অনিশ্চিত কিন্তু কিছু একটা আছে ("বাধা")। অনিশ্চিত সিঁড়ি/গর্ত বাদ:
  //  উঁচু-নিচু ফুটপাতকে বারবার সিঁড়ি বলত।
  //  গর্ত হলে দু-তিন ফ্রেম টানা দেখা গেলেই "বাধা", নামের ভোট জমার অপেক্ষা নয়।
  const usable = (t) => t.present && (t.sure || !GROUPS[t.group].ground || (t.group === 'hole' && t.seen >= 3));
  // গাড়ি জাতীয় কিছু নিশ্চিত, কিন্তু রিকশা না সিএনজি নিশ্চিত নয় → "গাড়ি"; কিছুই নিশ্চিত নয় → "বাধা"
  const nameOf = (t) => (t.sure ? t.group : t.wheels >= 2.4 ? 'car' : 'obstacle');
  const indoors = () => st.scene != null && st.scene > 0.55;
  function inLane(t, d) {
    if (t.dir === d) return true;
    const c = laneCover(t.box, d, cfg);
    if (d === 'center' && t.zone !== 'near' && REAL_H[t.group]) return false; // একটু দূরের গাড়ি, মানুষ: দিক দেখে (dirAt)
    return t.zone === 'near' && d === 'center' ? c >= cfg.corridorNear : t.zone !== 'far' && c >= cfg.cover;
  }
  const isComing = (t) => t.coming >= 2;
  // পাশের গাড়িটা হাঁটার পথে এসে পড়বে? পাশ দিয়ে সোজা চলে যাওয়া গাড়ির আড়াআড়ি দূরত্ব কমে না। নিশ্চিত না হলে "হ্যাঁ"
  function crossing(t) {
    const H = t.hist, b = H[H.length - 1], a = H[0];
    if (!b || b.t - a.t < 400) return true;
    const lat = Math.abs(b.lat), rate = (lat - Math.abs(a.lat)) / ((b.t - a.t) / 1000);
    return lat < 0.9 || lat + rate * cfg.approachTau < 0.7;
  }
  function smoothClear(clear) {
    if (!clear) { st.clear = null; return; }
    st.clear ||= Object.fromEntries(LANE_DIRS.map((d) => [d, { zone: 'none', cand: null, n: 0 }]));
    for (const d of LANE_DIRS) {
      const s = st.clear[d], z = clear[d] || 'none';
      if (z === s.zone) { s.cand = null; s.n = 0; continue; }
      const up = ZONE_RANK[z] > ZONE_RANK[s.zone];
      // "কাছে"র পথে "মাঝারি"ও গোনা হয়, যাতে দুই মানের মাঝে দুললে দেরি না হয়
      if (s.cand !== null && (ZONE_RANK[s.cand] > ZONE_RANK[s.zone]) === up) { s.n++; if (up ? ZONE_RANK[z] < ZONE_RANK[s.cand] : ZONE_RANK[z] > ZONE_RANK[s.cand]) s.cand = z; } else { s.cand = z; s.n = 1; }
      if (s.n >= (up ? cfg.clearUp : cfg.clearDown)) { s.zone = s.cand; s.cand = null; s.n = 0; }
    }
  }
  // নামের অগ্রাধিকার: একই দূরত্বে যানবাহন, গর্ত, মানুষ আগে; সিঁড়ি/খুঁটি পরে; নামহীন শেষে
  const NAME_RANK = (t) => { const g = nameOf(t); return GROUPS[g].vehicle ? 5 : g === 'hole' ? 4 : g === 'person' ? 3 : g === 'obstacle' ? 0 : GROUPS[g].ground ? 1 : 2; };
  function updateLanes(now) {
    const list = st.tracks.filter(usable);
    for (const d of LANE_DIRS) {
      const L = st.lanes[d];
      const here = list.filter((t) => inLane(t, d)).sort((a, b) => (ZONE_RANK[b.zone] - ZONE_RANK[a.zone]) || (NAME_RANK(b) - NAME_RANK(a)) ||
        ((b.box.x2 - b.box.x1) * (b.box.y2 - b.box.y1) - (a.box.x2 - a.box.x1) * (a.box.y2 - a.box.y1)));
      const top = here[0] || null, cz = st.clear ? st.clear[d].zone : 'none';
      let zone = top ? top.zone : 'none', t = top;
      if (ZONE_RANK[cz] > ZONE_RANK[zone]) {
        // মাপ বলছে আরও কাছে কিছু আছে: সেই ভাগে মাঝারি দূরত্বে চেনা কিছু থাকলে সেটাই, নইলে নামহীন "বাধা"
        t = here.find((x) => x.zone !== 'far' && !GROUPS[x.group].ground) || null;
        zone = cz;
      }
      // সামনের মাটিতে গর্ত বা স্তূপের দুর্বল কিন্তু টানা প্রমাণ: নাম ছাড়া শুধু "বাধা"
      if (d === 'center' && st.weak.zone && ZONE_RANK[st.weak.zone] > ZONE_RANK[zone]) { zone = st.weak.zone; t = null; }
      const was = ZONE_RANK[L.zone] >= 2, is = ZONE_RANK[zone] >= 2;
      if (is && !was) L.since = now;
      if (!is && was) L.freeSince = now;
      L.zone = zone; L.track = t; L.group = t ? nameOf(t) : ZONE_RANK[zone] ? 'obstacle' : null;
      if (!is && now - L.freeSince >= cfg.laneFreeMs) st.told[d] = null;
    }
  }
  const rank = (d) => ZONE_RANK[st.lanes[d].zone];
  // পুরো রাস্তাই ভাঙা, কোনো পাশ ভালো নয়: সেখানে আটকে রাখা নয়, "মাটি দেখে ধীরে এগোন" (goId: go_rough)
  function softenRough() { const C = st.lanes.center; if (C.group === 'broken' && C.zone === 'near' && blocked('left') && blocked('right')) C.zone = 'mid'; }
  // ভাগটা সত্যিই বন্ধ? "পথ খোলা?" মাপ চালু থাকলে পাশের একটু দূরের (৩-৫ মিটার) মানুষ বা জিনিসে ভাগ বন্ধ ধরা
  //  হয় না: নইলে রাস্তায় প্রায় সব সময় "থামুন" বলত। কাছে এলে, বা গাড়ি হলে বন্ধ।
  const blocked = (d) => rank(d) >= 3 || (rank(d) === 2 && (d === 'center' || !st.clear || ZONE_RANK[st.clear[d].zone] >= 2 || !!GROUPS[st.lanes[d].group]?.vehicle || GROUPS[st.lanes[d].group]?.ground === true));
  const people = () => st.tracks.filter((t) => t.present && t.group === 'person' && t.zone !== 'far').length;

  // ---------- কোন দিকে ----------
  // ফুটপাতের বাক্স ছবির নিচের অর্ধেকে কোন ভাগ কতটা ঢাকে
  function updatePath(dets, now) {
    const f = dets.filter((d) => d.cls === 'footpath' && !d.held && d.box.y2 > 0.6);
    if (f.length) {
      const raw = Object.fromEntries(LANE_DIRS.map((d) => [d, Math.min(1, Math.max(...f.map((x) => laneCover(x.box, d, cfg))))]));
      if (st.path) for (const k in raw) raw[k] = st.path[k] + 0.4 * (raw[k] - st.path[k]);
      st.path = raw; st.pathAt = now;
    } else if (now - st.pathAt > cfg.pathKeepMs) st.path = null;
  }
  // পাশে কাছে কিছু না থাকলেই সেদিকে পাঠানো হয় না: একজন মানুষ সরে গিয়ে কয়েক পা এগোতে পারবে, এতটা জায়গা দেখা যেতে
  //  হবে (js/path.js)। নইলে পাশের দেয়ালের দিকে পাঠিয়ে দিত।
  //  মাপ না থাকলে (ফোন আড়াআড়ি ধরা) দেয়াল দেখা যায় না, তাই অ্যাপে তখন কোনো পাশেই পাঠানো হয় না (needRoom)
  const roomAt = (d) => !(st.weak.sides && st.weak.sides[d]) && (st.pass ? st.pass[d].ok && st.pass.seen[d] : !hooks.needRoom);
  function sideOpen(d) {
    if (blocked(d) || !roomAt(d)) return false;
    if (st.road[d].on && !st.road[d === 'left' ? 'right' : 'left'].on) return false; // ওদিকে গাড়ি চলা রাস্তা
    if (st.path) return st.path[d] >= cfg.pathMin;
    return !st.tracks.some((t) => t.present && t.dir === d && t.coming > 0); // ওদিক থেকে গাড়ি আসছে
  }
  // দূরে গাড়ি দেখা যাচ্ছে = ওদিকে সম্ভবত রাস্তা: অন্য পাশ খোলা থাকলে সেটাই ভালো
  const roadSide = (d) => st.tracks.some((t) => t.present && t.dir === d && GROUPS[t.group].vehicle);
  // সামনে বন্ধ থাকলে কোন পাশ দিয়ে: 'left' | 'right' | null
  function wayAround(now) {
    const l = sideOpen('left'), r = sideOpen('right');
    if (l && r) {
      if (st.go && now - st.go.at < cfg.goAgainMs && (st.go.dir === 'left' || st.go.dir === 'right')) return st.go.dir; // দিক বারবার উল্টানো নয়
      if (st.path && Math.abs(st.path.left - st.path.right) > 0.25) return st.path.left > st.path.right ? 'left' : 'right';
      const rl = roadSide('left'), rr = roadSide('right');
      if (rl !== rr) return rl ? 'right' : 'left';
      const t = st.lanes.center.track;
      return t && (t.box.x1 + t.box.x2) / 2 < 0.5 ? 'right' : 'left'; // রাস্তা সাধারণত ডানে নাকি বামে জানা নেই; বাধা যেদিকে ঘেঁষা তার উল্টো
    }
    return l ? 'left' : r ? 'right' : null;
  }
  // এখনকার পরামর্শ: 'center' | 'left' | 'right' | null (কোনো দিকই খোলা নয়)
  const wayNow = (now) => (rank('center') < 2 ? 'center' : wayAround(now));

  // ---------- বলা ----------
  // একবারে একটাই কথা। level: ৩ বিপদ, ২ সামনে কাছে, ১ সামনে একটু দূরে বা আবার চলা, ০ বাকি সব।
  //  আগের কথা শেষ হওয়ার পর একটু বিরতি দিয়ে তবেই পরেরটা। চলমান কথা থামাতে পারে শুধু বিপদ, আর সামনে কাছের বাধা
  //  (চলমান কথাটা কম জরুরি হলে)। জরুরি কথা এখন বলা না গেলে হারায় না: বলা না হওয়া পর্যন্ত প্রতি ফ্রেমে আবার চেষ্টা হয়।
  function canSay(level, now) {
    if (level < 2 && hooks.hold && hooks.hold()) return false; // ব্যবহারকারী কথা বলছেন
    if (hooks.isBusy()) return level >= 2 && level > st.lastRank;
    return now - st.busyAt >= cfg.restMs[level] && (level >= 2 || now - st.lastSpeakAt >= cfg.minGapMs);
  }
  function speak(ids, now, level, opts = {}) {
    ids = ids.filter(Boolean);
    opts = { ...opts, level, ...(level === 2 ? { urgent: true } : {}) }; // urgent: কম জরুরি কথা চললে সেটা থামিয়ে, ছোট কম্পনসহ
    hooks.say(ids.length > 1 ? ids : ids[0], opts);
    for (const id of ids) {
      st.habit[id] = now - (st.lastSaidAt[id] ?? -Infinity) < cfg.habitWindowMs ? (st.habit[id] || 0) + 1 : 1;
      st.lastSaidAt[id] = now;
      const go = WAY_OF[id] || (/^(block_turn|many_wait|no_way|stop_now|wait_slow|scan_ask|scan_none|scan_left|scan_right)$/.test(id) ? 'search' : null);
      if (go && !(/^scan_/.test(id) && wayAround(now))) { st.go = { dir: go, at: now }; st.turns = st.turns.filter((t) => now - t < 40000).concat(now); }
      if (/^(hole|stairs|broken)_/.test(id)) noteFoot(now, id.split('_')[0]);
      if (/^crowd_/.test(id)) st.crowdAt = now;
    }
    st.lastSpeakAt = st.lastSoundAt = st.busyAt = now; st.lastRank = level;
    return ids.join('+');
  }
  const since = (id, now) => now - (st.lastSaidAt[id] ?? -Infinity);
  const repeatGap = (id) => cfg.repeatMs * 2 ** Math.min(3, Math.max(0, (st.habit[id] || 0) - 1));
  // দিক বদলের কথা: অল্প সময়ে যত বেশি বার হয়েছে, পরেরটার আগে তত বেশি অপেক্ষা (৫ → ৮ → ১৩ → ২০ সেকেন্ড)
  const turnGap = (now) => cfg.goFlipMs * 1.6 ** Math.min(3, Math.max(0, st.turns.filter((t) => now - t < 40000).length - 1));

  // ---------- থামা আর আবার চলা ----------
  const heading = () => (st.pose && st.pose.heading != null ? st.pose.heading : null);
  const turnTo = (from, to) => ((to - from + 540) % 360) - 180; // + ডানে, − বামে
  // গর্ত/সিঁড়ি এখনো পায়ের কাছে থাকতে পারে?
  const noteFoot = (now, g) => { st.footAt = now; st.footFor = g === 'broken' ? cfg.roughMs : cfg.footMs; st.footHead = heading(); };
  // সন্দেহ: নাম বলার মতো নিশ্চিত নয়, কিন্তু "হাঁটুন" বলা ঠিক হবে না (গর্ত), বা "মাটি দেখে ধীরে" বলতে হবে (ভাঙা)
  function noteDoubt(d, now) {
    const dt = Math.min(500, now - (st.doubtAt ?? now)); st.doubtAt = now;
    if (d && (d.hole >= cfg.doubtHole || (d.stairs || 0) >= cfg.doubtStairs)) st.holeAt = now;
    st.rough += Math.min(1, dt / 800) * ((d ? d.rough : 0) - st.rough);
    const W = st.weak, some = (x) => !!x && (x.hole >= cfg.weakHole || x.heap >= cfg.weakHeap);
    W.sides = d && d.sides && !indoors() ? { left: some(d.sides.left), right: some(d.sides.right) } : null;
    if (some(d) && !indoors()) { W.ms = Math.min(1000, W.ms + dt); W.n = Math.min(5, W.n + 1); if (W.ms >= cfg.weakMs && W.n >= 3) W.zone = d.low >= 0.86 ? 'near' : 'mid'; }
    else { W.ms = Math.max(0, W.ms - 1.5 * dt); W.n = Math.max(0, W.n - 1); if (!W.n || !W.ms) W.zone = null; }
  }
  const holeDoubt = (now) => now - st.holeAt < cfg.doubtMs;
  // "রাস্তাটা ভাঙা" শুধু সত্যি ভাঙা দাগ দেখা গেলে; একটু উঁচু-নিচু হলে নরম কথা
  const walkId = (id) => (st.rough >= cfg.surelyRough && st.brokenAt > st.lastNow - 4000 ? 'go_rough' : st.rough >= cfg.doubtRough ? 'cut_slow' : id);
  const hushed = () => st.quiet || st.hold; // প্রশ্ন চলছে, বা কল/সাহায্যের পর্দা খোলা
  // "সামনে চেনা বাধা নেই" শুধু সত্যিই কিছু না দেখলে; সামনে দূরে কিছু থাকলে সেটার নাম আর "দেখে সোজা এগোন"
  const aheadIds = () => {
    const C = st.lanes.center;
    if (rank('center') < 1) return [walkId('go_ahead')];
    const id = phraseId(C.group, 'center', 'far');
    return [PHRASES[id] ? id : 'obstacle_far', walkId('go_on')];
  };
  const footRisk = (now) => !st.seen.ok || !st.goOk || holeDoubt(now) || now - st.footAt < st.footFor && !(st.footHead != null && heading() != null && Math.abs(turnTo(st.footHead, heading())) >= cfg.footTurn);
  function startHalt(now, group) {
    const h = st.halt || (st.halt = { at: now, seenAt: now, foot: null, car: false, asks: 0, askAt: null, h0: heading(), sides: {}, side: null, sideAt: now, way: null, wayMs: 0, noWayMs: 0, n: 0, near: 0, crowd: 0, moving: -Infinity, bad: false });
    h.toldAt = now; h.group = group; h.swapAt = null;
    h.foot = group === 'hole' ? 'walk_foot' : group === 'stairs' ? 'cut_slow' : h.foot; // "গর্তটা আর দেখছি না" শুধু গর্তের পরে
    h.car = !!(GROUPS[group] && GROUPS[group].vehicle);
    st.guiding = true;
  }
  function endHalt(now, walked = true) {
    st.halt = null; st.guiding = false; st.go = null; st.heads.clear();
    st.nearAt = null; st.told.center = null; if (!walked) return;
    st.aheadAt = -Infinity;     // হাঁটতে বলার পর আবার বাধা এলে সেটা নতুন খবর, পুরোটা বলা হবে
    st.walks = st.walks.filter((t) => now - t < 30000).concat(now);
  }
  // কোন দিকে ফোন ঘোরালে সামনের পথ খোলা দেখা গেছে
  function noteHeading(now, open) {
    const h = heading(), dt = Math.min(400, now - (st.poseAt ?? now)); st.poseAt = now;
    if (h == null || !st.halt) return;
    const n = Math.round(360 / cfg.scanBin), k = Math.round(h / cfg.scanBin) % n;
    if (open) st.heads.set(k, { ms: (st.heads.get(k)?.ms || 0) + dt, at: now });
    else st.heads.delete(k);
  }
  function openHeading(now) {
    const h = heading(); let best = null;
    if (h == null) return null;
    for (const [k, v] of st.heads) {
      const d = turnTo(h, k * cfg.scanBin);
      const n = Math.round(360 / cfg.scanBin), ms = v.ms + Math.max(st.heads.get((k + 1) % n)?.ms || 0, st.heads.get((k + n - 1) % n)?.ms || 0);
      if (ms >= cfg.scanSeenMs && now - v.at < cfg.scanKeepMs && Math.abs(d) >= 15 && (!best || Math.abs(d) < Math.abs(best))) best = d;
    }
    return best;
  }

  // দুই-তিন ভাগেই অনেকক্ষণ বাধা (ঘর, সরু গলি): তখন "পথ খোলা?" মাপের কড়া সীমা, নইলে প্রতি পায়ে "থামুন" বলত
  function updateCramped(clear, scene, now) {
    const dt = Math.min(500, now - (st.crampedAt ?? now)); st.crampedAt = now;
    if (scene != null) st.scene = st.scene == null ? scene : st.scene + Math.min(1, dt / 1500) * (scene - st.scene);
    if (!clear) { st.cramped = false; st.crampedFor = 0; return; }
    const tightNow = LANE_DIRS.filter((d) => ZONE_RANK[clear[d]] >= 2).length >= 2;
    st.crampedFor = Math.max(0, Math.min(cfg.crampedMs * 1.6, st.crampedFor + (tightNow ? dt : -dt)));
    st.cramped = indoors() || st.crampedFor >= (st.cramped ? cfg.crampedMs * 0.4 : cfg.crampedMs);
  }

  // পাশের জায়গা, গলি আর ফাঁকার দিক: এক ফ্রেমের ভুলে যেন বদলে না যায়
  function updateRoom(clear, now) {
    const dt = Math.min(500, now - (st.alleyAt ?? now)); st.alleyAt = now;
    // হারালে সাথে সাথে, ফিরলে টানা দুই ফ্রেম পরে
    const g = !clear || !clear.ground || clear.ground.center === 'yes';
    if (!g) st.seen = { ok: false, n: 0 }; else if (!st.seen.ok && ++st.seen.n >= 2) st.seen = { ok: true, n: 0 };
    if (!clear || clear.go === undefined) { st.goOk = true; st.goFor = 0; } else { st.goFor = clear.go ? st.goFor + dt : 0; st.goOk = st.goFor >= cfg.goSureMs; }
    if (!clear || !clear.pass) { st.pass = null; st.alley = false; st.alleyFor = 0; st.gap = { dir: null, n: 0 }; return; }
    st.pass ||= { left: { ok: clear.pass.left, n: 0 }, right: { ok: clear.pass.right, n: 0 }, seen: null };
    for (const d of ['left', 'right']) {
      const p = st.pass[d];
      if (clear.pass[d] === p.ok) p.n = 0; else if (++p.n >= 2) { p.ok = clear.pass[d]; p.n = 0; }
    }
    st.pass.seen = clear.pass;
    st.flat = Math.max(0, Math.min(1200, st.flat + (clear.flat ? dt : -dt)));
    for (const d of ['left', 'right']) st.walls[d] = Math.max(0, Math.min(2000, st.walls[d] + (clear.walls && clear.walls[d] ? dt : -dt)));
    st.alleyFor = Math.max(0, Math.min(cfg.alleyMs * 2, st.alleyFor + (clear.lane ? dt : -dt)));
    st.alley = st.alleyFor >= (st.alley ? cfg.alleyMs * 0.5 : cfg.alleyMs);
    const dir = clear.turn == null || Math.abs(clear.turn) < cfg.turnMin ? null : clear.turn < 0 ? 'left' : 'right';
    st.gap = dir === st.gap.dir ? { dir, n: st.gap.n + 1 } : { dir, n: 1 };
  }
  // সামনে বন্ধ, পাশে সরাও যায় না, কিন্তু একটু ঘুরলেই খোলা (গলিতে ফোন বাঁকা ধরা, বা পথ বাঁকা)
  const gapTurn = () => (st.gap.dir && st.gap.n >= 2 && !indoors() ? 'scan_' + st.gap.dir : null);

  // মাটি: ফুটপাতের কিনারা বা ধাপ (step_up/step_down/step), আর অল্প উঁচু-নিচু (uneven), js/street.js থেকে
  function noteFloor(dets, now) {
    const ahead = (d) => !d.held && laneCover(d.box, 'center', cfg) >= 0.6 && d.box.y2 >= 0.58;
    const S = st.step, hit = dets.find((d) => /^step/.test(d.cls) && ahead(d)), since = now - (st.bumpy.at ?? now), dt = Math.min(500, since);
    S.gap = 0.8 * S.gap + 0.2 * Math.min(1500, since);      // ধীর ফোনে দুবার দেখার মাঝে সময় বেশি, তাই কম বার দেখলেই চলে
    if (hit) { S.n = Math.min(6, S.n + 1); S.seenAt = now; S.votes[hit.cls] = (S.votes[hit.cls] || 0) * 0.9 + 1; }
    else if (now - S.seenAt > Math.max(900, 5 * S.gap)) S.n = Math.max(0, S.n - 1);
    if (now - S.seenAt > 3000 && now - S.at > 6000) { S.told = false; S.votes = {}; S.n = 0; }
    const [a, b] = Object.entries(S.votes).sort((x, y) => y[1] - x[1]);
    S.id = S.n < (S.gap > 300 ? 2 : 3) || indoors() ? null : a && a[0] !== 'step' && a[1] >= 3 * ((b && b[1]) || 0) ? a[0] : 'step_any'; // উঠতে হবে না নামতে, স্পষ্ট না হলে শুধু "ধাপ"
    st.lastNow = now; if (dets.some((d) => d.cls === 'broken' && d.box.y2 >= 0.5)) st.brokenAt = now;
    const rough = dets.some((d) => d.cls === 'uneven' && ahead(d));
    st.bumpy.ms = Math.max(0, Math.min(1500, st.bumpy.ms + (rough ? dt : -dt))); st.bumpy.at = now;
  }
  // পাশে গাড়ি চলা রাস্তা আছে? অল্প সময়ে একই পাশে কয়েকটা চলন্ত গাড়ি
  function noteTraffic(now) {
    for (const d of ['left', 'right']) {
      const R = st.road[d];
      for (const t of st.tracks) if (t.present && t.dir === d && t.sure && GROUPS[t.group].vehicle && (Math.abs(t.drift) > 0.08 || isComing(t))) R.ids.set(t.id, now);
      for (const [k, at] of R.ids) if (now - at > cfg.roadMs) R.ids.delete(k);
      R.on = R.ids.size >= (R.on ? 1 : cfg.roadCars);
    }
  }
  // ফোনটা স্থির? আর থামার সময় যেদিকে মুখ ছিল, এখন তার ডানে না বামে? কম্পাস না থাকলে side = null
  function turning(now) {
    const h = heading();
    if (h == null) { st.hh = []; return { side: null, fast: false, known: false }; }
    st.hh.push({ t: now, h }); while (now - st.hh[0].t > 750) st.hh.shift();
    const span = Math.max(...st.hh.map((x) => Math.abs(turnTo(h, x.h)))), long = now - st.hh[0].t >= 400;
    const rel = st.halt && st.halt.h0 != null ? turnTo(st.halt.h0, h) : 0;
    return { side: !long || span > cfg.steadyDeg ? null : rel >= cfg.sideDeg ? 'right' : rel <= -cfg.sideDeg ? 'left' : 'center', fast: span > cfg.fastDeg, known: true };
  }

  // clear: { left, center, right, tight?: {…}, pass?, lane?, turn?, ground? } (js/path.js), scene: ০ বাইরে … ১ ঘর, না জানলে null
  // pose: { heading: কম্পাসের ডিগ্রি (ডানে ঘুরলে বাড়ে) বা null, ok: ক্যামেরা ঠিকমতো সামনে দেখছে }
  // doubt: { hole, rough } সামনের মাটিতে গর্ত বা ভাঙার সন্দেহ ০–১ (js/street.js groundDoubt), না জানলে null
  function update(dets, now, clear = null, scene = null, pose = null, doubt = null) {
    if (st.lastSoundAt === null) st.lastSoundAt = st.startAt = now;
    if (hooks.isBusy()) st.busyAt = now;
    updateCramped(clear, scene, now);
    updatePath(dets, now);
    track(dets, now);
    updateRoom(clear, now);
    smoothClear(clear && st.cramped && clear.tight ? clear.tight : clear);
    st.pose = pose; noteDoubt(doubt, now); noteFloor(dets, now); noteTraffic(now);
    updateLanes(now); softenRough();
    const sees = !!st.clear && (!pose || pose.ok !== false); // "হাঁটুন" বলার মতো দেখা যাচ্ছে?
    const C = st.lanes.center, cr = rank('center'), low = st.verbosity === 'low', quiet = hushed();
    const nPeople = people(), turn = turning(now);
    let spoke = null, decision = null;
    const say = (ids, level, why, opts) => { spoke = speak(ids, now, level, opts); decision = why + ': ' + spoke; return spoke; };
    const way = cr >= 2 ? wayAround(now) : null;
    if (['hole', 'stairs', 'broken'].includes(C.group) && cr >= 2) noteFoot(now, C.group);
    if (cr !== 2) st.midSince = now;
    // ঘোরানোর সময় খোলা দিক এক ঝলকেই পেরিয়ে যায়, তাই এখানে মসৃণ করা মাপ নয়, এই ফ্রেমের মাপ
    noteHeading(now, !!clear && sees && ZONE_RANK[clear.center || 'none'] < 2 && !footRisk(now) && !(C.track && ZONE_RANK[C.track.zone] >= 2));
    const mark = (d) => { st.told[d] = { rank: rank(d), group: st.lanes[d].group, at: now }; };
    const isVeh = (t) => GROUPS[nameOf(t)].vehicle;
    const near = cr >= 2 && (C.zone === 'near' || C.group === 'hole');
    if (!near) st.nearAt = null; else st.nearAt ??= now;
    const free = way ? 'free_' + way : null;
    const crowd = nPeople >= cfg.crowdMany ? 'crowd_slow' : nPeople >= cfg.crowdSome ? 'crowd_few' : null;
    // সামনে অনেকগুলো আলাদা বাধা একসাথে (মানুষ বাদে)
    const things = st.tracks.filter((t) => usable(t) && t.zone !== 'far' && nameOf(t) !== 'person');
    const many = things.length >= 3 && things.some(isVeh) && !way;

    // ১) বিপদ: সামনে কাছে বা ধেয়ে আসা যানবাহন (প্রশ্নের সময়ও বলা হয়)
    const v = C.track && isVeh(C.track) ? C.track : st.tracks.find((t) => t.present && t.dir === 'center' && isVeh(t) && isComing(t));
    if (v && ((v === C.track && C.zone === 'near') || isComing(v))) {
      const coming = isComing(v) && v.zone !== 'near', id = `${nameOf(v)}_${coming ? 'coming' : 'near'}`;
      const H = st.halt;
      // দাঁড়ানো গাড়ি একবারই; এগিয়ে আসতে থাকলে আবার। এইমাত্র "থামুন" বলা হয়ে থাকলে দাঁড়ানো গাড়ির জন্য সেটা কাটা নয়
      const again = v.dangerAt > 0 ? (isComing(v) ? cfg.goAgainMs : Infinity) : H && !isComing(v) ? 4000 - (now - H.toldAt) + (now - v.dangerAt) : cfg.dangerTrackMs;
      if (since(id, now) >= cfg.dangerRepeatMs && now - v.dangerAt >= Math.min(again, 1e15) && !(H && !isComing(v) && now - H.toldAt < 4000) && canSay(3, now)) {
        say([id, !isComing(v) && !quiet ? free : null], 3, 'বিপদ', { danger: true });
        v.dangerAt = now; mark('center'); st.aheadAt = now;
        if (!quiet) { startHalt(now, nameOf(v)); st.halt.way = way; }
      }
    }
    const watchCar = v && (isComing(v) || now - v.dangerAt < 600);
    if (quiet) {
      // প্রশ্নের সময় নিজে থেকে শুধু আসন্ন বিপদ: গাড়ি (উপরে), আর সামনে একদম কাছে বাধা বা গর্ত একবার ছোট করে
      if (!near && cr < 2) { if (st.nudged && now - C.freeSince >= 1500) st.nudged = false; }
      if (!spoke && near && !watchCar && !st.nudged && now - st.nearAt >= cfg.quietNearMs && now - st.nudgeAt >= cfg.quietAgainMs && !(hooks.hold && hooks.hold()) && canSay(2, now) && !hooks.isBusy() && !st.hold) {
        say([C.group === 'hole' ? 'hole_near' : 'blocked_ahead'], 2, 'প্রশ্নের সময়'); st.nudged = true; st.nudgeAt = now;
      }
      st.lastSoundAt = now;
      return result(spoke, false, decision, now, nPeople);
    }

    // ২) সামনে কাছে বাধা (গর্ত হলে একটু দূরে থাকতেই): "থামুন", আর কোন দিক খোলা। প্রতিবার নতুন করে এলে বলা হয়, কখনো চুপ নয়।
    const naming = near && now - st.nearAt < cfg.nameWaitMs && (C.track ? !C.track.sure && C.track.seen < 6 : st.tracks.some((t) => (!t.present || !t.sure) && corridorShare(t.box, cfg) >= 0.3));
    const join = (id) => (/থামুন/.test(PHRASES[id].text) ? [id] : GROUPS[C.group].join && !free ? [id, 'stop_now'] : [id]);
    const stopIds = () => {
      const g = C.group;
      if (g === 'person') return crowd ? [crowd] : ['person_near', free || 'wait_slow'];
      if (g === 'hole') { const b = C.track && C.track.box; return [b && C.zone === 'near' && b.x2 - b.x1 >= cfg.bigHole ? 'hole_big' : 'hole_' + C.zone, free || gapTurn()]; }
      if (g === 'stairs') return ['stairs_near', free];
      if (g === 'broken') return [phraseId(g, 'center', C.zone), free || 'go_rough'];
      if (g === 'obstacle') return free ? ['blocked_ahead', free] : gapTurn() ? ['blocked_ahead', gapTurn()] : many ? ['blocked_ahead', 'many_wait'] : ['block_turn'];
      return join(phraseId(g, 'center', C.zone)).concat(free || []);
    };
    const asked = (ids) => ids.some((x) => /^(scan_|block_turn)/.test(x));
    // থেমে থাকতেই সামনের জিনিসটা বদলে গেছে (মানুষ সরে গিয়ে পেছনে দেয়াল, সিঁড়ির পরে রিকশা): সেটা নতুন বাধা
    const old = st.halt, swapped = near && old && C.group !== old.group && (C.group !== 'obstacle' || ['person', 'stairs', 'broken'].includes(old.group));
    if (old) old.swapAt = swapped ? old.swapAt ?? now : null;
    const fresh = near && (!old || (swapped && now - old.swapAt >= 800 && now - old.toldAt >= cfg.minGapMs));
    // "ডানে চাপুন" বলা চলছে, আর সেই দিকটা এখনো খোলা: কথাটা কেটে আরেকটা নয়, আগে শেষ হোক
    const telling = hooks.isBusy() && st.lastRank === 1 && way && st.go && st.go.dir === way && now - st.go.at < 3500;
    if (!spoke && fresh && !naming && !watchCar && !turn.fast && !telling && canSay(2, now)) {
      const ids = stopIds();
      say(ids, 2, 'থামুন'); startHalt(now, C.group); st.halt.way = way; mark('center'); st.aheadAt = now;
      if (asked(ids)) { st.halt.askAt = now; st.halt.asks = 1; }
    }

    // ৩) থামার পর: সামনে খুলে গেলে "এবার হাঁটুন"; পাশ খুললে সেদিকে; বন্ধ থাকলে ডানে-বামে দেখতে বলা, আর যেদিকে তাকান
    //  সেদিকের উত্তর। একটার কথা শেষ হলে তবেই পরেরটা। কখনো চুপ করে দাঁড় করিয়ে রাখা নয়।
    const H = st.halt;
    if (H) {
      const dt = Math.min(500, now - H.seenAt); H.seenAt = now;
      if (way) { H.wayMs += dt; H.noWayMs = 0; } else { H.noWayMs += dt; H.wayMs = 0; }
      if (near) { H.near += dt; if (C.group === 'person') H.crowd += dt; }
      if (cr >= 2 && isComing(C.track || { coming: 0 })) H.car = true;
      if (things.some((t) => isVeh(t) && Math.abs(t.drift) > 0.06)) H.moving = now;
      if (turn.side !== H.side) { H.side = turn.side; H.sideAt = now; }
    }
    if (!spoke && H && !watchCar && sees) {
      const open = cr >= 2 || turn.fast ? 0 : now - Math.max(C.freeSince, st.startAt, H.at, H.fastAt || 0);
      if (turn.fast) H.fastAt = now;
      const lately = st.walks.filter((t) => now - t < 30000).length, side = turn.known ? (turn.side === 'center' ? null : turn.side) : null;
      const need = Math.max(H.car ? cfg.walkCarMs : cfg.walkMs, cfg.walkMs * (st.cramped ? cfg.walkGrow : 1) * cfg.walkGrow ** Math.min(3, lately));
      const age = now - st.lastSpeakAt, peopleOnly = H.near > 0 && H.crowd >= 0.5 * H.near;
      if (open >= need && !footRisk(now) && (!turn.known || turn.side)) {
        if (canSay(1, now)) {
          const id = H.car && !side ? 'walk_car' : walkId(H.foot || (side && H.asks ? side + '_open' : H.asks && !turn.known ? 'scan_open' : 'walk_now'));
          say([id], 1, 'আবার চলা'); endHalt(now);
        }
      } else if (cr === 2 && !near && !way && !footRisk(now) && !GROUPS[C.group]?.vehicle && C.group !== 'person' && now - st.midSince >= cfg.slowMs * cfg.walkGrow ** Math.min(3, lately) && canSay(1, now)) {
        say(['go_slow'], 1, 'আবার চলা'); endHalt(now); mark('center');
      } else if (cr < 2 && !st.goOk && st.seen.ok && !holeDoubt(now) && now - st.footAt >= st.footFor && now - Math.max(C.freeSince, H.at) >= 5000 && canSay(1, now)) {
        say(['cut_slow'], 1, 'আবার চলা'); endHalt(now); // কাছে বাধা নেই, কিন্তু "পথ খোলা" বলার মতো নিশ্চিতও নয়
      } else if ((cr >= 2 || footRisk(now)) && !turn.fast && canSay(1, now)) {
        const back = H.asks ? openHeading(now) : null, gap = back === null && !way && now - H.at >= 2500 ? gapTurn() : null;
        const pointTo = back !== null ? (back > 0 ? 'scan_right' : 'scan_left') : gap;
        if (peopleOnly) {
          // শুধু মানুষ: ধীরে এগোনোর কথাই, মাঝেমাঝে। কখনো "রাস্তা নিরাপদ নয়" নয়
          if (age >= cfg.peopleAgainMs[Math.min(H.n, cfg.peopleAgainMs.length - 1)]) { say(crowd ? [crowd] : ['person_near', free || 'cut_slow'], 1, 'ভিড়'); H.n++; }
        } else if (H.asks && side && !H.sides[side] && near && now - H.sideAt >= cfg.sideLookMs) {
          H.sides[side] = true;
          say([H.sides.left && H.sides.right ? (many || now - H.moving < 15000 ? 'many_wait' : 'no_way') : 'side_blocked'], 1, 'এদিকেও');
        } else if (way && H.way !== way && H.wayMs >= 500 && age >= Math.min(turnGap(now), 8000)) { H.way = way; say([free], 1, 'পথ'); }
        else if (pointTo && now - (H.backAt ?? -Infinity) >= 7000 && age >= 3500) { H.backAt = now; say([pointTo], 1, 'খোলা দিক'); }
        else if (H.noWayMs >= 1000 && H.way && !H.asks && age >= 3000) { H.way = null; H.askAt = now; H.asks = 1; H.h0 = heading(); say([near && C.group === 'obstacle' ? 'block_turn' : 'scan_ask'], 1, 'পথ খোঁজা'); }
        else if (!H.bad && H.near >= cfg.badRoadMs && !way && !indoors()) { H.bad = true; say(['bad_road'], 1, 'পথ বন্ধ'); }
        else if (!H.asks && !way && age >= cfg.askMs) { H.askAt = now; H.asks = 1; H.h0 = heading(); say(['scan_ask'], 1, 'পথ খোঁজা'); }
        else if (age >= cfg.againMs[Math.min(H.n, cfg.againMs.length - 1)]) {
          H.n++; H.sides = {}; H.askAt = now; // পাশ খোলা বলেও দুবারে কাজ না হলে ফোন ঘুরিয়ে দেখা
          if (way && H.n % 3) say([free], 1, 'পথ'); else { H.asks++; say([many || now - H.moving < 10000 ? 'many_wait' : H.asks % 2 ? 'scan_ask' : 'scan_none'], 1, 'পথ খোঁজা'); }
        }
      }
    } else if (!spoke && H && !sees && near && now - st.lastSpeakAt >= cfg.againMs[Math.min(H.n, cfg.againMs.length - 1)] && canSay(1, now)) {
      H.n++; say(way ? [free] : ['stop_now'], 1, 'থামুন'); // মাপ নেই (ফোন আড়াআড়ি বা নিচু): শুধু মনে করানো
    }
    if (H && !sees && cr < 2 && now - Math.max(C.freeSince, H.at) >= 8000) endHalt(now, false); // দেখা যাচ্ছে না: হাঁটতে বলা নয়, শুধু ভোলা

    // ৪) সামনে ধাপ (ফুটপাতের কিনারা): একই ধাপে একবার, দেয়ালের মতো থামানো নয়
    if (!spoke && !low && st.step.id && !st.step.told && !near && canSay(1, now)) { say([st.step.id], 1, 'ধাপ'); st.step.told = true; st.step.at = now; }

    // ৫) পাশ থেকে যানবাহন হাঁটার পথের দিকে আসছে (তথ্য, বিপদের বিপ নয়)
    if (!spoke && !low) {
      const t = st.tracks.find((x) => x.present && x.dir !== 'center' && x.zone !== 'far' && isVeh(x) && isComing(x) && crossing(x));
      const id = t && `${nameOf(t)}_${t.dir}_coming`;
      if (t && canSay(0, now) && since(id, now) >= cfg.approachSideMs) { say([id], 0, 'পাশ থেকে আসছে'); mark(t.dir); }
    }

    // ৬) সামনে একটু দূরে বাধা: এক কথায় কী বাধা আর কোন পাশ খোলা। নামহীন হলে নাম চেনার জন্য একটু অপেক্ষা
    const B = (d) => blocked(d), other = way === 'left' ? 'right' : 'left';
    if (!spoke && !low && cr === 2 && !near && !H && !st.told.center && !turn.fast && ((C.track && C.track.sure) || now - C.since >= cfg.midWaitMs)) {
      const g = C.group, t = C.track, came = t && st.farTold && st.farTold.track === t.id;
      const ids = g === 'person' ? [crowd || (came ? 'came_near' : 'person_mid')]
        : g === 'obstacle' && way && B(other) ? [way === 'left' ? 'block_cr' : 'block_cl']
          : [came && g !== 'broken' ? 'came_near' : phraseId(g, 'center', 'mid'), free || (g === 'broken' ? 'go_rough' : null)];
      const id = ids[0];
      if (now - st.aheadAt < cfg.aheadAgainMs / 2 || since(id, now) < Math.min(repeatGap(id), 32000)) mark('center'); // একই কথা একটু আগেই হয়েছে
      else if (canSay(1, now)) { say(ids, 1, 'সামনে'); mark('center'); st.guiding = true; st.aheadAt = now; st.farTold = null; }
      else decision = 'অপেক্ষায়: ' + id;
    }
    // আগের বলা পাশটা বন্ধ হয়ে অন্য পাশ খুলেছে
    if (!spoke && !low && cr === 2 && !near && !H && st.guiding && way && st.go && st.go.dir !== way && ['left', 'right'].includes(st.go.dir) && now - st.go.at >= turnGap(now) && canSay(1, now)) say([free], 1, 'পথ');

    // ৭) পাশের বাধা (সামনে খোলা): পাশে কী, আর সামনে খোলা মাটি দেখা গেলে "সামনে পথ খোলা"
    const both = blocked('left') && blocked('right'), ahead = !!st.clear && sees && st.seen.ok && !footRisk(now);
    if (!both && !st.told.left && !st.told.right) st.sidesTold = false;
    // গলি: দুপাশে দেয়াল, মাঝখানে পথ। দেয়াল পুরো গলি জুড়েই থাকে, তাই একবার বলে অনেকক্ষণ চুপ
    const alley = st.alley && !indoors() && !st.halt && st.seen.ok;
    if (!spoke && !low && cr < 2 && !st.halt && !turn.fast) {
      if (alley && now - st.alleyTold >= cfg.alleyAgainMs) {
        if (canSay(0, now)) { say(['block_lr'], 0, 'গলি'); st.alleyTold = now; st.sidesTold = true; st.guiding = false; mark('left'); mark('right'); }
      } else if (both && !alley && !st.sidesTold && Math.max(rank('left'), rank('right')) >= 3) {
        if (st.cramped || since('block_lr', now) < 2 * repeatGap('block_lr')) st.sidesTold = true;
        else if (canSay(0, now)) { say([ahead ? 'block_lr' : 'sides_both'], 0, 'দুই পাশে'); st.sidesTold = true; }
        if (st.sidesTold) { mark('left'); mark('right'); }
      } else for (const d of ['left', 'right']) {
        const L = st.lanes[d], r = rank(d), told = st.told[d];
        if (spoke || r < 2 || (L.group === 'person' && nPeople >= cfg.crowdMany)) continue;
        const isNew = !told || told.rank < r || (told.group !== L.group && L.group !== 'obstacle' && r === 3 && now - told.at >= cfg.sideQuietMs);
        if (!isNew) { if (told.rank > r) told.rank = r; continue; }
        // পাশ ধরে লম্বা গর্ত মানে সাধারণত খোলা ড্রেন (আলাদা রাখা ছবিতে পাশের লম্বা "গর্ত"-এর বেশিরভাগই ড্রেন)
        const drain = L.group === 'hole' && L.track && L.track.box.y2 - L.track.box.y1 >= cfg.drainLong;
        const wall = L.group === 'obstacle' && st.walls[d] >= cfg.wallMs && !indoors();
        const id = drain ? 'drain_' + d : wall ? 'wall_' + d : phraseId(L.group, d, L.zone);
        // চুপ: একই কথা একটু আগেই হয়েছে; নামহীন জিনিস পাশে একটু দূরে; ঘর বা সরু জায়গায় পাশের নামহীন কিছু; পাশের রাস্তার গাড়ি
        const road = L.track && isVeh(L.track) && !crossing(L.track) && r === 2;
        if (road || since(id, now) < (wall ? cfg.alleyAgainMs : 2 * repeatGap(id)) || (L.group === 'obstacle' && !wall && (r === 2 || st.cramped || alley))) { mark(d); continue; }
        if (r === 2 && now - st.lastSpeakAt < cfg.sideQuietMs || !canSay(0, now)) { decision = decision || 'অপেক্ষায়: ' + id; continue; }
        say([id, r === 3 && ahead && since('free_center', now) >= cfg.repeatMs ? 'free_center' : null], 0, 'পাশে'); mark(d);
      }
    }
    // পাশে রাস্তা: একটার পর একটা গাড়ি যাচ্ছে। একবার বলে রাখা, আর সেদিকে কখনো পাঠানো নয় (sideOpen)
    if (!spoke && !low && !H && cr < 2) for (const d of ['left', 'right']) if (!spoke && st.road[d].on && now - st.road[d].told >= cfg.roadAgainMs && canSay(0, now)) { say(['road_' + d], 0, 'রাস্তা'); st.road[d].told = now; }

    // ৮) ভিড়, সামনে সরাসরি না হলেও
    if (!spoke && !low && nPeople >= cfg.crowdMany && now - st.crowdAt >= Math.max(cfg.crowdCooldownMs, 2 * repeatGap('crowd_slow')) && canSay(0, now)) {
      say(['crowd_slow'], 0, 'ভিড়'); LANE_DIRS.forEach((d) => { if (rank(d) >= 2) mark(d); });
    }

    // ৯) রাস্তা একটু উঁচু-নিচু (ভাঙা বলার মতো নয়)
    if (!spoke && !low && !H && cr < 2 && st.bumpy.ms >= cfg.unevenMs && now - st.bumpy.told >= Math.max(cfg.unevenAgainMs, 3 * repeatGap('uneven')) && canSay(0, now)) { say(['uneven'], 0, 'উঁচু-নিচু'); st.bumpy.told = now; }

    // ১০) দূরে: সামনে বরাবর গাড়ি, মানুষ বা পশু; চলে গেলে সেটাও
    if (!spoke && !low && !H && cr === 1 && C.track && C.track.sure && !st.farTold && (GROUPS[C.group].vehicle || ['person', 'cow', 'dog'].includes(C.group) || st.verbosity === 'high') && C.track.seen >= 4 && canSay(0, now) && now - st.lastSpeakAt >= cfg.farQuietMs) {
      const id = phraseId(C.group, 'center', 'far');
      if (PHRASES[id] && since(id, now) >= cfg.farAgainMs * 2 ** Math.min(3, (st.habit[id] || 0))) { say([id], 0, 'দূরে'); st.farTold = { track: C.track.id, at: now }; }
    }
    if (cr >= 1) st.emptyAt = now;
    const gone = now - Math.max(st.emptyAt, st.startAt) >= cfg.goneMs;
    if (!spoke && st.farTold && gone) {
      if (now - st.farTold.at > 25000) st.farTold = null;
      else if (ahead && !H && canSay(0, now)) { if (since('gone_far', now) >= 15000) say([walkId('gone_far')], 0, 'সরে গেছে'); st.farTold = null; st.guiding = false; }
    }

    // ১১) সামনের বাধা কেটে গেছে, বা শুরুতেই সামনে খোলা। "পথ খোলা?" মাপ চালু থাকলে, বা সামনে ফুটপাত দেখা গেলে তবেই;
    //  গর্ত/সিঁড়ির পরে নয় (ছবির নিচ দিয়ে বেরিয়ে গেলেও পায়ের কাছে থাকতে পারে)
    const seesPath = !!st.clear || (!!st.path && st.path.center >= cfg.pathMin);
    const freeFor = cr >= 2 ? 0 : now - Math.max(C.freeSince, st.startAt);
    if (!spoke && !st.halt && cr < 2 && !low && seesPath && !footRisk(now)) {
      const first = !st.guiding && st.lastSpeakAt === -Infinity && now - st.startAt >= 2500;
      if ((st.guiding || first) && freeFor >= cfg.clearMs && canSay(0, now) && Math.min(...['go_on', 'go_ahead', 'go_rough', 'cut_slow', 'gone_far', 'free_center'].map((x) => since(x, now))) >= Math.max(cfg.aheadGapMs, repeatGap('gone_far'))) {
        say(first || cr === 1 ? aheadIds() : [walkId('gone_far')], 0, 'পথ: সোজা'); st.guiding = false; st.go = null;
      }
    }
    if (st.guiding && !st.halt && cr < 2 && freeFor >= 6000) { st.guiding = false; st.go = null; }

    // ১২) টিক: তিন ভাগেই কাছে কিছু নেই, আর ১৫ সেকেন্ড কোনো শব্দ হয়নি
    let ticked = false;
    if (!spoke && LANE_DIRS.every((d) => rank(d) < 2) && now - st.lastSoundAt >= cfg.tickMs && !hooks.isBusy()) {
      hooks.tick(); st.lastSoundAt = now; ticked = true;
    }

    return result(spoke, ticked, decision, now, nPeople);
  }
  function result(spoke, ticked, decision, now, nPeople) {
    if (decision) st.decision = decision;
    const present = LANE_DIRS.filter((d) => rank(d)).map((d) => `${st.lanes[d].group}:${d}:${st.lanes[d].zone}`);
    const names = Object.fromEntries(LANE_DIRS.map((d) => [d, rank(d) >= 2 && st.lanes[d].group ? GROUPS[st.lanes[d].group].bn : ''])); // পর্দার তিন ঘরে
    return { people: nPeople, present, names, spoke, ticked, decision: st.decision, lanes: lanes(), way: wayNow(now), clear: !!st.clear, indoors: indoors(), cramped: st.cramped, alley: st.alley };
  }

  // পর্দার তিন ভাগের অবস্থা: none | far | mid | near | stop
  function lanes() {
    const out = {};
    for (const d of LANE_DIRS) { const L = st.lanes[d]; out[d] = d === 'center' && (L.zone === 'near' || (L.group === 'hole' && L.zone === 'mid')) ? 'stop' : L.zone === 'mid' && !blocked(d) ? 'far' : L.zone; }
    return out;
  }

  // প্রশ্নের উত্তর: "সামনে / বামে / ডানে কী আছে?" → পরপর বলার বাক্যগুলো (সবচেয়ে জরুরি ২টি)।
  // কিছু না পেলে none_* — কখনো "নিরাপদ" বা "পরিষ্কার" নয়।
  function query(dir, now = performance.now()) {
    const out = [], L = st.lanes[dir];
    const add = (x) => { if (out.length < 2 && !out.some((y) => String(y) === String(x))) out.push(x); };
    const nPeople = people();
    const crowd = dir === 'center' && nPeople >= cfg.crowdSome && st.tracks.some((t) => t.present && t.group === 'person' && inLane(t, 'center'));
    if (crowd) add(nPeople >= cfg.crowdMany ? 'crowd_slow' : 'crowd_few');
    if (dir === 'center' && st.step.id) add(st.step.id);   // পথ জুড়ে ধাপ বা কিনারা
    const list = st.tracks.filter((t) => t.present && t.sure && t.dir === dir && !(crowd && t.group === 'person'))
      .sort((a, b) => (ZONE_RANK[b.zone] - ZONE_RANK[a.zone]) || (NAME_RANK(b) - NAME_RANK(a)));
    // নামহীন কিছু যদি চেনা সবকিছুর চেয়ে কাছে থাকে, আগে সেটা
    const wall = dir === 'center' && st.flat >= 600 && !list.some((t) => t.box.x2 - t.box.x1 > 0.3) && !st.tracks.some((t) => t.present && /^(hole|broken|heap)$/.test(t.group));
    if (L.group === 'obstacle' && !L.track && ZONE_RANK[L.zone] >= 2) add(wall ? 'wall_ahead' : dir === 'center' && L.zone === 'near' ? 'blocked_ahead' : phraseId('obstacle', dir, L.zone));
    for (const t of list) {
      // মানুষ, গাড়ি ইত্যাদির তৈরি বাক্য আছে; আসবাব, বিড়াল, ট্রাকের মতো জিনিসের আসল নাম আলাদা করে বলা হয়
      const named = t.group === 'obstacle' || t.group === 'animal' || t.group === 'bigvehicle';
      const id = phraseId(t.group, t.dir, t.zone);
      add(!named && PHRASES[id] ? id : [atId(t.dir, t.zone), whatId(t.cls)]);
    }
    if (dir !== 'center') return out.length ? out.flat() : [st.pass && !roomAt(dir) ? `obstacle_${dir}_mid` : 'none_' + dir];
    // সামনের প্রশ্নে সবসময় কী করবেন সেটাও: বাধা থাকলে কোন দিকে; কাছে কিছু না থাকলে "ছড়ি দিয়ে দেখে সোজা এগোন"।
    //  "পথ খোলা?" মাপ চালু না থাকলে শুধু চেনা জিনিসের কথা, এগোতে বলা হয় না
    if (rank('center') >= 2) { const g = guide(now); return out.flat().concat(crowd && /^(wait_slow|scan_ask)$/.test(g[0]) ? [] : g); } // ভিড়ের বাক্যেই "ধীরে এগোন" আছে
    if (!st.seen.ok) return out.length ? out.flat() : ['scan_ask'];
    if (!st.clear || footRisk(now)) return out.length ? out.flat() : ['none_center'];
    return !out.length ? guide(now) : crowd || st.step.id ? out.flat() : out.flat().concat('go_on');
  }
  // "কোন দিকে যাব?" → দিক বলার বাক্য
  function guide(now = performance.now()) {
    // মাটি দেখা যাচ্ছে না (দেয়াল খুব কাছে, বা ফোন উপরে তাক করা): এগোতে বলা নয়, ফোন ঘুরিয়ে পথ খোঁজা
    if (rank('center') < 2) return !st.seen.ok ? ['scan_ask'] : footRisk(now) ? ['none_center'] : st.alley || (blocked('left') && blocked('right')) ? ['go_middle'] : aheadIds();
    const w = wayAround(now);
    const C = st.lanes.center;
    return [w ? 'go_' + w : C.group === 'broken' && st.seen.ok ? 'go_rough' : C.group === 'person' || (C.zone === 'mid' && C.group !== 'hole') ? 'wait_slow' : 'scan_ask'];
  }
  // "আগাবো?", "কোন দিকে যাব?", "কী করব বুঝতেছি না": সামনে বাধা থাকলে কী বাধা + কোন দিকে, নইলে সোজা
  const advise = (now = performance.now()) => (rank('center') >= 2 ? query('center', now) : guide(now));
  // "বামে চাপব?": ওই পাশ খোলা থাকলে "একটু বামে চাপুন", বাধা থাকলে কী বাধা + কোন দিকে যাওয়া ভালো
  function checkSide(d, now = performance.now()) {
    if (rank(d) >= 2 && blocked(d)) {
      const what = query(d, now), first = /^at_/.test(what[0]) ? what.slice(0, 2) : what.slice(0, 1);
      return first.concat(rank('center') < 2 && !footRisk(now) ? 'go_on' : guide(now));
    }
    // কাছে কিছু নেই, কিন্তু ওদিকে সরার মতো জায়গাও দেখা যাচ্ছে না (দেয়াল): সেদিকে পাঠানো নয়
    if (st.pass && !roomAt(d)) return ['obstacle_' + d + '_mid'].concat(guide(now));
    return [sideOpen(d) ? 'go_' + d : 'none_' + d];
  }
  // "গাড়ি আছে?", "মানুষ আছে?": ওই দলের সবচেয়ে কাছের নিশ্চিত জিনিসটা কোথায়; না দেখলে null
  function nearest(groups) {
    const t = st.tracks.filter((x) => x.present && x.sure && groups.includes(x.group)).sort((a, b) => ZONE_RANK[b.zone] - ZONE_RANK[a.zone])[0];
    if (!t) return null;
    const id = phraseId(t.group, t.dir, t.zone);
    return PHRASES[id] ? id : null;
  }
  function noteSpoken(now) { st.lastSpeakAt = now; st.lastSoundAt = now; st.lastRank = 0; }

  return {
    update, query, guide, advise, checkSide, nearest, noteSpoken,
    setVerbosity(v) { st.verbosity = v; },
    // প্রশ্ন চালু: নিজে থেকে কথা বন্ধ। আবার চালু হলে এখনকার অবস্থাটা একবার বলে (said: সেটা এইমাত্র উত্তরে বলা হয়ে গেছে)
    setQuiet(q, said = false, now = performance.now()) {
      st.quiet = q;
      if (q) return;
      st.told = { left: null, center: null, right: null }; st.go = null; st.aheadAt = -Infinity; st.turns = []; st.halt = null; st.heads.clear();
      if (!said) return;
      for (const d of LANE_DIRS) if (rank(d) >= 2) st.told[d] = { rank: rank(d), group: st.lanes[d].group, at: now, n: 0 };
      if (rank('center') >= 2) { startHalt(now, st.lanes.center.group); st.aheadAt = now; st.halt.way = wayAround(now); st.go = { dir: wayAround(now) || 'search', at: now }; }
    },
    // কল বা সাহায্যের পর্দা খোলা (js/act.js): "যেকোনো জায়গায় ট্যাপ করুন"-এর উপর দিয়ে সাধারণ কথা নয়, শুধু বিপদ
    setHold(q) { const was = st.hold; st.hold = q; if (was && !q && !st.quiet) this.setQuiet(false); },
    stopped: () => !!st.halt || rank('center') >= 2,   // সামনে বাধা: অন্য কথা (মোড়, গলি) পরে
    reset() { st = freshState(); },
    get state() { return st; },
  };
}

// একই দিক বারবার বলতে হলে ছোট করে: "ছড়ি দিয়ে দেখে একটু বামে চাপুন" পুরোটা fullMs-এ একবার, মাঝে শুধু
// "একটু বামে চাপুন"। এতে নির্দেশ তাড়াতাড়ি শেষ হয়, আর ছড়ির কথাও নিয়মিত মনে করানো হয়।
const QUICK_GO = { go_left: 'left_now', go_right: 'right_now', go_middle: 'middle_now', free_left: 'left_now', free_right: 'right_now' };
function createQuickGo(fullMs = 30000) {
  let fullAt = -Infinity;
  return (ids, now) => [].concat(ids).map((id) => {
    if (!QUICK_GO[id]) return id;
    if (now - fullAt >= fullMs) { fullAt = now; return id; }
    return QUICK_GO[id];
  });
}

if (typeof module !== 'undefined') module.exports = { createQuickGo, createEngine, zoneOf, zoneWithSlack, timeToReach, dirOf, dirWithHysteresis, corridorShare, ENGINE_CFG };
