// "ভুল ছিল" থেকে শেখা — এটা মডেল ট্রেনিং নয়।
// কোনো বস্তুর জন্য বারবার "ভুল ছিল" চাপলে শুধু সেই বস্তুর নিশ্চয়তার সীমা ফোনে একটু বাড়ে,
// ফলে মডেল কম নিশ্চিত হলে সেই বস্তুর কথা আর বলা হয় না। মডেল নিজে একটুও বদলায় না।
// নিরাপত্তা: যানবাহন ও মানুষের সীমা খুব বেশি বাড়ানো হয় না (আসল বিপদ যেন বাদ না পড়ে)।
'use strict';

const Learn = (() => {
  const KEY = 'learnedThresholds';
  const STEP = 0.05;          // প্রতি ২টি ভুলে এতটা
  const WRONGS_PER_STEP = 2;
  const CAP = 0.25;           // সাধারণ বস্তুর সর্বোচ্চ বাড়তি
  const CAP_SAFETY = 0.10;    // যানবাহন ও মানুষের সর্বোচ্চ বাড়তি
  const SAFETY = new Set(['person', 'car', 'bus', 'truck', 'motorcycle', 'bicycle', 'rickshaw', 'cng', 'van', 'auto', 'pole', 'pillar', 'stairs', 'hole']);

  const load = () => { try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } };
  let data = load();
  const save = () => localStorage.setItem(KEY, JSON.stringify(data));

  const extra = (cls) => {
    const d = data[cls];
    if (!d) return 0;
    const cap = SAFETY.has(cls) ? CAP_SAFETY : CAP;
    return Math.min(cap, STEP * Math.floor(d.wrong / WRONGS_PER_STEP));
  };
  Thresholds.setExtra(extra);

  // বলা বাক্য থেকে কোন দলের বস্তু (যেমন obstacle_left_mid → obstacle)
  function groupsOf(id) {
    if (!id) return [];
    if (id === 'blocked_ahead' || id === 'sides_both' || id === 'obstacle_gone') return ['obstacle'];
    if (id.startsWith('crowd_')) return ['person'];
    const g = id.split('_')[0];
    return GROUPS[g] ? [g] : [];
  }

  // "ভুল ছিল": বলা কথার সময়কার আসল সনাক্তকরণ থেকে দায়ী বস্তু (সেই দলের সবচেয়ে নিশ্চিতটি)
  function noteWrong(spoken, fallbackDets) {
    const groups = groupsOf(spoken && spoken.id);
    if (!groups.length) return null;
    const dets = (spoken && spoken.raw && spoken.raw.length) ? spoken.raw : (fallbackDets || []);
    const cand = dets.filter((d) => groups.includes(CLASS_TO_GROUP[d.cls])).sort((a, b) => b.score - a.score)[0];
    if (!cand) return null;
    const before = extra(cand.cls);
    data[cand.cls] = { wrong: ((data[cand.cls] && data[cand.cls].wrong) || 0) + 1 };
    save();
    return { cls: cand.cls, wrong: data[cand.cls].wrong, raised: extra(cand.cls) > before, threshold: Thresholds.of(cand.cls) };
  }

  function reset() { data = {}; localStorage.removeItem(KEY); }

  function summary() {
    return Object.entries(data).map(([cls, d]) => ({
      cls, wrong: d.wrong, extra: extra(cls), threshold: Thresholds.of(cls), base: Thresholds.base(cls),
    }));
  }

  return { noteWrong, reset, summary };
})();
