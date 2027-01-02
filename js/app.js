// পথযাত্রা AI — প্রোটোটাইপ: ক্যামেরা → দুটো ছোট মডেল → সিদ্ধান্ত ইঞ্জিন → অডিও
'use strict';

const $ = (id) => document.getElementById(id);
const video = $('video');
const overlay = $('overlay');
const octx = overlay.getContext('2d');

const VERB_ORDER = ['low', 'normal', 'high'];
const VERB_BN = { low: 'কম', normal: 'স্বাভাবিক', high: 'বেশি' };
// ইনপুট সাইজ: মডেলে কত বড় ছবি দেওয়া হবে (প্রস্থ, পিক্সেল)
const INPUT_BN = { large: 'বড় (640)', small: 'ছোট (320)' };
const SMALL_WIDTH = 320;

let asking = false;  // মুখে প্রশ্ন শোনা চালু (js/ask.js)
let sosOpen = false; // SOS পর্দা খোলা থাকলে সাধারণ কথা/টিক চুপ, বিপদ চলবে
let modelError = null;
let running = false;
let boxesOn = false;
let wakeLock = null;
let clipInfo = { found: 0, total: Object.values(PHRASES).filter((p) => !p.parts).length };

// সেটিংস (ফোনে মনে থাকে)
let verbosity = localStorage.getItem('verbosity');
if (!VERB_ORDER.includes(verbosity)) verbosity = 'normal';
let statsOn = localStorage.getItem('statsOn') === 'on'; // শুরুতে বন্ধ, পরীক্ষার সময় সেটিংস থেকে চালু
let inputSize = localStorage.getItem('inputSize') === 'small' ? 'small' : 'large';
const VOL_ORDER = ['full', 'mid', 'low'];
const VOL_BN = { full: 'পূর্ণ', mid: 'মাঝারি', low: 'কম' };
const VOL_GAIN = { full: 1, mid: 0.65, low: 0.35 };
let vol = localStorage.getItem('volume');
if (!VOL_ORDER.includes(vol)) vol = 'full';

// ---------- মাপজোখ ----------
const perf = {
  frameTimes: [],   // শেষ ১ সেকেন্ডের detection শেষের সময়
  detectMs: [],     // শেষ ৩০টি detection-এ কত ms লেগেছে
  frameStart: 0,    // এখনকার ফ্রেমের ছবি নেওয়ার সময়
  lastLatency: null,// ছবি নেওয়া থেকে শব্দ শুরু (ms)
  srcW: 0, srcH: 0,
};
const smallCanvas = document.createElement('canvas');
const sctx = smallCanvas.getContext('2d');

// "ভুল ছিল" লগের জন্য: শেষ কথা আর তখনকার দেখা বস্তু (আসল ফল)
let lastSpoken = null;   // { id, at, present, decision }
let lastResult = null;   // ইঞ্জিনের শেষ ফল
let lastAllDets = [];    // শেষ ফ্রেমের সব সনাক্তকরণ (সীমার আগে) — "এটা কী?" ও debug-এর জন্য
const quickGo = createQuickGo();
const engine = createEngine({
  needRoom: true, // পাশে জায়গা না দেখে সেদিকে পাঠানো নয়
  say: (id, opts) => {
    // নোট ধরা থাকলে নোটটাই ক্যামেরার সামনের "বাধা": তখন শুধু বিপদের কথা
    if ((sosOpen || Money.busy()) && !(opts && opts.danger)) return;
    Sound.say(quickGo(id, performance.now()), opts);
    const ids = [].concat(id), last = ids[ids.length - 1], go = GO_SHORT[last] ? last : null;
    const why = ids[0] === go ? WHY[go] || '' : PHRASES[ids[0]].text;
    lastSpoken = { id: ids[0], at: Date.now(), present: lastResult ? lastResult.present.slice() : [] };
    perf.lastLatency = performance.now() - perf.frameStart;
    caption(go ? GO_SHORT[go] : why, dirOfPhrase(go || ids[0]), opts && opts.danger ? 'danger' : '', go ? why : '');
  },
  // নোট দেখার কয়েক সেকেন্ড সাধারণ কথা থামে (নোটের ছবির মুখকে "মানুষ" বলত); বিপদের কথা থামে না
  isBusy: () => Sound.isBusy() || Money.busy(),
  hold: () => Ask.hearing() || Money.busy(),
  tick: () => { if (!sosOpen && !asking) Sound.tick(); },
  nudge: () => { if (!sosOpen) Sound.tick(); }, // প্রশ্নের সময় সামনে কিছু একদম কাছে: কথা নয়, ছোট শব্দ
});

