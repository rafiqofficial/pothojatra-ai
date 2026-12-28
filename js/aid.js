// বিপদে এক কথায় সাহায্য: "সাহায্য লাগবে" বললে Send বা Call বোতাম না খুঁজেই বার্তা, লোকেশন আর কল।
//
// ওয়েব অ্যাপ নিজে SMS পাঠাতে বা কল করতে পারে না (iPhone, Android কোনোটাতেই না)। কিন্তু ফোনের নিজের অটোমেশন পারে, আর
// অ্যাপ সেটাকে ডাকতে পারে। একজন সাহায্যকারী একবার সেট করে দেন, নম্বরটাও সেখানেই বসানো থাকে:
//  iPhone:  Apple-এর Shortcuts। পুরো পর্দার যেকোনো জায়গায় এক ট্যাপ → শর্টকাট চলে → SMS যায়, তারপর কল হয়।
//  Android: MacroDroid-এর Webhook। ট্যাপও লাগে না: ৬ সেকেন্ড সময় (বাদ দিতে ট্যাপ), তারপর অ্যাপ নিজেই ডাকে।
//  সেটআপ না থাকলে, বা Android-এ ইন্টারনেট না থাকলে: পুরো পর্দা চেপে কল (js/act.js)।
// অ্যাপ জানতে পারে না বার্তাটা সত্যিই গেছে কি না, তাই "পাঠানো হয়েছে" কখনো বলা হয় না।
'use strict';

const AID_NAMES = { sos: 'Pothojatra SOS', message: 'Pothojatra Message' };
const HOOK_RE = /^https:\/\/trigger\.macrodroid\.com\/[\w-]{8,}\/[\w-]+\/?$/;

const shortcutHref = (kind, body) => `shortcuts://run-shortcut?name=${encodeURIComponent(AID_NAMES[kind])}&input=text&text=${encodeURIComponent(body)}`;
// লিংকের শেষ অংশই কাজের নাম: …/pothojatra-sos বা …/pothojatra-message। বার্তা যায় msg নামে।
const hookHref = (hook, kind, body) => `${hook.replace(/\/[\w-]+\/?$/, '')}/pothojatra-${kind}?msg=${encodeURIComponent(body)}`;

const Aid = (() => {
  const get = (k) => localStorage.getItem(k) || '';
  const hook = () => (HOOK_RE.test(get('aidHook')) ? get('aidHook') : '');
  const kind = () => (isApple() ? 'shortcut' : 'hook');
  // what: 'sos' (বার্তা + কল) | 'message' (শুধু বার্তা)
  const ready = (what) => (kind() === 'shortcut' ? get(what === 'sos' ? 'aidSos' : 'aidMsg') === '1' : !!hook() && (what === 'sos' || get('aidMsg') === '1'));
  // Android: true মানে ডাকটা ইন্টারনেটে গেছে, বার্তা পৌঁছেছে এমন নয়
  async function fire(what, body) {
    if (navigator.onLine === false) return false;
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 8000);
    try { await fetch(hookHref(hook(), what, body), { mode: 'no-cors', cache: 'no-store', referrerPolicy: 'no-referrer', signal: stop.signal }); return true; }
    catch (e) { return false; } finally { clearTimeout(t); }
  }
  return { ready, kind, fire, hook };
})();

// ---------- সেটিংস ----------
(() => {
  const ios = Aid.kind() === 'shortcut', on = (k) => localStorage.getItem(k) === '1', status = (t) => { $('aid-status').textContent = t; };
  $('aid-ios').hidden = !ios; $('aid-android').hidden = ios;
  $('aid-extra').textContent = ios ? 'বাড়তি সুবিধা: Settings → Accessibility → Touch → Back Tap → Triple Tap → Pothojatra SOS দিলে ফোনের পিঠে তিনবার টোকা দিলেও বার্তা আর কল যাবে, অ্যাপ না খুলেই (তখন লোকেশন থাকবে না)।' : '';
  const show = () => {
    label('btn-aid', Aid.ready('sos') ? 'চালু' : 'বন্ধ', 'এক চাপে বার্তা আর কল: ' + (Aid.ready('sos') ? 'চালু' : 'বন্ধ'));
    label('btn-aid-msg', Aid.ready('message') ? 'চালু' : 'বন্ধ', 'লোকেশন আর মেসেজও Send ছাড়া: ' + (Aid.ready('message') ? 'চালু' : 'বন্ধ'));
    $('aid-msg-hint').hidden = !on('aidMsg');
    $('aid-msg-hint').textContent = ios ? 'এর জন্য আরেকটা শর্টকাট লাগে, নাম হুবহু "Pothojatra Message": শুধু Send Message, লেখার ঘরে Shortcut Input, Show Compose Sheet বন্ধ।'
      : 'এর জন্য MacroDroid-এ আরেকটা ম্যাক্রো লাগে, Webhook-এর নাম "pothojatra-message": শুধু Send SMS।';
  };
  const first = () => loadContacts()[0];
  $('btn-aid').addEventListener('click', () => {
    if (!first()) { status('আগে উপরে জরুরি নম্বর যোগ করুন।'); return; }
    if (ios) localStorage.setItem('aidSos', on('aidSos') ? '' : '1');
    else if (Aid.hook()) { localStorage.removeItem('aidHook'); $('aid-hook').value = ''; }
    else { status('আগে MacroDroid-এর লিংক বসান।'); $('aid-hook').focus(); return; }
    status(Aid.ready('sos') ? 'চালু হলো। এবার একবার পরীক্ষা করুন।' : 'বন্ধ হলো।'); show();
  });
  $('btn-aid-msg').addEventListener('click', () => {
    if (!on('aidMsg') && !Aid.ready('sos')) { status('আগে উপরেরটা চালু করুন।'); return; }
    localStorage.setItem('aidMsg', on('aidMsg') ? '' : '1'); status(''); show();
  });
  $('aid-hook').value = Aid.hook();
  $('aid-hook').addEventListener('change', () => {
    const v = $('aid-hook').value.trim();
    if (v && !HOOK_RE.test(v)) { status('লিংকটা ঠিক নয়। https://trigger.macrodroid.com/ দিয়ে শুরু হওয়া পুরো লিংক বসান।'); return; }
    localStorage.setItem('aidHook', v); status(v ? 'লিংক রাখা হলো, শুধু এই ফোনে। এবার একবার পরীক্ষা করুন।' : ''); show();
  });
  $('btn-aid-copy').addEventListener('click', () => navigator.clipboard.writeText(AID_NAMES.sos).then(() => status('নাম কপি হয়েছে।'), () => status('কপি হয়নি, হাতে লিখুন: ' + AID_NAMES.sos)));
  $('btn-aid-test').addEventListener('click', () => { if (Aid.ready('sos') && first()) Act.start('sos', '', true); else status('আগে নম্বর আর উপরের সারিটা চালু করুন।'); });
  show();
})();
