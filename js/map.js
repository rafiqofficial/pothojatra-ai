// মানচিত্র: কাছের মোড়, পাশের গলি, পারাপার, সিগন্যাল আর ওভারব্রিজ। পুরোটা ফোনেই, নেটওয়ার্ক বা DOM ছাড়া।
//
// মানচিত্র আসে ছোট টাইল হয়ে (বিন্যাস FORMAT.md-এ)। প্রতিটি মোড়ের বাহুগুলো পাশের মোড় পর্যন্ত রাস্তার অর্ধেকটা
// ("ট্র্যাক") সাথে রাখে, দুই অর্ধেকের মাথা একই বিন্দুতে। তাই শুধু মোড় নয়, ব্যবহারকারী কোন রাস্তায় আছেন তাও মেলানো যায়।
//
// ঢাকার গলিতে GPS প্রায়ই ১০-৩০ মিটার ভুল। তাই একটা "সবচেয়ে কাছের মোড়" ধরে নেওয়া হয় না: কয়েকশো অনুমান (কণা)
// রাস্তা ধরে একসাথে হাঁটে, GPS আর কম্পাসের সাথে না মিললে ঝরে যায়। প্রায় সব কণা একই মোড়ের দিকে গেলে তবেই বলা হয়।
// সন্দেহ থাকলে চুপ: ভুল বলার চেয়ে না বলা ভালো।
//
// মানচিত্র শুধু "কী থাকার কথা" জানায়। রাস্তা পার হওয়া নিরাপদ কিনা, এ থেকে কখনো বলা যাবে না। মিটারও ফেরত যায় না।
'use strict';

