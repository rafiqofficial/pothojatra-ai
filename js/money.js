// "কত টাকার নোট?": ক্যামেরার সামনে ধরা নোট চেনা, অফলাইনে। একবার জিজ্ঞেস করলেই হয়; কয়েকবার দেখে মিললে উত্তর,
// নিশ্চিত না হলে "বুঝতে পারছি না" — ভুল টাকা বলার চেয়ে না বলা ভালো। জাল নোট চেনে না।
'use strict';

// প্রতিবার দেখায় নোটভেদে যতটা নিশ্চিত, সেটা প্রমাণ হিসেবে জমে (log-odds)। একবার খুব নিশ্চিত হওয়ার চেয়ে
// কয়েকবার মোটামুটি নিশ্চিত হওয়া একই নোটের পক্ষে বেশি শক্ত প্রমাণ, তাই একটু ভাঁজ বা বাঁকা নোটেও উত্তর আসে।
// মাপা ফল: tools/street-model/RESULTS.md
const NOTE_PROOF = 18;     // এতটা প্রমাণ জমলে উত্তর
const NOTE_LEAD = 1.5;     // দ্বিতীয় সম্ভাব্য নোটের চেয়ে স্পষ্ট এগিয়ে থাকতে হবে
function createNoteReader() {
  const proof = {};
  let two = 0;             // একসাথে আলাদা দুটো নোট কতবার দেখা গেছে
  return {
    // looks: একই ফ্রেমের এক বা দুইবার দেখা; প্রতিটা [{cls, score, box}]। ফেরত: '500' | 'many' | null
    add(looks) {
      for (const dets of looks) {
        const best = {};
        for (const d of dets) if (!(best[d.cls]?.score >= d.score)) best[d.cls] = d;
        for (const c in best) {
          const p = Math.min(0.98, Math.max(0.02, best[c].score));
          proof[c] = (proof[c] || 0) + Math.max(0, Math.log(p / (1 - p)) + 0.4);
        }
        const sure = Object.values(best).filter((d) => d.score >= 0.8);
        if (sure.length > 1 && sure.some((d) => boxIoU(d.box, sure[0].box) < 0.2)) two++;
      }
      if (two >= 4) return 'many';
      const [top, next] = Object.entries(proof).sort((a, b) => b[1] - a[1]);
      if (!top || two > 1) return null;
      return top[1] >= NOTE_PROOF && top[1] - NOTE_LEAD * (next ? next[1] : 0) >= NOTE_PROOF * 0.6 ? top[0] : null;
    },
  };
}
// নোটটা ছবির যেখানেই থাকুক, তার চারপাশের চৌকো অংশ (আরেকবার কাছ থেকে দেখার জন্য): [x, y, মাপ] পিক্সেলে
function noteWindow(box, w, h) {
  const bw = (box.x2 - box.x1) * w, bh = (box.y2 - box.y1) * h;
  const side = Math.round(Math.min(Math.max(1.2 * Math.max(bw, bh), 120), w, h));
  const at = (c, max) => Math.round(Math.min(Math.max(0, c - side / 2), max - side));
  return [at(((box.x1 + box.x2) / 2) * w, w), at(((box.y1 + box.y2) / 2) * h, h), side];
}

const Money = (() => {
  const MAX_MS = 14000;       // একবার প্রশ্ন করলে এতক্ষণ খোঁজে, বারবার প্রশ্ন করতে হয় না
  const HINT_MS = 1800;       // এর মধ্যে নোট চোখে না পড়লে "মেলে ধরুন" (একবারই)
  const AFTER_MS = 4000;      // উত্তরের পর এতক্ষণ নোট নামানোর সময়: এর মধ্যে হাতের নোটটাকে "সামনে মানুষ" বলা হয় না (বিপদের কথা থামে না)
  let job = null, loading = null, restUntil = 0;
  // দুই মাপে (পুরো ছবি, আর নোটের চৌকো অংশ) একবার করে চালিয়ে রাখা: প্রথমবার চালাতে কয়েক গুণ বেশি সময় লাগে
  const load = () => (loading ||= Notes.load().then(() => Notes.detect(tf.zeros([416, 416, 3], 'int32'), 1)).catch((e) => { loading = null; throw e; }));

  // প্রশ্ন এলে শুরু; আসল কাজ হয় step()-এ, মূল লুপের ফাঁকে ফাঁকে, যাতে গাড়ির সতর্কতা বন্ধ না হয়
  function ask() {
    if (!running) return;
    Sound.stopAll();
    Sound.cue(1);
    caption('নোটটা দেখছি…');
    const mine = job = { reader: createNoteReader(), start: performance.now(), seen: false, hinted: false };
    // মডেল ২০ সেকেন্ডেও না খুললে ছেড়ে দেওয়া, নইলে সাধারণ সতর্কতা চুপ থেকে যেত
    setTimeout(() => { if (job === mine && !Notes.ready()) { job = null; answer('model_error'); } }, 20000);
    load().then(() => { mine.start = performance.now(); })
      .catch((e) => { console.warn(e); if (job === mine) { job = null; answer('model_error'); } });
  }
  async function step(src, w, h) {
    if (!job || !Notes.ready()) return;
    const mine = job, now = performance.now();
    const looks = [await Notes.detect(src, 0.05)];
    const found = looks[0][0];
    if (found) looks.push(await Notes.detect(src, 0.05, noteWindow(found.box, w, h)));
    if (job !== mine) return;
    if (found && found.score > 0.3) mine.seen = true;
    const note = mine.reader.add(looks);
    if (note) { job = null; finish(note); return; }
    if (now - mine.start > MAX_MS) { job = null; finish(null); return; }
    if (!mine.seen && !mine.hinted && now - mine.start > HINT_MS) { mine.hinted = true; answer('money_wait'); }
  }
  function finish(note) {
    if (!running) return;
    if (Sound.inDanger()) { setTimeout(() => finish(note), 250); return; }
    restUntil = performance.now() + AFTER_MS;
    answer(note ? 'note_' + note : 'note_unknown');
  }
  return { ask, step, warm: () => load().catch((e) => console.warn(e)), busy: () => !!job || performance.now() < restUntil, cancel() { job = null; } };
})();

if (typeof module !== 'undefined') module.exports = { createNoteReader, noteWindow };
