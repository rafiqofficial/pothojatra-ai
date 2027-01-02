// "পথ খোলা?" মাপ → কোন দিকে সত্যিই একজন মানুষ যেতে পারে।
//
// মডেল ছবির ১৬টা খাড়া ফালির প্রতিটিতে বলে কত কাছে কিছু আছে (js/street.js)। আগে প্রতি ভাগে শুধু "কাছে কিছু
// আছে কি না" দেখা হতো। তাতে দুটো ভুল হতো:
//  ১) পাশের দেয়াল ঘেঁষে সামান্য ফাঁক থাকলেও সেদিকে যেতে বলত, অথচ একটু এগোলেই দেয়াল।
//  ২) গলিতে দুপাশের দেয়াল মাঝের ভাগে ঢুকে পড়লে "সামনে বাধা" বলত, অথচ মাঝখানটা খোলা।
// এখানে ফালিগুলোর দূরত্ব থেকে উপর-থেকে-দেখা একটা ছোট নকশা বানিয়ে, শরীরের সমান চওড়া একটা পথ সেখানে বসিয়ে
// দেখা হয় কতদূর যাওয়া যায়: সোজা, একটু ঘুরে, আর এক পা বামে বা ডানে সরে।
// দূরত্বগুলো আন্দাজ (ক্যামেরা বুকের উচ্চতায় ধরে), তাই মিটারে কখনো বলা হয় না।
'use strict';

const PATH_CFG = {
  half: 0.32,        // শরীরের অর্ধেক চওড়া, একটু বাড়তিসহ
  side: 0.7,         // "একটু বামে/ডানে চাপুন" = পাশে প্রায় এতটা সরা
  sideHalf: 0.35,
  near: 1.8,         // সোজা পথে এর ভেতরে কিছু থাকলে "কাছে", mid-এর ভেতরে থাকলে "একটু সামনে"
  mid: 3,
  sideNeed: 3,       // পাশে সরে অন্তত এতদূর খোলা থাকলে তবেই সেদিকে যেতে বলা
  laneNeed: 3,       // গলি: মাঝখান দিয়ে অন্তত এতদূর খোলা
  laneTurn: 14,      // আর সেটা সোজা সামনে থেকে এত ডিগ্রির ভেতরে
  wall: 1.5,         // পাশে এতটার ভেতরে দেয়াল (আড়াআড়ি দূরত্ব)
  nearSure: 0.35,    // সামনে একদম কাছে: এতটুকু নিশ্চিত হলেই "কাছে"। দূরত্ব জানা ১৪৬৭ ছবিতে ০.৫ ধরলে ১.৮ মিটারের ভেতরের
                     //  দেয়ালের ৩৩%-কে "একটু সামনে" ভাবত; ০.৩৫-এ ১৭%, আর খোলা পথে ভুল "কাছে" ৩% থেকে ৫%
  openSure: 0.25,    // "পথ খোলা" বা "এদিকে চাপুন" বলার আগে: কাছে কিছু থাকার সম্ভাবনা এর কম হতে হবে, openNeed পর্যন্ত।
  openNeed: 3,       //  ওই একই ছবিতে সামনে বন্ধ থাকতেও "খোলা" ভাবা ১১.৫% থেকে ৬.০%-এ নামে; পাশে ৯.৩% থেকে ৪.৩%-এ
  tightNear: 1.4,    // ঘর বা সরু জায়গায় সোজা পথের কড়া সীমা (js/engine.js: cramped)
  tightMid: 2,
  far: 8,
  seeRows: 4,        // খোলা মাটি: ছবির নিচ থেকে উপরে অন্তত এত ঘর টানা (২২ ঘরের মধ্যে), প্রায় ৩ মিটার পর্যন্ত
  seeSkip: 2,        // একদম নিচের এত ঘর না ধরলেও চলে (পা, ছড়ি, ঝাপসা)
  seeSure: 0.5,
  flatNear: 2.3,     // দেয়াল বলতে প্রায় সব ফালি এর চেয়ে কাছে
  tan: 0.5,          // ছবির কিনারা কতটা কোণে: অর্ধেক চওড়া ÷ দূরত্ব (খাড়া ফোন, পাশে প্রায় ৫৩°)
};

