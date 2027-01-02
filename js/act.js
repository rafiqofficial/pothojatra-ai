// মুখে বলে কাজ: "লোকেশন পাঠাও", "কল করো", "মেসেজ পাঠাও" → পুরো পর্দাটাই একটা বড় বোতাম হয়ে যায়, যেকোনো জায়গায়
// একবার ট্যাপ করলেই ফোন, WhatsApp বা মেসেজ খোলে। "সাহায্য লাগবে" বললে: js/aid.js (একবার সেট করা থাকলে Send বা Call চাপতে হয় না)।
// সীমা: ওয়েব অ্যাপ নিজে থেকে কল করতে বা বার্তা পাঠাতে পারে না। ট্যাপের পরে iPhone কল করার আগে একবার জিজ্ঞেস করে,
// আর WhatsApp/মেসেজে Send চাপতে হয়। তাই কখনো "পাঠানো হয়েছে" বলা হয় না।
'use strict';

const DEFAULT_MSG = 'আমার একটু সাহায্য দরকার। পারলে আমাকে ফোন করো।';
const Act = (() => {
  const OPEN_MS = 20000;           // এর মধ্যে ট্যাপ না করলে নিজে বন্ধ হয়
  const AID_OPEN_MS = 45000;       // সাহায্যের পর্দা বেশিক্ষণ থাকে
  const COUNT_MS = 6000;           // Android: নিজে পাঠানোর আগে বাদ দেওয়ার সময়
  const screen = $('act-screen'), link = $('act-link');
  const ICONS = {
    call: 'M6.5 3.5h3l1.5 4.2-2 1.4a11 11 0 0 0 5.9 5.9l1.4-2 4.2 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z',
    location: 'M12 21s7-6.1 7-11.3A7 7 0 0 0 5 9.7C5 14.9 12 21 12 21zM12 12.2a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
    message: 'M4 5h16v11H10l-4.5 4v-4H4z',
  };
  let timer = null, token = 0, onTap = null;
  // SOS শুরুর পর্দা থেকেও আসে, তখন প্রশ্নোত্তর চালু নেই
  const speak = (id) => { if (running) answer(id); else Sound.unlock().catch(() => {}).then(() => Sound.say(id)); };

  // কথার ভেতরে কারো নাম থাকলে তিনি ("মাকে কল করো"), নইলে প্রথম জন
  function whoIs(text, list) {
    const t = normalizeSpeech(text);
    return list.find((c) => { const n = normalizeSpeech(c.name); return n.length >= 2 && new RegExp(`(^| )${n.replace(/[.*+?^${}()|[\]\\]/g, '')}(কে|রে|র|য়ের|এর)?( |$)`).test(t); }) || list[0];
  }
  const via = () => (localStorage.getItem('msgVia') === 'sms' || navigator.onLine === false ? 'sms' : 'wa');
  const presetMsg = () => (localStorage.getItem('presetMsg') || '').trim() || DEFAULT_MSG;

  // পুরো পর্দার বোতাম। tap: ট্যাপ করলে লিংক খোলার বদলে (বা সাথে) যা হবে
  function panel({ href = '#', title, note, icon, say, ms = OPEN_MS, tapText = 'যেকোনো জায়গায় ট্যাপ করুন', tap = null, quiet = false }) {
    onTap = tap;
    link.href = href;
    if (/^https:/.test(href)) { link.target = '_blank'; link.rel = 'noopener'; } else link.removeAttribute('target');
    link.setAttribute('aria-label', `${title}। ${tap === cancel ? 'চাপলে বাতিল হবে।' : 'চাপলে খুলবে।'}`);
    $('act-title').textContent = title; $('act-icon').setAttribute('d', ICONS[icon]); $('act-note').textContent = note;
    screen.querySelector('.act-tap').textContent = tapText;
    screen.hidden = false; hold(true);
    if (say) speak(say);
    clearTimeout(timer);
    timer = setTimeout(() => { if (!screen.hidden) { close(); if (running && !quiet) answer('act_cancel'); } }, ms);
    link.focus();
  }
  const hold = (q) => engine.setHold(q); // পর্দা খোলা থাকলে সাধারণ বাধার কথা থামে, বিপদের কথা নয়
  function cancel() { close(); speak('act_cancel'); }

  // ---------- "সাহায্য লাগবে" ----------
  const callView = (c, say) => ({ href: telHref(c.number), title: `${c.name}কে ফোন`, icon: 'call', say, ms: AID_OPEN_MS,
    note: isApple() ? 'ট্যাপের পরে iPhone একবার জিজ্ঞেস করবে, তখন Call চাপুন।' : 'ট্যাপের পরে সবুজ কল বোতাম চাপতে হতে পারে।' });
  // বার্তা তৈরি, এবার ফোনের অটোমেশন ডাকা। what: 'sos' | 'message'
  function hand(what, c, body, my, loc = false) {
    const both = what === 'sos', title = both ? 'সাহায্য চাই' : `${c.name}কে ${loc ? 'লোকেশন' : 'বার্তা'}`, icon = both ? 'call' : loc ? 'location' : 'message';
    if (Aid.kind() === 'shortcut') {
      panel({ href: shortcutHref(what, body), title, icon, say: both ? 'tap_help' : loc ? 'tap_loc_any' : 'tap_send', ms: AID_OPEN_MS,
        note: both ? `ট্যাপ করলে ${c.name}-এর কাছে বার্তা যাবে, তারপর কল হবে।` : `ট্যাপ করলে ${c.name}-এর কাছে বার্তা যাবে।`,
        tap: () => {
          // শর্টকাট না খুললে (নাম মেলেনি, মুছে গেছে) দাঁড় করিয়ে না রেখে কলের পর্দা
          setTimeout(() => { if (document.visibilityState === 'visible' && my === token - 1) panel(callView(c, 'tap_call')); }, 3500);
        } });
      return;
    }
    panel({ title, icon, say: both ? 'help_soon' : 'send_soon', tapText: 'বাদ দিতে ট্যাপ করুন', tap: cancel, ms: COUNT_MS + 30000, quiet: true,
      note: `৬ সেকেন্ড পরে ${c.name}-এর কাছে বার্তা${both ? ' আর কল' : ''} যাবে।` });
    setTimeout(async () => {
      if (my !== token || screen.hidden) return;
      const ok = await Aid.fire(what, body);
      if (my !== token || screen.hidden) return;
      if (both) panel(callView(c, ok ? 'help_tried' : 'tap_call'));
      else if (ok) { close(); speak('send_tried'); } else panel({ href: smsHref(c.number, body), title: `${c.name}কে মেসেজ`, icon: 'message', say: 'tap_msg', note: 'মেসেজ অ্যাপ খুলবে, বার্তা লেখা থাকবে। পাঠাতে Send চাপুন।' });
    }, COUNT_MS);
  }
  async function help(c, my, test) {
    if (!Aid.ready('sos')) { panel(callView(c, 'tap_call')); return; }
    const old = lastFix && Date.now() - lastFix.at < LOC_MAX_AGE_MS;
    if (!old) speak('loc_wait');
    const loc = await getLocation(LOC_WAIT_MS);
    if (my !== token) return;
    hand('sos', c, (test ? 'এটি শুধু পরীক্ষা। ' : '') + sosMessage(loc, false), my); // লোকেশন না পেলে বার্তায় সেটাই লেখা থাকে
  }

  // kind: 'sos' | 'call' | 'location' | 'message'
  async function start(kind, text = '', test = false) {
    const list = loadContacts();
    if (!list.length) { speak('sos_no_contact'); return; }
    const c = whoIs(text, list), my = ++token; hold(true);
    if (kind === 'sos') { await help(list[0], my, test); return; }
    if (kind === 'call') { panel({ ...callView(c, 'tap_call'), ms: OPEN_MS }); return; }
    let body = presetMsg();
    if (kind === 'location') {
      const loc = lastFix && Date.now() - lastFix.at < LOC_MAX_AGE_MS ? { ok: true, fix: lastFix } : (answer('loc_wait'), await getLocation(8000));
      if (my !== token) return;
      if (!running) { hold(false); return; }
      if (!loc.ok) { hold(false); answer(loc.denied ? 'loc_denied' : 'loc_fail'); return; } // লোকেশন ছাড়া "লোকেশন" পাঠানো নয়
      body = sosMessage(loc, true);
    }
    // অটোমেশনে একটাই নম্বর বসানো থাকে (প্রথম জনের), তাই অন্য কারো নাম বললে আগের নিয়মে
    if (Aid.ready('message') && c === list[0]) { hand('message', c, body, my, kind === 'location'); return; }
    const app = via();
    panel({ href: app === 'wa' ? waHref(c.number, body) : smsHref(c.number, body), icon: kind,
      title: `${c.name}কে ${kind === 'location' ? 'লোকেশন' : 'মেসেজ'}`, say: kind === 'location' ? 'tap_loc' : 'tap_msg',
      note: `${app === 'wa' ? 'WhatsApp' : 'মেসেজ অ্যাপ'} খুলবে, বার্তা লেখা থাকবে। পাঠাতে Send চাপুন।` });
  }
  function close() { token++; clearTimeout(timer); screen.hidden = true; onTap = null; hold(false); }
  link.addEventListener('click', (e) => {
    if (onTap === cancel) { e.preventDefault(); cancel(); return; }
    Sound.stopAll(); const then = onTap;
    setTimeout(() => { close(); if (then) then(); }, 300);
  });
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
