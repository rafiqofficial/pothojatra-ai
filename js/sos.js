// SOS: ১–৩ জন বিশ্বস্ত মানুষ (নাম + নম্বর), শুধু এই ফোনে (localStorage), কোথাও পাঠানো হয় না।
// SOS চাপলে: লোকেশন খোঁজা + ভয়েস, তারপর প্রথম জনের কাছে মেসেজ অ্যাপ নিজে খোলে —
// বার্তা আর লোকেশন লেখা থাকে, ব্যবহারকারী শুধু Send চাপেন।
// নিয়ম (CLAUDE.md): Send/কল ব্যবহারকারী নিজে চাপেন; স্পষ্ট বলা হয় এটি ৯৯৯ নয়;
// লোকেশন সত্যি না পেলে সেটাই লেখা হয় (কখনো বানানো লোকেশন নয়)।
'use strict';

const CONTACTS_KEY = 'sosContacts';
const MAX_CONTACTS = 3;
const LOC_WAIT_MS = 5000;       // SOS-এ লোকেশনের জন্য সর্বোচ্চ অপেক্ষা
const LOC_MAX_AGE_MS = 120000;  // এর চেয়ে নতুন পুরনো লোকেশন থাকলে সাথে সাথে ব্যবহার
const LOC_OLD_MS = 20 * 60000;  // নতুন না পেলে এত পুরনো পর্যন্ত চলে, বার্তায় কত মিনিট আগের সেটা লেখা থাকে

// পরীক্ষার সময় বদলানো যায় এমন একটি জায়গা (আসল ব্যবহারে লিংক খোলে)
const SOS = { openUrl: (url) => { window.location.href = url; } };

const cleanNumber = (s) => (s || '').replace(/[^\d+]/g, '');
const validNumber = (n) => /^\+?\d{6,15}$/.test(n);
const isApple = () => /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// ---------- সংরক্ষণ ----------
function loadContacts() {
  try {
    const list = JSON.parse(localStorage.getItem(CONTACTS_KEY) || '[]');
    if (Array.isArray(list)) return list.filter((c) => c && validNumber(c.number)).slice(0, MAX_CONTACTS);
  } catch (e) { /* ভাঙা তথ্য — খালি ধরি */ }
  return [];
}
function saveContacts(list) { localStorage.setItem(CONTACTS_KEY, JSON.stringify(list.slice(0, MAX_CONTACTS))); }
// আগের সংস্করণের একটি নম্বর থাকলে নতুন তালিকায় আনা
(function migrate() {
  const old = localStorage.getItem('sosNumber');
  if (old && loadContacts().length === 0 && validNumber(old)) saveContacts([{ name: 'জরুরি যোগাযোগ', number: old }]);
  localStorage.removeItem('sosNumber');
})();

// ---------- সেটিংস: যোগ / বদল / মুছে ফেলা ----------
let editIndex = -1;

function renderContacts() {
  const list = loadContacts();
  const ol = $('contact-list');
  ol.innerHTML = '';
  list.forEach((c, i) => {
    const li = document.createElement('li');
    const who = document.createElement('div');
    who.className = 'who';
    who.textContent = `${c.name}, ${c.number}${i === 0 ? ' (SOS প্রথমে এখানে)' : ''}`;
    li.appendChild(who);
    const row = document.createElement('div');
    row.className = 'btns';
    const mk = (text, aria, fn) => {
      const b = document.createElement('button');
      b.className = 'pill';
      b.textContent = text;
      b.setAttribute('aria-label', aria);
      b.addEventListener('click', fn);
      row.appendChild(b);
    };
    mk('বদলান', `${c.name}-এর নম্বর বদলান`, () => startEdit(i));
    mk('মুছুন', `${c.name}-এর নম্বর মুছে ফেলুন`, () => removeContact(i));
    if (i > 0) mk('প্রথমে আনুন', `${c.name}-কে প্রথমে আনুন, SOS মেসেজ তাঁর কাছে যাবে`, () => makeFirst(i));
    li.appendChild(row);
    ol.appendChild(li);
  });
  const full = list.length >= MAX_CONTACTS && editIndex < 0;
  $('contact-form').hidden = full;
  $('contact-full').hidden = !full;
  const btnText = editIndex >= 0 ? 'বদল সংরক্ষণ করুন' : 'নম্বর যোগ করুন';
  $('btn-contact-save').textContent = btnText;
  $('btn-contact-save').setAttribute('aria-label', btnText);
  $('btn-contact-cancel').hidden = editIndex < 0;
}