// raw: ফালি × limits.length সম্ভাবনা ("এই দূরত্বের ভেতরে কিছু আছে") → প্রতি ফালির দূরত্ব।
//  সম্ভাবনা sure পেরোয় যে দুই সীমার মাঝে, সেখানে সোজা দাগ টেনে।
function stripDistances(raw, limits, sure = 0.5, cfg = PATH_CFG) {
  const n = limits.length, N = Math.floor(raw.length / n), out = new Array(N);
  for (let k = 0; k < N; k++) {
    let best = 0, last = 0, d = cfg.far;
    for (let j = 0; j < n; j++) {
      const p = Math.max(best, raw[k * n + j]);          // দূরত্ব বাড়লে সম্ভাবনা কমতে পারে না
      if (p > sure) { const a = j ? limits[j - 1] : limits[0] * 0.6; d = a + (limits[j] - a) * (sure - last) / Math.max(1e-6, p - last); break; }
      best = last = p;
    }
    out[k] = Math.max(0.3, d);
  }
  return out;
}

// ফালির দূরত্ব → কতদূর সোজা যাওয়া যায়। turn: এত ডিগ্রি ঘুরে (ডানে +), shift: এতটা পাশে সরে (ডানে +)
function reach(dist, turn = 0, shift = 0, half = PATH_CFG.half, cfg = PATH_CFG) {
  const N = dist.length, a = turn * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
  let best = cfg.far;
  for (let k = 0; k < N; k++) {
    const d = dist[k]; if (d >= cfg.far) continue;
    // ফালির দুই কিনারা আর মাঝখান: একটা ফালি দূরে গেলে চওড়া হয়
    for (const f of [0.1, 0.5, 0.9]) {
      const x = d * ((k + f) / N * 2 - 1) * cfg.tan, z = d;
      const X = x * ca - z * sa - shift, Z = x * sa + z * ca;
      if (Math.abs(X) < half && Z < best) best = Z;
    }
  }
  return best;
}

// পুরো হিসাব: { center: 'near'|'mid'|'none', left/right: পাশে সরে যাওয়া যায় কি না, lane: গলি কি না, turn: সবচেয়ে খোলা দিক }
function planPath(dist, cfg = PATH_CFG) {
  const ahead = reach(dist, 0, 0, cfg.half, cfg), N = dist.length;
  const side = (s) => reach(dist, 0, s * cfg.side, cfg.sideHalf, cfg);
  const l = side(-1), r = side(1);
  // সবচেয়ে কম ঘুরে যে দিকে laneNeed পর্যন্ত খোলা
  let turn = null;
  for (let t = 0; t <= 24 && turn === null; t += 2) for (const s of [1, -1]) if (reach(dist, s * t, 0, cfg.half, cfg) >= cfg.laneNeed) { turn = s * t; break; }
  // পাশের দেয়াল: বাইরের ফালিগুলোয় আড়াআড়ি কতটা কাছে
  const lateral = (from, to) => { let c = 0; for (let k = from; k < to; k++) if (dist[k] < cfg.far && Math.abs(dist[k] * ((k + 0.5) / N * 2 - 1) * cfg.tan) < cfg.wall) c++; return c; };
  const third = Math.round(N / 3), wallL = lateral(0, third) >= 3, wallR = lateral(N - third, N) >= 3;
  return {
    ahead, reachLeft: l, reachRight: r, turn, wallL, wallR,
    center: ahead < cfg.near ? 'near' : ahead < cfg.mid ? 'mid' : 'none',
    // পাশে সরে যথেষ্ট দূর যাওয়া যায়; সামনে বন্ধ থাকলে সরে লাভও হতে হবে
    left: l >= cfg.sideNeed && (ahead >= cfg.mid || l > ahead + 0.5), right: r >= cfg.sideNeed && (ahead >= cfg.mid || r > ahead + 0.5),
    lane: wallL && wallR && turn !== null && Math.abs(turn) <= cfg.laneTurn,
  };
}

