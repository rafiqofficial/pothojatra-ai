// তিনটা ছোট মডেল (YOLOX-nano, প্রতিটি ~২ MB): খোলা ছবি দিয়ে শেখানো (CREDITS.md, tools/street-model)।
// সব হিসাব ফোনেই, অফলাইনে।
//  Street: ঢাকার রাস্তা — রিকশা, সিএনজি, ভ্যান, খুঁটি, ফুটপাত, খোলা ম্যানহোল, সিঁড়ি, 
//  General: মানুষ, গাড়ি, পশু, ঘরের জিনিস (আসল COCO মডেল) + ডাস্টবিন, বালতি, বাক্স, গাছের মতো পথের জিনিস
//  Notes:  বাংলাদেশের টাকার নোট, পুরনো আর ২০২৫-২৬ সালের নতুন নকশা (js/money.js)
'use strict';

// মডেলের কাঁচা উত্তর → বাক্সের তালিকা। raw: প্রতি ঘরে [dx, dy, লগ চওড়া, লগ উঁচু, বস্তু?, শ্রেণিগুলো…]
function decodeBoxes(raw, H, W, classes, minScore, maxOut = 30) {
  const C = 5 + classes.length, found = [];
  let i = 0;
  for (const s of [8, 16, 32]) {
    for (let gy = 0; gy < H / s; gy++) {
      for (let gx = 0; gx < W / s; gx++, i += C) {
        const obj = raw[i + 4];
        if (obj < minScore) continue;
        let k = 0, p = 0;
        for (let c = 0; c < classes.length; c++) if (raw[i + 5 + c] > p) { p = raw[i + 5 + c]; k = c; }
        const score = obj * p;
        if (score < minScore) continue;
        const cx = (raw[i] + gx) * s / W, cy = (raw[i + 1] + gy) * s / H;
        const w = Math.exp(raw[i + 2]) * s / W, h = Math.exp(raw[i + 3]) * s / H;
        found.push({ cls: classes[k], score, x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2 });
      }
    }
  }
  // একই জিনিসের একাধিক বাক্স বাদ: একই শ্রেণিতে অর্ধেকের বেশি মিললে, ভিন্ন শ্রেণিতে প্রায় পুরো মিললে
  found.sort((a, b) => b.score - a.score);
  const keep = [];
  for (const d of found) {
    if (keep.length >= maxOut) break;
    if (!keep.some((k) => boxIoU(k, d) > (k.cls === d.cls ? 0.5 : 0.75))) keep.push(d);
  }
  const clip = (v) => Math.min(1, Math.max(0, v));
  return keep.map((d) => ({ cls: d.cls, score: d.score, box: { x1: clip(d.x1), y1: clip(d.y1), x2: clip(d.x2), y2: clip(d.y2) } }));
}
function boxIoU(a, b) {
  const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1), h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  if (w <= 0 || h <= 0) return 0;
  return w * h / ((a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - w * h);
}

