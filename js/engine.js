// সিদ্ধান্ত ইঞ্জিন: কী বলা হবে, কখন বলা হবে।
// নিয়ম (CLAUDE.md): নীরবতাই স্বাভাবিক; শুধু পরিবর্তনে কথা; ৩ সেকেন্ডে একটির বেশি নয়;
// বিপদ সবকিছু থামিয়ে দেয়; ভিড়ের নিয়ম + ১০ সেকেন্ড কুলডাউন; দূরত্ব শুধু অঞ্চলে।
//
// স্থিরতা: প্রতিটি বস্তু-দল (মানুষ, গাড়ি…) আলাদা করে ট্র্যাক হয়।
//  - পরপর appearFrames ফ্রেমে দেখা গেলে "আছে"; পরপর goneFrames ফ্রেমে না দেখা গেলে "চলে গেছে"।
//  - অঞ্চল (কাছে/মাঝারি/দূরে) বদলাতেও পরপর zoneFrames ফ্রেম লাগে।
//  - একই বস্তু নিয়ে আবার কথা শুধু যখন সেটি আরও কাছে আসে (দূরে সরে গেলে চুপ)।
//
// দিক: বাক্সের মাঝখান ছবির বাম ⅓ / মাঝের ⅓ (সামনে) / ডান ⅓-এ।
//  - বিপদ শুধু "সামনে" + কাছে + যানবাহন। বাম/ডান শুধু তথ্য, কোনো আদেশ নয়।
//  - "পথ পরিষ্কার" মানে শুধু সামনের ভাগ খালি।
'use strict';

const ENGINE_CFG = {
  leftEdge: 1 / 3,         // এর বামে = বাম
  rightEdge: 2 / 3,        // এর ডানে = ডান; মাঝখানে = সামনে
  appearFrames: 2,         // এত ফ্রেম পরপর দেখা গেলে "আছে"
  goneFrames: 3,           // এত ফ্রেম পরপর না দেখা গেলে "চলে গেছে"
  zoneFrames: 2,           // অঞ্চল বদল নিশ্চিত হতে
  clearMs: 2000,           // "পথ পরিষ্কার": এতক্ষণ পথে কিছু না থাকা চাই
  minGapMs: 3000,          // সাধারণ বার্তার মাঝে কমপক্ষে ৩ সেকেন্ড
  repeatMs: 8000,          // একই বাক্য আবার বলার আগে অন্তত এতক্ষণ
  dangerRepeatMs: 4000,    // একই বিপদ-বাক্য আবার বলার আগে
  crowdCooldownMs: 10000,
  crowdSome: 3,
  crowdMany: 6,
};

// দূরত্ব-অঞ্চল: বাক্সের উচ্চতা ও নিচের প্রান্ত (০–১) থেকে আনুমানিক। মাঠে মান ঠিক করতে হবে।
function zoneOf(box) {
  const h = box.y2 - box.y1;
  const bottom = box.y2;
  if (h >= 0.5 || (bottom >= 0.9 && h >= 0.25)) return 'near';
  if (h >= 0.25 || bottom >= 0.75) return 'mid';
  return 'far';
}

// বাক্সের মাঝখান কোন ভাগে: 'left' | 'center' | 'right'
function dirOf(box, cfg = ENGINE_CFG) {
  const cx = (box.x1 + box.x2) / 2;
  if (cx < cfg.leftEdge) return 'left';
  if (cx > cfg.rightEdge) return 'right';
  return 'center';
}

function phraseId(group, dir, zone) {
  return dir === 'center' ? `${group}_${zone}` : `${group}_${dir}_${zone}`;
}

const ZONE_RANK = { near: 3, mid: 2, far: 1 };

// কথার মাত্রা অনুযায়ী কোন বার্তা বলা যাবে
//  কম:       শুধু বিপদ + অনেক ভিড়
//  স্বাভাবিক: + সামনে কাছে/মাঝারি, বাম/ডানে শুধু কাছে, ভিড়, পথ পরিষ্কার
//  বেশি:      + সামনে দূরে, বাম/ডানে মাঝারি
function allowedByVerbosity(level, kind, zone, danger, dir = 'center') {
  if (danger) return true;
  if (kind === 'crowd_many') return true;
  if (level === 'low') return false;
  if (kind === 'crowd_some') return true;
  if (kind === 'clear') return true;          // স্বাভাবিক ও বেশি
  if (dir !== 'center') {
    if (zone === 'far') return false;         // বাম/ডানে দূরে কখনো নয়
    if (zone === 'mid') return level === 'high';
    return true;                              // বাম/ডানে কাছে
  }
  if (zone === 'far') return level === 'high';
  return true;                                // সামনে কাছে / মাঝারি
}