function startEdit(i) {
  const c = loadContacts()[i];
  editIndex = i;
  $('contact-name').value = c.name;
  $('contact-number').value = c.number;
  $('contact-status').textContent = `${c.name}-এর তথ্য বদলাচ্ছেন।`;
  renderContacts();
  $('contact-name').focus();
}
function cancelEdit() {
  editIndex = -1;
  $('contact-name').value = '';
  $('contact-number').value = '';
  $('contact-status').textContent = '';
  renderContacts();
}
function removeContact(i) {
  const list = loadContacts();
  const [gone] = list.splice(i, 1);
  saveContacts(list);
  if (editIndex === i) editIndex = -1;
  $('contact-status').textContent = `${gone.name}-এর নম্বর মুছে ফেলা হয়েছে।`;
  renderContacts();
}
function makeFirst(i) {
  const list = loadContacts();
  const [c] = list.splice(i, 1);
  list.unshift(c);
  saveContacts(list);
  $('contact-status').textContent = `${c.name} এখন প্রথমে, SOS মেসেজ তাঁর কাছে যাবে।`;
  renderContacts();
}
$('btn-contact-save').addEventListener('click', () => {
  const name = $('contact-name').value.trim();
  const number = cleanNumber($('contact-number').value);
  if (!name) { $('contact-status').textContent = 'নাম লিখুন (যেমন: মা)।'; $('contact-name').focus(); return; }
  if (!validNumber(number)) { $('contact-status').textContent = 'নম্বরটি ঠিক নয়। শুধু অঙ্ক দিন, যেমন 01712345678।'; $('contact-number').focus(); return; }
  const list = loadContacts();
  if (editIndex >= 0) list[editIndex] = { name, number };
  else if (list.length < MAX_CONTACTS) list.push({ name, number });
  saveContacts(list);
  $('contact-status').textContent = `সংরক্ষিত: ${name}, ${number}`;
  editIndex = -1;
  $('contact-name').value = '';
  $('contact-number').value = '';
  renderContacts();
});
$('btn-contact-cancel').addEventListener('click', cancelEdit);
renderContacts();

// ---------- লোকেশন (শুধু আসল GPS) ----------
let lastFix = null; // { lat, lng, acc, at }
let locDenied = null;  // true: ফোন লোকেশনের অনুমতি দেয়নি, false: দিয়েছে, null: এখনো জানা নেই (js/where.js সেটিংসে দেখায়)
function noteFix(p) { lastFix = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, at: Date.now() }; locDenied = false; return lastFix; }
function getLocation(waitMs) {
  return new Promise((resolve) => {
    if (lastFix && Date.now() - lastFix.at < LOC_MAX_AGE_MS) return resolve({ ok: true, fix: lastFix });
    if (!('geolocation' in navigator)) return resolve({ ok: false, why: 'এই ফোনে লোকেশন সুবিধা নেই' });
    let done = false;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    // নতুন লোকেশন না পেলে একটু আগেরটাই, কিছু না পাঠানোর চেয়ে ভালো
    const fail = (why, denied = false) => finish(!denied && lastFix && Date.now() - lastFix.at < LOC_OLD_MS ? { ok: true, fix: lastFix } : { ok: false, why, denied });
    setTimeout(() => fail('সময় শেষ'), waitMs);
    navigator.geolocation.getCurrentPosition(
      (p) => finish({ ok: true, fix: noteFix(p) }),
      (e) => {
        if (e.code === 1) { locDenied = true; fail('অনুমতি দেওয়া হয়নি', true); return; }
        // ঘরের ভেতর সূক্ষ্ম GPS না পেলে মোটামুটি লোকেশন (মোবাইল টাওয়ার, Wi-Fi)
        navigator.geolocation.getCurrentPosition((p) => finish({ ok: true, fix: noteFix(p) }), () => fail(e.code === 2 ? 'GPS সংকেত নেই' : 'সময় শেষ'), { enableHighAccuracy: false, timeout: waitMs, maximumAge: LOC_MAX_AGE_MS });
      },
      { enableHighAccuracy: true, timeout: waitMs * 0.6, maximumAge: LOC_MAX_AGE_MS }
    );
  });
}
// নিরাপত্তা চেক ডাকার সময়ই লোকেশন খোঁজা শুরু, যাতে অ্যালার্ম বাজলে মেসেজ তৈরি থাকে
function warmLocation() { if (loadContacts().length) getLocation(20000); }
// অ্যাপ শুরু হলে js/where.js লোকেশন নিতে থাকে (অনুমতিও তখন চাওয়া হয়), তাই SOS আর "লোকেশন পাঠাও" দ্রুত হয়