// দুটো মডেলের ফল এক তালিকায়: রাস্তার মডেল (street) আর সাধারণ মডেল (general)।
//  রিকশা/সিএনজি/ভ্যানকে সাধারণ মডেল সাইকেল, মোটরসাইকেল বা গাড়ি ভাবে, তাই যানবাহনে নিশ্চিত হলে রাস্তার মডেলের নাম।
const WHEELS = new Set(['car', 'bus', 'truck', 'motorcycle', 'bicycle', 'train', 'rickshaw', 'cng', 'van', 'auto']);
const RIDDEN = new Set(['rickshaw', 'cng', 'van', 'auto']);
const BIG = new Set(['bus', 'truck', 'train']);
// weak: রাস্তার মডেল এটুকু রিকশা/সিএনজি/ভ্যান/ইজিবাইক দেখলেও সেটা আর "বাস" বা "ট্রাক" নয়, শুধু "গাড়ি"।
// sure: সাধারণ মডেল একা এতটা নিশ্চিত হলে তবেই "বাস" বা "ট্রাক"; কম হলে "গাড়ি" (বাসও গাড়ি, তাই এতে ভুল কথা হয় না)
const VEHICLE_CFG = { weak: 0.15, sure: 0.6 };
// দাঁড়িয়ে থাকা জিনিস: খুঁটি না বালতি, এমন তর্কে যে মডেল বেশি নিশ্চিত তার নাম
const FIXED = new Set(['pole', 'pillar', 'stall', 'obstacle', 'barrier', 'dustbin', 'bucket', 'box', 'sign', 'cone', 'tree']);
// দুই মডেলের একই নামের সীমা একটাই (js/thresholds.js), কিন্তু রাস্তার মডেল মোটরসাইকেলে সবসময় একটু কম নিশ্চিত থাকে;
//  ২,০০১টা আলাদা রাখা ছবিতে মেপে এটুকু বাড়ালে ভুল আগের চেয়ে বাড়ে না, ধরা ফেরে
const STREET_LIFT = { motorcycle: 0.1 };
// general: null হলে সাধারণ মডেল এখনো চালু হয়নি
function mergeDets(street, general, held) {
  street = street.map((s) => (STREET_LIFT[s.cls] ? { ...s, score: Math.min(1, s.score + STREET_LIFT[s.cls]) } : s));
  if (!general) return street;
  // টাকার নোটের ছাপা মুখ "মানুষ" নয়, আর হাতের নোট পথের বাধা নয়
  const notes = general.filter((d) => d.cls === 'note' && d.score >= 0.4);
  const onNote = (d) => notes.some((n) => inside(d.box, n.box) > 0.6 || boxIoU(n.box, d.box) > 0.4);
  const add = general.filter((d) => d.cls !== 'note' && !onNote(d));
  // একই জিনিস দুটো মডেলই দেখলে যেটা বেশি নিশ্চিত সেটা থাকে। (আগে সবসময় রাস্তার মডেলেরটা থাকত: তার ২৬% নিশ্চিত
  //  "মানুষ" অন্য মডেলের ৯০% নিশ্চিত মানুষকে ঢেকে দিত, তারপর নিজেও সীমার নিচে বলে বাদ যেত, তাই কাছের মানুষেও চুপ থাকত।)
  const lost = new Set(), out = [];
  // রাস্তার মডেল একা "মানুষ" দেখলে নেওয়া হয় না (চেয়ার বা জুতাকেও মানুষ বলত)। ২৮৭টা ছবিতে এতে ১৮৮ জন ঠিক মানুষের
  //  ১ জন হারায়; সত্যিই কিছু কাছে থাকলে "পথ খোলা?" মাপ তবু "বাধা" বলে।
  for (const s of street) if (s.cls === 'person' && !general.some((d) => d.cls === 'person' && (boxIoU(s.box, d.box) > 0.3 || inside(s.box, d.box) > 0.8 || inside(d.box, s.box) > 0.8))) lost.add(s);
  for (let d of add) {
    let hide = false;
    if (BIG.has(d.cls)) {
      const on = street.filter((s) => WHEELS.has(s.cls) && (boxIoU(s.box, d.box) > 0.4 || inside(d.box, s.box) > 0.7));
      const small = on.some((s) => RIDDEN.has(s.cls) && s.score >= VEHICLE_CFG.weak), big = on.some((s) => BIG.has(s.cls) && s.score >= 0.25);
      if (d.cls === 'train' || (!big && (small || d.score < VEHICLE_CFG.sure))) d = { ...d, cls: 'car' };
    }
    // মালটানা ভ্যানের পাটাতনকে সাধারণ মডেল "বেঞ্চ" বলে: ভ্যানের আভাস থাকলে বেঞ্চ নামটা নয়, শুধু "বাধা"
    if (d.cls === 'bench' && street.some((s) => s.cls === 'van' && s.score >= VEHICLE_CFG.weak && boxIoU(s.box, d.box) > 0.3)) d = { ...d, cls: 'obstacle' };
    for (const s of street) {
      const iou = boxIoU(s.box, d.box), inS = inside(d.box, s.box);
      const same = (s.cls === d.cls && (iou > 0.45 || (d.cls === 'person' && inS > 0.8)))
        || (FIXED.has(s.cls) && FIXED.has(d.cls) && iou > 0.5);
      if (same) { if (s.score >= d.score) hide = true; else lost.add(s); }
      // রিকশা বা সিএনজির যাত্রী আলাদা "মানুষ" নয় (নইলে ভিড় বলে ভুল হয়); রিকশার সমান বড় মানুষ হলে সে যাত্রী নয়
      else if (d.cls === 'person' && RIDDEN.has(s.cls)) hide ||= s.score >= 0.5 && inS > 0.85 && size(d.box) < 0.5 * size(s.box);
      else if (WHEELS.has(s.cls) && WHEELS.has(d.cls) && (iou > 0.4 || inS > 0.7)) {
        if (s.score >= Thresholds.of(s.cls)) hide = true; else if (d.score > s.score) lost.add(s);
      }
    }
    if (!hide) out.push(held ? { ...d, held: true } : d);
  }
  return street.filter((s) => !onNote(s) && !lost.has(s)).concat(out);
}
const size = (b) => (b.x2 - b.x1) * (b.y2 - b.y1);
// a-র কত অংশ b-র ভেতরে
function inside(a, b) {
  const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1), h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  return w <= 0 || h <= 0 ? 0 : w * h / ((a.x2 - a.x1) * (a.y2 - a.y1));
}