const bnNum = (n) => String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]);
// পর্দার বড় লেখায় ছোট করে (কণ্ঠে সবসময় "ছড়ি দিয়ে দেখে" থাকে)
const GO_SHORT = {
  go_left: 'একটু বামে চাপুন', go_right: 'একটু ডানে চাপুন', go_middle: 'মাঝখান দিয়ে সোজা',
  go_ahead: 'ছড়ি দিয়ে দেখে সোজা এগোন', go_on: 'ছড়ি দিয়ে দেখে সোজা এগোন',
  go_search: 'থামুন, ছড়ি দিয়ে পথ খুঁজুন', wait_slow: 'থামুন, ধীরে এগোন',
  search_on: 'থামুন, ছড়ি দিয়ে পথ খুঁজুন', stop_now: 'থামুন',
  scan_ask: 'ফোনটা ধীরে ডানে-বামে ঘোরান', scan_none: 'আবার ধীরে ঘোরান', scan_left: 'ধীরে বামে ঘুরুন', scan_right: 'ধীরে ডানে ঘুরুন',
  free_left: 'একটু বামে চাপুন', free_right: 'একটু ডানে চাপুন', free_center: 'ছড়ি দিয়ে এগিয়ে যান', gone_far: 'ছড়ি দিয়ে সামনে হাঁটুন',
  block_cr: 'একটু বামে চাপুন', block_cl: 'একটু ডানে চাপুন', block_lr: 'মাঝখান দিয়ে সোজা হাঁটুন',
  block_turn: 'থামুন। ডানে-বামে ঘুরে দেখুন', left_open: 'এবার হাঁটুন', right_open: 'এবার হাঁটুন', many_wait: 'একটু অপেক্ষা করুন',
  bad_road: 'অন্য রাস্তা দিয়ে যান', no_way: 'থামুন', wall_ahead: 'থামুন', hole_big: 'থামুন, এদিকে যাবেন না', crowd_few: 'ধীরে এগোন', crowd_slow: 'ধীরে ধীরে এগোন',
  step_up: 'দেখে পা তুলে উঠুন', step_down: 'দেখে সাবধানে নামুন', step_any: 'দেখে সাবধানে পা ফেলুন', uneven: 'সাবধানে পা ফেলুন', came_near: 'সাবধানে হাঁটুন',
  scan_open: 'এবার হাঁটুন', walk_now: 'এবার হাঁটুন', walk_foot: 'মাটি দেখে ধীরে এগোন', walk_car: 'শব্দ শুনে, দেখে এগোন', go_slow: 'ধীরে এগোন', go_rough: 'মাটি দেখে ধীরে এগোন', cut_slow: 'ছড়ি দিয়ে দেখে ধীরে এগোন',
};

// এক কথাতেই কারণ আর নির্দেশ থাকলে উপরে ছোট করে কারণটা
const WHY = {
  free_left: 'বামে পথ খোলা', free_right: 'ডানে পথ খোলা', free_center: 'সামনে পথ খোলা', gone_far: 'এখন আর বাধা দেখছি না', block_cr: 'সামনে আর ডানে বাধা', block_cl: 'সামনে আর বামে বাধা',
  block_lr: 'ডানে আর বামে বাধা', block_turn: 'সামনে বাধা', left_open: 'বামে বাধা দেখছি না', right_open: 'ডানে বাধা দেখছি না', many_wait: 'সামনে অনেক বাধা', bad_road: 'রাস্তাটা নিরাপদ মনে হচ্ছে না',
  no_way: 'সামনে আর পথ নেই', wall_ahead: 'সামনে দেয়াল', hole_big: 'সামনে বড় গর্ত', crowd_few: 'সামনে কয়েকজন মানুষ', crowd_slow: 'সামনে অনেক মানুষ', step_up: 'সামনে উঁচু ধাপ', step_down: 'সামনে নিচু ধাপ',
  step_any: 'সামনে ধাপ', uneven: 'রাস্তা একটু উঁচু-নিচু', came_near: 'বাধাটা কাছে চলে এসেছে',
};
// ---------- উপরের বড় লেখা: শেষ কথা আর তার দিক ----------
function dirOfPhrase(id) {
  if (/^(road|wall)_(left|right)$/.test(id)) return 'none';      // "বামে চাপবেন না": বাম দিকের তীর দেখালে উল্টো বোঝায়
  if (/^(left_open|free_left|block_cr)$/.test(id)) return 'left';
  if (/^(right_open|free_right|block_cl)$/.test(id)) return 'right';
  if (/^(free_center|block_lr|gone_far|came_near|uneven|step_\w+|crowd_\w+)$/.test(id)) return 'center';
  if (/^(go_middle|go_ahead|go_on|go_slow|go_rough|cut_slow|walk_\w+|scan_open)$/.test(id)) return 'center';
  if (/_left(_|$)/.test(id)) return 'left';
  if (/_right(_|$)/.test(id)) return 'right';
  return /_(near|mid|far|coming)$|^blocked_ahead$|^crowd_|^none_center$|_center_/.test(id) ? 'center' : 'none';
}
let calmTimer = null;
function caption(text, dir = 'none', kind = '', why = '') {
  $('last-msg').textContent = text;
  $('last-why').textContent = why;
  $('caption').dataset.dir = /থামুন|ঘোরান/.test(text) ? 'stop' : dir; // থামতে বলে সামনের তীর দেখানো চলবে না
  $('caption').dataset.kind = kind;
  clearTimeout(calmTimer);
  // বিপদের লাল রং পুরনো হলে সরে যায়, লেখা থাকে
  if (kind === 'danger' && text !== 'সাহায্য দরকার') calmTimer = setTimeout(() => { $('caption').dataset.kind = ''; }, 4000);
}

// বোতামের লেখা আর VoiceOver/TalkBack-এর বাংলা নাম একসাথে বদলানো
// সারির ডানের মান (.val) বা ছোট বোতামের লেখা (.lbl) থাকলে শুধু সেটুকু বদলায়
function label(id, text, aria) {
  ($(id).querySelector('.val, .lbl') || $(id)).textContent = text;
  $(id).setAttribute('aria-label', aria || text);
}

