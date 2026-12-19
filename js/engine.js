// সিদ্ধান্ত ইঞ্জিন: কী বলা হবে, কখন বলা হবে।
// নিয়ম (CLAUDE.md): নীরবতাই স্বাভাবিক; শুধু পরিবর্তনে কথা; ৩ সেকেন্ডে একটির বেশি নয়;
// বিপদ সবকিছু থামিয়ে দেয়; ভিড়ের নিয়ম + ১০ সেকেন্ড কুলডাউন; দূরত্ব শুধু অঞ্চলে।
'use strict';

const ENGINE_CFG = {
  corridorLeft: 0.3,     // ফ্রেমের মাঝের ৪০% = হাঁটার পথ
  corridorRight: 0.7,
  minCorridorOverlap: 0.25, // বাক্সের অন্তত এতটুকু অংশ পথের ভেতরে থাকতে হবে
  stableFrames: 2,       // একই ফল পরপর ২ ফ্রেমে এলে তবেই গণ্য
  clearHoldMs: 1500,     // পথ পরিষ্কার ধরতে ১.৫ সেকেন্ড কিছু না থাকা চাই
  minGapMs: 3000,        // সাধারণ বার্তার মাঝে কমপক্ষে ৩ সেকেন্ড
  crowdCooldownMs: 10000,
  crowdSome: 3,
  crowdMany: 6,
};

// দূরত্ব-অঞ্চল: বাক্সের উচ্চতা ও নিচের প্রান্ত (০–১, ফ্রেমের তুলনায়) থেকে আনুমানিক।
// ফোন বুকের কাছে সামনে তাক করা ধরে নেওয়া — মাঠে পরীক্ষা করে মান ঠিক করতে হবে।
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
  if (kind === 'clear') return level === 'high';
  if (zone === 'far') return level === 'high';
  return true; // near / mid
}

// detections: [{cls, score, box:{x1,y1,x2,y2} (০–১)}]
// ফেরত: বিশ্লেষণ (ডিবাগের জন্য) — বাস্তব কাজ hooks.say() দিয়ে
function createEngine(hooks, cfg = ENGINE_CFG) {
  const st = {
    verbosity: 'normal',
    lastSpoken: null,       // সর্বশেষ ঘোষিত অবস্থা (বস্তু+অঞ্চল বা 'clear')
    lastSpeakAt: -Infinity,
    candKey: null, candCount: 0, stableKey: null,
    lastSeenAt: -Infinity,
    crowdCand: 'none', crowdCount: 0, crowdState: 'none',
    crowdAnnounced: 'none', lastCrowdAt: -Infinity,
  };

  function analyse(dets) {
    const people = dets.filter((d) => d.cls === 'person').length;
    const crowd = people >= cfg.crowdMany ? 'many' : people >= cfg.crowdSome ? 'some' : 'none';
    const items = [];
    for (const d of dets) {
      const group = CLASS_TO_GROUP[d.cls];
      if (!group) continue;
      if (!inCorridor(d.box, cfg)) continue;
      if (group === 'person' && crowd !== 'none') continue; // ভিড় হলে আলাদা মানুষ বলা হয় না
      const zone = zoneOf(d.box);
      const danger = GROUPS[group].vehicle && zone === 'near';
      items.push({ group, zone, danger, area: (d.box.x2 - d.box.x1) * (d.box.y2 - d.box.y1), cls: d.cls, score: d.score });
    }
    items.sort((a, b) =>
      (b.danger - a.danger) ||
      (ZONE_RANK[b.zone] - ZONE_RANK[a.zone]) ||
      (GROUPS[b.group].vehicle - GROUPS[a.group].vehicle) ||
      (b.area - a.area));
    return { people, crowd, items, top: items[0] || null };
  }

  function speak(id, now, danger) {
    hooks.say(id, { danger });
    st.lastSpeakAt = now;
  }

  function update(dets, now) {
    const a = analyse(dets);
    const canNormal = () => now - st.lastSpeakAt >= cfg.minGapMs && !hooks.isBusy();
    let spoke = null;

    // --- ভিড় ---
    if (a.crowd === st.crowdCand) st.crowdCount++; else { st.crowdCand = a.crowd; st.crowdCount = 1; }
    if (st.crowdCount >= cfg.stableFrames) st.crowdState = st.crowdCand;
    if (st.crowdState === 'none') {
      st.crowdAnnounced = 'none'; // ভিড় শেষ — পরের ভিড়ে আবার জানানো যাবে
    } else if (st.crowdState !== st.crowdAnnounced &&
               now - st.lastCrowdAt >= cfg.crowdCooldownMs) {
      const id = st.crowdState === 'many' ? 'crowd_many' : 'crowd_some';
      if (!allowedByVerbosity(st.verbosity, id)) {
        st.crowdAnnounced = st.crowdState;
      } else if (canNormal()) {
        speak(id, now, false);
        st.crowdAnnounced = st.crowdState;
        st.lastCrowdAt = now;
        spoke = id;
      }
    }

    // --- পথের সবচেয়ে গুরুত্বপূর্ণ বস্তু ---
    const key = a.top ? `${a.top.group}_${a.top.zone}` : null;
    if (key) st.lastSeenAt = now;
    if (key === st.candKey) st.candCount++; else { st.candKey = key; st.candCount = 1; }
    if (key && st.candCount >= cfg.stableFrames) st.stableKey = key;
    if (!key && now - st.lastSeenAt >= cfg.clearHoldMs) st.stableKey = 'clear';

    const target = st.stableKey;
    if (!spoke && target && target !== st.lastSpoken) {
      if (target === 'clear') {
        if (st.lastSpoken === null) {
          st.lastSpoken = 'clear'; // শুরুতে চুপ থাকি
        } else if (!allowedByVerbosity(st.verbosity, 'clear')) {
          st.lastSpoken = 'clear';
        } else if (canNormal()) {
          speak('path_clear', now, false); st.lastSpoken = 'clear'; spoke = 'path_clear';
        }
      } else {
        const p = PHRASES[target];
        const zone = target.split('_').pop();
        if (p.danger) {
          speak(target, now, true); st.lastSpoken = target; spoke = target; // বিপদ: অপেক্ষা নেই
        } else if (!allowedByVerbosity(st.verbosity, 'object', zone, false)) {
          st.lastSpoken = target; // এই মাত্রায় বলার কথা নয় — নীরবে মনে রাখি
        } else if (canNormal()) {
          speak(target, now, false); st.lastSpoken = target; spoke = target;
        }
        // না বলতে পারলে lastSpoken বদলাই না — পরের ফ্রেমে আবার চেষ্টা
      }
    }
    return { ...a, stableKey: st.stableKey, spoke };
  }

  return {
    update,
    setVerbosity(v) { st.verbosity = v; },
    reset() {
      Object.assign(st, { lastSpoken: null, lastSpeakAt: -Infinity, candKey: null, candCount: 0, stableKey: null,
        lastSeenAt: -Infinity, crowdCand: 'none', crowdCount: 0, crowdState: 'none', crowdAnnounced: 'none', lastCrowdAt: -Infinity });
    },
    state: st,
  };
}

if (typeof module !== 'undefined') module.exports = { createEngine, zoneOf, inCorridor, ENGINE_CFG };