// অ্যাপের সব js একই global জায়গায় চলে, তাই বাইরে শুধু একটা নাম: MAPKIT
const MAPKIT = (() => {

const MAP_CFG = {
  maxAcc: 25,              // মিটার: GPS-এর নিজের বলা ভুল এর বেশি হলে চুপ
  sureNear: 0.75,          // near(): এক মাপের উত্তরে এত ভাগ সম্ভাবনা একই মোড়ের হলে
  hereM: 12,               // এর মধ্যে = "এখানে"
  nearM: 32,               // এর মধ্যে = "কাছে"; তার বেশি = none
  pointM: 38,              // পারাপার, সিগন্যাল, ওভারব্রিজ "কাছে"
  aheadDeg: 30, sideMin: 45, sideMax: 135, behindDeg: 150, // মাঝের ফাঁকে পড়া বাহুর দিক বলা হয় না
  headTol: 35,             // কম্পাস আর রাস্তার দিক এতটার বেশি আলাদা হলে বাম-ডান নয়
  // ---- createMapGuide
  particles: 400,
  leadM: 24,               // মোড়ের এতটা আগে থেকে বলা যায়
  sureJ: 0.93,             // এত ভাগ কণা একই মোড়ের দিকে
  sureSide: 0.92,          // এত ভাগ কণার কাছে বাহুটা একই পাশে
  holdMs: 2000,            // নিশ্চিত অবস্থা এতক্ষণ টিকলে তবেই বলা
  warmMs: 8000,            // শুরুতে বা লাফের পরে এতক্ষণ চুপ
  trackMs: 20000, trackPart: 0.8, maxSkew: 18, // এতক্ষণ টানা মিলেছে এমন কণার ভাগ; মুখ আর রাস্তার গড় ফারাক
  gapMs: 12000,            // যেকোনো দুটো কথার মাঝে
  repeatMs: 300000,        // একই মোড়, একই ওভারব্রিজ আবার বলার আগে
  gpsTau: 15,              // সেকেন্ড: GPS-এর ভুল ধীরে বদলায়, তাই পরপর মাপ স্বাধীন প্রমাণ নয়
  residK: 1.3,             // ফোনের বলা ভুলের বদলে নিজের মাপা ভুল কতটা ধরা হয়
  headTau: 3, headSd: 22,
  biasSd: 18,              // ডিগ্রি: ফোন বাঁকা ধরা বা কাছের লোহার জন্য কম্পাসের স্থায়ী ভুল; প্রতিটি কণা নিজের মতো অনুমান করে
  roadM: 5,                // ফুটপাত রাস্তার মাঝরেখা থেকে এতটা দূরে হতে পারে
  maxWalk: 2.6,            // মিটার/সেকেন্ড: এর বেশি = গাড়িতে বা GPS দৌড়াচ্ছে, চুপ
};
const ROAD_CLASS = ['main', 'road', 'lane', 'path'];   // বড় রাস্তা | রাস্তা | গলি | হাঁটার পথ
const POINT_TYPE = ['crossing', 'crossing', 'signal', 'overbridge'];
const MAP_ORIGIN = { lat: 20, lon: 88, unit: 1e-5, tile: 2500 };
const RAD = Math.PI / 180;

const norm180 = (a) => { a = ((a % 360) + 360) % 360; return a > 180 ? a - 360 : a; };
const angDiff = (a, b) => Math.abs(norm180(a - b));
const isNum = (x) => typeof x === 'number' && isFinite(x);
const toUnits = (lat, lon) => [(lon - MAP_ORIGIN.lon) / MAP_ORIGIN.unit, (lat - MAP_ORIGIN.lat) / MAP_ORIGIN.unit];

// ব্যবহারকারীর চারপাশের কোন টাইলগুলো লাগবে: "x_y" নামের তালিকা, নিজেরটা আগে
function tileKeys(lat, lon, radiusM = 400) {
  const [u, v] = toUnits(lat, lon), T = MAP_ORIGIN.tile, r = radiusM / 1.05, out = [];
  const cx = Math.floor(u / T), cy = Math.floor(v / T);
  for (let x = Math.floor((u - r) / T); x <= Math.floor((u + r) / T); x++)
    for (let y = Math.floor((v - r) / T); y <= Math.floor((v + r) / T); y++) out.push([Math.abs(x - cx) + Math.abs(y - cy), `${x}_${y}`]);
  return out.sort((a, b) => a[0] - b[0]).map((k) => k[1]);
}

// কয় রাস্তার মোড়: বড় মোড়ে (৩+ বড় রাস্তা) গলি আর হাঁটার পথ গোনা হয় না; ৫ মানে ৫ বা বেশি
function kindOf(classes) {
  const n = (k) => classes.filter((c) => c <= k).length;
  return Math.min(5, n(0) >= 3 ? n(1) : n(2) >= 3 ? n(2) : classes.length);
}

function decode(tileBuffer) {
  const b = tileBuffer instanceof Uint8Array ? tileBuffer : new Uint8Array(tileBuffer);
  let i = 0;
  const u8 = () => { if (i >= b.length) throw new Error('map tile: truncated'); return b[i++]; };
  const uv = () => { let n = 0, s = 1, c; do { c = u8(); n += (c & 127) * s; s *= 128; } while (c & 128); return n; };
  const zz = () => { const n = uv(); return n & 1 ? -(n + 1) / 2 : n / 2; };
  if (u8() !== 80 || u8() !== 77 || u8() !== 1) throw new Error('map tile: bad header');
  const tx = uv(), ty = uv(), nj = uv(), np = uv(), ox = tx * MAP_ORIGIN.tile, oy = ty * MAP_ORIGIN.tile;
  const xy = () => { const a = u8(), m = u8(), c = u8(); return [ox + (a | (m & 15) << 8), oy + (m >> 4 | c << 4)]; };
  const junctions = [], points = [], key = `${tx}_${ty}`;
  for (let n = 0; n < nj; n++) {
    const [x, y] = xy(), h = u8(), na = h & 15, arms = [], tracks = [];
    for (let k = 0; k < na; k++) { const a = u8(); arms.push({ b: (a & 63) * 5.625, k: a >> 6 }); }
    const nt = h & 32 ? na : uv();
    for (let k = 0; k < nt; k++) {
      const t = u8(), pts = h & 16 ? [[x, y]] : [];
      let m = t & 7, px = x, py = y; if (m === 7) m += uv();
      while (m--) { px += zz(); py += zz(); pts.push([px, py]); }
      tracks.push({ arm: t >> 4, dead: !!(t & 8), pts });
    }
    junctions.push({ id: x * 1048576 + y, tile: key, i: n, x, y, arms, kind: kindOf(arms.map((a) => a.k)), tracks });
  }
  for (let n = 0; n < np; n++) { const [x, y] = xy(), f = u8(); points.push({ id: x * 1048576 + y, x, y, type: POINT_TYPE[f], marked: f === 0 }); }
  return { key, junctions, points };
}

// ---- কয়েকটা টাইল জুড়ে একটা রাস্তার জাল (মিটারে), খোঁজার জন্য ঘর-কাটা তালিকা সহ
const CELL = 40;
let worldCache = { key: null, world: null };
function worldOf(tiles) {
  const list = (tiles || []).filter(Boolean), key = list.map((t) => t.key).join();
  if (worldCache.key === key && worldCache.src === list.length && worldCache.first === list[0]) return worldCache.world;
  const world = buildWorld(list); worldCache = { key, src: list.length, first: list[0], world };
  return world;
}
function buildWorld(tiles) {
  const y0 = tiles.length && tiles[0].junctions.length ? tiles[0].junctions[0].y : 380000;
  const x0 = tiles.length && tiles[0].junctions.length ? tiles[0].junctions[0].x : 240000, lat = MAP_ORIGIN.lat + y0 * MAP_ORIGIN.unit;
  const ky = (111132.95 - 559.85 * Math.cos(2 * lat * RAD)) * MAP_ORIGIN.unit;
  const kx = (111412.88 * Math.cos(lat * RAD) - 93.5 * Math.cos(3 * lat * RAD)) * MAP_ORIGIN.unit;
  const W = { juncs: [], tracks: [], points: [], grid: new Map(), byKey: new Map(), xy: (p) => { const [u, v] = toUnits(p.lat, p.lon); return [(u - x0) * kx, (v - y0) * ky]; } };
  const ends = new Map(), cell = (x, y) => Math.floor(x / CELL) * 100003 + Math.floor(y / CELL);
  for (const t of tiles) {
    for (const j of t.junctions) {
      const J = { id: j.id, src: j, x: (j.x - x0) * kx, y: (j.y - y0) * ky, tracks: [] }; W.juncs.push(J);
      j.tracks.forEach((q, n) => {
        const X = q.pts.map((p) => (p[0] - x0) * kx), Y = q.pts.map((p) => (p[1] - y0) * ky), cum = [0], brg = [];
        for (let a = 1; a < X.length; a++) { const dx = X[a] - X[a - 1], dy = Y[a] - Y[a - 1]; cum.push(cum[a - 1] + Math.hypot(dx, dy)); brg.push(Math.atan2(dx, dy) / RAD); }
        const T = { i: W.tracks.length, key: `${j.id}:${n}`, J, arm: q.arm, dead: q.dead, X, Y, cum, brg, len: cum[cum.length - 1], mate: null };
        if (T.len < 0.5) { T.brg = [j.arms[q.arm] ? j.arms[q.arm].b : 0]; }
        W.tracks.push(T); W.byKey.set(T.key, T); J.tracks.push(T);
        if (!q.dead) { // মাথা মেলানো; পাশের এলাকার হিসাবে ১ এককের গরমিল হতে পারে
          const e = q.pts[q.pts.length - 1]; let m = null;
          for (let r = 0; r <= 2 && !m; r++) for (let dx = -r; dx <= r && !m; dx++) for (let dy = -r; dy <= r && !m; dy++) {
            const L = ends.get((e[0] + dx) * 1048576 + e[1] + dy); m = L && L.find((o) => !o.mate && (o.J !== J || o.arm !== T.arm)) || null;
          }
          if (m) { m.mate = T; T.mate = m; } else { const k = e[0] * 1048576 + e[1]; if (!ends.has(k)) ends.set(k, []); ends.get(k).push(T); }
        }
        for (let a = 1; a < X.length; a++) {
          const n2 = Math.max(1, Math.ceil((cum[a] - cum[a - 1]) / (CELL / 2))), seen = new Set();
          for (let c = 0; c <= n2; c++) { const k = cell(X[a - 1] + (X[a] - X[a - 1]) * c / n2, Y[a - 1] + (Y[a] - Y[a - 1]) * c / n2); if (!seen.has(k)) { seen.add(k); if (!W.grid.has(k)) W.grid.set(k, []); W.grid.get(k).push(T, a - 1); } }
        }
      });
    }
    for (const p of t.points) W.points.push({ id: p.id, type: p.type, marked: p.marked, x: (p.x - x0) * kx, y: (p.y - y0) * ky });
  }
  W.cell = cell; return W;
}
// কাছের ট্র্যাক, প্রতিটির সবচেয়ে কাছের বিন্দু: { T, s: মোড় থেকে পথ, d: দূরত্ব, b: মোড় থেকে বেরোনোর দিক }
function tracksNear(W, x, y, R) {
  const best = new Map(), r = Math.ceil(R / CELL);
  for (let cx = -r; cx <= r; cx++) for (let cy = -r; cy <= r; cy++) {
    const L = W.grid.get(W.cell(x + cx * CELL, y + cy * CELL)); if (!L) continue;
    for (let n = 0; n < L.length; n += 2) {
      const T = L[n], a = L[n + 1], dx = T.X[a + 1] - T.X[a], dy = T.Y[a + 1] - T.Y[a], l2 = dx * dx + dy * dy || 1e-9;
      const f = Math.max(0, Math.min(1, ((x - T.X[a]) * dx + (y - T.Y[a]) * dy) / l2)), d = Math.hypot(x - T.X[a] - f * dx, y - T.Y[a] - f * dy);
      if (d <= R && !(best.has(T) && best.get(T).d <= d)) best.set(T, { T, s: T.cum[a] + f * Math.sqrt(l2), d, b: T.brg[a] });
    }
  }
  return [...best.values()];
}
// চলার দিকে পরের মোড়: { J, arm: যে বাহু দিয়ে ঢোকা হবে, dist }
function nextJunction(T, s, out) {
  if (!out) return { J: T.J, arm: T.arm, dist: s };
  const m = T.mate; return m ? { J: m.J, arm: m.arm, dist: T.len - s + m.len } : null;
}
function sideOf(rel, cfg) {
  const a = Math.abs(rel);
  return a <= cfg.aheadDeg ? 'ahead' : a >= cfg.behindDeg ? 'behind' : a >= cfg.sideMin && a <= cfg.sideMax ? (rel < 0 ? 'left' : 'right') : null;
}
// approach বাহু দিয়ে এগোলে অন্য বাহুগুলো কোন দিকে (approach নিজে "behind")
function armSides(arms, approach, cfg) {
  const go = arms[approach].b + 180;
  return arms.map((a, n) => n === approach ? 'behind' : sideOf(norm180(a.b - go), cfg));
}
const zoneOf = (d, cfg) => d <= cfg.hereM ? 'here' : d <= cfg.nearM ? 'near' : 'none';

// কাছের পারাপার/সিগন্যাল/ওভারব্রিজ; পাশ শুধু যখন আড়াআড়ি দূরত্ব GPS-এর ভুলের চেয়ে স্পষ্ট বেশি
function nearestPoint(W, x, y, heading, type, sd, cfg) {
  let b = null, bd = cfg.pointM;
  for (const p of W.points) { if (p.type !== type) continue; const d = Math.hypot(p.x - x, p.y - y); if (d <= bd) { bd = d; b = p; } }
  if (!b) return null;
  let side = null;
  if (isNum(heading)) {
    const rel = norm180(Math.atan2(b.x - x, b.y - y) / RAD - heading), lat = Math.abs(bd * Math.sin(rel * RAD)), lon = Math.abs(bd * Math.cos(rel * RAD)), s = sideOf(rel, cfg);
    if ((s === 'left' || s === 'right') && lat > 1.7 * sd + 0.3 * lon) side = s;
    else if ((s === 'ahead' || s === 'behind') && lon > 1.7 * sd) side = s;
  }
  const o = { zone: bd <= cfg.hereM && sd < cfg.hereM ? 'here' : 'near', side, id: b.id };
  if (type === 'crossing') o.marked = b.marked;
  return o;
}
const describe = (J, sides) => ({ id: J.id, kind: J.src.kind, tile: J.src.tile, index: J.src.i, arms: J.src.arms.map((a, n) => ({ side: sides ? sides[n] : null, road: ROAD_CLASS[a.k], arm: n })) });

// এক মুহূর্তের উত্তর (আগের কিছু মনে রাখে না)। "আমি কোথায়" জাতীয় প্রশ্নের জন্য; নিজে থেকে বলার জন্য createMapGuide।
function near(pos, heading, tiles, options) {
  const cfg = { ...MAP_CFG, ...options }, none = { junction: null, crossing: null, signal: null, overbridge: null };
  if (!pos || !isNum(pos.lat) || !isNum(pos.lon)) return { ...none, why: 'position' };
  if (!(pos.acc <= cfg.maxAcc)) return { ...none, why: 'accuracy' };
  const W = worldOf(tiles); if (!W.juncs.length) return { ...none, why: 'map' };
  const [x, y] = W.xy(pos), sd = Math.max(4, pos.acc / 1.5), hd = isNum(heading) ? heading : null, sum = new Map(); let total = 0;
  for (const c of tracksNear(W, x, y, 2 * sd + 12)) for (const out of [false, true]) {
    const dh = hd === null ? 0 : angDiff(hd, out ? c.b : c.b + 180); if (dh > 60) continue;
    const w = Math.exp(-c.d * c.d / (2 * (sd * sd + 9)) - dh * dh / 800); total += w;
    // মোড়ের একদম গায়ে থাকলে (বেরোনোর দিকে মুখ হলেও) সেটাই "এখানে"
    const n = out && (c.s < 8 || hd === null) ? { J: c.T.J, arm: hd === null ? c.T.arm : -1, dist: c.s } : nextJunction(c.T, c.s, out);
    if (!n || n.dist > cfg.nearM) continue;
    if (!sum.has(n.J)) sum.set(n.J, { w: 0, d: 0, arm: new Map() });
    const S = sum.get(n.J); S.w += w; S.d += w * Math.min(n.dist, Math.hypot(n.J.x - x, n.J.y - y) + sd); S.arm.set(n.arm, (S.arm.get(n.arm) || 0) + w);
  }
  const top = [...sum].sort((a, b) => b[1].w - a[1].w)[0], res = { ...none, why: null };
  if (top && top[1].w >= (hd === null ? 0.92 : cfg.sureNear) * total) {
    const [J, S] = top, arm = [...S.arm].sort((a, b) => b[1] - a[1])[0];
    const ok = hd !== null && arm[0] >= 0 && arm[1] >= 0.8 * S.w && angDiff(J.src.arms[arm[0]].b + 180, hd) <= cfg.headTol;
    res.junction = { ...describe(J, ok ? armSides(J.src.arms, arm[0], cfg) : null), zone: zoneOf(S.d / S.w, cfg) };
  } else res.why = total ? 'unsure' : 'offroad';
  for (const t of ['crossing', 'signal', 'overbridge']) res[t] = nearestPoint(W, x, y, hd, t, sd, cfg);
  return res;
}

// চলমান পথপ্রদর্শক: প্রতি GPS মাপে update(); বলার মতো কিছু থাকলে একটা ঘটনা, নইলে null।
//  { type: 'junction', kind, zone, sides: true|false, arms: [{ side, road, arm }], through, id, tile, index, signal, crossing }
//  { type: 'overbridge' | 'crossing' | 'signal', zone, side, id }
function createMapGuide(options = {}) {
  const cfg = { ...MAP_CFG, ...options };
  let tiles = options.tiles || [], stale = true, W = null, P = [], last = null, sx = 0, sy = 0, hist = [], heads = [], readyAt = 0, spokeAt = -1e12, badRoad = 0, resid = 0, skew = 0, sure = { id: null, since: 0 }, quiet = 'start', face = null;
  const said = new Map();
  let seed = (options.seed || 20240229) >>> 0; // নিজের এলোমেলো সংখ্যা: একই হাঁটায় একই ফল, পরীক্ষা করা যায়
  const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());

  // কণার জায়গা আর মুখের দিক। বড় মোড়ের ভেতরে (s < 0): ঢোকার মুখ থেকে বেরোনোর মুখ পর্যন্ত সোজা রেখায়
  const at = (p) => { const T = p.T; if (p.s < 0 && p.gx !== undefined) { const f = Math.min(1, -p.s / p.gd), dx = T.X[0] - p.gx, dy = T.Y[0] - p.gy; p.x = T.X[0] - f * dx; p.y = T.Y[0] - f * dy; p.b = Math.atan2(dx, dy) / RAD; return; } let a = 0; while (a < T.cum.length - 2 && T.cum[a + 1] < p.s) a++; const l = T.cum[a + 1] - T.cum[a] || 1, f = Math.min(1, (p.s - T.cum[a]) / l); p.x = T.X[a] + f * ((T.X[a + 1] ?? T.X[a]) - T.X[a]); p.y = T.Y[a] + f * ((T.Y[a + 1] ?? T.Y[a]) - T.Y[a]); p.b = T.brg[a] + (p.out ? 0 : 180); };
  function spawn(cands, n, sd) {
    const cum = []; let s = 0; for (const c of cands) cum.push(s += c.w);
    const out = [];
    for (let i = 0; i < n && s > 0; i++) {
      const r = rnd() * s, c = cands[cum.findIndex((v) => v >= r)]; if (!c) continue;
      const p = { T: c.T, s: Math.max(0, Math.min(c.T.len, c.s + gauss() * sd * 0.7)), out: c.out, v: 0.3 + rnd() * 1.1, w: 1, t0: last ? last.now : 0, c: gauss() * cfg.biasSd }; at(p); out.push(p);
    }
    return out;
  }
  function candidates(x, y, sd, h) {
    const L = [];
    for (const c of tracksNear(W, x, y, 2.2 * sd + 14)) for (const out of [false, true]) {
      const dh = h === null ? 0 : angDiff(h, out ? c.b : c.b + 180); if (dh > 75) continue;
      L.push({ T: c.T, s: c.s, out, d: c.d, w: Math.exp(-c.d * c.d / (2 * (sd * sd + cfg.roadM ** 2)) - dh * dh / 1250) });
    }
    return L;
  }
  function move(p, dt, h, still) {
    if (still) { p.v *= 0.5; at(p); return; }
    p.v = Math.max(0, Math.min(1.9, p.v + gauss() * 0.3 * Math.sqrt(dt)));
    if (p.s >= 0 && h !== null && angDiff(p.b, h) > 110 && rnd() < 0.4) p.out = !p.out; // ঘুরে দাঁড়িয়েছেন
    p.s += (p.out ? 1 : -1) * p.v * dt;
    for (let k = 0; k < 6; k++) {
      if (p.s < 0 && !p.out) { // মোড়ে পৌঁছে গেছে: কম্পাসের সাথে মেলে এমন বাহু বেশি সম্ভাব্য
        const opts = p.T.J.tracks.filter((t) => t.arm !== p.T.arm); if (!opts.length) { p.s = 0; break; }
        const w = opts.map((t) => 0.02 + (h === null ? 1 : Math.exp(-(angDiff(t.brg[0], h) ** 2) / 1800))); let r = rnd() * w.reduce((a, b) => a + b, 0), n = 0;
        while (n < opts.length - 1 && (r -= w[n]) > 0) n++;
        const o = opts[n], D = Math.hypot(o.X[0] - p.T.X[0], o.Y[0] - p.T.Y[0]);
        p.from = { J: p.T.J, arm: p.T.arm }; p.gx = p.T.X[0]; p.gy = p.T.Y[0]; p.gd = D || 1; p.T = o; p.s = -p.s - D; p.out = true; if (p.s < 0) break;
      } else if (p.s > p.T.len) {
        if (p.T.mate) { p.s = p.T.mate.len - (p.s - p.T.len); p.T = p.T.mate; p.out = false; } else { p.s = p.T.len; break; }
      } else break;
    }
    if (!p.out) p.s = Math.max(0, p.s); p.s = Math.min(p.T.len, p.s); at(p);
  }
  // বেশি ভারী কণা থেকে নতুন দল; সামান্য কয়েকটা নতুন করে GPS থেকে, যাতে ভুল রাস্তায় আটকে না থাকে
  function resample(cands, sd) {
    const N = cfg.particles, fresh = spawn(cands, Math.round(N * 0.04), sd), n = N - fresh.length, tot = P.reduce((a, p) => a + p.w, 0), out = [];
    let u = rnd() / n, c = 0, i = 0;
    for (let k = 0; k < n; k++) { const t = (k + u) / n * tot; while (i < P.length - 1 && c + P[i].w < t) c += P[i++].w; out.push({ ...P[i], w: 1 }); }
    P = out.concat(fresh);
  }
  function restart(now, why) { P = []; hist = []; readyAt = now + cfg.warmMs; sure = { id: null, since: 0 }; quiet = why; }

  function update(pos, heading, now) {
    if (!pos || !isNum(pos.lat) || !isNum(pos.lon) || !isNum(now)) { quiet = 'position'; return null; }
    if (!(pos.acc <= cfg.maxAcc)) { if (!last || now - last.now > 10000) restart(now, 'accuracy'); quiet = 'accuracy'; sure.id = null; return null; }
    const nw = stale || !W ? worldOf(tiles) : W; stale = false; if (!nw.juncs.length) { W = null; quiet = 'map'; return null; }
    if (nw !== W) { // টাইল বদলেছে: কণাগুলো নতুন জালে তুলে নেওয়া
      if (W && last) { P = P.map((p) => ({ ...p, T: nw.byKey.get(p.T.key), from: null })).filter((p) => p.T); hist = []; [sx, sy] = nw.xy({ lat: last.lat, lon: last.lon }); [last.x, last.y] = [sx, sy]; }
      W = nw; W.juncs.length && P.forEach(at);
    }
    const [x, y] = W.xy(pos), sd = Math.max(4, pos.acc / 1.5, resid), dt = last ? (now - last.now) / 1000 : 0;
    if (last && dt <= 0) return null;
    // ---- কম্পাস: শেষ ৪ সেকেন্ডের গড় আর কতটা স্থির
    heads = heads.filter((h) => now - h.t <= 4000); if (isNum(heading)) heads.push({ t: now, h: heading });
    const hx = heads.reduce((a, h) => a + Math.sin(h.h * RAD), 0), hy = heads.reduce((a, h) => a + Math.cos(h.h * RAD), 0);
    const h = heads.length ? (Math.atan2(hx, hy) / RAD + 360) % 360 : null, steady = heads.length >= 3 && Math.hypot(hx, hy) / heads.length > 0.9;
    face = steady ? h : null;
    // ---- লাফ: হেঁটে এত দ্রুত এত দূর যাওয়া যায় না
    if (!last || dt > 12) { restart(now, 'start'); sx = x; sy = y; }
    else {
      const jump = Math.hypot(x - last.x, y - last.y);
      if (jump > 3 * dt + Math.max(8, 1.2 * sd)) { restart(now, 'jump'); sx = x; sy = y; }
      const a = 1 - Math.exp(-dt / 3); sx += (x - sx) * a; sy += (y - sy) * a;
    }
    last = { x, y, now, lat: pos.lat, lon: pos.lon };
    hist.push({ t: now, x: sx, y: sy }); while (hist.length > 1 && now - hist[0].t > 10000) hist.shift();
    const span = (now - hist[0].t) / 1000, speed = span > 5 ? Math.hypot(sx - hist[0].x, sy - hist[0].y) / span : 0;
    if (speed > cfg.maxWalk) { restart(now, 'fast'); return null; }
    // ---- কণা: এগোনো, ওজন, বাছাই
    const cands = candidates(x, y, sd, h);
    if (P.length < cfg.particles / 2) P = spawn(cands, cfg.particles, sd);
    else {
      const kg = Math.min(1, dt / cfg.gpsTau) / (2 * (sd * sd + cfg.roadM ** 2)), kh = Math.min(1, dt / cfg.headTau) / (2 * cfg.headSd ** 2); let best = -1e9;
      for (const p of P) { move(p, dt, h, pos.moving === false); p.c = p.c * Math.exp(-dt / 300) + gauss() * Math.sqrt(dt); const dh = h === null ? 0 : Math.min(80, angDiff(p.b + p.c, h)); p.l = -((x - p.x) ** 2 + (y - p.y) ** 2) * kg - dh * dh * kh; best = Math.max(best, p.l); }
      let s1 = 0, s2 = 0; for (const p of P) { p.w *= Math.exp(p.l - best); s1 += p.w; s2 += p.w * p.w; }
      if (!(s1 > 0)) P = spawn(cands, cfg.particles, sd); else if (s1 * s1 / s2 < cfg.particles * 0.5) resample(cands, sd);
    }
    // ফোন নিজের ভুল কম করে বলতে পারে: কণার দল থেকে GPS বারবার দূরে থাকলে সেই দূরত্বটাই ভুলের মাপ
    let mx = 0, my = 0, mh = 0, mw = 0, mo = 0; for (const p of P) { mx += p.w * p.x; my += p.w * p.y; mw += p.w; if (h !== null) mh += p.w * angDiff(p.b + p.c, h); if (now - p.t0 >= cfg.trackMs) mo += p.w; }
    if (mw) skew += (mh / mw - skew) * (1 - Math.exp(-dt / 8));
    if (mw) resid += (cfg.residK * Math.min(40, Math.hypot(x - mx / mw, y - my / mw)) - resid) * (1 - Math.exp(-dt / 20));
    // ---- মানচিত্রের কোনো রাস্তাতেই নেই (বাজার, উঠান, আঁকা হয়নি এমন গলি)
    const nearest = Math.min(1e9, ...cands.map((c) => c.d)); badRoad = nearest > 1.2 * sd + 8 ? badRoad + dt : Math.max(0, badRoad - dt);
    if (!P.length || badRoad > 3) { quiet = 'offroad'; sure.id = null; return null; }
    if (pos.moving === false) { quiet = 'still'; sure.id = null; return null; } // অ্যাপ পদক্ষেপ গুনলে: থেমে থাকলে GPS-এর দোলায় কথা নয়
    if (now < readyAt) return null;
    // টানা কিছুক্ষণ একই রাস্তা ধরে মিলেছে, আর রাস্তার দিকেই মুখ: নইলে হয়তো মানচিত্রে নেই এমন জায়গা দিয়ে হাঁটছেন
    if (mo < cfg.trackPart * mw || skew > cfg.maxSkew) { quiet = 'unsure'; sure.id = null; return null; }
    quiet = null;
    const ev = pick(now, h, steady, sd, x, y);
    if (ev) { spokeAt = now; said.set(ev.id, now); if (said.size > 300) said.delete(said.keys().next().value); }
    return ev;
  }
  const fresh = (id, now) => !(now - said.get(id) < cfg.repeatMs);

  // সব কণা মিলিয়ে সামনের মোড় কোনটা, কতটা নিশ্চিত
  function belief() {
    const m = new Map(); let tot = 0;
    for (const p of P) {
      tot += p.w; const n = p.out && p.s < 7 && p.from && p.from.J === p.T.J ? { J: p.T.J, arm: p.from.arm, dist: 0 } : nextJunction(p.T, p.s, p.out);
      if (!n) continue;
      if (!m.has(n.J)) m.set(n.J, { J: n.J, w: 0, d: 0, d2: 0, arm: new Map() });
      const S = m.get(n.J); S.w += p.w; S.c = (S.c || 0) + p.w * p.c; S.d += p.w * n.dist; S.d2 += p.w * n.dist * n.dist; S.arm.set(n.arm, (S.arm.get(n.arm) || 0) + p.w);
    }
    const S = [...m.values()].sort((a, b) => b.w - a.w)[0]; if (!S) return null;
    return { J: S.J, p: S.w / tot, bias: S.c / S.w, dist: S.d / S.w, arms: [...S.arm].map(([a, w]) => [a, w / S.w]).sort((a, b) => b[1] - a[1]) };
  }
  // প্রতি বাহুর পাশ: যত কণা ভিন্ন দিক থেকে আসছে, সবার মতে একই পাশ হলে তবেই
  function sidesFrom(B, h, steady) {
    if (!steady || h === null) return null;
    const A = B.J.src.arms, main = B.arms[0]; if (main[1] < 0.8 || angDiff(A[main[0]].b + 180 + B.bias, h) > cfg.headTol) return null;
    const v = A.map(() => ({}));
    for (const [arm, w] of B.arms) armSides(A, arm, cfg).forEach((s, n) => { v[n][s] = (v[n][s] || 0) + w; });
    return v.map((c, n) => n === main[0] ? 'behind' : (Object.entries(c).find(([s, w]) => s !== 'null' && w >= cfg.sureSide) || [null])[0]);
  }
  function pick(now, h, steady, sd, x, y) {
    const B = belief(), ok = B && B.p >= cfg.sureJ && B.dist <= cfg.leadM;
    if (!ok) sure.id = null; else if (sure.id !== B.J.id) sure = { id: B.J.id, since: now };
    if (now - spokeAt < cfg.gapMs) return null;
    if (ok && now - sure.since >= cfg.holdMs && fresh(B.J.id, now)) {
      const sides = sidesFrom(B, h, steady);
      if (sides || B.dist <= cfg.hereM) { // দিক জানা না গেলে আরেকটু কাছে যাওয়া পর্যন্ত অপেক্ষা
        const j = describe(B.J, sides), a = sides || [], close = (t) => W.points.some((p) => p.type === t && Math.hypot(p.x - B.J.x, p.y - B.J.y) < 35);
        return { type: 'junction', ...j, zone: zoneOf(B.dist, cfg), sides: !!sides, through: !sides || a.includes(null) ? null : a.includes('ahead'), signal: close('signal'), crossing: close('crossing') };
      }
    }
    const hc = steady ? h - (B ? B.bias : 0) : null; // কম্পাসের অনুমান করা স্থায়ী ভুল বাদ দিয়ে
    if (sd <= 12) for (const type of ['overbridge', 'crossing', 'signal']) {
      const p = nearestPoint(W, sx, sy, hc, type, sd, { ...cfg, pointM: cfg.pointM - sd }); if (p && fresh(p.id, now)) return { type, ...p };
    }
    return null;
  }
  return {
    update,
    setTiles: (t) => { const k = (L) => L.filter(Boolean).map((q) => q.key).join(); if (k(t || []) !== k(tiles)) stale = true; tiles = t || []; },
    reset: () => { P = []; last = null; resid = 0; skew = 0; hist = []; heads = []; said.clear(); spokeAt = -1e12; W = null; stale = true; },
    // প্রশ্নের উত্তরের জন্য: এখন সামনে কোন মোড় (না জানলে null), আর চুপ থাকার কারণ
    status: () => { const B = P.length && !quiet ? belief() : null; return { quiet, junction: B && B.p >= cfg.sureJ && B.dist <= cfg.nearM ? { ...describe(B.J, sidesFrom(B, face, face !== null)), zone: zoneOf(B.dist, cfg) } : null }; },
    _debug: () => ({ belief: P.length ? belief() : null, P, W }),
  };
}

// নামের ফাইল থেকে (ঐচ্ছিক) মোড়ের কোনো বাহুর রাস্তার নাম; না থাকলে null
function armName(nameTile, index, arm) {
  const L = nameTile && nameTile.j && nameTile.j[index]; return L && L[arm] ? nameTile.n[L[arm] - 1] : null;
}

return { MAP_CFG, decode, near, createMapGuide, tileKeys, armName, kindOf, sideOf, angDiff };
})();

if (typeof module !== 'undefined') module.exports = MAPKIT;