function applySettings() {
  engine.setVerbosity(verbosity);
  label('btn-verbosity', VERB_BN[verbosity], 'কথার মাত্রা: ' + VERB_BN[verbosity]);
  label('btn-verbosity-run', 'কথা ' + { low: '●○○', normal: '●●○', high: '●●●' }[verbosity], 'কথার মাত্রা: ' + VERB_BN[verbosity] + '। বদলাতে চাপুন');
  label('btn-stats', statsOn ? 'চালু' : 'বন্ধ', 'ডিবাগ লেখা: ' + (statsOn ? 'চালু' : 'বন্ধ'));
  label('btn-volume', VOL_BN[vol], 'ভলিউম: ' + VOL_BN[vol]);
  Sound.setVolume(VOL_GAIN[vol]);
  label('btn-input', INPUT_BN[inputSize], 'ক্যামেরার ছবির মাপ: ' + (inputSize === 'small' ? 'ছোট' : 'বড়'));
  $('stats').hidden = !(statsOn && running);
}
applySettings();

// ---------- অফলাইনের জন্য service worker ----------
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch((e) => console.warn('SW নিবন্ধন হয়নি', e));
  // অফলাইন প্রস্তুতি: ফোনে আসলে কী জমা আছে তা দেখে বলা (অনুমান নয়)
  const checkOffline = async () => {
    if (!('caches' in window)) return;
    const need = ['vendor/tf.min.js', 'index.html',
      ...OUR_MODELS.map((m) => `models/${m}/weights-1.bin`)];
    const ok = (await Promise.all(need.map((u) => caches.match(u, { ignoreSearch: true })))).every(Boolean);
    const clips = CLIPS.ai.map((f) => 'audio/ai/' + f);
    const cached = (await Promise.all(clips.map((u) => caches.match(u)))).filter(Boolean).length;
    $('offline-status').textContent = ok && cached === clips.length
      ? `অফলাইন প্রস্তুত। মডেল আর ${cached.toLocaleString('bn')}টি কথা এই ফোনে জমা আছে।`
      : `অফলাইন এখনো প্রস্তুত নয় (কথা ${cached.toLocaleString('bn')}/${clips.length.toLocaleString('bn')})। ইন্টারনেট চালু রেখে একটু অপেক্ষা করুন, তারপর অ্যাপ আবার খুলুন।`;
  };
  // ক্লিপগুলো service worker নিজে জমা করে (sw.js); এখানে শুধু আসলে কী জমা হলো তা দেখা হয়
  navigator.serviceWorker.ready.then(() => { checkOffline(); setTimeout(checkOffline, 8000); }).catch(() => {});
  $('btn-settings').addEventListener('click', checkOffline);
}

// পেজ খোলার সাথে সাথেই ক্লিপ নামানো শুরু (শুরু চাপার পর অপেক্ষা কমাতে)
Sound.prefetch();

// ---------- মডেল লোড (রিপোর ভেতর থেকে, কোনো CDN নয়) ----------
// Street: ঢাকার রাস্তা আর "পথ খোলা?" মাপ; General: মানুষ, গাড়ি, পশু, ঘরের জিনিস, ডাস্টবিন… (js/street.js)।
// একটা না খুললেও অন্যটা দিয়ে চলে; দুটোই না খুললে ভুল জানানো হয়।
const canSee = () => Street.ready() || General.ready();
// সব ধীর কাজ (মডেল খোলা, প্রথমবার চালানো, কথা খোলা) "প্রস্তুত হচ্ছে" লেখার সময়েই শেষ হয়, তার আগে বোতাম চালু হয় না।
// আগে বোতাম চালু হওয়ার পরেও পেছনে টাকার মডেল খুলত, তাই চাপলে কখনো কখনো অনেকক্ষণ কিছুই হতো না।
const breathe = () => new Promise((r) => setTimeout(r, 30));      // মাঝে মাঝে ফোনকে দম নিতে দেওয়া
const within = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);
(async function prepare() {
  const quiet = (name, p) => p.catch((e) => console.warn(name, e));
  const steps = [
    () => quiet('রাস্তার মডেল খোলেনি', Street.load()),
    () => quiet('সাধারণ মডেল খোলেনি', General.load()),
    () => quiet('গাড়ির নামের মডেল খোলেনি', VehicleName.load()),
    () => (OUR_MODELS.includes('step') ? quiet('ধাপের মডেল খোলেনি', StepSeer.load()) : null),
    () => within(quiet('কথা', Sound.preload().then((c) => { clipInfo = c; })), 25000),
    () => (OUR_MODELS.includes('taka') ? within(Money.warm(), 20000) : null), // যাতে "কত টাকা?" প্রশ্নে দেরি না হয়
    () => Ask.known,
  ];
  try {
    if (document.readyState === 'loading') await new Promise((r) => document.addEventListener('DOMContentLoaded', r, { once: true })); // বাকি js ফাইলগুলো পড়া হোক
    await tf.ready();
    for (let i = 0; i < steps.length; i++) {
      $('load-status').textContent = `প্রস্তুত হচ্ছে… ${bnNum(Math.round((i / steps.length) * 100))}%`;
      await breathe();
      await steps[i]();
      if (i === 1 && !canSee()) throw new Error('কোনো মডেল খোলেনি');
    }
    $('load-status').textContent = 'প্রস্তুত। চাপলেই ক্যামেরা চালু হবে';
    $('btn-start').disabled = false;
    Ask.load();          // কথা চেনার মডেল আলাদা থ্রেডে খোলে, তাই এতে বোতাম আটকায় না
  } catch (e) {
    modelError = e;
    $('load-status').textContent = 'বস্তু চেনার মডেল খোলেনি। অ্যাপ বন্ধ করে আবার খুলুন।'; console.error(e);
  }
})();

