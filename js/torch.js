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
  // বাতি জ্বলার পর ছবি উজ্জ্বল হয়, তাই "আলো ফিরেছে" বুঝতে অনেক উঁচু সীমা, আর নিভিয়ে দেখার ফাঁক প্রতিবার দ্বিগুণ (দপদপ করে না)
  const CFG = { dark: 34, darkMs: 1500, bright: 120, brightMs: 8000, retryMs: 30000, maxRetryMs: 240000 };
  function createAuto(cfg = CFG) {
    let on = false, since = null, offAt = -Infinity, wait = cfg.retryMs, onAt = 0;
    return {
      get on() { return on; },
      // mean: ছবির গড় আলো (০–২৫৫) → 'on' | 'off' | null
      step(mean, now) {
        const want = on ? mean > cfg.bright : mean < cfg.dark;
        if (!want) { since = null; return null; }
        since ??= now;
        // একটু আগেই নিভিয়ে দেখা হয়েছে আর আবার অন্ধকার: সাথে সাথে জ্বালাও, পরেরবার আরও দেরিতে নিভিয়ে দেখো
        const again = !on && now - offAt < 5000;
        if (now - since < (on ? cfg.brightMs : again ? 0 : cfg.darkMs)) return null;
        if (on && now - onAt < wait) return null;
        since = null; on = !on;
        if (on) { onAt = now; wait = again ? Math.min(cfg.maxRetryMs, wait * 2) : cfg.retryMs; } else offAt = now;
        return on ? 'on' : 'off';
      },
      force(v, now) { on = v; since = null; if (v) { onAt = now; wait = cfg.maxRetryMs; } else offAt = -Infinity; },
    };
  }
  return { set, can, createAuto, CFG, get lit() { return lit; } };
})();

if (typeof module !== 'undefined') module.exports = { Torch };
