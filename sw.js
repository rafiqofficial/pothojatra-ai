// অফলাইন: প্রথমবার খোলার পর অ্যাপ, লাইব্রেরি, মডেল আর সব কথা ফোনে জমা থাকে।
importScripts('js/clips.js?v=21');               // সংখ্যাটা APP-এর সাথে বাড়ান, নইলে পুরনো তালিকা থেকে যেতে পারে
const APP = 'pothojatra-v21';                     // অ্যাপের ফাইল বদলালে সংখ্যা বাড়ান
const HEAVY = 'pothojatra-heavy-v1';              // লাইব্রেরি: অ্যাপ আপডেটে আবার নামে না
const OURS = 'pothojatra-ours-v7';                // নিজেদের শেখানো মডেল (~১২ MB): নতুন করে শেখালে সংখ্যা বাড়ান
const SPEECH = 'pothojatra-speech-v6';            // কথার ক্লিপ: অডিও নতুন করে বানালে সংখ্যা বাড়ান
const VOICEPACK = 'pothojatra-voicepack-v1';      // প্রশ্ন শোনার প্যাক, js/ask.js নামায়
const KEEP = [APP, HEAVY, OURS, SPEECH, VOICEPACK];
const APP_FILES = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest', 'icon.svg',
  'fonts/hind-siliguri-bengali-600.woff2', 'fonts/hind-siliguri-bengali-700.woff2', 'fonts/hind-siliguri-latin-600.woff2', 'fonts/hind-siliguri-latin-700.woff2',
  'fonts/galada-bengali.woff2', 'fonts/galada-latin.woff2',
  'fonts/noto-sans-bengali-bengali.woff2', 'fonts/noto-sans-bengali-latin.woff2',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
  ...['phrases', 'clips', 'thresholds', 'learn', 'engine', 'path', 'street', 'money', 'intents', 'listen', 'audio', 'lanes', 'app', 'ask', 'torch', 'watch', 'sos', 'aid', 'act', 'safety', 'map', 'where',
    'practice', 'feedback', 'asr-core', 'voice-worker', 'mic-worklet'].map((f) => `js/${f}.js`),
];
const HEAVY_FILES = ['vendor/tf.min.js', 'map/bd.bin']; // ম্যাপ নতুন করে বানালে HEAVY-র সংখ্যা বাড়ান
const OURS_FILES = OUR_MODELS.flatMap((m) => [`models/${m}/model.json`, `models/${m}/weights-1.bin`]);

// ব্রাউজারের নিজের জমা (HTTP cache) এড়িয়ে সার্ভার থেকে, যাতে নতুন-পুরনো ফাইল মিশে না যায়
const fresh = (f) => new Request(f, { cache: 'reload' });
// আগে থেকে জমা থাকলে আর নামায় না
async function fill(name, files) {
  const c = await caches.open(name);
  const missing = [];
  for (const f of files) if (!(await c.match(f))) missing.push(f);
  await c.addAll(missing.map(fresh));
}
// এই সংস্করণে আর লাগে না এমন ফাইল ফোন থেকে মোছা (জায়গা বাঁচাতে)
async function prune(name, files) {
  const c = await caches.open(name), keep = new Set(files.map((f) => new URL(f, self.location).pathname));
  await Promise.all((await c.keys()).filter((r) => !keep.has(new URL(r.url).pathname)).map((r) => c.delete(r)));
}
async function fillSpeech() {
  const c = await caches.open(SPEECH);
  const files = CLIPS.ai.map((f) => 'audio/ai/' + f);
  for (let i = 0; i < files.length; i += 12) { // একটা ক্লিপ না নামলেও বাকিগুলো জমা হয়
    await Promise.all(files.slice(i, i + 12).map(async (f) => { if (await c.match(f)) return;
      const res = await fetch(`${f}?v=${SPEECH.split('-v')[1]}`, { cache: 'reload' }).catch(() => null); // ?v: ব্রাউজারে জমা পুরনো কণ্ঠ যেন না আসে
      if (res && res.ok) await c.put(f, res);
    }));
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil(Promise.all([caches.open(APP).then((c) => c.addAll(APP_FILES.map(fresh))), fill(HEAVY, HEAVY_FILES), fill(OURS, OURS_FILES), fillSpeech()])
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k))))
      .then(() => prune(HEAVY, HEAVY_FILES)).then(() => prune(SPEECH, CLIPS.ai.map((f) => 'audio/ai/' + f)))
      .then(() => self.clients.claim())
  );
});

// ছোট অ্যাপ ফাইল (html/js/css): আগে নেটওয়ার্ক, না পেলে জমা, যাতে আপডেট সাথে সাথে দেখা যায়।
// বড় ফাইল (মডেল, লাইব্রেরি, অডিও): আগে জমা, না থাকলে নেটওয়ার্ক। শুধু সফল উত্তর জমা হয়।
const cacheFor = (path) => (/\/audio\/ai\//.test(path) ? SPEECH : /\/(vendor|map)\//.test(path) ? HEAVY
  : /\/models\/(street|general|taka)\//.test(path) ? OURS : APP);
function save(req, res) {
  if (res.ok && res.status === 200) {
    const copy = res.clone();
    caches.open(cacheFor(new URL(req.url).pathname)).then((c) => c.put(req, copy));
  }
  return res;
}
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.cache === 'no-store') return; // ask.js নিজে নামায় ও জমা রাখে
  const small = req.mode === 'navigate' || /\/(js|css)\/|\.html$|\.webmanifest$|\/$/.test(url.pathname);
  if (small) {
    // no-cache: বদলেছে কি না সার্ভারকে জিজ্ঞেস করা, না বদলালে আবার নামে না
    e.respondWith((req.mode === 'navigate' ? fetch(req) : fetch(req.url, { cache: 'no-cache' })).then((res) => save(req, res))
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
  } else {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => save(req, res))));
  }
});