// ---------- শুরু ----------
// চাপার সাথে সাথে অনুমতি চাওয়া (একটার পর একটা, একসাথে দুটো চাইলে iPhone-এ একটা আটকে যায়), তারপর ৫ সেকেন্ড গোনা
const TIP_TIMES = 3;       // প্রথম কয়েকবার "দ্রুত তিনবার ট্যাপ"-এর কথা মনে করিয়ে দেওয়া
let starting = 0;          // চলমান শুরুর নম্বর; বাতিল করলে বদলে যায়
$('btn-start').addEventListener('click', async () => {
  const mine = ++starting, ok = () => mine === starting;
  const fail = (text, say) => { if (!ok()) return; starting++; if (say) Sound.say(say); stopCamera(); $('count-screen').hidden = true; $('start-screen').hidden = false; $('load-status').textContent = text; $('btn-start').disabled = false; };
  $('btn-start').disabled = true;
  $('load-status').textContent = 'অনুমতি চাইলে Allow চাপুন';
  const sound = Sound.unlock().catch((e) => console.warn(e));   // এগুলো চাপার মুহূর্তেই ডাকতে হয়
  const motion = Safety.askMotion();
  try {
    await within(motion, 20000);
    let done = false;
    setTimeout(() => { if (!done && ok()) Sound.say('allow_ask'); }, 900);   // অনুমতির জানালা খোলা থাকলে তবেই
    const mic = await openCamera(Ask.wantsMic()).finally(() => { done = true; });
    if (!ok()) { stopCamera(); if (mic) mic.getTracks().forEach((t) => t.stop()); return; }
    if (mic) Ask.adopt(mic);
    if (!video.videoWidth) await within(new Promise((r) => video.addEventListener('loadedmetadata', r, { once: true })), 8000);
    if (!video.videoWidth) throw new Error('ক্যামেরার ছবি আসেনি');
  } catch (e) {
    console.warn('camera', e);
    fail(e.name === 'NotAllowedError' ? 'ক্যামেরার অনুমতি দিন, তারপর আবার চাপুন' : 'ক্যামেরা চালু হয়নি, আবার চাপুন', 'camera_error');
    return;
  }
  await within(sound, 1500);
  await within(Sound.unlock().catch(() => {}), 1500);             // অনুমতির জানালা iPhone-এ শব্দ থামিয়ে রাখতে পারে
  if (!canSee()) { fail($('load-status').textContent, modelError ? 'model_error' : 'loading'); return; }
  await requestWakeLock();
  if (!await countdown(ok)) return;

  $('run-screen').hidden = false;
  caption('চলছে। যেদিকে জানতে চান সেদিকে ট্যাপ করুন।');
  engine.reset();
  engine.setVerbosity(verbosity);
  fitLanes();
  perf.frameTimes = []; perf.detectMs = []; perf.lastLatency = null;
  vehicleNamer = createVehicleNamer();
  Sound.say('app_started');
  running = true;
  applySettings();
  loop();
  Ask.standby();
});

