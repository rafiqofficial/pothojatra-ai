// পথযাত্রা AI — প্রোটোটাইপ: ক্যামেরা → COCO-SSD → সিদ্ধান্ত ইঞ্জিন → অডিও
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

let sosOpen = false; // SOS পর্দা খোলা থাকলে সাধারণ কথা/টিক চুপ, বিপদ চলবে
let model = null;
let modelError = null;
let running = false;
let boxesOn = false;
let wakeLock = null;
let clipInfo = { found: 0, total: Object.keys(PHRASES).length };

// সেটিংস (ফোনে মনে থাকে)
let verbosity = localStorage.getItem('verbosity');
if (!VERB_ORDER.includes(verbosity)) verbosity = 'normal';
let statsOn = localStorage.getItem('statsOn') !== 'off'; // শুরুতে চালু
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
const engine = createEngine({
  say: (id, opts) => {
    if (sosOpen && !(opts && opts.danger)) return;
    Sound.say(id, opts);
    lastSpoken = { id, at: Date.now(), present: lastResult ? lastResult.present.slice() : [] };
    perf.lastLatency = performance.now() - perf.frameStart;
    $('last-msg').textContent = (opts && opts.danger ? '⚠️ ' : '') + PHRASES[id].text;
  },
  isBusy: () => Sound.isBusy(),
  tick: () => { if (!sosOpen) Sound.tick(); },
});

// বোতামের লেখা আর VoiceOver/TalkBack-এর বাংলা নাম একসাথে বদলানো
// বোতামের ভেতরে .lbl থাকলে (আইকনসহ গোল বোতাম) শুধু সেটুকু বদলায়
function label(id, text, aria) {
  ($(id).querySelector('.lbl') || $(id)).textContent = text;
  $(id).setAttribute('aria-label', aria || text);
}

function applySettings() {
  engine.setVerbosity(verbosity);
  label('btn-verbosity', 'কথার মাত্রা: ' + VERB_BN[verbosity]);
  label('btn-verbosity-run', VERB_BN[verbosity], 'কথার মাত্রা: ' + VERB_BN[verbosity] + '। বদলাতে চাপুন');
  label('btn-stats', 'debug লেখা: ' + (statsOn ? 'চালু' : 'বন্ধ'), 'ডিবাগ লেখা: ' + (statsOn ? 'চালু' : 'বন্ধ'));
  label('btn-stats-run', statsOn ? 'debug ✕' : 'debug', statsOn ? 'ডিবাগ লেখা লুকান' : 'ডিবাগ লেখা দেখান');
  label('btn-volume', 'ভলিউম: ' + VOL_BN[vol]);
  Sound.setVolume(VOL_GAIN[vol]);
  label('btn-input', 'ইনপুট সাইজ: ' + INPUT_BN[inputSize], 'ইনপুট সাইজ: ' + (inputSize === 'small' ? 'ছোট' : 'বড়'));
  $('stats').hidden = !(statsOn && running);
}
applySettings();

// ---------- অফলাইনের জন্য service worker ----------
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW নিবন্ধন হয়নি', e));
  // অফলাইন প্রস্তুতি: ফোনে আসলে কী জমা আছে তা দেখে বলা (অনুমান নয়)
  const checkOffline = async () => {
    if (!('caches' in window)) return;
    const need = ['models/coco-ssd/model.json', 'models/coco-ssd/group1-shard5of5', 'vendor/tf.min.js', 'index.html'];
    const ok = (await Promise.all(need.map((u) => caches.match(u, { ignoreSearch: true })))).every(Boolean);
    const clips = Object.values(PHRASES).map((p) => 'audio/' + p.file);
    const cached = (await Promise.all(clips.map((u) => caches.match(u)))).filter(Boolean).length;
    $('offline-status').textContent = ok
      ? `অফলাইন প্রস্তুত ✅ — মডেল ও অ্যাপ ফোনে জমা আছে, রেকর্ড করা ক্লিপ ${cached}টি জমা।`
      : 'অফলাইন এখনো প্রস্তুত নয় — ইন্টারনেটে পুরো লোড হতে দিন, তারপর পেজ আবার খুলুন।';
  };
  // প্রথমবার খোলার সময় পেজ তখনো service worker-এর অধীনে থাকে না, তাই ক্লিপগুলো জমা হয় না।
  // service worker দায়িত্ব নিলে ক্লিপগুলো আবার চাওয়া হয় (ব্রাউজারের জমা থেকে, ইন্টারনেট খরচ নেই),
  // যাতে সেগুলো অফলাইনের জন্য জমা হয়। না-থাকা ক্লিপ (404) জমা হয় না।
  const cacheClips = () => Promise.all(Object.values(PHRASES).map((p) => fetch('audio/' + p.file).catch(() => null)));
  const whenControlled = () => (navigator.serviceWorker.controller ? Promise.resolve()
    : new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true })));
  navigator.serviceWorker.ready
    .then(whenControlled)
    .then(cacheClips)
    .then(() => setTimeout(checkOffline, 1500))
    .catch(() => {});
}

