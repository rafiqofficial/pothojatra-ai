// সিদ্ধান্ত ইঞ্জিন: কী বলা হবে, কখন বলা হবে।
// নিয়ম (CLAUDE.md): নীরবতাই স্বাভাবিক; শুধু পরিবর্তনে কথা; ৩ সেকেন্ডে একটির বেশি নয়;
// বিপদ সবকিছু থামিয়ে দেয়; ভিড়ের নিয়ম + ১০ সেকেন্ড কুলডাউন; দূরত্ব শুধু অঞ্চলে।
//
// ট্র্যাকিং: প্রতিটি বস্তুকে ফ্রেম থেকে ফ্রেমে আলাদা করে অনুসরণ করা হয় (বাক্সের মিল দিয়ে)।
//  - পরপর appearFrames ফ্রেমে দেখা গেলে "আছে"; পরপর goneFrames ফ্রেমে না দেখা গেলে "চলে গেছে"।
//  - অঞ্চল (কাছে/মাঝারি/দূরে) বদলাতে পরপর zoneFrames ফ্রেম লাগে।
//  - দিক (বাম/সামনে/ডান): বস্তুর বেশিরভাগ মাঝের ভাগে থাকলে, অথবা বস্তু মাঝের ভাগের
//    অর্ধেকের বেশি ঢাকলে "সামনে" (চওড়া খাট বাম দিকে থাকলেও মাঝখান ঢাকলে সামনে)। না হলে
//    বস্তুর মাঝখান কোন দিকে তা দিয়ে বাম/ডান। সীমানায় overlap (hysteresis), আর বদল মানা হয়
//    পরপর dirFrames ফ্রেমে, অথবা অন্তত ২ ফ্রেম dirMinMs ধরে নতুন দিক দেখলে (ধীর ফোনেও দেরি < ১ সে)।
//
// কথা: একবারে শুধু একটি "মূল বস্তু" (সবচেয়ে কাছের, সমান হলে সামনেরটা)।
//  - মূল বস্তু বদলায় যখন সেটি চলে যায়, বা অন্য বস্তু পরপর focusFrames ফ্রেম বেশি জরুরি থাকে।
//    বিপদ (সামনে + কাছে + যানবাহন) সাথে সাথে মূল বস্তু হয়।
//  - মূল বস্তু নিয়ে আবার বলা হয় শুধু যখন সেটি আরও কাছে আসে বা তার দিক বদলায়।
//  - মূল বস্তু নিয়ে বলার কিছু না থাকলে আর secondaryQuietMs চুপ থাকলে, এখনো না-বলা
//    পরের বস্তুটি (কাছে/মাঝারি) বলা হয় — যাতে পাশের খাট-চেয়ার বাদ না পড়ে।
//  - বাম আর ডান দুই পাশেই বাধা (কাছে/মাঝারি), সামনে কাছে কিছু নেই → "দুই পাশে বাধা, ধীরে চলুন"।
//  - বাম/ডান শুধু তথ্য, কোনো আদেশ নয় ("বামে/ডানে চাপুন" বলা হয় না — মডেল গর্ত/দেয়াল দেখে না,
//    তাই কোন দিক নিরাপদ তা জানে না)।
//  - সামনে কাছে কোনো বাধা (আসবাব/বড় জিনিস, ফ্রেমের বড় অংশ ঢাকলেও) → "সামনে বাধা, থামুন":
//    চলমান সাধারণ কথা থামিয়ে সাথে সাথে বলা হয় (বিপ নয় — বিপ শুধু যানবাহনের জন্য)।
//
// কাছে চলে আসা: যানবাহনের বাক্স কত দ্রুত বড় হচ্ছে তা থেকে "ধাক্কার আগে আনুমানিক সময়" বের হয়
//  (বাক্সের মাপ ÷ মাপ বাড়ার হার; মিটার জানা লাগে না)। approachTau সেকেন্ডের কম হলে, দূরে থাকতেই
//  সতর্ক করা হয়। একই গাড়ির জন্য বিপদের কথা dangerTrackMs-এর মধ্যে দুবার নয়।
//
// বিরক্তি কমানো: একই সাধারণ কথা (সামনে কাছের বাধা বা বিপদ ছাড়া) বারবার এলে ফাঁক বাড়ে:
//  ৮ → ১৬ → ৩২ সেকেন্ড; এক মিনিট না বললে আবার ৮।
//
// নীরবতা: "পথ পরিষ্কার" কখনো বলা হয় না (COCO-SSD দেয়াল/দরজা/গর্ত দেখে না)।
//  - আগে বলা বস্তু সব চলে গেলে ২ সেকেন্ড পরে একবার "বাধা সরে গেছে"।
//  - কিছু না পেলে প্রতি ১৫ সেকেন্ডে একটি নরম "টিক" (কথা নয়) — অ্যাপ চলছে বোঝাতে।
'use strict';

