// সিদ্ধান্ত ইঞ্জিন: কী বলা হবে, কখন বলা হবে।
// নিয়ম (CLAUDE.md): নীরবতাই স্বাভাবিক; শুধু পরিবর্তনে কথা; ৩ সেকেন্ডে একটির বেশি নয়;
// বিপদ সবকিছু থামিয়ে দেয়; ভিড়ের নিয়ম + ১০ সেকেন্ড কুলডাউন; দূরত্ব শুধু অঞ্চলে।
//
// স্থিরতা: প্রতিটি বস্তু-দল (মানুষ, গাড়ি…) আলাদা করে ট্র্যাক হয়।
//  - পরপর appearFrames ফ্রেমে দেখা গেলে "আছে"; পরপর goneFrames ফ্রেমে না দেখা গেলে "চলে গেছে"।
//  - অঞ্চল (কাছে/মাঝারি/দূরে) বদলাতেও পরপর zoneFrames ফ্রেম লাগে।
//  - একই বস্তু নিয়ে আবার কথা শুধু যখন সেটি আরও কাছে আসে (দূরে সরে গেলে চুপ)।
'use strict';

const ENGINE_CFG = {
  corridorLeft: 0.3,       // ফ্রেমের মাঝের ৪০% = হাঁটার পথ
  corridorRight: 0.7,
  minCorridorOverlap: 0.25,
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

function inCorridor(box, cfg = ENGINE_CFG) {
  const w = box.x2 - box.x1;
  const overlap = Math.min(box.x2, cfg.corridorRight) - Math.max(box.x1, cfg.corridorLeft);
  if (overlap <= 0) return false;
  return overlap >= cfg.minCorridorOverlap * Math.min(w, cfg.corridorRight - cfg.corridorLeft);
}

const ZONE_RANK = { near: 3, mid: 2, far: 1 };

// কথার মাত্রা অনুযায়ী কোন বার্তা বলা যাবে
function allowedByVerbosity(level, kind, zone, danger) {
  if (danger) return true;
  if (kind === 'crowd_many') return true;
  if (level === 'low') return false;
  if (kind === 'crowd_some') return true;
  if (kind === 'clear') return true;          // স্বাভাবিক ও বেশি
  if (zone === 'far') return level === 'high';
  return true;                                // কাছে / মাঝারি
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
      lastRawSeenAt: -Infinity,  // পথে শেষ কখন কিছু (কাঁচা) দেখা গেছে
      obstacleAnnounced: false,  // পরিষ্কার হওয়ার পর কোনো বাধার কথা বলা হয়েছে কি
      crowdRaw: 'none', crowdSeen: 0, crowdMiss: 0, crowd: 'none',
      crowdAnnounced: 'none', lastCrowdAt: -Infinity,
      decision: '-',
    };
  }
  st = freshState();

  function observe(dets) {
    const people = dets.filter((d) => d.cls === 'person').length;
    const crowdRaw = people >= cfg.crowdMany ? 'many' : people >= cfg.crowdSome ? 'some' : 'none';
    const best = {}; // দল → এই ফ্রেমে পথের সবচেয়ে কাছের বাক্স
    for (const d of dets) {
      const group = CLASS_TO_GROUP[d.cls];
      if (!group || !inCorridor(d.box, cfg)) continue;
      const zone = zoneOf(d.box);
      const area = (d.box.x2 - d.box.x1) * (d.box.y2 - d.box.y1);
      const b = best[group];
      if (!b || ZONE_RANK[zone] > ZONE_RANK[b.zone] || (zone === b.zone && area > b.area)) best[group] = { zone, area };
    }
    return { people, crowdRaw, best };
  }

  function updateTracks(best) {
    for (const g of Object.keys(GROUPS)) {
      const t = st.tracks[g] || (st.tracks[g] = newTrack());
      const o = best[g];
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
    if (st.crowd !== 'none') delete o.best.person; // ভিড় হলে আলাদা মানুষ বলা হয় না
    if (Object.keys(o.best).length || st.crowd !== 'none') st.lastRawSeenAt = now;
    updateTracks(o.best);

    const canNormal = () => now - st.lastSpeakAt >= cfg.minGapMs && !hooks.isBusy();
    let spoke = null;
    let decision = 'নীরব';

    // --- কোন বস্তু নিয়ে বলা বাকি (নতুন, বা আরও কাছে এসেছে) ---
    const pending = [];
    for (const [g, t] of Object.entries(st.tracks)) {
      if (!t.present) continue;
      if (st.crowd !== 'none' && g === 'person') continue;
      if (t.announced && ZONE_RANK[t.zone] <= ZONE_RANK[t.announced]) continue;
      const danger = GROUPS[g].vehicle && t.zone === 'near';
      pending.push({ g, t, danger, id: `${g}_${t.zone}` });
    }
    pending.sort((a, b) =>
      (b.danger - a.danger) ||
      (ZONE_RANK[b.t.zone] - ZONE_RANK[a.t.zone]) ||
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
        if (!allowedByVerbosity(st.verbosity, 'object', p.t.zone, false)) { p.t.announced = p.t.zone; continue; }
        if (now - (st.lastSaidAt[p.id] ?? -Infinity) < cfg.repeatMs) { p.t.announced = p.t.zone; continue; }
        if (canNormal()) {
          speak(p.id, now, false); spoke = p.id; decision = 'বস্তু: ' + p.id;
          p.t.announced = p.t.zone; st.obstacleAnnounced = true;
        } else decision = 'অপেক্ষায়: ' + p.id + ' (৩ সেকেন্ড/কথা চলছে)';
        break; // একবারে একটি
      }
    }

    // ৪) পথ পরিষ্কার: আগে বাধার কথা বলা হয়েছিল, আর এখন ২ সেকেন্ড পথে কিছু নেই
    const anyPresent = Object.values(st.tracks).some((t) => t.present) || st.crowd !== 'none';
    if (!spoke && !anyPresent && st.obstacleAnnounced && now - st.lastRawSeenAt >= cfg.clearMs) {
      if (!allowedByVerbosity(st.verbosity, 'clear')) {
        st.obstacleAnnounced = false;
      } else if (canNormal()) {
        speak('path_clear', now, false); spoke = 'path_clear'; decision = 'পথ পরিষ্কার';
        st.obstacleAnnounced = false;
      }
    }

    if (spoke || decision !== 'নীরব') st.decision = decision;
    const present = Object.entries(st.tracks).filter(([, t]) => t.present).map(([g, t]) => `${g}:${t.zone}`);
    return { people: o.people, crowd: st.crowd, present, spoke, decision: st.decision };
  }

  return {
    update,
    setVerbosity(v) { st.verbosity = v; },
    reset() { st = freshState(); },
    get state() { return st; },
  };
}

if (typeof module !== 'undefined') module.exports = { createEngine, zoneOf, inCorridor, ENGINE_CFG };