// পেজ খোলার সাথে সাথেই ক্লিপ নামানো শুরু (শুরু চাপার পর অপেক্ষা কমাতে)
Sound.prefetch();

// ---------- মডেল লোড (রিপোর ভেতর থেকে, কোনো CDN নয়) ----------
(async function loadModel() {
  try {
    await tf.ready();
    model = await cocoSsd.load({ base: 'lite_mobilenet_v2', modelUrl: 'models/coco-ssd/model.json' });
    const warm = tf.zeros([300, 300, 3], 'int32'); // প্রথম অনুমান ধীর — আগেই একবার চালাই
    await model.detect(warm);
    warm.dispose();
    $('load-status').textContent = `মডেল প্রস্তুত ✅ (ব্যাকএন্ড: ${tf.getBackend()})`;
    $('btn-start').disabled = false;
  } catch (e) {
    modelError = e;
    $('load-status').textContent = 'মডেল লোড হয়নি ❌\n' + (e && e.message ? e.message : e);
  }
})();

// ---------- শুরু ----------
$('btn-start').addEventListener('click', async () => {
  $('btn-start').disabled = true;
  try { await Sound.unlock(); } catch (e) { console.warn(e); }
  clipInfo = await Sound.preload();

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    video.srcObject = stream;
    await video.play();
    if (!video.videoWidth) await new Promise((r) => video.addEventListener('loadedmetadata', r, { once: true }));
  } catch (e) {
    Sound.say('camera_error');
    $('load-status').textContent = 'ক্যামেরা চালু হয়নি ❌\n' + (e.name || '') + ' ' + (e.message || '');
    $('btn-start').disabled = false;
    return;
  }
  if (!model) {
    Sound.say(modelError ? 'model_error' : 'loading');
    $('btn-start').disabled = false;
    return;
  }

  await requestWakeLock();
  $('start-screen').hidden = true;
  $('run-screen').hidden = false;
  $('top-bar').hidden = false;
  $('btn-status').hidden = false;
  engine.reset();
  engine.setVerbosity(verbosity);
  perf.frameTimes = []; perf.detectMs = []; perf.lastLatency = null;
  Sound.say('app_started');
  running = true;
  applySettings();
  loop();
});

// ---------- বন্ধ ----------
$('btn-stop').addEventListener('click', () => {
  running = false;
  const s = video.srcObject;
  if (s) s.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
  Sound.stopAll();
  Sound.say('app_stopped');
  octx.clearRect(0, 0, overlay.width, overlay.height);
  $('run-screen').hidden = true;
  $('top-bar').hidden = true;
  $('btn-status').hidden = true;
  clearHold();
  if (singleTapTimer) { clearTimeout(singleTapTimer); singleTapTimer = null; }
  $('start-screen').hidden = false;
  $('btn-start').disabled = false;
  applySettings();
});