const ENGINE_CFG = {
  leftEdge: 1 / 3,         // এর বামে = বাম
  rightEdge: 2 / 3,        // এর ডানে = ডান; মাঝখানে = সামনে
  dirMargin: 0.05,         // বাম↔ডান বদলাতে মাঝরেখা পেরিয়ে এতটা যেতে হবে
  corridor: 0.5,           // বস্তুর এতটা মাঝের ভাগে, বা মাঝের ভাগের এতটা ঢাকলে = সামনে
  corridorMargin: 0.12,    // সামনে↔পাশ বদলাতে corridor-এর দুপাশে এই overlap
  dirMinMs: 300,           // ২ ফ্রেম এতক্ষণ ধরে নতুন দিক দেখালেও বদল মানা হয়
  secondaryQuietMs: 5000,  // এতক্ষণ চুপ থাকলে পরের না-বলা বস্তু বলা হয়
  appearFrames: 2,
  goneFrames: 3,
  zoneFrames: 2,
  dirFrames: 3,            // দিক বদল নিশ্চিত হতে
  focusFrames: 3,          // মূল বস্তু বদলাতে (বিপদ ছাড়া)
  matchIoU: 0.15,          // আগের ফ্রেমের বাক্সের সাথে এতটা মিললে একই বস্তু
  matchDist: 0.2,          // অথবা মাঝখানের দূরত্ব এর কম হলে
  minGapMs: 3000,
  repeatMs: 8000,
  dangerRepeatMs: 4000,
  crowdCooldownMs: 10000,
  crowdSome: 3,
  crowdMany: 6,
  goneMs: 2000,            // "বাধা সরে গেছে": এতক্ষণ কিছু না থাকা চাই
  tickMs: 15000,           // কিছু না থাকলে এত পরপর টিক
  blockedRepeatMs: 6000,   // "সামনে বাধা, থামুন" আবার বলার আগে
  nearArea: 0.35,          // বাক্স ফ্রেমের এতটা ঢাকলে "কাছে"
  smooth: 0.65,            // বাক্সের কাঁপুনি কমানো: নতুন মাপের ওজন
  zoneSlack: 0.88,         // দূরের অঞ্চলে ফিরতে সীমার এতটা নিচে নামতে হবে (কাছে↔মাঝারি দোলা বন্ধ)
  approachTau: 3,          // সেকেন্ড: এর মধ্যে পৌঁছে যাবে মনে হলে "কাছে চলে আসছে"
  approachMinMs: 600,      // অন্তত এতক্ষণ ধরে বড় হতে দেখা চাই
  approachMinSize: 0.12,   // খুব ছোট (অনেক দূরের) বাক্সে মাপ ভরসাযোগ্য নয়
  approachSideMs: 12000,   // পাশের "কাছে চলে আসছে" আবার বলার আগে
  dangerTrackMs: 2500,
  habitWindowMs: 60000,
};

