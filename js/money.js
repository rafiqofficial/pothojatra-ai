// "কত টাকার নোট?": ক্যামেরার সামনে ধরা নোট চেনা, অফলাইনে। কয়েকটা ফ্রেম মিলিয়ে তবেই উত্তর;
// নিশ্চিত না হলে "বুঝতে পারছি না" — ভুল টাকা বলার চেয়ে না বলা ভালো। জাল নোট চেনে না।
'use strict';

// কয়েক ফ্রেমের ফল থেকে সিদ্ধান্ত। frames: প্রতি ফ্রেমের [{cls, score}]; null = এখনো নিশ্চিত নয়
//  ফেরত: '500' | 'many' (একসাথে একাধিক রকম নোট) | null
const NOTE_MIN = 0.85;     // এক ফ্রেমে এতটা নিশ্চিত হলে ভোট (মাপা: tools/street-model/RESULTS.md; কমালে পুরনো ২০ টাকাকে ১০০ বলার ভুল বাড়ে)
const NOTE_VOTES = 3;      // একই নোটের এতগুলো ভোট চাই
function decideNote(frames) {
  const votes = {};
  let mixed = 0;
  for (const dets of frames) {
    const sure = new Set(dets.filter((d) => d.score >= NOTE_MIN).map((d) => d.cls));
    if (sure.size > 1) mixed++;
    else for (const c of sure) votes[c] = (votes[c] || 0) + 1;
  }
  if (mixed >= NOTE_VOTES) return 'many';
  const [top, next] = Object.entries(votes).sort((a, b) => b[1] - a[1]);
  // অন্য কোনো নোটের ভোটও থাকলে অন্তত তিনগুণ বেশি হতে হবে
  return top && top[1] >= NOTE_VOTES && top[1] >= 3 * (next ? next[1] : 0) ? top[0] : null;
}

const Money = (() => {
  const MAX_MS = 5000, MAX_FRAMES = 12;
  let job = null, loading = null;
  const load = () => (loading ||= Notes.load().catch((e) => { loading = null; throw e; }));

  // প্রশ্ন এলে শুরু; আসল কাজ হয় step()-এ, মূল লুপের ফাঁকে ফাঁকে, যাতে রাস্তার সতর্কতা বন্ধ না হয়
  function ask() {
    if (!running) return;
    answer('money_wait');
    job = { frames: [], until: Infinity };
    // মডেল ২০ সেকেন্ডেও না খুললে ছেড়ে দেওয়া, নইলে সাধারণ সতর্কতা চুপ থেকে যেত
    const mine = job;
    setTimeout(() => { if (job === mine) { job = null; answer('model_error'); } }, 20000);
    load().then(() => { if (job) job.until = performance.now() + MAX_MS; })
      .catch((e) => { console.warn(e); job = null; answer('model_error'); });
  }
  async function step(src) {
    if (!job || !Notes.ready()) return;
    const mine = job;
    mine.frames.push(await Notes.detect(src, 0.3));
    if (job !== mine) return;
    const note = decideNote(mine.frames);
    if (!note && mine.frames.length < MAX_FRAMES && performance.now() < mine.until) return;
    job = null;
    finish(note);
  }
  function finish(note) {
    if (!running) return;
    if (Sound.inDanger()) { setTimeout(() => finish(note), 250); return; }
    answer(note ? 'note_' + note : 'note_unknown');
  }
  return { ask, step, busy: () => !!job, cancel() { job = null; } };
})();

if (typeof module !== 'undefined') module.exports = { decideNote };