// ---------- পর্দায় ট্যাপ: এখনকার অবস্থা | ৩ সেকেন্ড চেপে ধরা: SOS ----------
// ছোট ট্যাপ (< ০.৬ সেকেন্ড) = অবস্থা শোনা। ০.৬–৩ সেকেন্ডের মাঝে ছেড়ে দিলে কিছুই হয় না,
// তাই দুটো গুলিয়ে যায় না। ধরে রাখার সময় ১ ও ২ সেকেন্ডে ছোট বিপ + কম্পন, ৩ সেকেন্ডে SOS।
const TAP_MAX_MS = 600;
const HOLD_SOS_MS = 3000;
const hold = { start: 0, timers: [], fired: false, pointerAt: 0 };
function clearHold() {
  hold.timers.forEach(clearTimeout);
  hold.timers = [];
  $('btn-status').classList.remove('holding');
}
const statusBtn = $('btn-status');
statusBtn.addEventListener('contextmenu', (e) => e.preventDefault());
statusBtn.addEventListener('pointerdown', (e) => {
  if (!running) return;
  clearHold();
  hold.start = performance.now();
  hold.fired = false;
  statusBtn.classList.add('holding');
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
    $('last-msg').textContent = '🆘 SOS — মেসেজ তৈরি হচ্ছে';
    setTimeout(() => openSos(null), 400); // বিপ শেষ হলে
  }, HOLD_SOS_MS));
});
// এক ট্যাপ = অবস্থা, দুই দ্রুত ট্যাপ = "এটা কী?"। দুই ট্যাপ চিনতে এক ট্যাপের পর DOUBLE_MS অপেক্ষা।
const DOUBLE_MS = 300;
let singleTapTimer = null;
const endHold = (e) => {
  if (!hold.timers.length && !hold.fired) return;
  const dur = performance.now() - hold.start;
  clearHold();
  hold.pointerAt = performance.now();
  if (hold.fired || e.type !== 'pointerup' || dur >= TAP_MAX_MS) return;
  if (singleTapTimer) {
    clearTimeout(singleTapTimer); singleTapTimer = null;
    whatIsThis();
  } else {
    singleTapTimer = setTimeout(() => { singleTapTimer = null; speakStatus(); }, DOUBLE_MS);
  }
};
statusBtn.addEventListener('pointerup', endHold);
statusBtn.addEventListener('pointercancel', endHold);
statusBtn.addEventListener('pointerleave', endHold);
// কীবোর্ড বা স্ক্রিন রিডারের "ক্লিক" (পয়েন্টার ছাড়া) — পয়েন্টার আগেই সামলালে বাদ
statusBtn.addEventListener('click', () => {
  if (performance.now() - hold.pointerAt < 800) return;
  speakStatus();
});

// ---------- "এটা কী?": ক্যামেরার মাঝখানের সবচেয়ে বড় বস্তুর নাম (অফলাইন, COCO-SSD) ----------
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
  const d = pickCenterObject(lastAllDets);
  const id = d ? whatId(d.cls) : 'what_unknown';
  Sound.stopAll();
  Sound.say(id);
  engine.noteSpoken(performance.now());
  $('last-msg').textContent = '❓ ' + PHRASES[id].text + (d ? ` (${Math.round(d.score * 100)}%)` : '');
}
$('btn-what').addEventListener('click', whatIsThis);

function speakStatus() {
  if (!running) return;
  const id = engine.describe();
  Sound.stopAll();
  Sound.say(id);
  engine.noteSpoken(performance.now());
  $('last-msg').textContent = '👆 ' + PHRASES[id].text;
}

// ---------- সেটিংস ----------
function cycleVerbosity() {
  verbosity = VERB_ORDER[(VERB_ORDER.indexOf(verbosity) + 1) % VERB_ORDER.length];
  localStorage.setItem('verbosity', verbosity);
  applySettings();
  Sound.stopAll();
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
function toggleStats() {
  statsOn = !statsOn;
  localStorage.setItem('statsOn', statsOn ? 'on' : 'off');
  applySettings();
}
$('btn-stats-run').addEventListener('click', toggleStats);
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
  label('btn-debug', boxesOn ? 'বাক্স ✕' : 'বাক্স', boxesOn ? 'ডিবাগ বাক্স লুকান' : 'ডিবাগ বাক্স দেখান');
  if (!boxesOn) octx.clearRect(0, 0, overlay.width, overlay.height);
});