// ক্যামেরার ছবির আকার অনুযায়ী মডেলের ইনপুট মাপ (৩২-এর গুণিতক), মোট পিক্সেল প্রায় একই রেখে।
//  চ্যাপ্টা করে দিলে ভুল বাড়ে: খাড়া ছবিতে বর্গাকার ইনপুটের চেয়ে লম্বাটে ইনপুট দ্রুত, আর ভালোও চেনে।
function inputShape(w, h, pixels) {
  const side = (v) => Math.min(640, Math.max(160, Math.round(v / 32) * 32));
  return [side(Math.sqrt(pixels * h / w)), side(Math.sqrt(pixels * w / h))];
}

// ---------- "পথ খোলা?" ----------
// মডেলের দ্বিতীয় উত্তর: ছবিকে ১৬টা খাড়া ফালিতে ভাগ করে প্রতি ফালিতে কত কাছে কিছু আছে, নাম না জেনেই।
// raw: ১৬ × limits.length সম্ভাবনা ("এই দূরত্বের ভেতরে কিছু আছে")। limits: দূরত্বের সীমা (আনুমানিক, শেখানোর সময়কার)।
// ফেরত: { left, center, right } প্রতিটি 'near' | 'mid' | 'none'। দূরত্ব আন্দাজ, তাই মিটারে কখনো বলা হয় না।
const CLEAR_CFG = {
  sure: 0.5,
  // [প্রথম ফালি, শেষ ফালি, দূরত্বের সীমা]: অন্তত ২টা ফালি মিললে
  center: { near: [[5, 10, 1.8], [4, 11, 1]], mid: [[5, 10, 3]] },
  left: { near: [[0, 4, 1.4]], mid: [[0, 4, 2.3]] },
  right: { near: [[11, 15, 1.4]], mid: [[11, 15, 2.3]] },
  // ঘর বা সরু জায়গার কড়া সীমা: শুধু ছড়ির নাগালের ভেতরের জিনিস (js/engine.js: cramped)
  tight: { center: { near: [[5, 10, 1]], mid: [[5, 10, 1.4]] }, left: { near: [[0, 4, 1]], mid: [] }, right: { near: [[11, 15, 1]], mid: [] } },
};
function clearLanes(raw, limits, cfg = CLEAR_CFG) {
  const hit = ([a, b, lim]) => {
    const j = limits.indexOf(lim);
    let n = 0;
    for (let k = a; k <= b; k++) if (raw[k * limits.length + j] > cfg.sure) n++;
    return n >= 2;
  };
  const lane = (c) => (c.near.some(hit) ? 'near' : c.mid.some(hit) ? 'mid' : 'none');
  const all = (c) => ({ left: lane(c.left), center: lane(c.center), right: lane(c.right) });
  return { ...all(cfg), ...(cfg.tight ? { tight: all(cfg.tight) } : {}) };
}

