// "কত টাকার নোট?": ক্যামেরার সামনে ধরা নোট চেনা, অফলাইনে। প্রশ্ন বলতে বলতেই কয়েকটা সাময়িক ছবি তোলা হয় (শুধু ফোনের
// মেমোরিতে), সেগুলো দেখেই উত্তর, তাই নোট সরিয়ে ফেললেও চলে। উত্তর দেওয়ার পরেই ছবিগুলো মুছে যায়, কোথাও জমা বা পাঠানো হয় না।
// নিশ্চিত না হলে "বুঝতে পারছি না" — ভুল টাকা বলার চেয়ে না বলা ভালো। জাল নোট চেনে না।
'use strict';

// দুটো আলাদা মডেলের মত লাগে: Notes (ছবির কোথায় নোট, কোনটা) আর NoteName (কাছ থেকে দেখে কোনটা, নাকি নোটই নয়)।
// একটা মডেল একই ভুল বারবার করতে পারে (সংস্করণ ১১-এ গোলাপি ৫০-কে ১০ বলেছিল), দুটো মিলে একই ভুল করা অনেক কম হয়।
// প্রতিবার দেখায় নোটভেদে যতটা নিশ্চিত, সেটা প্রমাণ হিসেবে জমে (log-odds)। মাপা ফল: tools/street-model/RESULTS.md
const NOTE_CFG = {
  weight: 2,       // দ্বিতীয় মডেল বেশি নির্ভুল, তার প্রমাণের ওজন দ্বিগুণ
  proof: 14,       // দুটো মডেলের প্রমাণ মিলিয়ে এতটা
  each: 2, own: 3, // প্রথম আর দ্বিতীয় মডেলের নিজের প্রমাণ অন্তত এতটা
  none: 0.25,      // "নোটই নয়"-এর প্রমাণ এর বেশি হলে চুপ
  solo: 12, soloLooks: 3, soloMean: 2.2, // প্রথমটা একমত না হলেও চলে, যদি দ্বিতীয়টা অনেক ছবিতে টানা এতটা নিশ্চিত থাকে
  lead: 1.5,       // দ্বিতীয় সম্ভাব্য নোটের চেয়ে স্পষ্ট এগিয়ে
  looks: 2,        // অন্তত এতগুলো আলাদা ছবি
  alone: 18,       // দ্বিতীয় মডেল না খুললে আগের কড়া নিয়ম
};
function createNoteReader(cfg = NOTE_CFG, second = false) {
  const a = {}, b = {};    // প্রথম আর দ্বিতীয় মডেলের প্রমাণ
  let two = 0, n = 0;      // একসাথে আলাদা দুটো নোট কতবার দেখা গেছে; কয়টা ছবি
  const odds = (p) => Math.max(0, Math.log(p / (1 - p)) + 0.4), clip = (p) => Math.min(0.98, Math.max(0.02, p));
  return {
    // looks: একই ছবির এক বা দুইবার দেখা, প্রতিটা [{cls, score, box}]। names: দ্বিতীয় মডেলের [{ '500': ০–১, none: … }]
    // ফেরত: '500' | 'many' | null
    add(looks, names = []) {
      n++;
      for (const dets of looks) {
        const best = {};
        for (const d of dets) if (!(best[d.cls]?.score >= d.score)) best[d.cls] = d;
        for (const c in best) a[c] = (a[c] || 0) + odds(clip(best[c].score));
        const sure = Object.values(best).filter((d) => d.score >= 0.8);
        if (sure.length > 1 && sure.some((d) => boxIoU(d.box, sure[0].box) < 0.2)) two++;
      }
      for (const p of names) for (const c in p) b[c] = (b[c] || 0) + odds(clip(p[c]));
      if (two >= 4) return 'many';
      const sum = {}; for (const c of new Set([...Object.keys(a), ...Object.keys(b)])) if (c !== 'none') sum[c] = (a[c] || 0) + cfg.weight * (b[c] || 0);
      const [top, next] = Object.entries(sum).sort((x, y) => y[1] - x[1]);
      if (!top || two > 1) return null;
      if (!second) return top[1] >= cfg.alone && top[1] - cfg.lead * (next ? next[1] : 0) >= cfg.alone * 0.6 ? top[0] : null;
      const first = a[top[0]] || 0, own = b[top[0]] || 0;
      if (n < cfg.looks || top[1] < cfg.proof || own < cfg.own || (b.none || 0) > cfg.none * own) return null;
      if (first < cfg.each && !(own >= cfg.solo && n >= cfg.soloLooks && own >= cfg.soloMean * n)) return null;
      return top[1] - cfg.lead * (next ? next[1] : 0) >= cfg.proof * 0.6 ? top[0] : null;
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
  const MAX_MS = 11000;       // একবার প্রশ্ন করলে এতক্ষণ খোঁজে, বারবার প্রশ্ন করতে হয় না
  const HINT_MS = 1500;       // এর মধ্যে নোট চোখে না পড়লে "মেলে ধরুন" (একবারই)
  const FLIP_MS = 4500;       // নোট দেখা যাচ্ছে কিন্তু বোঝা যাচ্ছে না: "উল্টে আবার ধরুন" (একবারই)
  const AFTER_MS = 4000;      // উত্তরের পর এতক্ষণ নোট নামানোর সময়: এর মধ্যে হাতের নোটটাকে "সামনে মানুষ" বলা হয় না
  const KEEP = { n: 4, gapMs: 300, oldMs: 7000, px: 640 };
  let job = null, loading = null, restUntil = 0, autoAt = -Infinity;
  // দুই মাপে (পুরো ছবি, আর নোটের চৌকো অংশ) একবার করে চালিয়ে রাখা: প্রথমবার চালাতে কয়েক গুণ বেশি সময় লাগে
  const load = () => (loading ||= Notes.load().then(() => Notes.detect(tf.zeros([416, 416, 3], 'int32'), 1)).then(() => NoteName.load().catch((e) => console.warn('নোটের দ্বিতীয় মডেল খোলেনি', e))).catch((e) => { loading = null; throw e; }));

  // ---------- সাময়িক ছবি ----------
  let shots = [];            // [{ cv, w, h, at }], একই কয়টা ক্যানভাস ঘুরেফিরে ব্যবহার হয়
  const spare = [];
  function snap() {
    const vw = video.videoWidth, vh = video.videoHeight; if (!vw) return null;
    const k = Math.min(1, KEEP.px / Math.max(vw, vh)), cv = spare.pop() || document.createElement('canvas'), w = Math.round(vw * k), h = Math.round(vh * k);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    cv.getContext('2d').drawImage(video, 0, 0, w, h);
    return { cv, w, h, at: performance.now() };
  }
  function drop(s) { s.cv.getContext('2d').clearRect(0, 0, s.w, s.h); if (spare.length < KEEP.n + 2) spare.push(s.cv); }
  // প্রশ্ন বলা চলার সময় ডাকা হয় (js/ask.js)
  function keep() {
    const now = performance.now();
    if (job || (shots.length && now - shots[shots.length - 1].at < KEEP.gapMs)) return;
    const s = snap(); if (!s) return;
    shots.push(s);
    while (shots.length > KEEP.n || now - shots[0].at > KEEP.oldMs) drop(shots.shift());
  }
  function forget() { shots.forEach(drop); shots = []; }

  // প্রশ্ন এলে শুরু; আসল কাজ হয় step()-এ, মূল লুপের ফাঁকে ফাঁকে, যাতে গাড়ির সতর্কতা বন্ধ না হয়
  function ask(auto = false) {
    if (!running || (auto && job)) return;
    if (!auto) { Sound.stopAll(); Sound.cue(1); caption('ছবি তুলে নোটটা দেখছি…'); }
    const now = performance.now(), s = snap();
    while (shots.length && now - shots[0].at > KEEP.oldMs) drop(shots.shift());
    const mine = job = { auto, reader: null, start: now, seen: 0, hinted: false, flipped: false, told: false, shots: shots.concat(s || []) };
    shots = [];
    // মডেল ২০ সেকেন্ডেও না খুললে ছেড়ে দেওয়া, নইলে সাধারণ সতর্কতা চুপ থেকে যেত
    setTimeout(() => { if (job === mine && !Notes.ready()) { end(); if (!auto) answer('model_error'); } }, 20000);
    load().then(() => { mine.start = performance.now(); })
      .catch((e) => { console.warn(e); if (job === mine) { end(); if (!auto) answer('model_error'); } });
  }
  function end() { if (job) job.shots.forEach(drop); job = null; forget(); }
  async function look(src, w, h) {
    const looks = [await Notes.detect(src, 0.05)], found = looks[0][0], names = [];
    if (found) {
      const win = noteWindow(found.box, w, h);
      looks.push(await Notes.detect(src, 0.05, win));
      if (NoteName.ready()) names.push(...await NoteName.names(src, [NoteName.around(found.box, w, h)]));
    }
    return { looks, names, found };
  }
  async function step(src, w, h) {
    if (!job || !Notes.ready()) return;
    const mine = job, now = performance.now(), shot = mine.shots.shift();
    mine.reader ||= createNoteReader(NOTE_CFG, NoteName.ready());
    const r = await look(shot ? shot.cv : src, shot ? shot.w : w, shot ? shot.h : h);
    if (shot) drop(shot);
    if (job !== mine) return;
    if (r.found && r.found.score > 0.3) mine.seen++;
    const note = mine.reader.add(r.looks, r.names);
    if (note) { end(); finish(note, mine.auto); return; }
    mine.looks = (mine.looks || 0) + 1;
    if (mine.auto) { if (now - mine.start > 2500 && mine.looks >= 4) end(); return; }
    if (mine.shots.length) return;
    // তোলা ছবিগুলো শেষ, এখনো নিশ্চিত নয়: সরাসরি দেখা চলতে থাকে
    if (now - mine.start > MAX_MS) { end(); finish(null); return; }
    if (!mine.seen && !mine.hinted && now - mine.start > HINT_MS) { mine.hinted = true; answer('money_wait'); }
    if (mine.seen > 3 && !mine.flipped && now - mine.start > FLIP_MS && !Sound.isBusy()) { mine.flipped = true; answer('note_flip'); }
  }
  function finish(note, auto = false) {
    if (!running) return;
    if (Sound.inDanger() || (auto && Sound.isBusy())) { setTimeout(() => finish(note, auto), 250); return; }
    if (auto) { if (note !== 'many') { autoNote = note; answer('note_' + note); } return; }
    restUntil = performance.now() + AFTER_MS;
    autoNote = note; autoAt = performance.now();
    answer(note ? 'note_' + note : 'note_unknown');
  }

  // ---------- প্রশ্ন ছাড়াই ----------
  // নোট ক্যামেরার সামনে কাছ থেকে ধরে রাখলে নিজে থেকেই বলে। নিশ্চিত না হলে চুপ থাকে। একই নোট বারবার বলে না: নোট সরিয়ে
  // কয়েক সেকেন্ড পরে আবার ধরলে তবেই আবার।
  // দরজা: দ্বিতীয় (ছোট) মডেল ছবির মাঝখানটা দেখে বলে সেখানে আদৌ নোট আছে কি না। হ্যাঁ হলে তবেই পুরো যাচাই (দুটো মডেল, কয়েকটা ছবি)।
  const AUTO = { sure: 0.9, goneMs: 3000, gapMs: 2500 };
  let heldAt = -Infinity, autoNote = null, autoOn = localStorage.getItem('noteAuto') !== 'off';
  // কতক্ষণ পরপর দেখা হবে তা মূল লুপ ঠিক করে (js/app.js)
  async function watch(src, w, h) {
    const now = performance.now();
    if (!autoOn || job || !NoteName.ready()) return;
    const m = Math.min(w, h), [p] = await NoteName.names(src, [[(w - m) / 2, (h - m) / 2, m]]);
    if (1 - p.none < AUTO.sure) { if (now - heldAt > AUTO.goneMs) autoNote = null; return; }
    heldAt = now;
    if (job || !running || autoNote || sosOpen || Act.open() || now - autoAt < AUTO.gapMs) return;
    autoAt = now; ask(true);
  }
  const show = () => label('btn-note-auto', autoOn ? 'চালু' : 'বন্ধ', 'টাকার নোট নিজে থেকে বলা: ' + (autoOn ? 'চালু' : 'বন্ধ'));
  $('btn-note-auto').addEventListener('click', () => { autoOn = !autoOn; localStorage.setItem('noteAuto', autoOn ? 'on' : 'off'); show(); });
  show();

  return { ask: () => ask(), step, keep, forget, watch, warm: () => load().catch((e) => console.warn(e)),
    busy: () => (!!job && !job.auto) || performance.now() < restUntil, working: () => !!job, kept: () => shots.length, cancel() { end(); autoNote = null; } };
})();

if (typeof module !== 'undefined') module.exports = { createNoteReader, noteWindow };