// পাঁচ সেকেন্ড গোনা: ফোন ঠিকমতো ধরার সময়। এর মধ্যে মডেলগুলো আসল ক্যামেরার ছবিতে কয়েকবার চালানো হয়, যাতে শুরুটা মসৃণ হয়।
// ফেরত: গোনা শেষ হলে true, বাতিল হলে false
async function countdown(ok) {
  const num = $('count-num'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  num.textContent = '৫'; $('count-note').textContent = 'ফোনটা বুকের কাছে, ক্যামেরা সামনে ধরুন';
  $('start-screen').hidden = true; $('count-screen').hidden = false;
  Where.begin();
  const tips = Number(localStorage.getItem('tipThree')) || 0;
  if (tips < TIP_TIMES) localStorage.setItem('tipThree', tips + 1);
  Sound.stopAll();
  Sound.say(tips < TIP_TIMES ? ['tip_three', 'start_soon'] : 'start_soon');
  (async () => { for (let i = 0; i < 4 && ok() && !running && video.videoWidth; i++) { try { await detectAll(modelInput()); } catch (e) { if (ok()) console.warn(e); } await sleep(60); } })();
  for (let t = 0; t < 12000 && Sound.isBusy() && ok(); t += 50) await sleep(50);
  for (let n = 5; n >= 1 && ok(); n--) {
    num.textContent = bnNum(n);
    Sound.say('num_' + n);
    await sleep(1000);
  }
  if (!ok()) return false;
  $('count-screen').hidden = true;
  return true;
}
function stopCamera() {
  const s = video.srcObject;
  if (s) s.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
}
$('btn-count-cancel').addEventListener('click', () => { starting++; $('count-screen').hidden = true; $('btn-stop').click(); });

// ---------- বন্ধ ----------
$('btn-stop').addEventListener('click', () => {
  running = false; Money.cancel(); Ask.off(true);
  stopCamera();
  Sound.stopAll();
  Sound.say('app_stopped');
  octx.clearRect(0, 0, overlay.width, overlay.height);
  $('run-screen').hidden = true;
  Lanes.reset();
  clearHold();
  clearTimeout(tapTimer); taps = 0;
  $('start-screen').hidden = false;
  $('btn-start').disabled = false;
  applySettings();
});

// ---------- পর্দায় ট্যাপ: সেদিকে কী আছে | দুই ট্যাপ: এটা কী? | দ্রুত তিন ট্যাপ: সাহায্য | ৩ সেকেন্ড চেপে ধরা: SOS ----------
// ছোট ট্যাপ (< ০.৬ সেকেন্ড) = প্রশ্ন। ০.৬–৩ সেকেন্ডের মাঝে ছেড়ে দিলে কিছুই হয় না, তাই গুলিয়ে যায় না।
// ধরে রাখার সময় ১ ও ২ সেকেন্ডে ছোট বিপ + কম্পন, ৩ সেকেন্ডে SOS।
const TAP_MAX_MS = 600;
const HOLD_SOS_MS = 3000;
const hold = { start: 0, timers: [], fired: false, pointerAt: 0, zone: null };
function clearHold() {
  hold.timers.forEach(clearTimeout);
  hold.timers = [];
  $('run-screen').classList.remove('holding');
}
const zones = $('zones');
zones.addEventListener('contextmenu', (e) => e.preventDefault());
zones.addEventListener('pointerdown', (e) => {
  if (!running) return;
  clearHold();
  hold.start = performance.now();
  hold.fired = false;
  hold.zone = e.target.closest('.zone');
  $('run-screen').classList.add('holding');
  [1, 2].forEach((lvl) => hold.timers.push(setTimeout(() => {
    Sound.cue(lvl);
    if ('vibrate' in navigator) navigator.vibrate(60);
  }, lvl * 1000)));
  hold.timers.push(setTimeout(() => {
    hold.fired = true;
    clearHold();
    Sound.stopAll();
    Sound.cue(3);
    if ('vibrate' in navigator) navigator.vibrate([200, 100, 200]);
    caption('SOS মেসেজ তৈরি হচ্ছে');
    setTimeout(() => pressSos(null), 400); // বিপ শেষ হলে
  }, HOLD_SOS_MS));
});
// পরের ট্যাপ আসছে কি না দেখতে প্রতিটা ট্যাপের পর এতক্ষণ অপেক্ষা
const TAP_GAP_MS = 320;
let taps = 0, tapTimer = null;
function countTap(dir) {
  clearTimeout(tapTimer);
  if (++taps >= 3) { taps = 0; tripleTap(); return; }
  tapTimer = setTimeout(() => {
    const n = taps; taps = 0;
    if (!running) return;
    if (Ask.active()) Ask.off();           // প্রশ্ন শোনা চললে একবার ট্যাপ = বন্ধ
    else if (n === 2) whatIsThis(); else tapZone(dir);
  }, TAP_GAP_MS);
}
// বিপদে দ্রুত তিনবার ট্যাপ: সাহায্যের ব্যবস্থা (js/act.js)। প্রশ্ন শোনা চালু থাকলেও কাজ করে।
function tripleTap() {
  Ask.off(true); Sound.stopAll(); Sound.cue(3);
  if ('vibrate' in navigator) navigator.vibrate([200, 100, 200]);
  setTimeout(() => { if (running) Act.start('sos'); }, 400);
}
const endHold = (e) => {
  if (!hold.timers.length && !hold.fired) return;
  const dur = performance.now() - hold.start;
  clearHold();
  hold.pointerAt = performance.now();
  if (hold.fired || e.type !== 'pointerup' || dur >= TAP_MAX_MS || !hold.zone) return;
  countTap(hold.zone.dataset.dir);
};
['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => zones.addEventListener(t, endHold));
// কীবোর্ড বা VoiceOver/TalkBack-এর "ক্লিক" (পয়েন্টার আগেই সামলালে বাদ)
zones.addEventListener('click', (e) => {
  const z = e.target.closest('.zone');
  if (!z || performance.now() - hold.pointerAt < 800) return;
  if (Ask.active()) { Ask.off(); return; }
  tapZone(z.dataset.dir);
});
// মোড়ে "কোন দিকে যাবেন?" বলার পরের ট্যাপ = সেদিকে যেতে চান (js/where.js)
const tapZone = (dir) => (Where.choosing() ? Where.lookTo(dir) : answerDir(dir));

// উত্তর বলা: চলমান সাধারণ কথা থামিয়ে
function answer(ids, dir = 'none') {
  Sound.stopAll();
  Sound.say(ids);
  if (!/^(ask_|voice_|which_|light_)/.test([].concat(ids)[0])) Ask.remember(ids);
  engine.noteSpoken(performance.now());
  // প্রশ্নটা কী শোনা গেছে সেটাও উপরে ছোট করে
  const list = [].concat(ids), go = GO_SHORT[list[list.length - 1]], asked = Ask.heardText();
  caption(list.slice(0, go ? -1 : undefined).map((id) => PHRASES[id].text).concat(go || []).join('। '), dirOfPhrase(go ? list[list.length - 1] : list[0]) === 'none' ? dir : dirOfPhrase(go ? list[list.length - 1] : list[0]), '', asked ? `“${asked}”` : '');
}
// "সামনে / বামে / ডানে কী আছে?"
let longNoneAt = -Infinity;
function answerDir(dir) {
  if (!running) return;
  if (Sound.inDanger()) { setTimeout(() => answerDir(dir), 250); return; } // বিপদের কথা আগে শেষ হোক
  let ids = engine.query(dir);
  // সামনে কিছু চেনা নেই আর "পথ খোলা?" মাপও নেই: লম্বা সাবধানবাণী ১০ মিনিটে একবার, মাঝে ছোটটি
  if (ids[0] === 'none_center') {
    if (performance.now() - longNoneAt < 600000) ids = ['status_none'];
    else longNoneAt = performance.now();
  }
  const z = zones.querySelector(`[data-dir="${dir}"]`);
  z.classList.add('asked');
  setTimeout(() => z.classList.remove('asked'), 350);
  answer(ids, dir);
}

// ---------- "এটা কী?": ক্যামেরার মাঝখানের সবচেয়ে বড় বস্তুর নাম (অফলাইন) ----------
// মাঝখানের অংশ (প্রস্থ ও উচ্চতার মাঝের ৩০%) ছুঁয়েছে এমন বস্তুর মধ্যে সবচেয়ে বড়টি।
// কিছু না পেলে "চিনতে পারছি না"। শেষ ফ্রেমের আসল ফল থেকে — অনুমান বানানো হয় না।
const WHAT_MIN_SCORE = 0.4;
function pickCenterObject(dets) {
  const C = { x1: 0.35, y1: 0.35, x2: 0.65, y2: 0.65 };
  const touches = (b) => b.x1 < C.x2 && b.x2 > C.x1 && b.y1 < C.y2 && b.y2 > C.y1;
  return dets
    .filter((d) => COCO_BN[d.cls] && d.score >= Math.max(WHAT_MIN_SCORE, Thresholds.of(d.cls) - 0.1) && touches(d.box))
    .sort((a, b) => (b.box.x2 - b.box.x1) * (b.box.y2 - b.box.y1) - (a.box.x2 - a.box.x1) * (a.box.y2 - a.box.y1))[0] || null;
}
function whatIsThis() {
  if (!running) return;
  if (Sound.inDanger()) { setTimeout(whatIsThis, 250); return; }
  const d = pickCenterObject(lastAllDets);
  answer(d ? whatId(d.cls) : 'what_unknown', 'center');
}
$('btn-what').addEventListener('click', whatIsThis);
$('btn-money').hidden = !OUR_MODELS.includes('taka');
$('btn-money').addEventListener('click', () => Money.ask());

// ---------- "ফুটপাত কোথায়?": রাস্তার মডেলের সবচেয়ে নিশ্চিত ফুটপাত ----------
function answerFootpath() {
  if (!running) return;
  if (Sound.inDanger()) { setTimeout(answerFootpath, 250); return; }
  const f = lastAllDets.filter((d) => d.cls === 'footpath' && d.score >= Thresholds.of('footpath')).sort((a, b) => b.score - a.score)[0];
  const dir = f ? dirOf(f.box) : 'none';
  answer(f ? 'footpath_' + dir : 'footpath_none', dir);
}

// ---------- সেটিংস ----------
function cycleVerbosity() { setVerbosity(VERB_ORDER[(VERB_ORDER.indexOf(verbosity) + 1) % VERB_ORDER.length]); }
async function setVerbosity(v) {
  verbosity = v;
  localStorage.setItem('verbosity', verbosity);
  applySettings();
  Sound.stopAll();
  try { await Sound.unlock(); } catch (e) { /* শব্দ না খুললেও সেটিং থাকবে */ }
  Sound.say('verbosity_' + verbosity);
}
$('btn-verbosity').addEventListener('click', cycleVerbosity);
$('btn-volume').addEventListener('click', async () => {
  vol = VOL_ORDER[(VOL_ORDER.indexOf(vol) + 1) % VOL_ORDER.length];
  localStorage.setItem('volume', vol);
  applySettings();
  try { await Sound.unlock(); } catch (e) { /* শব্দ না খুললেও সেটিং থাকবে */ }
  Sound.stopAll();
  Sound.say('volume_sample');
});
$('btn-verbosity-run').addEventListener('click', cycleVerbosity);
$('btn-howto').addEventListener('click', async () => {
  try { await Sound.unlock(); await Sound.ready('how_to'); } catch (e) { /* ক্লিপ না পেলে যন্ত্রের কণ্ঠ */ }
  const again = Sound.isBusy();   // চলার মাঝে আবার চাপলে থামে
  Sound.stopAll();
  if (!again) Sound.say('how_to');
});
let settingsOpener = null;
$('btn-settings').addEventListener('click', (e) => {
  settingsOpener = e.currentTarget;
  $('settings-screen').hidden = false;
  $('start-screen').inert = true;
  $('settings-title').focus();
});
$('btn-settings-close').addEventListener('click', () => {
  Sound.stopAll();
  $('settings-screen').hidden = true;
  $('start-screen').inert = false;
  if (settingsOpener) settingsOpener.focus();
});
$('btn-stats').addEventListener('click', () => {
  statsOn = !statsOn;
  localStorage.setItem('statsOn', statsOn ? 'on' : 'off');
  applySettings();
});
$('btn-input').addEventListener('click', () => {
  inputSize = inputSize === 'large' ? 'small' : 'large';
  localStorage.setItem('inputSize', inputSize);
  applySettings();
});
$('btn-debug').addEventListener('click', () => {
  boxesOn = !boxesOn;
  overlay.hidden = !boxesOn;
  $('btn-debug').setAttribute('aria-pressed', String(boxesOn));
  $('btn-debug').querySelector('.val').textContent = boxesOn ? 'চালু' : 'বন্ধ';
  if (!boxesOn) octx.clearRect(0, 0, overlay.width, overlay.height);
});

// ---------- Wake Lock ----------
async function requestWakeLock() {
  if (!('wakeLock' in navigator)) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => {
  if (!running || document.visibilityState !== 'visible') return;
  requestWakeLock();
  resumeCamera();
});

// ফোনকল বা WhatsApp থেকে ফিরলে iPhone ভিডিও থামিয়ে রাখে, কখনো ক্যামেরাই বন্ধ করে দেয়
// mic: মাইক্রোফোনও একই জানালায় চাওয়া; না দিলে বা না থাকলে শুধু ক্যামেরা। ফেরত: মাইকের stream বা null
async function openCamera(mic = false) {
  const want = { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 }, aspectRatio: { ideal: 4 / 3 } };
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: want, audio: mic ? Ask.WAKE_MIC : false });
  } catch (e) {
    if (!mic) throw e;
    stream = await navigator.mediaDevices.getUserMedia({ video: want, audio: false });
  }
  const heard = stream.getAudioTracks();
  heard.forEach((t) => stream.removeTrack(t));
  video.srcObject = stream;
  await video.play();
  return heard.length ? new MediaStream(heard) : null;
}
async function resumeCamera() {
  try {
    const t = video.srcObject && video.srcObject.getVideoTracks()[0];
    if (!t || t.readyState === 'ended') await openCamera(); else if (video.paused) await video.play();
    await Sound.unlock();
  } catch (e) { console.warn('camera resume', e); if (running) Sound.say('camera_error'); }
}