// ---------- মাটির বিপদ ----------
// তৃতীয় উত্তর: ছবির ২২×১৬ ঘরের প্রতিটিতে খোলা গর্ত, ভাঙা রাস্তা, স্তূপ, জেব্রা ক্রসিং… কতটা মনে হচ্ছে। এগুলোর
// নির্দিষ্ট আকার নেই, তাই বাক্সের বদলে ঘর ধরে শেখানো। পাশাপাশি লাগা ঘরগুলো মিলে একটা জিনিস: তার চারপাশের বাক্সটাই
// ইঞ্জিনে যায়। hi: অন্তত দুটো ঘরে এতটা নিশ্চিত হলে তবেই; lo: তার গায়ে লাগা ঘর এতটা হলে একই জিনিস।
// আলাদা রাখা ছবি আর আসল রাস্তার ভিডিওতে মেপে বসানো (tools/street-model/RESULTS.md)
const GROUND_CFG = {
  hole: { hi: 0.5, lo: 0.35 }, broken: { hi: 0.7, lo: 0.45 }, heap: { hi: 0.7, lo: 0.45 }, zebra: { hi: 0.9, lo: 0.4 },
  pole: { hi: 0.6, lo: 0.4 }, stairs: { hi: 0.75, lo: 0.4 }, // সিঁড়ি: ডোরাকাটা পাটিকেও ০.৬-তে সিঁড়ি বলেছিল
};
function groundBoxes(raw, classes, cfg = GROUND_CFG, gh = 22, gw = 16) {
  const n = classes.length, out = [];
  classes.forEach((cls, k) => {
    const c = cfg[cls]; if (!c) return;
    const at = (y, x) => raw[(y * gw + x) * n + k], seen = new Uint8Array(gh * gw);
    for (let i = 0; i < gh * gw; i++) {
      if (seen[i] || at((i / gw) | 0, i % gw) < c.lo) continue;
      const todo = [i], top = [0, 0]; seen[i] = 1; let x1 = gw, y1 = gh, x2 = 0, y2 = 0, cells = 0;
      while (todo.length) {
        const j = todo.pop(), y = (j / gw) | 0, x = j % gw, p = at(y, x);
        cells++; x1 = Math.min(x1, x); x2 = Math.max(x2, x + 1); y1 = Math.min(y1, y); y2 = Math.max(y2, y + 1);
        if (p > top[0]) { top[1] = top[0]; top[0] = p; } else if (p > top[1]) top[1] = p;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const Y = y + dy, X = x + dx, q = Y * gw + X;
          if (Y >= 0 && Y < gh && X >= 0 && X < gw && !seen[q] && at(Y, X) >= c.lo) { seen[q] = 1; todo.push(q); }
        }
      }
      if (top[1] >= c.hi) out.push({ cls, score: top[1], cells, box: { x1: x1 / gw, y1: y1 / gh, x2: x2 / gw, y2: y2 / gh } });
    }
  });
  return out;
}

