// অফলাইন: প্রথমবার খোলার পর অ্যাপ, লাইব্রেরি ও মডেল ফোনে জমা থাকে।
const CACHE = 'pothojatra-v8'; // সংখ্যা বাড়ালে ফোন পুরনো জমা ফাইল (মডেল, অডিও) ফেলে নতুন নেয়
const CORE = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest', 'icon.svg',
  'fonts/noto-sans-bengali-bengali.woff2', 'fonts/noto-sans-bengali-latin.woff2',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
  'js/phrases.js', 'js/thresholds.js', 'js/learn.js', 'js/engine.js', 'js/audio.js', 'js/app.js', 'js/sos.js', 'js/safety.js', 'js/practice.js', 'js/feedback.js',
  'vendor/tf.min.js', 'vendor/coco-ssd.min.js',
  'models/coco-ssd/model.json',
  'models/coco-ssd/group1-shard1of5', 'models/coco-ssd/group1-shard2of5',
  'models/coco-ssd/group1-shard3of5', 'models/coco-ssd/group1-shard4of5',
  'models/coco-ssd/group1-shard5of5',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// ছোট অ্যাপ ফাইল (html/js/css): আগে নেটওয়ার্ক, না পেলে জমা — যাতে আপডেট সাথে সাথে দেখা যায়।
// বড় ফাইল (মডেল, লাইব্রেরি, অডিও): আগে জমা, না থাকলে নেটওয়ার্ক।
// শুধু সফল উত্তর জমা রাখা হয় (404 নয়)।
function save(req, res) {
  if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
  return res;
}
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  const small = req.mode === 'navigate' || /\/(js|css)\/|\.html$|\.webmanifest$|\/$/.test(url.pathname);
  if (small) {
    e.respondWith(fetch(req).then((res) => save(req, res))
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html'))));
  } else {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => save(req, res))));
  }
});