// মডেলে দেওয়ার ছবি: বড় = সরাসরি ক্যামেরা; ছোট = ৩২০ পিক্সেল চওড়া করে আঁকা
function modelInput() {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (inputSize === 'small' && vw > SMALL_WIDTH) {
    const w = SMALL_WIDTH, h = Math.round(vh * SMALL_WIDTH / vw);
    if (smallCanvas.width !== w || smallCanvas.height !== h) { smallCanvas.width = w; smallCanvas.height = h; }
    sctx.drawImage(video, 0, 0, w, h);
    return { src: smallCanvas, w, h };
  }
  return { src: video, w: vw, h: vh };
}

// ---------- দুটো মডেল মিলিয়ে দেখা ----------
// রাস্তার মডেল প্রতি ফ্রেমে, সাধারণ মডেল এক ফ্রেম পরপর; মাঝের ফ্রেমে তার আগের ফল "held"
// (ইঞ্জিন সেটাকে নতুন দেখা বলে গোনে না)। একই জিনিস দুটোই ধরলে রাস্তার মডেলেরটা থাকে।
let generalDets = null, turn = 0, vehicleNamer = createVehicleNamer();
const extra = { step: 0, note: 0 };     // ধাপ আর নোটের মডেল শেষ কখন চলেছে
async function detectAll(input) {
  const street = Street.ready() ? await Street.detect(input.src, VEHICLE_CFG.weak) : [];
  // নোট দেখার কয়েক সেকেন্ড সাধারণ মডেল থামে, যাতে নোট তাড়াতাড়ি পড়া যায় (রাস্তার মডেল গাড়ি দেখতে থাকে)
  const fresh = General.ready() && (!Street.ready() || (!Money.busy() && turn++ % 2 === 0));
  if (fresh) { generalDets = await General.detect(input.src, Thresholds.MODEL_MIN); }
  await Money.step(input.src, input.w, input.h);
  let dets = mergeDets(street, generalDets, !fresh);
  // গাড়িগুলো কাছ থেকে আরেকবার দেখে নাম ঠিক করা (অটোকে "বাস বা ট্রাক" বলত)
  if (VehicleName.ready() && !Money.busy()) {
    dets = vehicleNamer.single(dets);
    const pick = vehicleNamer.pick(dets, input.w, input.h);
    if (pick.length) vehicleNamer.learn(pick, await VehicleName.names(input.src, pick.map((d) => VehicleName.around(d.box, input.w, input.h, NAME_CFG.grow))), performance.now());
    dets = vehicleNamer.apply(dets);
  }
  // সাধারণ মডেল যে ফ্রেমে চলে না, সেই ফ্রেমে বাকি দুটোর একটা: পথ জুড়ে ধাপ, বা সামনে ধরা টাকার নোট (যেটার দেরি বেশি)
  if (!fresh && !Money.busy()) {
    const now = performance.now(), step = StepSeer.ready() ? (now - extra.step) / 280 : 0, note = (now - extra.note) / 900;
    if (note >= 1 && note > step) { extra.note = now; await Money.watch(input.src, input.w, input.h); }
    else if (step >= 1) { extra.step = now; const s = await StepSeer.detect(input.src); if (s) dets.push(s); }
  }
  return dets;
}