// ---------- Wake Lock ----------
async function requestWakeLock() {
  if (!('wakeLock' in navigator)) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => {
  if (running && document.visibilityState === 'visible') requestWakeLock();
});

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

// ---------- মূল লুপ ----------
async function loop() {
  let lastStatsAt = 0;
  while (running) {
    if (document.visibilityState !== 'visible' || video.readyState < 2) {
      await new Promise((r) => setTimeout(r, 200));
      continue;
    }
    perf.frameStart = performance.now();
    const input = modelInput();
    let preds = [];
    try {
      preds = await model.detect(input.src, 20, Thresholds.MODEL_MIN);
    } catch (e) {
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

    const allDets = preds.map((p) => ({
      cls: p.class,
      score: p.score,
      box: { x1: p.bbox[0] / input.w, y1: p.bbox[1] / input.h,
             x2: (p.bbox[0] + p.bbox[2]) / input.w, y2: (p.bbox[1] + p.bbox[3]) / input.h },
    }));
    lastAllDets = allDets;
    // বস্তুভেদে নিশ্চয়তার সীমা (মূল + ফোনে শেখা বাড়তি অংশ)
    const dets = allDets.filter((d) => d.score >= Thresholds.of(d.cls));
    perf.belowThresh = allDets.filter((d) => CLASS_TO_GROUP[d.cls] && d.score < Thresholds.of(d.cls));
    const res = engine.update(dets, now);
    lastResult = res;
    if (lastSpoken && res.spoke === lastSpoken.id && !lastSpoken.decision) {
      lastSpoken.present = res.present.slice();
      lastSpoken.decision = res.decision;
      lastSpoken.raw = dets.filter((d) => CLASS_TO_GROUP[d.cls]).map((d) => ({
        cls: d.cls, score: +d.score.toFixed(2), zone: zoneOf(d.box), dir: dirOf(d.box),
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
    `দেখছি: ${res.present.join(', ') || '-'} | মানুষ ${res.people} | ভিড় ${res.crowd} (${n} বাক্স)\n` +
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

  octx.strokeStyle = 'rgba(0,229,255,0.8)';
  octx.lineWidth = 2;
  octx.setLineDash([10, 8]);
  octx.beginPath();
  // বাম | সামনে | ডান — তিন ভাগের দাগ
  octx.moveTo(X(ENGINE_CFG.leftEdge), 0); octx.lineTo(X(ENGINE_CFG.leftEdge), H);
  octx.moveTo(X(ENGINE_CFG.rightEdge), 0); octx.lineTo(X(ENGINE_CFG.rightEdge), H);
  octx.stroke();
  octx.setLineDash([]);

  octx.font = 'bold 16px sans-serif';
  for (const d of dets) {
    const dir = dirOf(d.box);
    const zone = zoneOf(d.box);
    const known = !!CLASS_TO_GROUP[d.cls];
    const low = d.score < Thresholds.of(d.cls);
    // সামনে: কাছে লাল, অন্য হলুদ | বাম/ডান: নীল | অজানা ক্লাস বা কম নিশ্চিত (উপেক্ষিত): ধূসর
    octx.strokeStyle = !known || low ? '#888' : dir === 'center' ? (zone === 'near' ? '#ff3b3b' : '#ffd400') : '#00b0ff';
    octx.lineWidth = 3;
    octx.strokeRect(X(d.box.x1), Y(d.box.y1), (d.box.x2 - d.box.x1) * dw, (d.box.y2 - d.box.y1) * dh);
    const label = `${d.cls} ${Math.round(d.score * 100)}% ${DIRECTIONS[dir]} ${ZONES[zone]}${!known ? ' (উপেক্ষিত)' : low ? ' (কম নিশ্চিত)' : ''}`;
    const tw = octx.measureText(label).width;
    octx.fillStyle = 'rgba(0,0,0,0.7)';
    octx.fillRect(X(d.box.x1), Y(d.box.y1) - 20, tw + 8, 20);
    octx.fillStyle = '#fff';
    octx.fillText(label, X(d.box.x1) + 4, Y(d.box.y1) - 5);
  }
}
