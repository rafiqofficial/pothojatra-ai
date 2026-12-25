// সিদ্ধান্ত ইঞ্জিন: কী বলা হবে, কখন বলা হবে, কোন দিকে যেতে বলা হবে।
//
// পুরো ক্যামেরার ছবি তিন ভাগ: বাম | মাঝখান | ডান। কোনো ভাগের যেকোনো জায়গায় (উপরে, নিচে) বাধা এলেই সেই
// ভাগ "বন্ধ"। বাধা আসে দুই উৎস থেকে:
//  ১) নাম-জানা জিনিস (COCO-SSD আর রাস্তার মডেলের বাক্স)
//  ২) "পথ খোলা?" মাপ (js/street.js, clear): নাম না জানলেও সামনে কত কাছে কিছু আছে। দেয়াল, দোকান, বালতি,
//     একদম গায়ের কাছে চলে আসা মানুষ এখান থেকেই ধরা পড়ে। নাম নিশ্চিত না হলে শুধু "বাধা" বলা হয়।
//
// কী বলা হয় (উপরেরটা আগে):
//  ১) সামনে কাছে বা ধেয়ে আসা যানবাহন → বিপ + "থামুন" (সব থামিয়ে)
//  ২) সামনে কাছে যেকোনো বাধা → কী বাধা + কোন দিকে চাপবেন (চলমান সাধারণ কথা থামিয়ে, সাথে সাথে)
//  ৩) পাশ থেকে গাড়ি কাছে আসছে
//  ৪) সামনে একটু দূরে বাধা → কী বাধা + কোন দিকে
//  ৫) আগের বলা দিকটা বন্ধ হয়ে গেলে, বা বাধা তখনো সামনে থাকলে → আবার দিক
//  ৬) দুই পাশে বাধা → "মাঝখান দিয়ে"; এক পাশে কাছে বাধা → অন্য পাশে চাপতে বলা
//  ৭) সামনের বাধা কেটে গেলে → "ছড়ি দিয়ে দেখে সোজা এগোন"
//  ৮) কিছু না থাকলে ১৫ সেকেন্ডে একটা নরম "টিক"
//
// কোন দিকে: যে ভাগ খোলা শুধু সেদিকে; কাছের বা এগিয়ে আসা গাড়ির দিকে কখনো নয়; ফুটপাত দেখা গেলে শুধু ফুটপাতের দিকে।
//  তিন ভাগই বন্ধ হলে দিক বানিয়ে বলা হয় না: "থামুন"। "নিরাপদ", মিটার, "পিছিয়ে যান" কখনো নয়।
//
// নাম: এক ফ্রেমের ভুল নাম বলা হয় না। প্রতিটি বস্তুর জন্য ফ্রেমে ফ্রেমে ভোট জমে; সিঁড়ি আর খুঁটির
//  বেশি ভোট লাগে (রাস্তায় পরীক্ষায় ভাঙা ফুটপাতকে সিঁড়ি আর বালতিকে খুঁটি বলেছিল)।
//
// বিরক্তি কমানো: একই ভাগে একই বাধা থাকলে আবার বলা হয় না, শুধু আরও কাছে এলে বা দিক বদলালে। একই সাধারণ
//  কথা বারবার এলে ফাঁক ৮ → ১৬ → ৩২ সেকেন্ড। সাধারণ দুটো কথার মাঝে অন্তত ৩ সেকেন্ড।
'use strict';

const LANE_DIRS = ['left', 'center', 'right'];
const ENGINE_CFG = {
  leftEdge: 1 / 3,         // এর বামে = বাম
  rightEdge: 2 / 3,        // এর ডানে = ডান; মাঝখানে = সামনে
  dirMargin: 0.05,         // বাম↔ডান বদলাতে মাঝরেখা পেরিয়ে এতটা যেতে হবে
  corridor: 0.5,           // বস্তুর এতটা মাঝের ভাগে, বা মাঝের ভাগের এতটা ঢাকলে = সামনে
  corridorNear: 0.3,       // কাছের জিনিস মাঝের ভাগের এতটা ঢাকলেই সামনে (কাছে শরীর বেশি জায়গা নেয়)
  corridorMargin: 0.12,    // সামনে↔পাশ বদলাতে corridor-এর দুপাশে এই overlap
  cover: 0.35,             // বস্তু কোনো ভাগের এতটা ঢাকলে সেই ভাগ বন্ধ
  dirMinMs: 300,           // ২ ফ্রেম এতক্ষণ ধরে নতুন দিক দেখালেও বদল মানা হয়
  dirFrames: 3,
  appearFrames: 2,
  goneFrames: 3,
  zoneFrames: 2,
  clearUp: 2, clearDown: 3, // "পথ খোলা?" মাপ: বন্ধ মানতে ২ ফ্রেম, খোলা মানতে ৩ ফ্রেম
  matchIoU: 0.15,          // আগের ফ্রেমের বাক্সের সাথে এতটা মিললে একই বস্তু
  matchDist: 0.2,          // অথবা মাঝখানের দূরত্ব এর কম হলে
  renameIoU: 0.5,          // নাম আলাদা হলেও এতটা মিললে একই বস্তু (মডেল নাম বদলেছে)
  minGapMs: 3000,
  repeatMs: 8000,
  dangerRepeatMs: 4000,
  dangerTrackMs: 2500,
  urgentRepeatMs: 5000,    // সামনে কাছের একই বাধার কথা আবার বলার আগে
  crowdSome: 2,            // সামনে ২-৪ জন: "কয়েকজন মানুষ"
  crowdMany: 5,
  crowdCooldownMs: 10000,
  nameWaitMs: 350,         // একটু দূরের নামহীন বাধা: নাম চেনার জন্য এতটুকু অপেক্ষা
  goAgainMs: 6000,         // বাধা তখনো সামনে, একই দিক আবার বলার আগে
  goFlipMs: 4000,          // উল্টো দিকে পাঠানোর আগে (আগের দিকটা খোলা থাকলে সেটাই থাকে)
  searchAgainMs: 9000,
  laneFreeMs: 1500,        // এতক্ষণ খোলা থাকলে পাশের ভাগের "বলা হয়েছে" মুছে যায়
  clearMs: 900,            // সামনে এতক্ষণ খোলা থাকলে "সোজা এগোন"
  aheadGapMs: 6000,
  sideQuietMs: 5000,       // পাশে একটু দূরের জিনিস: এতক্ষণ চুপ থাকলে তবেই
  pathKeepMs: 1500,        // ফুটপাত শেষ দেখার পর এতক্ষণ মনে রাখা
  pathMin: 0.5,            // ফুটপাত দেখা গেলে পাশের অন্তত এতটা ফুটপাত হতে হবে
  footMs: 8000,            // গর্ত/সিঁড়ির কথা বলার পর এতক্ষণ "সোজা এগোন" নয় (পায়ের কাছে থাকতে পারে)
  tickMs: 15000,
  nearArea: 0.35,          // বাক্স ফ্রেমের এতটা ঢাকলে "কাছে"
  smooth: 0.65,            // বাক্সের কাঁপুনি কমানো: নতুন মাপের ওজন
  zoneSlack: 0.88,         // দূরের অঞ্চলে ফিরতে সীমার এতটা নিচে নামতে হবে (কাছে↔মাঝারি দোলা বন্ধ)
  approachTau: 3,          // সেকেন্ড: এর মধ্যে পৌঁছে যাবে মনে হলে "কাছে চলে আসছে"
  approachMinMs: 600,
  approachMinSize: 0.12,
  approachSideMs: 12000,
  habitWindowMs: 60000,
};
// নাম নিশ্চিত হতে কত ভোট (প্রতি ফ্রেমে পুরনো ভোট ২০% কমে, নতুন ভোট ১), আর কত score-এর ভোট পুরো ধরা হয়
const NAME_VOTES = { default: [1.6, 0], stairs: [2.9, 0.5], pole: [2.4, 0.45] };