// পর্দার তিন ভাগ আর ইঞ্জিনের তিন ভাগ যেন একই হয়: পর্দায় ক্যামেরার ছবির যতটা দেখা যায় তার তিন ভাগের সীমানা।
// (পর্দার বাইরে কাটা পড়া দুই পাশও বাম/ডান ভাগে গোনা হয়)
function fitLanes() {
  const W = video.clientWidth, H = video.clientHeight, vw = video.videoWidth, vh = video.videoHeight;
  if (!W || !H || !vw || !vh) return;
  const seen = Math.min(1, W / (vw * Math.max(W / vw, H / vh)));
  ENGINE_CFG.leftEdge = 0.5 - seen / 6;
  ENGINE_CFG.rightEdge = 0.5 + seen / 6;
}
window.addEventListener('resize', fitLanes);

// ---------- মূল লুপ ----------
async function loop() {
  let lastStatsAt = 0;
  while (running) {
    if (document.visibilityState !== 'visible' || video.readyState < 2 || !video.videoWidth) {
      await new Promise((r) => setTimeout(r, 200));
      continue;
    }
    perf.frameStart = performance.now();
    const input = modelInput();
    let allDets;
    try {
      allDets = await detectAll(input);
    } catch (e) {
      if (!running) break;           // "থামান" চাপার মুহূর্তে ক্যামেরা বন্ধ হলে মডেল ছবি পায় না: স্বাভাবিক
      console.warn('detect error', e);
      await new Promise((r) => setTimeout(r, 300));
      continue;
    }
    if (!running) break;
    const now = performance.now();
    perf.detectMs.push(now - perf.frameStart);
    if (perf.detectMs.length > 30) perf.detectMs.shift();
    perf.frameTimes.push(now);
    while (perf.frameTimes.length && now - perf.frameTimes[0] > 1000) perf.frameTimes.shift();
    perf.srcW = input.w; perf.srcH = input.h;

    lastAllDets = allDets;
    // বস্তুভেদে নিশ্চয়তার সীমা (মূল + ফোনে শেখা বাড়তি অংশ)
    const dets = allDets.filter((d) => d.score >= Thresholds.of(d.cls));
    perf.belowThresh = allDets.filter((d) => CLASS_TO_GROUP[d.cls] && d.score < Thresholds.of(d.cls));
    const res = engine.update(dets, now, Street.clear(), Street.scene(), Watch.pose(), Street.doubt());
    lastResult = res;
    Lanes.show(res.names, res.way, res.clear, now);
    if (lastSpoken && res.spoke === lastSpoken.id && !lastSpoken.decision) {
      lastSpoken.present = res.present.slice();
      lastSpoken.decision = res.decision;
      lastSpoken.raw = dets.filter((d) => CLASS_TO_GROUP[d.cls]).map((d) => ({
        cls: d.cls, score: +d.score.toFixed(2), zone: zoneOf(d.box, 1, byFoot(CLASS_TO_GROUP[d.cls]), CLASS_TO_GROUP[d.cls]), dir: dirOf(d.box),
        box: [d.box.x1, d.box.y1, d.box.x2, d.box.y2].map((v) => +v.toFixed(3)),
      }));
    }
    if (boxesOn) drawBoxes(allDets);
    if (statsOn && now - lastStatsAt > 250) { showStats(res, dets.length); lastStatsAt = now; }
    // ব্রাউজারকে ছবি আঁকার সুযোগ দিয়ে পরের ফ্রেম
    await new Promise((r) => requestAnimationFrame(r));
  }
}