// ---------- মেসেজ ও লিংক ----------
// calm=true: শুধু লোকেশন জানানো, বিপদ নয়
function sosMessage(loc, calm) {
  let body = calm ? 'আমি এখন এখানে আছি।' : 'জরুরি: আমার সাহায্য দরকার।';
  const bn = (n) => Math.round(n).toLocaleString('bn-BD'), old = loc.ok ? (Date.now() - loc.fix.at) / 60000 : 0;
  body += loc.ok
    ? ` আমার অবস্থান: https://maps.google.com/?q=${loc.fix.lat.toFixed(6)},${loc.fix.lng.toFixed(6)}`
      + (old >= 3 ? ` (${bn(old)} মিনিট আগের)` : '') + (loc.fix.acc > 150 ? ' (কাছাকাছি জায়গা, একদম ঠিক নাও হতে পারে)' : '')
    : ' (লোকেশন পাওয়া যায়নি)';
  return body + ' (পথযাত্রা অ্যাপ থেকে)';
}
// iPhone: sms:নম্বর&body=…   Android: sms:নম্বর?body=…
const smsHref = (number, body) => `sms:${number}${isApple() ? '&' : '?'}body=${encodeURIComponent(body)}`;
const telHref = (number) => 'tel:' + number;
// WhatsApp চ্যাট খোলে, বার্তা লেখা থাকে; Send নিজে চাপতে হয়। দেশের কোডসহ নম্বর লাগে (01… → 8801…)।
const waHref = (number, body) =>
  `https://wa.me/${number.replace(/^\+/, '').replace(/^0(?=1\d{9}$)/, '880')}?text=${encodeURIComponent(body)}`;

// ---------- SOS ----------
let sosOpener = null;
let sosToken = 0;

async function waitQuiet(maxMs) {
  const t0 = performance.now();
  while (Sound.isBusy() && performance.now() - t0 < maxMs) await new Promise((r) => setTimeout(r, 120));
}

