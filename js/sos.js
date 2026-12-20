// SOS: বিশ্বস্ত একজনকে মেসেজ (লোকেশনসহ) বা ফোন।
// নিয়ম (CLAUDE.md): বড় বোতাম; মেসেজ/ফোন অ্যাপ আগে থেকে ভরা অবস্থায় খোলে, কিন্তু
// Send/কল ব্যবহারকারী নিজে চাপেন; স্পষ্ট বলা হয় এটি ৯৯৯ নয়। লোকেশন সত্যি না পেলে সেটাই লেখা হয়।
'use strict';

const SOS_KEY = 'sosNumber';
let sosLoc = null;            // { lat, lng } — শুধু আসল GPS ফল
let sosLocState = 'idle';     // idle | searching | ok | fail
let sosOpener = null;         // কোন বোতাম থেকে খোলা হয়েছিল (বন্ধের পর সেখানে ফোকাস)

const cleanNumber = (s) => (s || '').replace(/[^\d+]/g, '');
const validNumber = (n) => /^\+?\d{6,15}$/.test(n);
const sosNumber = () => localStorage.getItem(SOS_KEY) || '';
const isApple = () => /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// ---------- সেটিংস: নম্বর রাখা ----------
$('sos-number').value = sosNumber();
$('btn-sos-save').addEventListener('click', () => {
  const n = cleanNumber($('sos-number').value);
  if (n === '') {
    localStorage.removeItem(SOS_KEY);
    $('sos-save-status').textContent = 'নম্বর মুছে ফেলা হয়েছে।';
    return;
  }
  if (!validNumber(n)) {
    $('sos-save-status').textContent = 'নম্বরটি ঠিক নয়। শুধু অঙ্ক দিন, যেমন 01712345678।';
    return;
  }
  localStorage.setItem(SOS_KEY, n);
  $('sos-number').value = n;
  $('sos-save-status').textContent = `সংরক্ষিত ✅ ${n}`;
});

// কথা চলতে থাকলে শেষ হওয়া পর্যন্ত অপেক্ষা করে বলা (একটির ওপর আরেকটি না বাজে)
async function sayWhenFree(id, maxWaitMs = 8000) {
  const t0 = performance.now();
  while (Sound.isBusy() && performance.now() - t0 < maxWaitMs) await new Promise((r) => setTimeout(r, 150));
  if (sosOpen) Sound.say(id);
}

// ---------- SOS খোলা ----------
async function openSos(ev) {
  sosOpener = ev && ev.currentTarget;
  try { await Sound.unlock(); } catch (e) { /* শব্দ না খুললেও পর্দা চলবে */ }
  sosOpen = true;
  $('sos-screen').hidden = false;
  const n = sosNumber();
  $('sos-contact').textContent = n ? `জরুরি যোগাযোগ: ${n}` : 'জরুরি নম্বর সেট করা নেই — মেসেজ খুললে নিজে নম্বর বেছে নিতে হবে।';
  $('btn-sos-call').hidden = !n;
  $('btn-sos-sms').focus();

  Sound.stopAll();
  Sound.say('sos_open');
  if (!n) sayWhenFree('sos_no_number');
  locate();
}

function locate() {
  if (!('geolocation' in navigator)) { setLoc('fail', 'এই ফোনে লোকেশন সুবিধা নেই।'); return; }
  sosLocState = 'searching';
  $('sos-location').textContent = 'লোকেশন খোঁজা হচ্ছে…';
  navigator.geolocation.getCurrentPosition(
    (p) => {
      sosLoc = { lat: p.coords.latitude, lng: p.coords.longitude };
      setLoc('ok', 'লোকেশন পাওয়া গেছে ✅ — মেসেজে ম্যাপ লিংক যাবে।');
    },
    (e) => {
      const why = { 1: 'অনুমতি দেওয়া হয়নি', 2: 'GPS সংকেত নেই', 3: 'সময় শেষ' }[e.code] || '';
      setLoc('fail', `লোকেশন পাওয়া যায়নি (${why}) — মেসেজে লোকেশন থাকবে না।`);
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
  );
}
function setLoc(state, text) {
  sosLocState = state;
  $('sos-location').textContent = text;
  if (sosOpen) sayWhenFree(state === 'ok' ? 'sos_location_ok' : 'sos_location_fail');
}

// ---------- মেসেজ ----------
function sosMessage() {
  let body = 'জরুরি: আমার সাহায্য দরকার।';
  if (sosLocState === 'ok' && sosLoc) {
    body += ` আমার অবস্থান: https://maps.google.com/?q=${sosLoc.lat.toFixed(6)},${sosLoc.lng.toFixed(6)}`;
  } else if (sosLocState === 'searching') {
    body += ' (লোকেশন এখনো পাওয়া যায়নি)';
  } else {
    body += ' (লোকেশন পাওয়া যায়নি)';
  }
  return body + ' — পথযাত্রা অ্যাপ থেকে';
}
function smsHref() {
  // iPhone: sms:নম্বর&body=…  Android: sms:নম্বর?body=…
  return `sms:${sosNumber()}${isApple() ? '&' : '?'}body=${encodeURIComponent(sosMessage())}`;
}

$('btn-sos-sms').addEventListener('click', () => { window.location.href = smsHref(); });
$('btn-sos-call').addEventListener('click', () => {
  const n = sosNumber();
  if (n) window.location.href = 'tel:' + n;
});
$('btn-sos-close').addEventListener('click', () => {
  sosOpen = false;
  $('sos-screen').hidden = true;
  Sound.stopAll();
  if (sosOpener) sosOpener.focus();
});
$('btn-sos').addEventListener('click', openSos);
$('btn-sos-start').addEventListener('click', openSos);
