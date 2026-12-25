// নিজেদের শেখানো দুটো ছোট মডেল (YOLOX-nano, প্রতিটি ~২ MB): খোলা ছবি দিয়ে শেখানো (CREDITS.md,
// tools/street-model)। সব হিসাব ফোনেই, অফলাইনে।
//  Street: ঢাকার রাস্তা — রিকশা, সিএনজি, ভ্যান, খুঁটি, ফুটপাত, খোলা ম্যানহোল, সিঁড়ি, যা COCO-SSD চেনে না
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

// দুটো মডেলের ফল এক তালিকায়: রাস্তার মডেল যা ধরেছে, COCO-SSD-র একই জায়গার বাক্স বাদ।
//  রিকশা/সিএনজি/ভ্যানকে COCO-SSD সাইকেল, মোটরসাইকেল বা গাড়ি ভাবে, তাই যানবাহনে নাম না মিললেও বাদ।
const WHEELS = new Set(['car', 'bus', 'truck', 'motorcycle', 'bicycle', 'train', 'rickshaw', 'cng', 'van']);
const RIDDEN = new Set(['rickshaw', 'cng', 'van']);
function mergeDets(street, coco, held) {
  const out = street.slice();
  for (const d of coco) {
    const same = street.some((s) => (s.cls === d.cls && boxIoU(s.box, d.box) > 0.45) ||
      // রিকশা বা সিএনজির যাত্রী আলাদা "মানুষ" নয় (নইলে ভিড় বলে ভুল হয়)
      (d.cls === 'person' && RIDDEN.has(s.cls) && s.score >= 0.5 && inside(d.box, s.box) > 0.85) ||
      (WHEELS.has(s.cls) && WHEELS.has(d.cls) && (boxIoU(s.box, d.box) > 0.4 || inside(d.box, s.box) > 0.7)));
    if (!same) out.push(held ? { ...d, held: true } : d);
  }
  return out;
}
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
};
function clearLanes(raw, limits, cfg = CLEAR_CFG) {
  const hit = ([a, b, lim]) => {
    const j = limits.indexOf(lim);
    let n = 0;
    for (let k = a; k <= b; k++) if (raw[k * limits.length + j] > cfg.sure) n++;
    return n >= 2;
  };
  const lane = (c) => (c.near.some(hit) ? 'near' : c.mid.some(hit) ? 'mid' : 'none');
  return { left: lane(cfg.left), center: lane(cfg.center), right: lane(cfg.right) };
}

// skip: যে শ্রেণিগুলো মডেল আলাদা রাখা ছবিতে ভালো চেনেনি, সেগুলো অ্যাপে নেওয়া হয় না
function makeDetector(url, pixels, skip = []) {
  let net = null, classes, limits = null, lanes = null;
  async function load() {
    const m = await tf.loadGraphModel(url);
    classes = m.metadata.classes;
    limits = m.metadata.clear || null;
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
      const r = net.execute(x, upright ? ['boxes', 'clear'] : ['boxes']);
      // দুটো উত্তর একসাথে জোড়া দিয়ে একবারে পড়া: দুবার পড়লে ফোনে দ্বিগুণ অপেক্ষা
      return upright ? tf.concat([r[0].flatten(), r[1].flatten()]) : (Array.isArray(r) ? r[0] : r).flatten();
    });
    if (src instanceof tf.Tensor) src.dispose();
    const raw = await out.data();
    out.dispose();
    const n = (H * W / 64 + H * W / 256 + H * W / 1024) * (5 + classes.length);
    lanes = raw.length > n ? clearLanes(raw.subarray(n), limits) : null;
    const dets = decodeBoxes(raw, H, W, classes, minScore).filter((d) => !skip.includes(d.cls));
    if (y0) for (const d of dets) { d.box.y1 = y0 + d.box.y1 * part; d.box.y2 = y0 + d.box.y2 * part; }
    return dets;
  }
  return { load, detect, ready: () => !!net, clear: () => lanes };
}
// আলাদা রাখা ছবিতে মাপা ফল: tools/street-model/RESULTS.md
const Street = makeDetector('models/street/model.json', 384 * 224, ['stall', 'obstacle', 'barrier', 'bump']);
const Notes = makeDetector('models/taka/model.json', 416 * 416);

if (typeof module !== 'undefined') module.exports = { clearLanes, decodeBoxes, mergeDets, inputShape };