// ---------- কোণের debug লেখা (শুধু আসল মাপ) ----------
function showStats(res, n) {
  const d = perf.detectMs;
  const avg = d.reduce((a, b) => a + b, 0) / (d.length || 1);
  const max = Math.max(0, ...d);
  const lp = Sound.lastPlay();
  const ago = lp ? ((performance.now() - lp.at) / 1000).toFixed(1) + 's আগে' : '';
  $('stats').textContent =
    `FPS ${perf.frameTimes.length} | detect গড় ${Math.round(avg)}ms, সর্বোচ্চ ${Math.round(max)}ms\n` +
    `ইনপুট ${perf.srcW}×${perf.srcH} | ${tf.getBackend()} | ক্লিপ ${clipInfo.found}/${clipInfo.total}\n` +
    `দেখছি: ${res.present.join(', ') || '-'} | মানুষ ${res.people} | দিক ${res.way || 'থামুন'} (${n} বাক্স)\n` +
    `সিদ্ধান্ত: ${res.decision}\n` +
    (perf.belowThresh && perf.belowThresh.length
      ? `বাদ (কম নিশ্চিত): ${perf.belowThresh.map((d) => `${d.cls} ${d.score.toFixed(2)}<${Thresholds.of(d.cls).toFixed(2)}`).join(', ')}\n` : '') +
    `বাজল: ${lp ? `${lp.id} (${lp.how}) ${ago}` : '-'}` +
    (perf.lastLatency != null ? ` | ছবি→শব্দ ${Math.round(perf.lastLatency)}ms` : '') +
    (typeof Safety !== 'undefined' && Safety.debug() ? '\n' + Safety.debug() : '');
}

// ---------- বাক্স আঁকা (শুধু আসল সনাক্তকরণ) ----------
function drawBoxes(dets) {
  const W = overlay.clientWidth, H = overlay.clientHeight, dpr = window.devicePixelRatio || 1;
  if (overlay.width !== W * dpr || overlay.height !== H * dpr) { overlay.width = W * dpr; overlay.height = H * dpr; }
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  octx.clearRect(0, 0, W, H);
  // object-fit: cover — ভিডিও কীভাবে পর্দায় বসেছে তা হিসাব
  const vw = video.videoWidth, vh = video.videoHeight;
  const sc = Math.max(W / vw, H / vh);
  const dw = vw * sc, dh = vh * sc, ox = (W - dw) / 2, oy = (H - dh) / 2;
  const X = (x) => ox + x * dw, Y = (y) => oy + y * dh;

  octx.font = "700 17px 'Anek Bangla', sans-serif";
  for (const d of dets) {
    const dir = dirOf(d.box);
    const group = GROUPS[CLASS_TO_GROUP[d.cls]];
    const zone = zoneOf(d.box, 1, !!group && byFoot(CLASS_TO_GROUP[d.cls]), CLASS_TO_GROUP[d.cls]);
    const used = group && d.score >= Thresholds.of(d.cls);
    if (!used && !statsOn) continue;   // উপেক্ষিত বস্তু শুধু debug চালু থাকলে (ধূসর)
    const color = !used ? '#9AA3AE' : dir === 'center' && zone === 'near' ? '#FF5A4C' : '#FF8A4C';
    octx.strokeStyle = color;
    octx.lineWidth = 3;
    octx.strokeRect(X(d.box.x1), Y(d.box.y1), (d.box.x2 - d.box.x1) * dw, (d.box.y2 - d.box.y1) * dh);
    const text = `${COCO_BN[d.cls] || d.cls} ${Math.round(d.score * 100)}%`;
    const tw = octx.measureText(text).width;
    // নামটা বাক্সের ভেতরে উপরে, পর্দার বাইরে যেন না যায়
    const lx = Math.min(Math.max(4, X(d.box.x1)), W - tw - 16), ly = Math.min(Math.max(104, Y(d.box.y1)), H - 30);
    octx.fillStyle = color;
    octx.fillRect(lx, ly, tw + 14, 27);
    octx.fillStyle = '#14161A';
    octx.fillText(text, lx + 7, ly + 20);
  }
}