// সামনের মাটিতে (মাঝের ভাগ, কাছের দিক) গর্ত, সিঁড়ি আর ভাঙা রাস্তার সন্দেহ, ০–১। নাম বলার মতো নিশ্চিত না হলেও এটা
// থাকলে "হাঁটুন" বলা হয় না (js/engine.js: doubtHole, doubtStairs, doubtRough)
//  heap: ময়লা, ইট বা মালের স্তূপ। low: গর্ত বা স্তূপের সবচেয়ে জোরালো ঘরটা ছবির কত নিচে (বড় = কাছে)।
//  sides: পাশের মাটিতে গর্ত বা স্তূপ, সেদিকে সরতে বলার আগে দেখা হয়
function groundDoubt(raw, classes, gh = 22, gw = 16) {
  const n = classes.length, second = (k, from = 5, to = 11) => {
    let a = 0, b = 0, row = 0;
    if (k >= 0) for (let y = 9; y < gh; y++) for (let x = from; x < to; x++) {
      const p = raw[(y * gw + x) * n + k];
      if (p > a) { b = a; a = p; row = y; } else if (p > b) b = p;
    }
    return { p: b, low: (row + 1) / gh };
  };
  const at = (cls, ...r) => second(classes.indexOf(cls), ...r), hole = at('hole'), heap = at('heap');
  return { hole: hole.p, rough: at('broken').p, stairs: at('stairs').p, heap: heap.p, low: hole.p >= heap.p * 0.6 ? hole.low : heap.low,
    sides: { left: { hole: at('hole', 0, 5).p, heap: at('heap', 0, 5).p }, right: { hole: at('hole', 11, 16).p, heap: at('heap', 11, 16).p } } };
}