// দূরত্ব-অঞ্চল: বাক্সের উচ্চতা ও নিচের প্রান্ত (০–১) থেকে আনুমানিক। মাঠে মান ঠিক করতে হবে।
function zoneOf(box, k = 1) {
  const h = box.y2 - box.y1;
  const bottom = box.y2;
  const area = (box.x2 - box.x1) * h;
  if (h >= 0.5 * k || (bottom >= 0.9 * k && h >= 0.25 * k) || area >= ENGINE_CFG.nearArea * k) return 'near';
  if (h >= 0.25 * k || bottom >= 0.75 * k) return 'mid';
  return 'far';
}
// দূরে সরার সময় একটু ছাড়, যাতে সীমানায় অঞ্চল দোল না খায়
function zoneWithSlack(box, current, cfg = ENGINE_CFG) {
  const z = zoneOf(box);
  if (!current || ZONE_RANK[z] >= ZONE_RANK[current]) return z;
  const relaxed = zoneOf(box, cfg.zoneSlack);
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
  const L = cfg.leftEdge, R = cfg.rightEdge;
  const ov = Math.max(0, Math.min(box.x2, R) - Math.max(box.x1, L));
  const w = Math.max(1e-6, box.x2 - box.x1);
  return Math.max(ov / w, ov / (R - L));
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

const ZONE_RANK = { near: 3, mid: 2, far: 1 };

// কথার মাত্রা অনুযায়ী কোন বার্তা বলা যাবে
//  কম:       শুধু বিপদ + অনেক ভিড় (+ টিক)
//  স্বাভাবিক: + সামনে কাছে/মাঝারি, বাম/ডানে কাছে/মাঝারি, দুই পাশে বাধা, ভিড়, বাধা সরে গেছে
//  বেশি:      + সামনে দূরে
function allowedByVerbosity(level, kind, zone, danger, dir = 'center') {
  if (danger) return true;
  if (kind === 'crowd_many' || kind === 'blocked') return true;
  if (level === 'low') return false;
  if (kind === 'crowd_some' || kind === 'gone' || kind === 'sides' || kind === 'coming') return true;
  if (dir !== 'center') return zone !== 'far'; // বাম/ডানে দূরে কখনো নয় (বাক্যও নেই)
  if (zone === 'far') return level === 'high';
  return true;
}

// অগ্রাধিকার: কাছের আগে; একই দূরত্বে সামনেরটা আগে
function priority(dir, zone) {
  return ZONE_RANK[zone] * 2 + (dir === 'center' ? 1 : 0);
}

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
// hooks: { say(id, {danger}), isBusy(), tick() }
function createEngine(hooks, cfg = ENGINE_CFG) {
  let st;
  let nextId = 1;
  function freshState() {
    return {
      verbosity: st ? st.verbosity : 'normal',
      tracks: [],               // সব অনুসৃত বস্তু
      focusId: null,            // মূল বস্তুর id
      focusCandId: null, focusCandCount: 0,
      lastSpeakAt: -Infinity,
      lastSoundAt: null,        // শেষ কথা বা টিক (প্রথম ফ্রেমে শুরু)
      lastSaidAt: {},
      habit: {},                // কথা → সম্প্রতি কতবার বলা হয়েছে
      lastSeenAt: -Infinity,    // শেষ কখন কোনো চেনা বস্তু (কাঁচা) দেখা গেছে
      announcedSince: false,    // শেষ "সরে গেছে"-র পর কোনো বস্তুর কথা বলা হয়েছে কি
      crowdRaw: 'none', crowdSeen: 0, crowdMiss: 0, crowd: 'none',
      crowdAnnounced: 'none', lastCrowdAt: -Infinity,
      sidesBoth: false, sidesBothSince: 0, sidesAnnounced: false,
      decision: '-',
    };
  }
  st = freshState();

  // ---------- ট্র্যাকিং ----------
  function track(dets, now) {
    const obs = [];
    for (const d of dets) {
      const group = CLASS_TO_GROUP[d.cls];
      if (group) obs.push({ group, cls: d.cls, box: d.box });
    }
    // একই দলের আগের বস্তুর সাথে মেলানো (সবচেয়ে ভালো মিল আগে)
    const pairs = [];
    obs.forEach((o, oi) => st.tracks.forEach((t, ti) => {
      if (t.group !== o.group) return;
      const s = iou(t.box, o.box);
      const dist = centerDist(t.box, o.box);
      if (s >= cfg.matchIoU || dist <= cfg.matchDist) pairs.push({ oi, ti, score: s - dist });
    }));
    pairs.sort((a, b) => b.score - a.score);
    const usedO = new Set(), usedT = new Set();
    for (const p of pairs) {
      if (usedO.has(p.oi) || usedT.has(p.ti)) continue;
      usedO.add(p.oi); usedT.add(p.ti);
      st.tracks[p.ti].cls = obs[p.oi].cls;
      updateTrack(st.tracks[p.ti], obs[p.oi].box, now);
    }
    st.tracks.forEach((t, ti) => { if (!usedT.has(ti)) missTrack(t); });
    obs.forEach((o, oi) => {
      if (usedO.has(oi)) return;
      const t = { id: nextId++, group: o.group, cls: o.cls, box: null, hist: [], coming: 0, dangerAt: -Infinity, seen: 0, miss: 0, present: false,
        zone: null, zoneCand: null, zoneCount: 0, dir: null, dirCand: null, dirCount: 0, dirCandAt: 0, announced: null };
      updateTrack(t, o.box, now);
      st.tracks.push(t);
    });
    st.tracks = st.tracks.filter((t) => !t.dead);
    return obs.length;
  }

  function updateTrack(t, raw, now) {
    const a = cfg.smooth;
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
    }
    const rawZone = zoneWithSlack(box, t.zone, cfg);
    if (!t.present) {
      if (t.seen >= cfg.appearFrames) { t.present = true; t.zone = rawZone; t.dir = dirOf(box, cfg); }
      return;
    }
    // অঞ্চল
    if (rawZone !== t.zone) {
      if (rawZone === t.zoneCand) t.zoneCount++; else { t.zoneCand = rawZone; t.zoneCount = 1; }
      if (t.zoneCount >= cfg.zoneFrames) { t.zone = rawZone; t.zoneCand = null; t.zoneCount = 0; }
    } else { t.zoneCand = null; t.zoneCount = 0; }
    // দিক (overlap + পরপর ৩ ফ্রেম, অথবা ২ ফ্রেম ≥ dirMinMs)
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

  function updateCrowd(dets) {
    const people = dets.filter((d) => d.cls === 'person').length;
    const raw = people >= cfg.crowdMany ? 'many' : people >= cfg.crowdSome ? 'some' : 'none';
    if (raw === st.crowdRaw) st.crowdSeen++; else { st.crowdRaw = raw; st.crowdSeen = 1; }
    if (raw === 'none') {
      st.crowdMiss++;
      if (st.crowdMiss >= cfg.goneFrames) st.crowd = 'none';
    } else {
      st.crowdMiss = 0;
      if (st.crowdSeen >= cfg.appearFrames) st.crowd = raw;
    }
    return people;
  }

  // ---------- মূল বস্তু বাছাই ----------
  const isComing = (t) => t.coming >= 2 && t.zone !== 'near';
  const isDanger = (t) => t.dir === 'center' && GROUPS[t.group].vehicle && (t.zone === 'near' || isComing(t));
  const isBlocked = (t) => t.dir === 'center' && t.group === 'obstacle' && t.zone === 'near';
  const idFor = (t) => (isBlocked(t) ? 'blocked_ahead'
    : isDanger(t) && isComing(t) ? `${t.group}_coming` : phraseId(t.group, t.dir, t.zone));
  function ranked() {
    return st.tracks
      .filter((t) => t.present && !(st.crowd !== 'none' && t.group === 'person'))
      .sort((a, b) =>
        (isDanger(b) - isDanger(a)) ||
        (priority(b.dir, b.zone) - priority(a.dir, a.zone)) ||
        (GROUPS[b.group].vehicle - GROUPS[a.group].vehicle) ||
        ((b.box.x2 - b.box.x1) * (b.box.y2 - b.box.y1) - (a.box.x2 - a.box.x1) * (a.box.y2 - a.box.y1)));
  }

  function chooseFocus(list) {
    const top = list[0] || null;
    const cur = st.tracks.find((t) => t.id === st.focusId && t.present && list.includes(t));
    if (!top) { st.focusId = null; st.focusCandId = null; return null; }
    if (!cur || isDanger(top)) { st.focusId = top.id; st.focusCandId = null; return top; }
    if (top.id === cur.id) { st.focusCandId = null; return cur; }
    if (top.id === st.focusCandId) st.focusCandCount++; else { st.focusCandId = top.id; st.focusCandCount = 1; }
    if (st.focusCandCount >= cfg.focusFrames) { st.focusId = top.id; st.focusCandId = null; return top; }
    return cur;
  }

  function speak(id, now, danger, urgent = false) {
    hooks.say(id, { danger, urgent });
    st.lastSpeakAt = now;
    st.lastSoundAt = now;
    st.habit[id] = now - (st.lastSaidAt[id] ?? -Infinity) < cfg.habitWindowMs ? (st.habit[id] || 0) + 1 : 1;
    st.lastSaidAt[id] = now;
  }
  // একই সাধারণ কথা আবার বলার আগে কতক্ষণ: সামনে কাছে হলে সবসময় repeatMs, নইলে ধীরে ধীরে বাড়ে
  function repeatGap(id, t) {
    if (t.dir === 'center' && t.zone === 'near') return cfg.repeatMs;
    return cfg.repeatMs * 2 ** Math.min(2, Math.max(0, (st.habit[id] || 0) - 1));
  }

  function update(dets, now) {
    if (st.lastSoundAt === null) st.lastSoundAt = now;
    const people = updateCrowd(dets);
    const nObs = track(dets, now);
    if (nObs > 0) st.lastSeenAt = now;
    const list = ranked();
    const focus = chooseFocus(list);

    const canNormal = () => now - st.lastSpeakAt >= cfg.minGapMs && !hooks.isBusy();
    let spoke = null;
    let decision = 'নীরব';

    // মূল বস্তু নিয়ে কিছু বলার আছে কি: নতুন, আরও কাছে, বা দিক বদলেছে
    let want = null;
    if (focus) {
      const a = focus.announced;
      if (!a || ZONE_RANK[focus.zone] > ZONE_RANK[a.zone] || focus.dir !== a.dir || (isDanger(focus) && !a.danger)) {
        want = { id: idFor(focus), danger: isDanger(focus), blocked: isBlocked(focus) };
      } else if (ZONE_RANK[focus.zone] < ZONE_RANK[a.zone]) {
        a.zone = focus.zone; // দূরে সরে গেছে — চুপচাপ মনে রাখি
      }
    }

    // ১) বিপদ: অপেক্ষা নেই
    if (want && want.danger) {
      if (now - (st.lastSaidAt[want.id] ?? -Infinity) >= cfg.dangerRepeatMs && now - focus.dangerAt >= cfg.dangerTrackMs) {
        speak(want.id, now, true); spoke = want.id; decision = 'বিপদ: ' + want.id;
        focus.dangerAt = now;
        st.announcedSince = true;
      } else decision = 'বিপদ (একটু আগেই বলা হয়েছে)';
      focus.announced = { zone: focus.zone, dir: focus.dir, danger: true };
      want = null;
    }

    // ১ক) পাশ থেকে যানবাহন কাছে চলে আসছে (তথ্য, বিপদের বিপ নয়)
    if (!spoke) {
      const t = list.find((x) => x.dir !== 'center' && x.zone !== 'far' && x.coming >= 2);
      const id = t && `${t.group}_${t.dir}_coming`;
      if (t && allowedByVerbosity(st.verbosity, 'coming') && canNormal() &&
          now - (st.lastSaidAt[id] ?? -Infinity) >= cfg.approachSideMs) {
        speak(id, now, false); spoke = id; decision = 'পাশ থেকে আসছে: ' + id;
        t.announced = { zone: t.zone, dir: t.dir };
        st.announcedSince = true;
        if (t === focus) want = null;
      }
    }

    // ১খ) সামনে বাধা, থামুন: সাধারণ কথা থামিয়ে সাথে সাথে (৩ সেকেন্ডের নিয়ম বাদে, বিপদের পরে)
    if (want && want.blocked) {
      if (now - (st.lastSaidAt[want.id] ?? -Infinity) >= cfg.blockedRepeatMs) {
        speak(want.id, now, false, true); spoke = want.id; decision = 'থামুন: সামনে বাধা';
        st.announcedSince = true;
      } else decision = 'সামনে বাধা (একটু আগেই বলা হয়েছে)';
      focus.announced = { zone: focus.zone, dir: focus.dir };
      want = null;
    }

    // ২) ভিড়
    if (!spoke && st.crowd !== 'none' && st.crowd !== st.crowdAnnounced &&
        now - st.lastCrowdAt >= cfg.crowdCooldownMs) {
      const id = st.crowd === 'many' ? 'crowd_many' : 'crowd_some';
      if (!allowedByVerbosity(st.verbosity, id)) {
        st.crowdAnnounced = st.crowd;
      } else if (canNormal()) {
        speak(id, now, false); spoke = id; decision = 'ভিড়: ' + id;
        st.crowdAnnounced = st.crowd; st.lastCrowdAt = now; st.announcedSince = true;
      } else decision = 'ভিড় — অপেক্ষায়';
    }
    if (st.crowd === 'none') st.crowdAnnounced = 'none';

    // ২খ) দুই পাশে বাধা (সামনে কাছে কিছু নেই): দুই পাশে কাছে/মাঝারি বস্তু
    const sideNear = (d) => list.some((t) => t.dir === d && t.zone !== 'far');
    const both = sideNear('left') && sideNear('right') &&
      !list.some((t) => t.dir === 'center' && t.zone === 'near');
    if (both !== st.sidesBoth) { st.sidesBoth = both; if (!both) st.sidesAnnounced = false; }
    if (!spoke && both && !st.sidesAnnounced) {
      if (!allowedByVerbosity(st.verbosity, 'sides')) st.sidesAnnounced = true;
      else if (canNormal()) {
        speak('sides_both', now, false); spoke = 'sides_both'; decision = 'দুই পাশে বাধা';
        st.sidesAnnounced = true; st.announcedSince = true;
        // দুই পাশের বস্তুগুলো আলাদা করে আবার বলার দরকার নেই
        list.forEach((t) => { if (t.dir !== 'center' && t.zone !== 'far') t.announced = { zone: t.zone, dir: t.dir }; });
        want = null;
      } else decision = 'দুই পাশে বাধা — অপেক্ষায়';
    }

    // ৩) মূল বস্তু (সাধারণ)
    if (!spoke && want) {
      const silent = !PHRASES[want.id] ||
        !allowedByVerbosity(st.verbosity, 'object', focus.zone, false, focus.dir) ||
        now - (st.lastSaidAt[want.id] ?? -Infinity) < repeatGap(want.id, focus);
      if (silent) {
        focus.announced = { zone: focus.zone, dir: focus.dir };
      } else if (canNormal()) {
        speak(want.id, now, false); spoke = want.id; decision = 'বস্তু: ' + want.id;
        focus.announced = { zone: focus.zone, dir: focus.dir };
        st.announcedSince = true;
      } else decision = 'অপেক্ষায়: ' + want.id;
    }

    // ৩খ) মূল বস্তু নিয়ে বলার কিছু নেই, অনেকক্ষণ চুপ → পরের না-বলা বস্তু (কাছে/মাঝারি)
    if (!spoke && !want && now - st.lastSpeakAt >= cfg.secondaryQuietMs && !hooks.isBusy()) {
      const next = list.find((t) => !t.announced && t.zone !== 'far' && !isDanger(t));
      if (next) {
        const id = idFor(next);
        if (PHRASES[id] && allowedByVerbosity(st.verbosity, 'object', next.zone, false, next.dir) &&
            now - (st.lastSaidAt[id] ?? -Infinity) >= repeatGap(id, next)) {
          speak(id, now, false, id === 'blocked_ahead'); spoke = id; decision = 'পরের বস্তু: ' + id;
          st.announcedSince = true;
        }
        next.announced = { zone: next.zone, dir: next.dir };
      }
    }

    // ৪) কিছু নেই
    const nothing = list.length === 0 && st.crowd === 'none';
    if (!spoke && nothing && st.announcedSince && now - st.lastSeenAt >= cfg.goneMs) {
      if (!allowedByVerbosity(st.verbosity, 'gone')) {
        st.announcedSince = false;
      } else if (canNormal()) {
        speak('obstacle_gone', now, false); spoke = 'obstacle_gone'; decision = 'বাধা সরে গেছে';
        st.announcedSince = false;
      }
    }
    // ৫) টিক: কিছু নেই, "সরে গেছে" বলা বাকি নেই, আর ১৫ সেকেন্ড কোনো শব্দ হয়নি
    let ticked = false;
    if (!spoke && nothing && !st.announcedSince && now - st.lastSoundAt >= cfg.tickMs && !hooks.isBusy()) {
      hooks.tick(); st.lastSoundAt = now; ticked = true;
    }

    if (spoke || decision !== 'নীরব') st.decision = decision;
    const present = list.map((t) => `${t.id === st.focusId ? '★' : ''}${t.group}:${t.dir}:${t.zone}`);
    return { people, crowd: st.crowd, present, spoke, ticked, decision: st.decision, lanes: lanes() };
  }

  // পর্দার তিন ভাগের অবস্থা: none | far | mid | near | stop (শুধু চেনা বস্তু)
  function lanes() {
    const out = { left: 'none', center: 'none', right: 'none' };
    for (const t of st.tracks) {
      if (!t.present) continue;
      const v = isDanger(t) || isBlocked(t) ? 'stop' : t.zone;
      const rank = { none: 0, far: 1, mid: 2, near: 3, stop: 4 };
      if (rank[v] > rank[out[t.dir]]) out[t.dir] = v;
    }
    return out;
  }

  // প্রশ্নের উত্তর: "সামনে / বামে / ডানে কী আছে?" → পরপর বলার বাক্যগুলো (সবচেয়ে জরুরি ২টি)।
  // কিছু না পেলে none_* — কখনো "নিরাপদ" বা "পরিষ্কার" নয়।
  function query(dir) {
    const out = [];
    if (dir === 'center' && st.crowd !== 'none') out.push('crowd_' + st.crowd);
    for (const t of ranked()) {
      if (t.dir !== dir || out.length >= 2) continue;
      // মানুষ, গাড়ি ইত্যাদির তৈরি বাক্য আছে; আসবাব, বিড়াল, ট্রাকের মতো জিনিসের আসল নাম আলাদা করে বলা হয়
      const named = t.group === 'obstacle' || t.group === 'animal' || t.group === 'bigvehicle';
      const id = phraseId(t.group, t.dir, t.zone);
      const say = !named && PHRASES[id] ? id : [atId(t.dir, t.zone), whatId(t.cls)];
      if (!out.some((x) => String(x) === String(say))) out.push(say);
    }
    return out.length ? out.flat() : ['none_' + dir];
  }

  // ট্যাপ করলে: এখনকার অবস্থার একটি বাক্য (কথার মাত্রা/পুনরাবৃত্তির নিয়ম ছাড়া)
  function describe() {
    if (st.crowd === 'many') return 'crowd_many';
    if (st.crowd === 'some') return 'crowd_some';
    for (const t of ranked()) {
      const id = idFor(t);
      if (PHRASES[id]) return id;
    }
    return 'status_none';
  }
  function noteSpoken(now) { st.lastSpeakAt = now; st.lastSoundAt = now; }

  return {
    update, describe, query, noteSpoken,
    setVerbosity(v) { st.verbosity = v; },
    reset() { st = freshState(); },
    get state() { return st; },
  };
}

if (typeof module !== 'undefined') module.exports = { createEngine, zoneOf, zoneWithSlack, timeToReach, dirOf, dirWithHysteresis, corridorShare, ENGINE_CFG };
