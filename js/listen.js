// একটানা শোনার সময় কোন শব্দটা "ব্যবহারকারীর প্রশ্ন", তা আলাদা করা। মাইক্রোফোন ছাড়া পরীক্ষা করা যায়।
//  - চারপাশের শব্দের মাত্রা (floor) সবসময় মাপা হয়; তার চেয়ে অনেক জোরে, মুখের কাছের কথাই শুধু ধরা হয়।
//  - খুব ছোট শব্দ (হর্নের টোকা, কাশি), খুব লম্বা একটানা শব্দ (গাড়ি, অন্যের গল্প) বাদ।
//  - অ্যাপ নিজে কথা বলার সময় আর তার একটু পর পর্যন্ত শোনা বন্ধ, যাতে নিজের কথা প্রশ্ন না হয়।
'use strict';

const LISTEN_CFG = {
  minLevel: 0.012,     // এর চেয়ে আস্তে হলে কথা নয়
  startRatio: 3.2,     // চারপাশের শব্দের এত গুণ জোরে হলে কথা শুরু
  keepRatio: 1.9,      // কথা চলার সময় এতটুকুতেও চলছে ধরা হয় (শব্দের মাঝের নিচু অংশ)
  silenceMs: 650,      // এতক্ষণ চুপ = প্রশ্ন শেষ
  minVoicedMs: 280,    // এর কম সময় কথা থাকলে বাদ
  maxMs: 6000,         // এর বেশি একটানা হলে প্রশ্ন নয়
  preMs: 320,          // কথা শুরুর একটু আগের অংশও রাখা (প্রথম অক্ষর যেন না কাটে)
  learnMs: 400,        // চালু হওয়ার পর এতক্ষণ শুধু চারপাশের শব্দ মাপা
  floorMs: 4000,       // চারপাশের মাত্রা এতক্ষণের নিচু অংশ থেকে
};

// feed(chunk, muted) প্রতিটি টুকরোয় ডাকা হয়; একটা পুরো কথা শেষ হলে { chunks, snr, level, ms } ফেরত, নইলে null
function createEndpointer(rate, cfg = LISTEN_CFG) {
  let hist = [], pre = [], cur = null;
  const ms = (n) => (n / rate) * 1000;
  const total = (a) => a.reduce((x, c) => x + c.length, 0);
  function floor() {
    const v = hist.map((h) => h.e).sort((a, b) => a - b);
    return v[Math.floor(v.length * 0.3)];
  }
  return {
    speaking: () => !!cur && cur.voiced >= 120,
    // মুখের কাছে জোরে বলা কথা চলছে, কিন্তু maxMs-এর বেশি লম্বা নয় (লম্বা হলে রাস্তার শব্দ)
    strong: (ratio, maxMs = Infinity) => !!cur && cur.voiced >= 180 && cur.all <= maxMs && cur.sum / cur.n >= ratio * Math.max(1e-4, cur.floor),
    level: 0,
    reset() { pre = []; cur = null; },
    feed(chunk, muted) {
      if (muted) { pre = []; cur = null; this.level = 0; return null; }
      let e = 0;
      for (const v of chunk) e += v * v;
      e = Math.sqrt(e / chunk.length);
      const len = ms(chunk.length);
      this.level = e;
      if (!cur) {
        hist.push({ e });
        while (hist.length * len > cfg.floorMs) hist.shift();
        const f = floor();
        pre.push(chunk);
        while (ms(total(pre)) > cfg.preMs + len) pre.shift();
        if (hist.length * len < cfg.learnMs) return null; // আগে চারপাশের শব্দ চেনা
        if (e > Math.max(cfg.minLevel, f * cfg.startRatio)) { cur = { chunks: pre, voiced: len, quiet: 0, all: ms(total(pre)), peak: e, floor: f, sum: e, n: 1 }; pre = []; }
        return null;
      }
      cur.chunks.push(chunk); cur.all += len;
      if (e > Math.max(cfg.minLevel * 0.7, cur.floor * cfg.keepRatio, cur.peak * 0.06)) { cur.voiced += len; cur.quiet = 0; cur.sum += e; cur.n++; } else cur.quiet += len;
      cur.peak = Math.max(cur.peak, e);
      if (cur.all > cfg.maxMs) { // একটানা শব্দ: চারপাশের মাত্রা হিসেবে মেনে নেওয়া
        const avg = cur.sum / cur.n; hist = hist.map((h) => ({ ...h, e: Math.max(h.e, avg) })); cur = null; return null;
      }
      if (cur.quiet < cfg.silenceMs) return null;
      const done = cur; cur = null;
      if (done.voiced < cfg.minVoicedMs) return null;
      return { chunks: done.chunks, snr: done.sum / done.n / Math.max(1e-4, done.floor), level: done.sum / done.n, ms: done.all };
    },
  };
}

if (typeof module !== 'undefined') module.exports = { createEndpointer, LISTEN_CFG };