// skip: যে শ্রেণিগুলো মডেল আলাদা রাখা ছবিতে ভালো চেনেনি, সেগুলো অ্যাপে নেওয়া হয় না
function makeDetector(url, pixels, skip = []) {
  let net = null, classes, more = null, limits = null, lanes = null, room = null, hasScene = false, ground = null, zebra = null, doubt = null;
  async function load() {
    const m = await tf.loadGraphModel(url);
    classes = m.metadata.classes;
    more = m.metadata.more || null; // পরে শেখানো আলাদা মাথার শ্রেণি, থাকলে
    limits = m.metadata.clear || null;
    ground = m.metadata.ground || null; // মাটির বিপদের শ্রেণি (groundBoxes)
    hasScene = !!m.metadata.scene;  // ঘরের ভেতর নাকি বাইরে (০–১)
    net = m;
    const [H, W] = inputShape(3, 4, pixels);
    await detect(tf.zeros([H, W, 3], 'int32'), 1); // প্রথম অনুমান ধীর, আগেই একবার চালানো
  }
  // src: ভিডিও, ক্যানভাস বা টেনসর; ফল ০–১ মাপে। win: [x, y, মাপ] দিলে শুধু ওই চৌকো অংশ (ফলও ওই অংশের মাপে)
  async function detect(src, minScore, win = null) {
    let H, W, y0 = 0, part = 1;
    const out = tf.tidy(() => {
      let px = src instanceof tf.Tensor ? src : tf.browser.fromPixels(src);
      if (win) px = px.slice([win[1], win[0], 0], [win[2], win[2], 3]);
      const [h, w] = px.shape;
      if (limits && h / w > 1.4) { // ৯:১৬ ক্যামেরা: মাঝের ৩:৪ অংশ, দূরত্বের মাপ ওই মাপেই শেখানো
        const keep = Math.round((w * 4) / 3), top = (h - keep) >> 1;
        px = px.slice([top, 0, 0], [keep, w, 3]); y0 = top / h; part = keep / h;
      }
      [H, W] = inputShape(px.shape[1], px.shape[0], pixels);
      const upright = limits && H === 352 && W === 256; // আড়াআড়ি ফোনে দূরত্বের মাপ চলে না
      // দ্বিগুণ মাপে এনে ২×২ গড়: সরাসরি ছোট করলে খুঁটির মতো সরু জিনিস হারায়
      const x = tf.image.resizeBilinear(px, [2 * H, 2 * W]).expandDims().avgPool(2, 2, 'valid');
      const r = net.execute(x, ['boxes', ...(more ? ['more'] : []), ...(upright ? ['clear'] : []), ...(upright && ground ? ['ground'] : []), ...(hasScene ? ['scene'] : [])]);
      // সব উত্তর একসাথে জোড়া দিয়ে একবারে পড়া: আলাদা আলাদা পড়লে ফোনে কয়েক গুণ অপেক্ষা
      return tf.concat((Array.isArray(r) ? r : [r]).map((t) => t.flatten()));
    });
    if (src instanceof tf.Tensor) src.dispose();
    const raw = await out.data();
    out.dispose();
    const cells = H * W / 64 + H * W / 256 + H * W / 1024;
    const n = cells * (5 + classes.length), n2 = n + (more ? cells * (5 + more.length) : 0);
    room = hasScene ? raw[raw.length - 1] : null;
    const upright = raw.length > n2 + (hasScene ? 1 : 0), n3 = n2 + (limits ? 16 * limits.length : 0);
    const fl = upright && ground ? ground.indexOf('floor') : -1;       // মাটির ছকের শেষ স্তর: হাঁটার মতো খোলা মাটি
    const seen = fl < 0 ? null : groundSeen((y, x) => raw[n3 + (y * 16 + x) * ground.length + fl]);
    lanes = upright ? pathLanes(raw.subarray(n2, n2 + 16 * limits.length), limits, seen) : null;
    const first = decodeBoxes(raw, H, W, classes, minScore).filter((d) => !skip.includes(d.cls));
    const dets = more ? first.concat(decodeBoxes(raw.subarray(n, n2), H, W, more, minScore).filter((d) => !skip.includes(d.cls))) : first;
    zebra = null;
    doubt = upright && ground ? groundDoubt(raw.subarray(n3), ground) : null;
    if (upright && ground) for (const g of groundBoxes(raw.subarray(n3), ground)) {
      if (g.cls === 'zebra') { if (!zebra || g.cells > zebra.cells) zebra = g; continue; }  // বাধা নয়, খবর
      const same = dets.find((d) => d.cls === g.cls && (boxIoU(d.box, g.box) > 0.2 || inside(d.box, g.box) > 0.5 || inside(g.box, d.box) > 0.5));
      if (!same) dets.push(g); else if (g.score > same.score) same.score = g.score;         // দুভাবেই দেখা গেলে বেশি নিশ্চিত
    }
    if (y0) for (const d of dets) { d.box.y1 = y0 + d.box.y1 * part; d.box.y2 = y0 + d.box.y2 * part; }
    return dets;
  }
  // এই মডেল জিনিসটা আদৌ চেনে কি না: না চিনলে "দেখতে পাচ্ছি না" নয়, "জানি না" বলতে হয়
  const knows = (cls) => !!net && classes.concat(more || [], ground || []).includes(cls) && !skip.includes(cls);
  return { load, detect, knows, ready: () => !!net, clear: () => lanes, scene: () => room, zebra: () => zebra, doubt: () => doubt };
}
// আলাদা রাখা ছবিতে মাপা ফল: tools/street-model/RESULTS.md
const Street = makeDetector('models/street/model.json', 384 * 224, ['stall', 'obstacle', 'barrier', 'bump']);
// মানুষ, গাড়ি, পশু, আসবাব (COCO-র ৮০ শ্রেণি)। ডাস্টবিন, বালতি, গাছ শেখানো হয়েছিল, কিন্তু ঘরের কাপ-বেসিনকেও ওই নাম দিত, তাই রাখা হয়নি
const General = makeDetector('models/general/model.json', 384 * 224, []);
const Notes = makeDetector('models/taka/model.json', 416 * 416);

if (typeof module !== 'undefined') module.exports = { clearLanes, groundBoxes, groundDoubt, decodeBoxes, mergeDets, inputShape };
