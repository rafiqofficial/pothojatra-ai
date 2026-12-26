// মুখে বলে কাজ: "লোকেশন পাঠাও", "কল করো", "মেসেজ পাঠাও" → পুরো পর্দাটাই একটা বড় বোতাম হয়ে যায়, যেকোনো জায়গায়
// একবার ট্যাপ করলেই ফোন, WhatsApp বা মেসেজ খোলে।
// সীমা: ওয়েব অ্যাপ নিজে থেকে কল করতে বা বার্তা পাঠাতে পারে না। ট্যাপের পরে iPhone কল করার আগে একবার জিজ্ঞেস করে,
// আর WhatsApp/মেসেজে Send চাপতে হয়। তাই কখনো "পাঠানো হয়েছে" বলা হয় না।
'use strict';

const DEFAULT_MSG = 'আমার একটু সাহায্য দরকার। পারলে আমাকে ফোন করো।';
const Act = (() => {
  const OPEN_MS = 20000;           // এর মধ্যে ট্যাপ না করলে নিজে বন্ধ হয়
  const screen = $('act-screen'), link = $('act-link');
  const ICONS = {
    call: 'M6.5 3.5h3l1.5 4.2-2 1.4a11 11 0 0 0 5.9 5.9l1.4-2 4.2 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z',
    location: 'M12 21s7-6.1 7-11.3A7 7 0 0 0 5 9.7C5 14.9 12 21 12 21zM12 12.2a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
    message: 'M4 5h16v11H10l-4.5 4v-4H4z',
  };
  let timer = null, token = 0;

  // কথার ভেতরে কারো নাম থাকলে তিনি ("মাকে কল করো"), নইলে প্রথম জন
  function whoIs(text, list) {
    const t = normalizeSpeech(text);
    return list.find((c) => { const n = normalizeSpeech(c.name); return n.length >= 2 && new RegExp(`(^| )${n.replace(/[.*+?^${}()|[\]\\]/g, '')}(কে|রে|র|য়ের|এর)?( |$)`).test(t); }) || list[0];
  }
  const via = () => (localStorage.getItem('msgVia') === 'sms' || navigator.onLine === false ? 'sms' : 'wa');
  const presetMsg = () => (localStorage.getItem('presetMsg') || '').trim() || DEFAULT_MSG;

  // kind: 'call' | 'location' | 'message'
  async function start(kind, text = '') {
    const list = loadContacts();
    if (!list.length) { answer('sos_no_contact'); return; }
    const c = whoIs(text, list), my = ++token;
    let href, title, note, say;
    if (kind === 'call') {
      href = telHref(c.number); title = `${c.name}কে ফোন`; say = 'tap_call';
      note = isApple() ? 'ট্যাপের পরে iPhone একবার জিজ্ঞেস করবে, তখন Call চাপুন।' : 'ট্যাপের পরে সবুজ কল বোতাম চাপতে হতে পারে।';
    } else {
      let body = presetMsg();
      if (kind === 'location') {
        const loc = lastFix && Date.now() - lastFix.at < LOC_MAX_AGE_MS ? { ok: true, fix: lastFix } : (answer('loc_wait'), await getLocation(8000));
        if (my !== token || !running) return;
        if (!loc.ok) { answer('loc_fail'); return; } // লোকেশন ছাড়া "লোকেশন" পাঠানো নয়
        body = sosMessage(loc, true);
      }
      const app = via();
      href = app === 'wa' ? waHref(c.number, body) : smsHref(c.number, body);
      title = `${c.name}কে ${kind === 'location' ? 'লোকেশন' : 'মেসেজ'}`; say = kind === 'location' ? 'tap_loc' : 'tap_msg';
      note = `${app === 'wa' ? 'WhatsApp' : 'মেসেজ অ্যাপ'} খুলবে, বার্তা লেখা থাকবে। পাঠাতে Send চাপুন।`;
    }
    link.href = href;
    if (/^https:/.test(href)) { link.target = '_blank'; link.rel = 'noopener'; } else link.removeAttribute('target');
    link.setAttribute('aria-label', `${title}। চাপলে খুলবে।`);
    $('act-title').textContent = title; $('act-icon').setAttribute('d', ICONS[kind]); $('act-note').textContent = note;
    screen.hidden = false;
    answer(say);
    clearTimeout(timer);
    timer = setTimeout(() => { if (!screen.hidden) { close(); if (running) answer('act_cancel'); } }, OPEN_MS);
    link.focus();
  }
  function close() { token++; clearTimeout(timer); screen.hidden = true; }
  link.addEventListener('click', () => { Sound.stopAll(); setTimeout(close, 300); });
  $('act-cancel').addEventListener('click', () => { close(); answer('act_cancel'); });
  $('btn-stop').addEventListener('click', close);

  // ---------- সেটিংস ----------
  const box = $('preset-msg'), show = () => label('btn-msg-via', localStorage.getItem('msgVia') === 'sms' ? 'SMS' : 'WhatsApp', 'বার্তা কোথায় খুলবে: ' + (localStorage.getItem('msgVia') === 'sms' ? 'SMS' : 'WhatsApp'));
  box.value = presetMsg();
  box.addEventListener('change', () => { localStorage.setItem('presetMsg', box.value.trim()); box.value = presetMsg(); });
  $('btn-msg-via').addEventListener('click', () => { localStorage.setItem('msgVia', localStorage.getItem('msgVia') === 'sms' ? 'wa' : 'sms'); show(); });
  show();

  return { start, close, open: () => !screen.hidden, whoIs };
})();
