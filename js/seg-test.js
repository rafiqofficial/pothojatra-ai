// DeepLab ADE20K পরীক্ষা: ফোনে কত দ্রুত চলে, আর দেয়াল/দরজা/মেঝে চিনতে পারে কিনা।
// শুধু মাপার জন্য — কিছু বলে না। সব সংখ্যা আসল মাপ।
// মডেল: TF Hub-এর deeplab/ade20k (quantized 2 byte), রিপোর ভেতরে রাখা (কোনো CDN নয়)।
'use strict';

const $ = (id) => document.getElementById(id);
const video = $('video');
const canvas = $('seg');
const cctx = canvas.getContext('2d');

// ADE20K-এর ১৫১টি শ্রেণি (০ = পটভূমি)
const LABELS = ["background","wall","building","sky","floor","tree","ceiling","road","bed","windowpane","grass","cabinet","sidewalk","person","earth","door","table","mountain","plant","curtain","chair","car","water","painting","sofa","shelf","house","sea","mirror","rug","field","armchair","seat","fence","desk","rock","wardrobe","lamp","bathtub","railing","cushion","base","box","column","signboard","chest","counter","sand","sink","skyscraper","fireplace","refrigerator","grandstand","path","stairs","runway","case","pool","pillow","screen","stairway","river","bridge","bookcase","blind","coffee","toilet","flower","book","hill","bench","countertop","stove","palm","kitchen","computer","swivel","boat","bar","arcade","hovel","bus","towel","light","truck","tower","chandelier","awning","streetlight","booth","television","airplane","dirt","apparel","pole","land","bannister","escalator","ottoman","bottle","buffet","poster","stage","van","ship","fountain","conveyer","canopy","washer","plaything","swimming","stool","barrel","basket","waterfall","tent","bag","minibike","cradle","oven","ball","food","step","tank","trade","microwave","pot","animal","bicycle","lake","dishwasher","screen","blanket","sculpture","hood","sconce","vase","traffic","tray","ashcan","fan","pier","screen","plate","monitor","bulletin","shower","radiator","glass","clock","flag"];

const BN = {
  background: 'পটভূমি', wall: 'দেয়াল', building: 'ভবন', sky: 'আকাশ', floor: 'মেঝে', tree: 'গাছ',
  ceiling: 'ছাদ', road: 'রাস্তা', bed: 'খাট', windowpane: 'জানালা', grass: 'ঘাস', cabinet: 'কেবিনেট',
  sidewalk: 'ফুটপাত', person: 'মানুষ', earth: 'মাটি', door: 'দরজা', table: 'টেবিল', plant: 'গাছপালা',
  curtain: 'পর্দা', chair: 'চেয়ার', car: 'গাড়ি', sofa: 'সোফা', shelf: 'তাক', house: 'বাড়ি',
  rug: 'কার্পেট', fence: 'বেড়া', desk: 'ডেস্ক', wardrobe: 'আলমারি', railing: 'রেলিং', box: 'বাক্স',
  column: 'স্তম্ভ', signboard: 'সাইনবোর্ড', path: 'পথ', stairs: 'সিঁড়ি', stairway: 'সিঁড়ি',
  step: 'ধাপ', pole: 'খুঁটি', streetlight: 'ল্যাম্পপোস্ট', bus: 'বাস', truck: 'ট্রাক', van: 'ভ্যান',
  minibike: 'মোটরসাইকেল', bicycle: 'সাইকেল', refrigerator: 'ফ্রিজ', toilet: 'টয়লেট', ashcan: 'ডাস্টবিন',
  bench: 'বেঞ্চ', painting: 'ছবি', mirror: 'আয়না', lamp: 'বাতি', sink: 'বেসিন', armchair: 'চেয়ার',
};

// রঙ: গুরুত্বপূর্ণ শ্রেণি উজ্জ্বল, বাকিগুলো হালকা ধূসর
const COLOR = new Uint8Array(LABELS.length * 4);
function setColor(names, r, g, b, a = 150) {
  for (const n of names) { const i = LABELS.indexOf(n); COLOR.set([r, g, b, a], i * 4); }
}
for (let i = 1; i < LABELS.length; i++) COLOR.set([150, 150, 150, 70], i * 4);
setColor(['background'], 0, 0, 0, 0);
setColor(['wall'], 255, 64, 64);
setColor(['door'], 255, 159, 26);
setColor(['floor', 'rug'], 60, 255, 60);
setColor(['road'], 127, 167, 255);
setColor(['sidewalk', 'path'], 0, 229, 255);
setColor(['stairs', 'stairway', 'step'], 255, 64, 255);
setColor(['person'], 255, 255, 64);
setColor(['building', 'fence', 'pole', 'column', 'house', 'railing'], 176, 124, 255);

const SIZES = [257, 385, 513];
let size = 257;
let model = null;
let running = false;
let overlayOn = true;
const times = [];  // শেষ ১ সেকেন্ডের ফ্রেম শেষের সময়
const msList = []; // শেষ ২০টি ফ্রেমের ms

const nameOf = (i) => (BN[LABELS[i]] ? `${BN[LABELS[i]]} (${LABELS[i]})` : LABELS[i]);