// খোলা মাটি সত্যিই দেখা যাচ্ছে? "কোনো বাধা চিনিনি" মানেই পথ খোলা নয়: সামনে সমান দেয়াল পুরো ছবি জুড়ে থাকলে চেনার মতো
//  কিছুই থাকে না, তখন অ্যাপ ভুল করে "সোজা এগোন" বলেছে। তাই হাঁটতে বলার আগে মাটি নিজে দেখা চাই।
// at(y, x): ২২×১৬ ছকের ওই ঘরে হাঁটার মাটি থাকার সম্ভাবনা। ফেরত: প্রতি ভাগে 'yes' | 'some' | 'no'
function groundSeen(at, gh = 22, gw = 16, cfg = PATH_CFG) {
  const rows = (x) => {
    let y = gh - 1, n = 0;
    while (y >= gh - cfg.seeSkip && at(y, x) < cfg.seeSure) y--;
    if (y < gh - cfg.seeSkip && at(y, x) < cfg.seeSure) return 0;
    for (; y >= 0 && at(y, x) >= cfg.seeSure; y--) n++;
    return n;
  };
  const lane = (from, to, need) => {
    let ok = 0, any = 0;
    for (let x = from; x < to; x++) { const r = rows(x); if (r >= cfg.seeRows) ok++; if (r >= 1) any++; }
    return ok >= need ? 'yes' : any >= 2 ? 'some' : 'no';
  };
  return { left: lane(0, 6, 3), center: lane(5, 11, 4), right: lane(gw - 6, gw, 3) };
}

// প্রায় পুরো ছবি জুড়ে একই রকম দূরত্বে কাছে কিছু: দেয়াল, শাটার বা বেড়ার মতো। শুধু প্রশ্নের উত্তরে নাম বলতে (js/engine.js: query)
function flatWall(dist, cfg = PATH_CFG) {
  const near = dist.filter((d) => d < cfg.flatNear).sort((a, b) => a - b), at = (q) => near[Math.floor(near.length * q)];
  return near.length >= dist.length * 0.8 && at(0.9) < 2.2 * at(0.1);
}

// মডেলের কাঁচা উত্তর → ইঞ্জিনের জন্য এক জায়গায় সব: পাশে কত কাছে কী আছে (js/street.js: clearLanes), আর উপরের নকশা থেকে
//  সোজা পথ কতটা খোলা, কোন পাশে সরা যায় (pass), গলি কি না (lane), ফাঁকাটা কোন দিকে (turn)।
// seen: groundSeen-এর ফল (থাকলে)। সামনে মাটি একেবারেই না দেখা গেলে সেটাই "সামনে বাধা"; কোনো পাশে না দেখা গেলে সেদিকে নয়।
function pathLanes(raw, limits, seen = null, cfg = PATH_CFG) {
  const c = clearLanes(raw, limits), p = planPath(stripDistances(raw, limits, 0.5, cfg), cfg), wall = !!seen && seen.center === 'no';
  const close = Math.min(p.ahead, reach(stripDistances(raw, limits, cfg.nearSure, cfg), 0, 0, cfg.half, cfg));
  const sureOpen = stripDistances(raw, limits, cfg.openSure, cfg), strict = planPath(sureOpen, cfg);
  const tight = wall || close < cfg.tightNear ? 'near' : p.ahead < cfg.tightMid ? 'mid' : 'none';
  const side = (d) => p[d] && (d === 'left' ? strict.reachLeft : strict.reachRight) >= cfg.sideNeed && (!seen || seen[d] === 'yes');
  return { left: c.left, center: wall || close < cfg.near ? 'near' : p.center, right: c.right, tight: { ...c.tight, center: tight },
    pass: { left: side('left'), right: side('right') }, lane: p.lane && reach(sureOpen, p.turn, 0, cfg.half, cfg) >= cfg.laneNeed && (!seen || seen.center === 'yes'),
    go: !wall && strict.ahead >= cfg.openNeed && (!seen || seen.center === 'yes'),
    walls: { left: p.wallL && (!seen || seen.left !== 'yes'), right: p.wallR && (!seen || seen.right !== 'yes') }, turn: wall ? null : p.turn, ground: seen,
    flat: flatWall(stripDistances(raw, limits, 0.5, cfg), cfg) };
}

if (typeof module !== 'undefined') module.exports = { PATH_CFG, stripDistances, reach, planPath, groundSeen, pathLanes };
