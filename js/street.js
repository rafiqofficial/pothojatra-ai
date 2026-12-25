// নিজেদের শেখানো দুটো ছোট মডেল (YOLOX-nano, প্রতিটি ~২ MB): খোলা ছবি দিয়ে শেখানো (CREDITS.md,
// tools/street-model)। সব হিসাব ফোনেই, অফলাইনে।
//  Street: ঢাকার রাস্তা — রিকশা, সিএনজি, ভ্যান, খুঁটি, ফুটপাত, খোলা ম্যানহোল, যা COCO-SSD চেনে না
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

// skip: যে শ্রেণিগুলো মডেল আলাদা রাখা ছবিতে ভালো চেনেনি, সেগুলো অ্যাপে নেওয়া হয় না
function makeDetector(url, pixels, skip = []) {
  let net = null, classes;
  async function load() {
    const m = await tf.loadGraphModel(url);
    classes = m.metadata.classes;
    net = m;
    const [H, W] = inputShape(9, 16, pixels);
    await detect(tf.zeros([H, W, 3], 'int32'), 1); // প্রথম অনুমান ধীর, আগেই একবার চালানো
  }
  // src: ভিডিও, ক্যানভাস বা টেনসর; ফল ০–১ মাপে
  async function detect(src, minScore) {
    let H, W;
    const out = tf.tidy(() => {
      const px = src instanceof tf.Tensor ? src : tf.browser.fromPixels(src);
      [H, W] = inputShape(px.shape[1], px.shape[0], pixels);
      // দ্বিগুণ মাপে এনে ২×২ গড়: সরাসরি ছোট করলে খুঁটির মতো সরু জিনিস হারায়
      return net.execute(tf.image.resizeBilinear(px, [2 * H, 2 * W]).expandDims().avgPool(2, 2, 'valid'));
    });
    if (src instanceof tf.Tensor) src.dispose();
    const raw = await out.data();
    out.dispose();
    return decodeBoxes(raw, H, W, classes, minScore).filter((d) => !skip.includes(d.cls));
  }
  return { load, detect, ready: () => !!net };
}
// আলাদা রাখা ছবিতে মাপা ফল: tools/street-model/RESULTS.md
const Street = makeDetector('models/street/model.json', 384 * 224, ['stairs', 'stall', 'obstacle', 'barrier', 'bump']);
const Notes = makeDetector('models/taka/model.json', 416 * 416);

if (typeof module !== 'undefined') module.exports = { decodeBoxes, mergeDets, inputShape };