// দূরত্ব-অঞ্চল: বাক্সের উচ্চতা ও নিচের প্রান্ত (০–১) থেকে আনুমানিক। মাঠে মান ঠিক করতে হবে।
// ground: খুঁটি, সিঁড়ি, গর্তের মতো মাটিতে লাগানো জিনিস। খুঁটি লম্বা বলে দূর থেকেও বড় দেখায়, গর্ত
//  চ্যাপ্টা বলে কাছেও ছোট; তাই শুধু মাটি ছোঁয়ার জায়গা (নিচের প্রান্ত) দেখা হয়। বুকের উচ্চতায় সোজা
//  ধরা ফোনের জ্যামিতি থেকে হিসাব করা মান, ফোনে মেপে ঠিক করা হয়নি।
function zoneOf(box, k = 1, ground = false) {
  if (ground) return box.y2 >= 0.86 * k ? 'near' : box.y2 >= 0.7 * k ? 'mid' : 'far';
  const h = box.y2 - box.y1;
  const bottom = box.y2;
  const area = (box.x2 - box.x1) * h;
  if (h >= 0.5 * k || (bottom >= 0.9 * k && h >= 0.25 * k) || area >= ENGINE_CFG.nearArea * k) return 'near';
  if (h >= 0.25 * k || bottom >= 0.75 * k) return 'mid';
  return 'far';
}
// দূরে সরার সময় একটু ছাড়, যাতে সীমানায় অঞ্চল দোল না খায়
function zoneWithSlack(box, current, cfg = ENGINE_CFG, ground = false) {
  const z = zoneOf(box, 1, ground);
  if (!current || ZONE_RANK[z] >= ZONE_RANK[current]) return z;
  const relaxed = zoneOf(box, ground ? 0.95 : cfg.zoneSlack, ground);
  return ZONE_RANK[relaxed] >= ZONE_RANK[current] ? current : relaxed;
}

// বাক্সের মাপ বাড়ার হার থেকে পৌঁছাতে আনুমানিক সময় (সেকেন্ড); বড় না হলে Infinity
function timeToReach(hist, key = 'h', cfg = ENGINE_CFG) {
  const n = hist.length;
  if (n < 3 || hist[n - 1].t - hist[0].t < cfg.approachMinMs) return Infinity;
  let st = 0, sy = 0, stt = 0, sty = 0;
  for (const p of hist) { const t = (p.t - hist[0].t) / 1000, y = Math.log(p[key]); st += t; sy += y; stt += t * t; sty += t * y; }
  const rate = (n * sty - st * sy) / (n * stt - st * st);
  return rate > 0 ? 1 / rate : Infinity;
}

// বস্তু হাঁটার পথ (মাঝের ভাগ) কতটা জুড়ে আছে: ০–১
//  = সর্বোচ্চ(বস্তুর কত অংশ মাঝের ভাগে, মাঝের ভাগের কত অংশ বস্তু ঢেকেছে)
function corridorShare(box, cfg = ENGINE_CFG) {
  const w = Math.max(1e-6, box.x2 - box.x1), ov = laneCover(box, 'center', cfg) * (cfg.rightEdge - cfg.leftEdge);
  return Math.max(ov / w, ov / (cfg.rightEdge - cfg.leftEdge));
}
// কোনো ভাগের কত অংশ বস্তু ঢেকেছে
function laneCover(box, d, cfg = ENGINE_CFG) {
  const a = d === 'left' ? 0 : d === 'center' ? cfg.leftEdge : cfg.rightEdge;
  const b = d === 'left' ? cfg.leftEdge : d === 'center' ? cfg.rightEdge : 1;
  return Math.max(0, Math.min(box.x2, b) - Math.max(box.x1, a)) / (b - a);
}

