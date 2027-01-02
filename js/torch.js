// ফোনের বাতি (টর্চ): অন্ধকারে নিজে থেকে জ্বলে, আলো ফিরলে নেভে। মুখে "বাতি জ্বালাও" বা "বাতি বন্ধ করো" বললেও চলে।
// ক্যামেরার অনুমতি থাকলেই চলে, আলাদা অনুমতি লাগে না: Android Chrome, আর iPhone-এ iOS ১৭.৫ বা নতুন Safari।
// ক্যামেরা বাতি দিতে না পারলে জ্বলেছে বলা হয় না, আগের মতো "আলো খুব কম" বলা হয়।
'use strict';

const Torch = (() => {
  let want = false;      // আমরা শেষ কী চেয়েছি (iPhone-এ getSettings() পুরনো মান দেয়, তাই নিজের হিসাব)
  let lit = false;       // শেষবার ক্যামেরা কী মেনেছে
  let had = null;        // যে ক্যামেরায় বাতি আছে জানা গেছে (iPhone কিছুক্ষণ পরে "নেই" বলতে পারে, তখনও চেষ্টা করা হয়)
  let job = Promise.resolve();
  const TRIES = 4, GAP_MS = 180;
  const track = () => { const s = $('video').srcObject; return (s && s.getVideoTracks()[0]) || null; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function can() {
    const t = track();
    if (!t || t.readyState !== 'live') return false;
    if (t === had) return true;
    if (!t.getCapabilities) return false;
    const c = t.getCapabilities().torch, yes = c === true || (Array.isArray(c) && c.includes(true));
    if (yes) had = t;
    return yes;
  }
  // একবার না মানলে হাল ছাড়া হয় না: কয়েকবার চেষ্টা, প্রতিবার এখনকার ক্যামেরা নিয়ে। (আগে একবার ভুল হলেই এই ক্যামেরায়
  // বাতি আর কখনো জ্বলত-নিভত না।) একই সময়ে দুটো হুকুম গেলে পরপর চলে, আর শেষেরটাই থাকে।
  async function apply(on) {
    for (let i = 0; i < TRIES; i++) {
      if (want !== on) return lit === on;            // এর মধ্যে উল্টো হুকুম এসেছে
      const t = track();
      if (!can()) return false;
      try { await t.applyConstraints({ advanced: [{ torch: on }] }); lit = on; return true; } catch (e) { await sleep(GAP_MS * (i + 1)); }
    }
    return false;
  }
  // ফেরত: সত্যিই মানা হয়েছে কি না
  function set(on) {
    want = on;
    const mine = job.then(() => apply(on)).catch(() => false);
    job = mine;
    return mine;
  }
  // মাইক্রোফোন চালু বা বন্ধ হলে, বা অন্য অ্যাপ থেকে ফিরলে iPhone বাতির অবস্থা বদলে দিতে পারে: যা চাওয়া ছিল তা আবার বসানো
  const sync = () => { if (can()) set(want); };

  // ---------- অন্ধকারে নিজে থেকে ----------
  // বাতি জ্বললে ছবি নিজেই উজ্জ্বল হয়, তাই গড় আলো দেখে "আলো ফিরেছে" বোঝা যায় না। বাতি শুধু সামনের কাছের জায়গা
  // আলো করে, দূর আর উপর কালো থাকে; সত্যিকারের আলোয় ছবির কম-আলোর অংশও (low: নিচের ৩০%) দেখা যায়। তাই দুটোই দেখা হয়।
  // সংস্করণ ৯-এ সীমা ছিল গড় ১২০; আলো-জ্বলা রাতের রাস্তায় গড় হয় ৭৭–১১৮, তাই বাতি কখনো নিভত না।
  // নেভানোর আগে আলো একটানা brightMs থাকতে হবে (মালিকের চাওয়া ৪০–৬০ সেকেন্ড), আর নেভানোর পর আবার অন্ধকার হলে
  // (ঘরে বাতির আলো দেয়ালে ফিরে আসে) পরেরবার অনেক দেরিতে, যাতে জ্বলা-নেভা না করে।
  const CFG = { dark: 34, darkMs: 1500, bright: 62, low: 34, brightMs: 45000, dipMs: 3000, againMs: 12000, maxWaitMs: 600000, holdMs: 8000 };
  function createAuto(cfg = CFG) {
    let on = false, since = null, last = 0, offAt = -Infinity, wait = cfg.brightMs;
    let held = false, seenBright = null;  // মুখে বলে নেভানো: অন্ধকার দেখেই আবার জ্বালানো হয় না
    return {
      get on() { return on; },
      // l: { mean: ছবির গড় আলো, low: নিচের ৩০% কত উজ্জ্বল } (০–২৫৫) → 'on' | 'off' | null
      step(l, now) {
        if (held) {     // একবার ভালো আলো (holdMs ধরে) দেখলে তবেই নিজে থেকে জ্বলা আবার চালু
          if (l.mean <= cfg.bright) seenBright = null; else if (now - (seenBright ??= now) >= cfg.holdMs) held = false;
          return null;
        }
        if (!on) {
          if (l.mean >= cfg.dark) { since = null; return null; }
          since ??= now;
          if (now - since < cfg.darkMs) return null;
          wait = now - offAt < cfg.againMs ? Math.min(cfg.maxWaitMs, wait * 3) : cfg.brightMs;
          on = true; since = null;
          return 'on';
        }
        // এক-দুই পলকের ছায়ায় গোনা নতুন করে শুরু হয় না, dipMs-এর বেশি অন্ধকার হলে হয়
        if (l.mean > cfg.bright && l.low > cfg.low) { since ??= now; last = now; } else if (since !== null && now - last > cfg.dipMs) since = null;
        if (since === null || now - since < wait) return null;
        on = false; since = null; offAt = now;
        return 'off';
      },
      get held() { return held; },
      // মুখে বলে জ্বালালে বা নেভালে। সংস্করণ ১১-এ নেভানোর দেড় সেকেন্ড পরেই অন্ধকার দেখে আবার জ্বলে উঠত,
      // তাই মনে হতো "বন্ধ করো" কাজ করছে না
      force(v, now) { on = v; since = null; wait = cfg.brightMs; offAt = v ? offAt : -Infinity; held = !v; seenBright = null; },
    };
  }
  return { set, can, sync, createAuto, CFG, get lit() { return lit; } };
})();

if (typeof module !== 'undefined') module.exports = { Torch };