// ---------- মডেল লোড ----------
(async () => {
  try {
    await tf.ready();
    model = await tf.loadGraphModel('models/deeplab-ade20k/model.json');
    // গরম করা (প্রথম চালানো ধীর হয়)
    const t0 = performance.now();
    const warm = tf.zeros([1, size, size, 3], 'int32');
    const out = model.execute(warm);
    await out.data();
    tf.dispose([warm, out]);
    $('status').textContent = `মডেল প্রস্তুত ✅ (ব্যাকএন্ড: ${tf.getBackend()}, প্রথম চালাতে ${Math.round(performance.now() - t0)}ms)`;
    $('btn-start').disabled = false;
  } catch (e) {
    $('status').textContent = 'মডেল লোড হয়নি ❌ ' + (e && e.message ? e.message : e);
  }
})();

$('btn-size').addEventListener('click', () => {
  size = SIZES[(SIZES.indexOf(size) + 1) % SIZES.length];
  $('btn-size').textContent = 'ইনপুট সাইজ: ' + size;
  times.length = 0; msList.length = 0; // নতুন সাইজের মাপ আলাদা
});
$('btn-overlay').addEventListener('click', () => {
  overlayOn = !overlayOn;
  $('btn-overlay').textContent = 'রঙ: ' + (overlayOn ? 'দেখান' : 'লুকান');
  if (!overlayOn) cctx.clearRect(0, 0, canvas.width, canvas.height);
});

$('btn-start').addEventListener('click', async () => {
  if (running) {
    running = false;
    const s = video.srcObject; if (s) s.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
    $('btn-start').textContent = 'ক্যামেরা চালু করুন';
    return;
  }
  try {
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false,
    });
    await video.play();
    if (!video.videoWidth) await new Promise((r) => video.addEventListener('loadedmetadata', r, { once: true }));
  } catch (e) {
    $('status').textContent = 'ক্যামেরা চালু হয়নি ❌ ' + (e.name || '') + ' ' + (e.message || '');
    return;
  }
  running = true;
  $('btn-start').textContent = 'থামান';
  loop();
});

async function loop() {
  while (running) {
    if (video.readyState < 2) { await new Promise((r) => setTimeout(r, 100)); continue; }
    const t0 = performance.now();
    const vw = video.videoWidth, vh = video.videoHeight;
    const sc = size / Math.max(vw, vh);
    const h = Math.round(vh * sc), w = Math.round(vw * sc);
    const input = tf.tidy(() =>
      tf.image.resizeBilinear(tf.browser.fromPixels(video), [h, w]).toInt().expandDims(0));
    let out, labels;
    try {
      out = model.execute(input);
      labels = await out.data(); // [h*w] শ্রেণি নম্বর
    } catch (e) {
      $('status').textContent = 'চালাতে সমস্যা ❌ ' + (e.message || e);
      tf.dispose([input, out]);
      running = false;
      break;
    }
    const oh = out.shape[out.shape.length - 2], ow = out.shape[out.shape.length - 1];
    tf.dispose([input, out]);
    const now = performance.now();
    msList.push(now - t0); if (msList.length > 20) msList.shift();
    times.push(now); while (times.length && now - times[0] > 1000) times.shift();

    if (overlayOn) draw(labels, ow, oh);
    report(labels, ow, oh, w, h);
    await new Promise((r) => requestAnimationFrame(r));
  }
}

function draw(labels, w, h) {
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const img = cctx.createImageData(w, h);
  for (let i = 0; i < labels.length; i++) img.data.set(COLOR.subarray(labels[i] * 4, labels[i] * 4 + 4), i * 4);
  cctx.putImageData(img, 0, 0);
}

// পুরো ছবি আর "সামনে নিচে" এলাকায় কোন শ্রেণি কত ভাগ
function report(labels, w, h, iw, ih) {
  const all = new Map(), front = new Map();
  let frontN = 0;
  const x1 = Math.floor(w / 3), x2 = Math.ceil(2 * w / 3), y1 = Math.floor(h / 2);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = labels[y * w + x];
      all.set(c, (all.get(c) || 0) + 1);
      if (x >= x1 && x < x2 && y >= y1) { front.set(c, (front.get(c) || 0) + 1); frontN++; }
    }
  }
  const top = (m, n, k) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, k)
    .map(([c, v]) => `  ${nameOf(c)}: ${Math.round(100 * v / n)}%`).join('\n');
  const avg = msList.reduce((a, b) => a + b, 0) / (msList.length || 1);
  $('stats').textContent =
    `FPS ${times.length} | প্রতি ফ্রেম গড় ${Math.round(avg)}ms, সর্বোচ্চ ${Math.round(Math.max(0, ...msList))}ms\n` +
    `ইনপুট ${iw}×${ih} → ফল ${w}×${h} | ${tf.getBackend()} | tensor ${tf.memory().numTensors}`;
  $('classes').textContent =
    `সামনে নিচে (হাঁটার জায়গা):\n${top(front, frontN, 4)}\n\nপুরো ছবি:\n${top(all, w * h, 6)}`;
}