// প্রথমবারের দিক (overlap ছাড়া): 'left' | 'center' | 'right'
function dirOf(box, cfg = ENGINE_CFG) {
  if (corridorShare(box, cfg) >= cfg.corridor) return 'center';
  return (box.x1 + box.x2) / 2 < 0.5 ? 'left' : 'right';
}

// overlap সহ দিক: এখনকার দিক থেকে বের হতে সীমানা পেরিয়ে একটু বেশি যেতে হয়
function dirWithHysteresis(box, current, cfg = ENGINE_CFG) {
  const share = corridorShare(box, cfg);
  const cx = (box.x1 + box.x2) / 2;
  const m = cfg.corridorMargin;
  if (current === 'center') {
    if (share >= cfg.corridor - m) return 'center';
    return cx < 0.5 ? 'left' : 'right';
  }
  if (current === 'left' || current === 'right') {
    if (share >= cfg.corridor + m) return 'center';
    if (current === 'left') return cx > 0.5 + cfg.dirMargin ? 'right' : 'left';
    return cx < 0.5 - cfg.dirMargin ? 'left' : 'right';
  }
  return dirOf(box, cfg);
}

function phraseId(group, dir, zone) {
  return dir === 'center' ? `${group}_${zone}` : `${group}_${dir}_${zone}`;
}

const ZONE_RANK = { none: 0, far: 1, mid: 2, near: 3 };