// opts.autoOpen=false: মেসেজ অ্যাপ নিজে খোলে না, শুধু তৈরি থাকে (অ্যালার্মের সময়, যাতে অ্যালার্ম না থামে)
// opts.alarm=true: নিরাপত্তা চেকের অ্যালার্ম — "অ্যালার্ম বন্ধ" বোতাম দেখায়, নিজে কথা বলে না
async function openSos(ev, opts = {}) {
  const autoOpen = opts.autoOpen !== false;
  const token = ++sosToken;
  sosOpener = (ev && ev.currentTarget) || document.activeElement;
  try { await Sound.unlock(); } catch (e) { /* শব্দ না খুললেও পর্দা চলবে */ }
  sosOpen = true;
  Sound.stopAll();
  $('sos-screen').hidden = false;
  $('btn-alarm-stop').hidden = !opts.alarm;
  $('alarm-banner').hidden = !opts.alarm;
  $('sos-title').textContent = opts.calm ? 'লোকেশন পাঠান' : 'SOS';

  const contacts = loadContacts();
  // প্রত্যেকের জন্য সত্যিকারের ফোন-লিংক (iPhone Safari-তে সবচেয়ে নির্ভরযোগ্য)
  const calls = $('sos-calls');
  calls.innerHTML = '';
  const link = (cls, href, text, aria) => {
    const a = document.createElement('a');
    a.className = cls; a.href = href; a.textContent = text;
    a.setAttribute('aria-label', aria);
    return a;
  };
  contacts.forEach((c) => calls.appendChild(link('pill', telHref(c.number), `ফোন করুন: ${c.name}`, `${c.name}-কে ফোন করুন`)));

  const sms = $('sos-sms');
  if (!contacts.length) {
    sms.hidden = true;
    $('sos-state').textContent = 'জরুরি নম্বর সেট করা নেই। কাউকে দিয়ে সেটিংসে নম্বর যোগ করান।';
    $('sos-location').textContent = '';
    $('btn-sos-close').focus();
    if (!opts.alarm) Sound.say('sos_no_contact');
    return;
  }

  const first = contacts[0];
  $('sos-state').textContent = `${first.name}-এর জন্য মেসেজ তৈরি হচ্ছে…`;
  $('sos-location').textContent = 'লোকেশন খোঁজা হচ্ছে…';
  sms.hidden = true;
  if (!opts.alarm) Sound.say(opts.calm ? 'loc_ready' : 'sos_ready');

  // লোকেশন আর ভয়েস একসাথে; দুটো শেষ হলে মেসেজ খোলা
  const loc = await getLocation(LOC_WAIT_MS);
  if (token !== sosToken || !sosOpen) return; // এর মধ্যে বাতিল হয়েছে
  $('sos-location').textContent = loc.ok
    ? 'লোকেশন পাওয়া গেছে, মেসেজে ম্যাপ লিংক আছে।'
    : `লোকেশন পাওয়া যায়নি (${loc.why}), মেসেজে লোকেশন নেই।`;
  const body = sosMessage(loc, opts.calm);
  contacts.forEach((c) => calls.appendChild(link('pill ghost', waHref(c.number, body), `WhatsApp: ${c.name}`, `${c.name}-এর WhatsApp-এ মেসেজ খুলুন`)));
  const href = smsHref(first.number, body);
  sms.href = href;
  sms.textContent = `মেসেজ আবার খুলুন: ${first.name}`;
  sms.setAttribute('aria-label', `${first.name}-এর জন্য মেসেজ আবার খুলুন`);
  sms.hidden = false;
  if (!autoOpen) {
    $('sos-state').textContent = `${first.name}-এর মেসেজ তৈরি। পাঠাতে লাল "মেসেজ খুলুন" চাপুন, তারপর Send।`;
    sms.textContent = `মেসেজ খুলুন: ${first.name}`;
    sms.setAttribute('aria-label', `${first.name}-এর জন্য মেসেজ খুলুন`);
    return;
  }
  await waitQuiet(6000);
  if (token !== sosToken || !sosOpen) return;
  $('sos-state').textContent = `${first.name}-এর মেসেজ তৈরি। পাঠাতে Send চাপুন। না খুললে লাল "মেসেজ আবার খুলুন" চাপুন।`;
  sms.focus();
  SOS.openUrl(href);
}

function closeSos() {
  if (typeof Safety !== 'undefined') Safety.acknowledge(true);
  sosToken++;
  sosOpen = false;
  $('sos-screen').hidden = true;
  Sound.stopAll();
  if (sosOpener) sosOpener.focus();
}

$('btn-sos-close').addEventListener('click', closeSos);
// এক চাপে সাহায্য সেট করা থাকলে (js/aid.js) সেটাই, নইলে আগের SOS পর্দা
function pressSos(ev) { if (Aid.ready('sos') && loadContacts().length) Act.start('sos'); else openSos(ev); }
$('btn-sos').addEventListener('click', pressSos);
$('btn-sos-start').addEventListener('click', pressSos);