// অগ্রাধিকার: কাছের আগে; একই দূরত্বে সামনেরটা আগে
function priority(dir, zone) {
  return ZONE_RANK[zone] * 2 + (dir === 'center' ? 1 : 0);
}

function newTrack() {
  return { seen: 0, miss: 0, present: false, zone: null, zoneCand: null, zoneCount: 0, announced: null, area: 0 };
}

// detections: [{cls, score, box:{x1,y1,x2,y2} (০–১)}]
// hooks: { say(id, {danger}), isBusy() }
function createEngine(hooks, cfg = ENGINE_CFG) {
  let st;
  function freshState() {
    return {
      verbosity: st ? st.verbosity : 'normal',
      tracks: {},                // দল → ট্র্যাক
      lastSpeakAt: -Infinity,
      lastSaidAt: {},            // বাক্য → শেষ কখন বলা
      lastRawSeenAt: -Infinity,  // সামনের ভাগে শেষ কখন কিছু (কাঁচা) দেখা গেছে
      obstacleAnnounced: false,  // পরিষ্কার হওয়ার পর সামনের কোনো বাধার কথা বলা হয়েছে কি
      crowdRaw: 'none', crowdSeen: 0, crowdMiss: 0, crowd: 'none',
      crowdAnnounced: 'none', lastCrowdAt: -Infinity,
      decision: '-',
    };
  }
  st = freshState();

  function observe(dets) {
    const people = dets.filter((d) => d.cls === 'person').length;
    const crowdRaw = people >= cfg.crowdMany ? 'many' : people >= cfg.crowdSome ? 'some' : 'none';
    const best = {}; // "দল|দিক" → এই ফ্রেমে সেই দিকে সেই দলের সবচেয়ে কাছের বাক্স
    for (const d of dets) {
      const group = CLASS_TO_GROUP[d.cls];
      if (!group) continue;
      const key = group + '|' + dirOf(d.box, cfg);
      const zone = zoneOf(d.box);
      const area = (d.box.x2 - d.box.x1) * (d.box.y2 - d.box.y1);
      const b = best[key];
      if (!b || ZONE_RANK[zone] > ZONE_RANK[b.zone] || (zone === b.zone && area > b.area)) best[key] = { zone, area };
    }
    return { people, crowdRaw, best };
  }

  const TRACK_KEYS = [];
  for (const g of Object.keys(GROUPS)) for (const d of ['left', 'center', 'right']) TRACK_KEYS.push(g + '|' + d);

  function updateTracks(best) {
    for (const k of TRACK_KEYS) {
      const t = st.tracks[k] || (st.tracks[k] = newTrack());
      const o = best[k];
      if (o) {
        t.seen++; t.miss = 0; t.area = o.area;
        if (!t.present) {
          if (t.seen >= cfg.appearFrames) { t.present = true; t.zone = o.zone; t.zoneCand = null; t.zoneCount = 0; }
        } else if (o.zone !== t.zone) {
          if (o.zone === t.zoneCand) t.zoneCount++; else { t.zoneCand = o.zone; t.zoneCount = 1; }
          if (t.zoneCount >= cfg.zoneFrames) { t.zone = o.zone; t.zoneCand = null; t.zoneCount = 0; }
        } else { t.zoneCand = null; t.zoneCount = 0; }
      } else {
        t.miss++; t.seen = 0;
        if (t.present && t.miss >= cfg.goneFrames) { t.present = false; t.zone = null; t.announced = null; }
      }
      // দূরে সরে গেলে চুপচাপ মনে রাখি — আবার কাছে এলে তবেই বলা হবে
      if (t.present && t.announced && ZONE_RANK[t.zone] < ZONE_RANK[t.announced]) t.announced = t.zone;
    }
  }

  function updateCrowd(raw) {
    // ভিড়ও একই স্থিরতা নিয়মে: দেখা গেলে ২ ফ্রেম, চলে যেতে ৩ ফ্রেম
    if (raw === st.crowdRaw) st.crowdSeen++; else { st.crowdRaw = raw; st.crowdSeen = 1; }
    if (raw === 'none') {
      st.crowdMiss++;
      if (st.crowdMiss >= cfg.goneFrames) st.crowd = 'none';
    } else {
      st.crowdMiss = 0;
      if (st.crowdSeen >= cfg.appearFrames) st.crowd = raw;
    }
  }

  function speak(id, now, danger) {
    hooks.say(id, { danger });
    st.lastSpeakAt = now;
    st.lastSaidAt[id] = now;
  }

  function update(dets, now) {
    const o = observe(dets);
    updateCrowd(o.crowdRaw);
    if (st.crowd !== 'none') for (const k of Object.keys(o.best)) if (k.startsWith('person|')) delete o.best[k]; // ভিড় হলে আলাদা মানুষ বলা হয় না
    if (Object.keys(o.best).some((k) => k.endsWith('|center')) || st.crowd !== 'none') st.lastRawSeenAt = now;
    updateTracks(o.best);

    const canNormal = () => now - st.lastSpeakAt >= cfg.minGapMs && !hooks.isBusy();
    let spoke = null;
    let decision = 'নীরব';

    // --- কোন বস্তু নিয়ে বলা বাকি (নতুন, বা আরও কাছে এসেছে) ---
    const pending = [];
    for (const [k, t] of Object.entries(st.tracks)) {
      if (!t.present) continue;
      const [g, dir] = k.split('|');
      if (st.crowd !== 'none' && g === 'person') continue;
      if (t.announced && ZONE_RANK[t.zone] <= ZONE_RANK[t.announced]) continue;
      const danger = dir === 'center' && GROUPS[g].vehicle && t.zone === 'near'; // বিপদ শুধু সামনে
      pending.push({ g, dir, t, danger, id: phraseId(g, dir, t.zone) });
    }
    pending.sort((a, b) =>
      (b.danger - a.danger) ||
      (priority(b.dir, b.t.zone) - priority(a.dir, a.t.zone)) ||
      (GROUPS[b.g].vehicle - GROUPS[a.g].vehicle) ||
      (b.t.area - a.t.area));

    // ১) বিপদ: অপেক্ষা নেই, সব থামিয়ে
    const dz = pending.find((p) => p.danger);
    if (dz) {
      if (now - (st.lastSaidAt[dz.id] ?? -Infinity) >= cfg.dangerRepeatMs) {
        speak(dz.id, now, true); spoke = dz.id; decision = 'বিপদ: ' + dz.id;
      } else decision = 'বিপদ (একটু আগেই বলা হয়েছে)';
      dz.t.announced = dz.t.zone;
      st.obstacleAnnounced = true;
    }

    // ২) ভিড়
    if (!spoke && st.crowd !== 'none' && st.crowd !== st.crowdAnnounced &&
        now - st.lastCrowdAt >= cfg.crowdCooldownMs) {
      const id = st.crowd === 'many' ? 'crowd_many' : 'crowd_some';
      if (!allowedByVerbosity(st.verbosity, id)) {
        st.crowdAnnounced = st.crowd;
      } else if (canNormal()) {
        speak(id, now, false); spoke = id; decision = 'ভিড়: ' + id;
        st.crowdAnnounced = st.crowd; st.lastCrowdAt = now; st.obstacleAnnounced = true;
      } else decision = 'ভিড় — অপেক্ষায় (৩ সেকেন্ড/কথা চলছে)';
    }
    if (st.crowd === 'none') st.crowdAnnounced = 'none';

    // ৩) সবচেয়ে গুরুত্বপূর্ণ সাধারণ বস্তু
    if (!spoke) {
      for (const p of pending) {
        if (p.danger) continue;
        if (!PHRASES[p.id] || !allowedByVerbosity(st.verbosity, 'object', p.t.zone, false, p.dir)) { p.t.announced = p.t.zone; continue; }
        if (now - (st.lastSaidAt[p.id] ?? -Infinity) < cfg.repeatMs) { p.t.announced = p.t.zone; continue; }
        if (canNormal()) {
          speak(p.id, now, false); spoke = p.id; decision = 'বস্তু: ' + p.id;
          p.t.announced = p.t.zone;
          if (p.dir === 'center') st.obstacleAnnounced = true;
        } else decision = 'অপেক্ষায়: ' + p.id + ' (৩ সেকেন্ড/কথা চলছে)';
        break; // একবারে একটি
      }
    }

    // ৪) পথ পরিষ্কার: আগে বাধার কথা বলা হয়েছিল, আর এখন ২ সেকেন্ড পথে কিছু নেই
    const anyPresent = Object.entries(st.tracks).some(([k, t]) => t.present && k.endsWith('|center')) || st.crowd !== 'none';
    if (!spoke && !anyPresent && st.obstacleAnnounced && now - st.lastRawSeenAt >= cfg.clearMs) {
      if (!allowedByVerbosity(st.verbosity, 'clear')) {
        st.obstacleAnnounced = false;
      } else if (canNormal()) {
        speak('path_clear', now, false); spoke = 'path_clear'; decision = 'পথ পরিষ্কার';
        st.obstacleAnnounced = false;
      }
    }

    if (spoke || decision !== 'নীরব') st.decision = decision;
    const present = Object.entries(st.tracks).filter(([, t]) => t.present).map(([k, t]) => `${k.replace('|', ':')}:${t.zone}`);
    return { people: o.people, crowd: st.crowd, present, spoke, decision: st.decision };
  }

  return {
    update,
    setVerbosity(v) { st.verbosity = v; },
    reset() { st = freshState(); },
    get state() { return st; },
  };
}

if (typeof module !== 'undefined') module.exports = { createEngine, zoneOf, dirOf, ENGINE_CFG };
