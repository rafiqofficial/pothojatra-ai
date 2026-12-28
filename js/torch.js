// ফোনের বাতি (টর্চ): অন্ধকারে নিজে থেকে জ্বলে, আলো ফিরলে নেভে। মুখে "বাতি জ্বালাও" বা "বাতি বন্ধ করো" বললেও চলে।
// ক্যামেরার অনুমতি থাকলেই চলে, আলাদা অনুমতি লাগে না: Android Chrome, আর iPhone-এ iOS ১৭.৫ বা নতুন Safari।
// ক্যামেরা বাতি দিতে না পারলে জ্বলেছে বলা হয় না, আগের মতো "আলো খুব কম" বলা হয়।
'use strict';

const Torch = (() => {
  let lit = false;       // আমরা শেষ কী চেয়েছি (iPhone-এ getSettings() পুরনো মান দেয়, তাই নিজের হিসাব)
  let failed = null;     // যে ক্যামেরায় চেষ্টা করে হয়নি
  const track = () => { const s = $('video').srcObject; return (s && s.getVideoTracks()[0]) || null; };
  function can() {
    const t = track();
    if (!t || t === failed || t.readyState !== 'live' || !t.getCapabilities) return false;
    const c = t.getCapabilities().torch;
    return c === true || (Array.isArray(c) && c.includes(true));
  }
  // ফেরত: সত্যিই মানা হয়েছে কি না
  async function set(on) {
    const t = track();
    if (!can()) { lit = false; return false; }
    try { await t.applyConstraints({ advanced: [{ torch: on }] }); lit = on; return true; } catch (e) { failed = t; lit = false; return false; }
  }

  // ---------- অন্ধকারে নিজে থেকে ----------
  // বাতি জ্বললে ছবি নিজেই উজ্জ্বল হয়, তাই গড় আলো দেখে "আলো ফিরেছে" বোঝা যায় না। বাতি শুধু সামনের কাছের জায়গা
  // আলো করে, দূর আর উপর কালো থাকে; সত্যিকারের আলোয় ছবির কম-আলোর অংশও (low: নিচের ৩০%) দেখা যায়। তাই দুটোই দেখা হয়।
  // সংস্করণ ৯-এ সীমা ছিল গড় ১২০; আলো-জ্বলা রাতের রাস্তায় গড় হয় ৭৭–১১৮, তাই বাতি কখনো নিভত না।
  // নেভানোর আগে আলো একটানা brightMs থাকতে হবে (মালিকের চাওয়া ৪০–৬০ সেকেন্ড), আর নেভানোর পর আবার অন্ধকার হলে
  // (ঘরে বাতির আলো দেয়ালে ফিরে আসে) পরেরবার অনেক দেরিতে, যাতে জ্বলা-নেভা না করে।
  const CFG = { dark: 34, darkMs: 1500, bright: 62, low: 34, brightMs: 45000, dipMs: 3000, againMs: 12000, maxWaitMs: 600000 };
  function createAuto(cfg = CFG) {
    let on = false, since = null, last = 0, offAt = -Infinity, wait = cfg.brightMs;
    return {
      get on() { return on; },
      // l: { mean: ছবির গড় আলো, low: নিচের ৩০% কত উজ্জ্বল } (০–২৫৫) → 'on' | 'off' | null
      step(l, now) {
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
      // মুখে বলে জ্বালালে বা নেভালে
      force(v, now) { on = v; since = null; wait = cfg.brightMs; offAt = v ? offAt : -Infinity; },
    };
  }
  return { set, can, createAuto, CFG, get lit() { return lit; } };
})();

if (typeof module !== 'undefined') module.exports = { Torch };
