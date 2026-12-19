// পথযাত্রা AI — প্রোটোটাইপ v1: ক্যামেরা → COCO-SSD → সিদ্ধান্ত ইঞ্জিন → অডিও
'use strict';

const $ = (id) => document.getElementById(id);
const video = $('video');
const overlay = $('overlay');
const octx = overlay.getContext('2d');

const VERB_ORDER = ['low', 'normal', 'high'];
const VERB_BN = { low: 'কম', normal: 'স্বাভাবিক', high: 'বেশি' };

let model = null;
let modelError = null;
let running = false;
let debugOn = false;
let wakeLock = null;
let verbosity = localStorage.getItem('verbosity') || 'normal';
if (!VERB_ORDER.includes(verbosity)) verbosity = 'normal';
let clipInfo = { found: 0, total: Object.keys(PHRASES).length };
let fps = 0;

const engine = createEngine({
  say: (id, opts) => {
    Sound.say(id, opts);
    $('last-msg').textContent = (opts && opts.danger ? '⚠️ ' : '') + PHRASES[id].text;
  },
  isBusy: () => Sound.isBusy(),
});
engine.setVerbosity(verbosity);
$('btn-verbosity').textContent = 'কথার মাত্রা: ' + VERB_BN[verbosity];

// ---------- অফলাইনের জন্য service worker ----------
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW নিবন্ধন হয়নি', e));
}

// ---------- মডেল লোড (রিপোর ভেতর থেকে, কোনো CDN নয়) ----------
(async function loadModel() {
  try {
    await tf.ready();
    model = await cocoSsd.load({ base: 'lite_mobilenet_v2', modelUrl: 'models/coco-ssd/model.json' });
    // প্রথম অনুমান ধীর হয় — একবার ফাঁকা ছবিতে চালিয়ে গরম করে রাখি
    const warm = tf.zeros([300, 300, 3], 'int32');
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
  // প্রথম ট্যাপে অডিও খোলা (ব্রাউজারের নিয়ম)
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
  engine.reset();
  Sound.say('app_started');
  running = true;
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
  $('start-screen').hidden = false;
  $('btn-start').disabled = false;
});

// ---------- কথার মাত্রা ----------
$('btn-verbosity').addEventListener('click', () => {
  verbosity = VERB_ORDER[(VERB_ORDER.indexOf(verbosity) + 1) % VERB_ORDER.length];
  localStorage.setItem('verbosity', verbosity);
  engine.setVerbosity(verbosity);
  $('btn-verbosity').textContent = 'কথার মাত্রা: ' + VERB_BN[verbosity];
  Sound.stopAll();
  Sound.say('verbosity_' + verbosity);
});

// ---------- ডিবাগ ----------
$('btn-debug').addEventListener('click', () => {
  debugOn = !debugOn;
  overlay.hidden = !debugOn;
  $('debug-panel').hidden = !debugOn;
  $('btn-debug').textContent = debugOn ? 'ডিবাগ লুকান' : 'ডিবাগ দেখান';
  if (!debugOn) octx.clearRect(0, 0, overlay.width, overlay.height);
});

// ---------- Wake Lock ----------
async function requestWakeLock() {
  if (!('wakeLock' in navigator)) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => {
  if (running && document.visibilityState === 'visible') requestWakeLock();
});

// ---------- মূল লুপ ----------
async function loop() {
  let last = performance.now();
  while (running) {
    if (document.visibilityState !== 'visible' || video.readyState < 2) {
      await new Promise((r) => setTimeout(r, 200));
      continue;
    }
    let preds = [];
    try {
      preds = await model.detect(video, 20, 0.5);
    } catch (e) {
      console.warn('detect error', e);
      await new Promise((r) => setTimeout(r, 300));
      continue;
    }
    if (!running) break;
    const vw = video.videoWidth, vh = video.videoHeight;
    const dets = preds.map((p) => ({
      cls: p.class,
      score: p.score,
      box: { x1: p.bbox[0] / vw, y1: p.bbox[1] / vh, x2: (p.bbox[0] + p.bbox[2]) / vw, y2: (p.bbox[1] + p.bbox[3]) / vh },
    }));
    const now = performance.now();
    const res = engine.update(dets, now);
    fps = fps * 0.8 + (1000 / Math.max(1, now - last)) * 0.2;
    last = now;
    if (debugOn) drawDebug(dets, res);
    await new Promise((r) => requestAnimationFrame(r));
  }
}

// ---------- ডিবাগ আঁকা (শুধু আসল সনাক্তকরণ) ----------
function drawDebug(dets, res) {
  const W = overlay.clientWidth, H = overlay.clientHeight, dpr = window.devicePixelRatio || 1;
  if (overlay.width !== W * dpr || overlay.height !== H * dpr) { overlay.width = W * dpr; overlay.height = H * dpr; }
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  octx.clearRect(0, 0, W, H);
  // object-fit: cover — ভিডিও কীভাবে পর্দায় বসেছে তা হিসাব
  const vw = video.videoWidth, vh = video.videoHeight;
  const sc = Math.max(W / vw, H / vh);
  const dw = vw * sc, dh = vh * sc, ox = (W - dw) / 2, oy = (H - dh) / 2;
  const X = (x) => ox + x * dw, Y = (y) => oy + y * dh;

  // হাঁটার পথ
  octx.strokeStyle = 'rgba(0,229,255,0.8)';
  octx.lineWidth = 2;
  octx.setLineDash([10, 8]);
  octx.beginPath();
  octx.moveTo(X(ENGINE_CFG.corridorLeft), 0); octx.lineTo(X(ENGINE_CFG.corridorLeft), H);
  octx.moveTo(X(ENGINE_CFG.corridorRight), 0); octx.lineTo(X(ENGINE_CFG.corridorRight), H);
  octx.stroke();
  octx.setLineDash([]);

  octx.font = 'bold 16px sans-serif';
  for (const d of dets) {
    const corr = inCorridor(d.box);
    const zone = zoneOf(d.box);
    octx.strokeStyle = corr ? (zone === 'near' ? '#ff3b3b' : '#ffd400') : '#888';
    octx.lineWidth = 3;
    octx.strokeRect(X(d.box.x1), Y(d.box.y1), (d.box.x2 - d.box.x1) * dw, (d.box.y2 - d.box.y1) * dh);
    const label = `${d.cls} ${Math.round(d.score * 100)}% ${ZONES[zone]}${corr ? '' : ' (পথের বাইরে)'}`;
    const tw = octx.measureText(label).width;
    octx.fillStyle = 'rgba(0,0,0,0.7)';
    octx.fillRect(X(d.box.x1), Y(d.box.y1) - 20, tw + 8, 20);
    octx.fillStyle = '#fff';
    octx.fillText(label, X(d.box.x1) + 4, Y(d.box.y1) - 5);
  }

  $('debug-panel').textContent =
    `গতি: ${fps.toFixed(1)} ফ্রেম/সেকেন্ড | ব্যাকএন্ড: ${tf.getBackend()}\n` +
    `সনাক্ত: ${dets.length} | মানুষ: ${res.people} | ভিড়: ${res.crowd}\n` +
    `স্থির অবস্থা: ${res.stableKey || '-'}\n` +
    `রেকর্ড করা ক্লিপ: ${clipInfo.found}/${clipInfo.total} (বাকিগুলো যন্ত্রের কণ্ঠে)\n` +
    `কণ্ঠ: ${Sound.voiceInfo()}`;
}