function iou(a, b) {
  const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
  const h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  if (w <= 0 || h <= 0) return 0;
  const i = w * h;
  return i / ((a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - i);
}
function centerDist(a, b) {
  return Math.hypot((a.x1 + a.x2 - b.x1 - b.x2) / 2, (a.y1 + a.y2 - b.y1 - b.y2) / 2);
}

// detections: [{cls, score, box:{x1,y1,x2,y2} (০–১)}]
// hooks: { say(id | [id, ...], {danger, urgent}), isBusy(), tick() }
function createEngine(hooks, cfg = ENGINE_CFG) {
  let st;
  let nextId = 1;
  function freshState() {
    return {
      verbosity: st ? st.verbosity : 'normal',
      tracks: [],
      lanes: Object.fromEntries(LANE_DIRS.map((d) => [d, { zone: 'none', group: null, track: null, since: 0, freeSince: 0 }])),
      told: { left: null, center: null, right: null }, // কোন ভাগে শেষ কী বলা হয়েছে: { rank, group, at }
      clear: null,              // নামহীন বাধার মাপ, একটু মসৃণ করে: { left: {zone, cand, n}, ... }
      startAt: null,
      lastSpeakAt: -Infinity, lastRank: 0, // শেষ কথা কখন, কত জরুরি ছিল
      lastSoundAt: null,        // শেষ কথা বা টিক (প্রথম ফ্রেমে শুরু)
      lastSaidAt: {},
      habit: {},                // কথা → সম্প্রতি কতবার বলা হয়েছে
      go: null,                 // শেষ বলা দিক: { dir: 'left'|'right'|'middle'|'search', at }
      guiding: false,           // সামনে বাধার কথা বলা হয়েছে, কেটে গেলে "সোজা এগোন" বলতে হবে
      footAt: -Infinity,        // গর্ত/সিঁড়ির কথা শেষ কখন বলা বা দেখা হয়েছে
      sidesTold: false,
      crowdAt: -Infinity,
      decision: '-',
      path: null,               // ফুটপাত কোন ভাগে কতটা (left/center/right, ০–১), না দেখলে null
      pathAt: -Infinity,
    };
  }
  st = freshState();

  // ---------- ট্র্যাকিং: প্রতিটি বস্তু ফ্রেম থেকে ফ্রেমে আলাদা করে অনুসরণ ----------
  function track(dets, now) {
    const obs = [];
    for (const d of dets) {
      const group = CLASS_TO_GROUP[d.cls];
      if (group) obs.push({ group, cls: d.cls, score: d.score ?? 1, box: d.box, held: d.held });
    }
    const pairs = [];
    obs.forEach((o, oi) => st.tracks.forEach((t, ti) => {
      const s = iou(t.box, o.box), dist = centerDist(t.box, o.box), same = t.group === o.group;
      if (same ? s >= cfg.matchIoU || dist <= cfg.matchDist : s >= cfg.renameIoU) pairs.push({ oi, ti, score: s - dist + (same ? 0.5 : 0) });
    }));
    pairs.sort((a, b) => b.score - a.score);
    const usedO = new Set(), usedT = new Set();
    for (const p of pairs) {
      if (usedO.has(p.oi) || usedT.has(p.ti)) continue;
      usedO.add(p.oi); usedT.add(p.ti);
      if (!obs[p.oi].held) updateTrack(st.tracks[p.ti], obs[p.oi], now); // held: আগের ফ্রেমের ফল, "এখনো আছে", নতুন দেখা নয়
    }
    st.tracks.forEach((t, ti) => { if (!usedT.has(ti)) missTrack(t); });
    obs.forEach((o, oi) => {
      if (usedO.has(oi) || o.held) return;
      const t = { id: nextId++, group: o.group, cls: o.cls, votes: {}, sure: false, box: null, hist: [], coming: 0, dangerAt: -Infinity, seen: 0, miss: 0, present: false,
        zone: null, zoneCand: null, zoneCount: 0, dir: null, dirCand: null, dirCount: 0, dirCandAt: 0 };
      updateTrack(t, o, now);
      st.tracks.push(t);
    });
    st.tracks = st.tracks.filter((t) => !t.dead);
  }

  // নামের ভোট: সবচেয়ে বেশি ভোটের নাম, যথেষ্ট ভোট আর স্পষ্ট এগিয়ে থাকলে তবেই নিশ্চিত
  function vote(t, o) {
    for (const g in t.votes) t.votes[g].n *= 0.8;
    const v = (t.votes[o.group] ||= { n: 0, cls: o.cls });
    const [need, full] = NAME_VOTES[o.group] || NAME_VOTES.default;
    const b = o.box, thin = o.group !== 'pole' || b.y2 - b.y1 >= 2 * (b.x2 - b.x1); // খুঁটি লম্বা আর সরু হতেই হবে
    v.n += o.score >= full && thin ? 1 : 0.3; v.cls = o.cls; v.need = need;
    const [top, next] = Object.entries(t.votes).sort((x, y) => y[1].n - x[1].n);
    t.group = top[0]; t.cls = top[1].cls;
    t.sure = top[1].n >= top[1].need && (!next || top[1].n >= 1.5 * next[1].n);
  }

  function updateTrack(t, o, now) {
    const raw = o.box, a = cfg.smooth;
    vote(t, o);
    const box = t.box ? {
      x1: t.box.x1 + a * (raw.x1 - t.box.x1), y1: t.box.y1 + a * (raw.y1 - t.box.y1),
      x2: t.box.x2 + a * (raw.x2 - t.box.x2), y2: t.box.y2 + a * (raw.y2 - t.box.y2),
    } : raw;
    t.box = box; t.seen++; t.miss = 0;
    if (GROUPS[t.group].vehicle) {
      const h = raw.y2 - raw.y1, w = raw.x2 - raw.x1;
      t.hist.push({ t: now, h, w });
      while (now - t.hist[0].t > 1500) t.hist.shift();
      // ছবির কিনারায় কাটা পড়লে সেই মাপ আর বাড়ে না: উচ্চতা পুরো দেখা গেলে উচ্চতা, নইলে চওড়া দিয়ে মাপা
      const key = raw.y2 < 0.985 || raw.x1 <= 0.015 || raw.x2 >= 0.985 ? 'h' : 'w';
      t.coming = Math.max(h, w) >= cfg.approachMinSize && timeToReach(t.hist, key, cfg) <= cfg.approachTau ? t.coming + 1 : 0;
    } else { t.hist = []; t.coming = 0; }
    const rawZone = zoneWithSlack(box, t.zone, cfg, GROUPS[t.group].ground);
    if (!t.present) {
      if (t.seen >= cfg.appearFrames) { t.present = true; t.zone = rawZone; t.dir = dirOf(box, cfg); }
      return;
    }
    if (rawZone !== t.zone) {
      if (rawZone === t.zoneCand) t.zoneCount++; else { t.zoneCand = rawZone; t.zoneCount = 1; }
      if (t.zoneCount >= cfg.zoneFrames) { t.zone = rawZone; t.zoneCand = null; t.zoneCount = 0; }
    } else { t.zoneCand = null; t.zoneCount = 0; }
    const rawDir = dirWithHysteresis(box, t.dir, cfg);
    if (rawDir !== t.dir) {
      if (rawDir === t.dirCand) t.dirCount++; else { t.dirCand = rawDir; t.dirCount = 1; t.dirCandAt = now; }
      if (t.dirCount >= cfg.dirFrames || (t.dirCount >= 2 && now - t.dirCandAt >= cfg.dirMinMs)) {
        t.dir = rawDir; t.dirCand = null; t.dirCount = 0;
      }
    } else { t.dirCand = null; t.dirCount = 0; }
  }

  function missTrack(t) {
    t.miss++; t.seen = 0;
    if ((t.present && t.miss >= cfg.goneFrames) || (!t.present && t.miss >= 2)) t.dead = true;
  }

  // ---------- তিন ভাগের অবস্থা ----------
  // বলার মতো বস্তু: নাম নিশ্চিত, অথবা নাম অনিশ্চিত কিন্তু কিছু একটা আছে ("বাধা")। অনিশ্চিত সিঁড়ি/গর্ত বাদ:
  //  উঁচু-নিচু ফুটপাতকে বারবার সিঁড়ি বলত।
  const usable = (t) => t.present && (t.sure || !GROUPS[t.group].ground);
  const nameOf = (t) => (t.sure ? t.group : GROUPS[t.group].vehicle ? t.group : 'obstacle');
  function inLane(t, d) {
    if (t.dir === d) return true;
    const c = laneCover(t.box, d, cfg);
    return t.zone === 'near' && d === 'center' ? c >= cfg.corridorNear : t.zone !== 'far' && c >= cfg.cover;
  }
  const isComing = (t) => t.coming >= 2;
  function smoothClear(clear) {
    if (!clear) { st.clear = null; return; }
    st.clear ||= Object.fromEntries(LANE_DIRS.map((d) => [d, { zone: 'none', cand: null, n: 0 }]));
    for (const d of LANE_DIRS) {
      const s = st.clear[d], z = clear[d] || 'none';
      if (z === s.zone) { s.cand = null; s.n = 0; continue; }
      const up = ZONE_RANK[z] > ZONE_RANK[s.zone];
      // "কাছে"র পথে "মাঝারি"ও গোনা হয়, যাতে দুই মানের মাঝে দুললে দেরি না হয়
      if (s.cand !== null && (ZONE_RANK[s.cand] > ZONE_RANK[s.zone]) === up) { s.n++; if (up ? ZONE_RANK[z] < ZONE_RANK[s.cand] : ZONE_RANK[z] > ZONE_RANK[s.cand]) s.cand = z; } else { s.cand = z; s.n = 1; }
      if (s.n >= (up ? cfg.clearUp : cfg.clearDown)) { s.zone = s.cand; s.cand = null; s.n = 0; }
    }
  }
  // নামের অগ্রাধিকার: একই দূরত্বে যানবাহন, গর্ত, মানুষ আগে; সিঁড়ি/খুঁটি পরে; নামহীন শেষে
  const NAME_RANK = (t) => { const g = nameOf(t); return GROUPS[g].vehicle ? 5 : g === 'hole' ? 4 : g === 'person' ? 3 : g === 'obstacle' ? 0 : GROUPS[g].ground ? 1 : 2; };
  function updateLanes(now) {
    const list = st.tracks.filter(usable);
    for (const d of LANE_DIRS) {
      const L = st.lanes[d];
      const here = list.filter((t) => inLane(t, d)).sort((a, b) => (ZONE_RANK[b.zone] - ZONE_RANK[a.zone]) || (NAME_RANK(b) - NAME_RANK(a)) ||
        ((b.box.x2 - b.box.x1) * (b.box.y2 - b.box.y1) - (a.box.x2 - a.box.x1) * (a.box.y2 - a.box.y1)));
      const top = here[0] || null, cz = st.clear ? st.clear[d].zone : 'none';
      let zone = top ? top.zone : 'none', t = top;
      if (ZONE_RANK[cz] > ZONE_RANK[zone]) {
        // মাপ বলছে আরও কাছে কিছু আছে: সেই ভাগে মাঝারি দূরত্বে চেনা কিছু থাকলে সেটাই, নইলে নামহীন "বাধা"
        t = here.find((x) => x.zone !== 'far' && !GROUPS[x.group].ground) || null;
        zone = cz;
      }
      const was = ZONE_RANK[L.zone] >= 2, is = ZONE_RANK[zone] >= 2;
      if (is && !was) L.since = now;
      if (!is && was) L.freeSince = now;
      L.zone = zone; L.track = t; L.group = t ? nameOf(t) : ZONE_RANK[zone] ? 'obstacle' : null;
      if (!is && now - L.freeSince >= cfg.laneFreeMs) st.told[d] = null;
    }
  }
  const rank = (d) => ZONE_RANK[st.lanes[d].zone];
  // ভাগটা সত্যিই বন্ধ? "পথ খোলা?" মাপ চালু থাকলে পাশের একটু দূরের (৩-৫ মিটার) মানুষ বা জিনিসে ভাগ বন্ধ ধরা
  //  হয় না: নইলে রাস্তায় প্রায় সব সময় "থামুন" বলত। কাছে এলে, বা গাড়ি হলে বন্ধ।
  const blocked = (d) => rank(d) >= 3 || (rank(d) === 2 && (d === 'center' || !st.clear || ZONE_RANK[st.clear[d].zone] >= 2 || !!GROUPS[st.lanes[d].group]?.vehicle || GROUPS[st.lanes[d].group]?.ground === true));
  const people = () => st.tracks.filter((t) => t.present && t.group === 'person' && t.zone !== 'far').length;

  // ---------- কোন দিকে ----------
  // ফুটপাতের বাক্স ছবির নিচের অর্ধেকে কোন ভাগ কতটা ঢাকে
  function updatePath(dets, now) {
    const f = dets.filter((d) => d.cls === 'footpath' && !d.held && d.box.y2 > 0.6);
    if (f.length) {
      const raw = Object.fromEntries(LANE_DIRS.map((d) => [d, Math.min(1, Math.max(...f.map((x) => laneCover(x.box, d, cfg))))]));
      if (st.path) for (const k in raw) raw[k] = st.path[k] + 0.4 * (raw[k] - st.path[k]);
      st.path = raw; st.pathAt = now;
    } else if (now - st.pathAt > cfg.pathKeepMs) st.path = null;
  }
  function sideOpen(d) {
    if (blocked(d)) return false;
    if (st.path) return st.path[d] >= cfg.pathMin;
    return !st.tracks.some((t) => t.present && t.dir === d && t.coming > 0); // ওদিক থেকে গাড়ি আসছে
  }
  // দূরে গাড়ি দেখা যাচ্ছে = ওদিকে সম্ভবত রাস্তা: অন্য পাশ খোলা থাকলে সেটাই ভালো
  const roadSide = (d) => st.tracks.some((t) => t.present && t.dir === d && GROUPS[t.group].vehicle);
  // সামনে বন্ধ থাকলে কোন পাশ দিয়ে: 'left' | 'right' | null
  function wayAround(now) {
    const l = sideOpen('left'), r = sideOpen('right');
    if (l && r) {
      if (st.go && now - st.go.at < cfg.goAgainMs && (st.go.dir === 'left' || st.go.dir === 'right')) return st.go.dir; // দিক বারবার উল্টানো নয়
      if (st.path && Math.abs(st.path.left - st.path.right) > 0.25) return st.path.left > st.path.right ? 'left' : 'right';
      const rl = roadSide('left'), rr = roadSide('right');
      if (rl !== rr) return rl ? 'right' : 'left';
      const t = st.lanes.center.track;
      return t && (t.box.x1 + t.box.x2) / 2 < 0.5 ? 'right' : 'left'; // রাস্তা সাধারণত ডানে নাকি বামে জানা নেই; বাধা যেদিকে ঘেঁষা তার উল্টো
    }
    return l ? 'left' : r ? 'right' : null;
  }
  // এখনকার পরামর্শ: 'center' | 'left' | 'right' | null (কোনো দিকই খোলা নয়)
  const wayNow = (now) => (rank('center') < 2 ? 'center' : wayAround(now));

  // ---------- বলা ----------
  function speak(ids, now, level, opts = {}) {
    ids = ids.filter(Boolean);
    // আগের কম জরুরি কথা চলতে থাকলে সেটা থামিয়ে
    if (level > 0 && !opts.danger && (hooks.isBusy() || now - st.lastSpeakAt < cfg.minGapMs)) opts = { ...opts, urgent: true };
    opts = { ...opts, level };
    hooks.say(ids.length > 1 ? ids : ids[0], opts);
    for (const id of ids) {
      st.habit[id] = now - (st.lastSaidAt[id] ?? -Infinity) < cfg.habitWindowMs ? (st.habit[id] || 0) + 1 : 1;
      st.lastSaidAt[id] = now;
      if (/^go_(left|right|middle|search)$/.test(id)) st.go = { dir: id.slice(3), at: now };
      if (id === 'wait_slow') st.go = { dir: 'search', at: now };
      if (/^(hole|stairs)_/.test(id)) st.footAt = now;
      if (/^crowd_/.test(id)) st.crowdAt = now;
    }
    st.lastSpeakAt = st.lastSoundAt = now; st.lastRank = level;
    return ids.join('+');
  }
  const since = (id, now) => now - (st.lastSaidAt[id] ?? -Infinity);
  const repeatGap = (id) => cfg.repeatMs * 2 ** Math.min(2, Math.max(0, (st.habit[id] || 0) - 1));

  function update(dets, now, clear = null) {
    if (st.lastSoundAt === null) st.lastSoundAt = st.startAt = now;
    updatePath(dets, now);
    track(dets, now);
    smoothClear(clear);
    updateLanes(now);
    const C = st.lanes.center, cr = rank('center'), low = st.verbosity === 'low';
    const nPeople = people();
    // level: ৩ বিপদ, ২ সামনে কাছে, ১ সামনে একটু দূরে, ০ বাকি সব। বেশি জরুরি কথা কম জরুরিকে থামাতে পারে।
    const hold = !!hooks.hold && hooks.hold(); // ব্যবহারকারী কথা বলছেন: কাছের বাধা আর বিপদ ছাড়া অপেক্ষা
    const can = (level) => !hold && ((now - st.lastSpeakAt >= cfg.minGapMs && !hooks.isBusy()) || (level >= 1 && level > st.lastRank));
    let spoke = null, decision = null;
    const way = cr >= 2 ? wayAround(now) : null;
    // কোনো পাশ খোলা নেই: সামনে মানুষ, বা বাধাটা এখনো একটু দূরে হলে "থামুন, ধীরে এগোন"; একদম কাছে হলে ছড়ি দিয়ে পথ খোঁজা
    const goId = () => (way ? 'go_' + way : C.group === 'person' || (C.zone === 'mid' && C.group !== 'hole') ? 'wait_slow' : 'go_search');
    if (['hole', 'stairs'].includes(C.group) && cr >= 2) st.footAt = now;
    const mark = (d) => { st.told[d] = { rank: rank(d), group: st.lanes[d].group, at: now }; };
    // সামনের বাধার নাম। ২-৪ জন মানুষ একসাথে থাকলে "কয়েকজন মানুষ", ৫+ হলে "অনেক ভিড়"
    const whatAhead = () => {
      if (C.group === 'person' && nPeople >= cfg.crowdSome && now - st.crowdAt >= cfg.crowdCooldownMs) return nPeople >= cfg.crowdMany ? 'crowd_many' : 'crowd_some';
      return C.group === 'obstacle' && C.zone === 'near' ? 'blocked_ahead' : phraseId(C.group, 'center', C.zone);
    };

    // ১) বিপদ: সামনে কাছে বা ধেয়ে আসা যানবাহন
    const v = C.track && GROUPS[C.track.group].vehicle ? C.track : st.tracks.find((t) => t.present && t.dir === 'center' && GROUPS[t.group].vehicle && isComing(t));
    if (v && ((v === C.track && C.zone === 'near') || isComing(v))) {
      const id = isComing(v) && v.zone !== 'near' ? `${v.group}_coming` : `${v.group}_near`;
      if (since(id, now) >= cfg.dangerRepeatMs && now - v.dangerAt >= (v.dangerAt > 0 ? cfg.goAgainMs : cfg.dangerTrackMs)) {
        // দাঁড়ানো গাড়ি হলে সাথে সাথে দিকও; ধেয়ে এলে শুধু "থামুন"
        spoke = speak([id, !isComing(v) && way ? 'go_' + way : null], now, 3, { danger: true }); decision = 'বিপদ: ' + spoke;
        v.dangerAt = now; mark('center'); st.guiding = true;
      }
    }

    // ২) সামনে কাছে বাধা (গর্ত হলে একটু দূরে থাকতেই)
    const T = st.told.center;
    if (!spoke && cr >= 2 && !(v && now - v.dangerAt < cfg.minGapMs) && (C.zone === 'near' || C.group === 'hole')) {
      const fresh = !T || T.rank < 3 || (T.group !== C.group && C.group !== 'obstacle' && now - T.at >= cfg.minGapMs);
      const id = whatAhead();
      if (fresh && since(id, now) >= (T ? cfg.urgentRepeatMs : cfg.minGapMs)) {
        const stop = C.group === 'person' && !way;
        spoke = speak([id, id === 'crowd_many' && !way ? null : stop ? 'wait_slow' : goId()], now, 2, { urgent: true }); decision = 'থামুন: ' + spoke;
        mark('center'); st.told.center.rank = 3; st.guiding = true;
      }
    }

    // ৩) পাশ থেকে যানবাহন কাছে চলে আসছে (তথ্য, বিপদের বিপ নয়)
    if (!spoke && !low) {
      const t = st.tracks.find((x) => x.present && x.dir !== 'center' && x.zone !== 'far' && isComing(x));
      const id = t && `${t.group}_${t.dir}_coming`;
      if (t && can(0) && since(id, now) >= cfg.approachSideMs) {
        spoke = speak([id], now, 0); decision = 'পাশ থেকে আসছে: ' + spoke; mark(t.dir);
      }
    }

    // ৪) সামনে একটু দূরে বাধা: নাম + কোন দিকে। নামহীন হলে নাম চেনার জন্য একটু অপেক্ষা
    if (!spoke && !low && cr === 2 && C.group !== 'hole' && !st.told.center && (C.track || now - C.since >= cfg.nameWaitMs)) {
      const id = whatAhead();
      if (since(id, now) < Math.min(repeatGap(id), 16000)) {
        // একই কথা একটু আগেই হয়েছে: শুধু দিক, সেটাও না বদলালে চুপ
        if (way && can(1) && (!st.go || st.go.dir !== way || now - st.go.at >= cfg.goAgainMs)) { spoke = speak(['go_' + way], now, 1); decision = 'পথ: ' + spoke; mark('center'); st.guiding = true; }
      } else if (can(1)) {
        spoke = speak([id, id === 'crowd_many' && !way ? null : goId()], now, 1); decision = 'সামনে: ' + spoke;
        mark('center'); st.guiding = true;
      } else decision = 'অপেক্ষায়: ' + id;
    }

    // ৫) বাধা তখনো সামনে: দিক বদলালে সাথে সাথে, না বদলালে কিছুক্ষণ পরপর
    if (!spoke && cr >= 2 && T && st.guiding && can(0) && !(v && isComing(v)) && !(low && cr < 3)) {
      const g = goId(), dir = g === 'wait_slow' ? 'search' : g.slice(3), last = st.go;
      const wait = !last || last.at < T.at ? cfg.minGapMs : last.dir !== dir ? (dir === 'search' ? cfg.goFlipMs : cfg.minGapMs) : dir === 'search' ? cfg.searchAgainMs : cr >= 3 ? cfg.goAgainMs : Infinity;
      if (now - Math.max(T.at, last ? last.at : 0) >= wait) { spoke = speak([g], now, 1); decision = 'পথ: ' + spoke; }
    }

    // ৫ক) অনেক ভিড় চারপাশে, সামনে সরাসরি না হলেও
    if (!spoke && nPeople >= cfg.crowdMany && now - st.crowdAt >= Math.max(cfg.crowdCooldownMs, repeatGap('crowd_many')) && can(0)) {
      spoke = speak(['crowd_many'], now, 0); decision = 'ভিড়';
      LANE_DIRS.forEach((d) => { if (rank(d) >= 2) mark(d); });
    }

    // ৬) পাশের বাধা (সামনে খোলা)
    const both = blocked('left') && blocked('right');
    if (!both && !st.told.left && !st.told.right) st.sidesTold = false;
    if (!spoke && !low && cr < 2) {
      if (both && !st.sidesTold && Math.max(rank('left'), rank('right')) >= 3) {
        if (since('sides_both', now) < repeatGap('sides_both')) st.sidesTold = true;
        else if (can(0)) { spoke = speak(['sides_both', 'go_middle'], now, 0); decision = 'দুই পাশে বাধা'; st.sidesTold = true; }
        if (st.sidesTold) { mark('left'); mark('right'); }
      } else for (const d of ['left', 'right']) {
        const L = st.lanes[d], r = rank(d), told = st.told[d], o = d === 'left' ? 'right' : 'left';
        if (spoke || r < 2) continue;
        const isNew = !told || told.rank < r || (told.group !== L.group && L.group !== 'obstacle' && r === 3 && now - told.at >= cfg.sideQuietMs);
        if (!isNew) { if (told.rank > r) told.rank = r; continue; }
        const id = phraseId(L.group, d, L.zone);
        if (since(id, now) < repeatGap(id) || (r === 2 && L.group === 'obstacle')) { mark(d); continue; } // নামহীন জিনিস পাশে একটু দূরে: চুপ
        if (r === 2 ? now - st.lastSpeakAt < cfg.sideQuietMs || !can(0) : !can(0)) { decision = decision || 'অপেক্ষায়: ' + id; continue; }
        // কাছে হলে কোন দিকে চাপবেন সেটাও: উল্টো পাশ খোলা থাকলে সেদিকে, নইলে মাঝখান দিয়ে
        const turn = sideOpen(o) ? 'go_' + o : 'go_middle';
        const again = st.go && 'go_' + st.go.dir === turn && now - st.go.at < cfg.repeatMs;
        spoke = speak([id, r === 3 && !again ? turn : null], now, 0); decision = 'পাশে: ' + spoke; mark(d);
      }
    }

    // ৭) সামনের বাধা কেটে গেছে, বা শুরুতেই সামনে খোলা → "ছড়ি দিয়ে দেখে সোজা এগোন"।
    //  "পথ খোলা?" মাপ চালু থাকলে, বা সামনে ফুটপাত দেখা গেলে তবেই; গর্ত/সিঁড়ির পরে নয় (ছবির নিচ দিয়ে
    //  বেরিয়ে গেলেও পায়ের কাছে থাকতে পারে)
    const seesPath = !!st.clear || (!!st.path && st.path.center >= cfg.pathMin);
    const freeFor = cr >= 2 ? 0 : now - Math.max(C.freeSince, st.startAt);
    if (!spoke && cr < 2 && !low && seesPath && now - st.footAt >= cfg.footMs) {
      const first = !st.guiding && st.lastSpeakAt === -Infinity && now - st.startAt >= 2500;
      if ((st.guiding || first) && freeFor >= cfg.clearMs && can(0) && Math.min(since('go_on', now), since('go_ahead', now)) >= cfg.aheadGapMs) {
        spoke = speak([first ? 'go_ahead' : 'go_on'], now, 0); decision = 'পথ: সোজা'; st.guiding = false; st.go = null;
      }
    }
    if (st.guiding && cr < 2 && freeFor >= 6000) { st.guiding = false; st.go = null; }

    // ৭ক) বেশি মাত্রায়: সামনে দূরের জিনিসও
    if (!spoke && st.verbosity === 'high' && cr === 1 && C.track && C.track.sure && can(0)) {
      const id = phraseId(C.group, 'center', 'far');
      if (PHRASES[id] && since(id, now) >= repeatGap(id)) { spoke = speak([id], now, 0); decision = 'দূরে: ' + id; }
    }

    // ৮) টিক: তিন ভাগেই কাছে কিছু নেই, আর ১৫ সেকেন্ড কোনো শব্দ হয়নি
    let ticked = false;
    if (!spoke && LANE_DIRS.every((d) => rank(d) < 2) && now - st.lastSoundAt >= cfg.tickMs && !hooks.isBusy()) {
      hooks.tick(); st.lastSoundAt = now; ticked = true;
    }

    if (decision) st.decision = decision;
    const present = LANE_DIRS.filter((d) => rank(d)).map((d) => `${st.lanes[d].group}:${d}:${st.lanes[d].zone}`);
    return { people: nPeople, present, spoke, ticked, decision: st.decision, lanes: lanes(), way: wayNow(now), clear: !!st.clear };
  }

  // পর্দার তিন ভাগের অবস্থা: none | far | mid | near | stop
  function lanes() {
    const out = {};
    for (const d of LANE_DIRS) { const L = st.lanes[d]; out[d] = d === 'center' && (L.zone === 'near' || (L.group === 'hole' && L.zone === 'mid')) ? 'stop' : L.zone === 'mid' && !blocked(d) ? 'far' : L.zone; }
    return out;
  }

  // প্রশ্নের উত্তর: "সামনে / বামে / ডানে কী আছে?" → পরপর বলার বাক্যগুলো (সবচেয়ে জরুরি ২টি)।
  // কিছু না পেলে none_* — কখনো "নিরাপদ" বা "পরিষ্কার" নয়।
  function query(dir, now = performance.now()) {
    const out = [], L = st.lanes[dir];
    const add = (x) => { if (out.length < 2 && !out.some((y) => String(y) === String(x))) out.push(x); };
    const nPeople = people();
    const crowd = dir === 'center' && nPeople >= cfg.crowdSome && st.tracks.some((t) => t.present && t.group === 'person' && inLane(t, 'center'));
    if (crowd) add(nPeople >= cfg.crowdMany ? 'crowd_many' : 'crowd_some');
    const list = st.tracks.filter((t) => t.present && t.sure && t.dir === dir && !(crowd && t.group === 'person'))
      .sort((a, b) => (ZONE_RANK[b.zone] - ZONE_RANK[a.zone]) || (NAME_RANK(b) - NAME_RANK(a)));
    // নামহীন কিছু যদি চেনা সবকিছুর চেয়ে কাছে থাকে, আগে সেটা
    if (L.group === 'obstacle' && !L.track && ZONE_RANK[L.zone] >= 2) add(dir === 'center' && L.zone === 'near' ? 'blocked_ahead' : phraseId('obstacle', dir, L.zone));
    for (const t of list) {
      // মানুষ, গাড়ি ইত্যাদির তৈরি বাক্য আছে; আসবাব, বিড়াল, ট্রাকের মতো জিনিসের আসল নাম আলাদা করে বলা হয়
      const named = t.group === 'obstacle' || t.group === 'animal' || t.group === 'bigvehicle';
      const id = phraseId(t.group, t.dir, t.zone);
      add(!named && PHRASES[id] ? id : [atId(t.dir, t.zone), whatId(t.cls)]);
    }
    if (dir === 'center' && rank('center') >= 2) out.push(...guide(now));
    return out.length ? out.flat() : ['none_' + dir];
  }
  // "কোন দিকে যাব?" → দিক বলার বাক্য
  function guide(now = performance.now()) {
    if (rank('center') < 2) return [blocked('left') && blocked('right') ? 'go_middle' : 'go_ahead'];
    const w = wayAround(now);
    const C = st.lanes.center;
    return [w ? 'go_' + w : C.group === 'person' || (C.zone === 'mid' && C.group !== 'hole') ? 'wait_slow' : 'go_search'];
  }
  // "গাড়ি আছে?", "মানুষ আছে?": ওই দলের সবচেয়ে কাছের নিশ্চিত জিনিসটা কোথায়; না দেখলে null
  function nearest(groups) {
    const t = st.tracks.filter((x) => x.present && x.sure && groups.includes(x.group)).sort((a, b) => ZONE_RANK[b.zone] - ZONE_RANK[a.zone])[0];
    if (!t) return null;
    const id = phraseId(t.group, t.dir, t.zone);
    return PHRASES[id] ? id : null;
  }
  function noteSpoken(now) { st.lastSpeakAt = now; st.lastSoundAt = now; st.lastRank = 0; }

  return {
    update, query, guide, nearest, noteSpoken,
    setVerbosity(v) { st.verbosity = v; },
    reset() { st = freshState(); },
    get state() { return st; },
  };
}

if (typeof module !== 'undefined') module.exports = { createEngine, zoneOf, zoneWithSlack, timeToReach, dirOf, dirWithHysteresis, corridorShare, ENGINE_CFG };
