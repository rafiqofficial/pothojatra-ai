// মানচিত্রের পরীক্ষা: সাজানো ছোট টাইল আর আসল ঢাকার কয়েকটা চেনা মোড়। চালানো: node --test tests/map.test.js
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const { decode, near, createMapGuide, tileKeys, armName, kindOf, sideOf, MAP_CFG } = require('../js/map.js');
const PACK = fs.readFileSync(path.join(__dirname, '..', 'map', 'bd.bin')), HLEN = PACK.readUInt32LE(0), HEAD = JSON.parse(PACK.subarray(4, 4 + HLEN).toString('utf8'));
const raw = (k) => { const [o, n] = HEAD.t[k]; return PACK.subarray(4 + HLEN + o, 4 + HLEN + o + n); };

// ---- ছোট এনকোডার: জায়গা মিটারে, টাইলের বাম-নিচ কোণ থেকে; mid = পাশের মোড় পর্যন্ত রাস্তার মাঝখান
const TX = 95, TY = 151, LAT0 = 20 + TY * 0.025, LON0 = 88 + TX * 0.025, MY = 1.1076, MX = 1.0191;
const D = Math.PI / 180;
function tile(junctions, points = [], tx = TX) {
  const o = [80, 77, 1], uv = (n) => { while (n > 127) { o.push(n & 127 | 128); n >>= 7; } o.push(n); }, zz = (n) => uv(n >= 0 ? n * 2 : -n * 2 - 1);
  const pos = (x, y) => { const a = Math.round(x / MX), b = Math.round(y / MY); o.push(a & 255, a >> 8 | (b & 15) << 4, b >> 4); return [a, b]; };
  uv(tx); uv(TY); uv(junctions.length); uv(points.length);
  for (const j of junctions) {
    const [a, b] = pos(j.x, j.y); o.push(j.arms.length | 16 | 32);
    for (const m of j.arms) o.push(Math.round(m.b / 5.625) % 64 | (m.k || 0) << 6);
    j.arms.forEach((m, n) => { const L = m.len || 40; o.push(n << 4 | (m.dead ? 8 : 0) | 1); zz(Math.round((j.x + L * Math.sin(m.b * D)) / MX) - a); zz(Math.round((j.y + L * Math.cos(m.b * D)) / MY) - b); });
  }
  for (const p of points) { pos(p.x, p.y); o.push(p.t); }
  return decode(Uint8Array.from(o));
}
const at = (x, y, acc = 6) => ({ lat: LAT0 + y / MY * 1e-5, lon: LON0 + x / MX * 1e-5, acc });
const sides = (j) => Object.fromEntries(j.arms.map((a) => [a.arm, a.side]));
// উত্তর-দক্ষিণ রাস্তা x=1000; y=1000-এ পুবে গলি, y=1100-এ চার রাস্তা
const T3 = { x: 1000, y: 1000, arms: [{ b: 0, k: 1, len: 50 }, { b: 90, k: 2, len: 60, dead: true }, { b: 180, k: 1, len: 150, dead: true }] };
const X4 = { x: 1000, y: 1100, arms: [{ b: 0, k: 1, len: 150, dead: true }, { b: 90, k: 1, len: 80, dead: true }, { b: 180, k: 1, len: 50 }, { b: 270, k: 2, len: 80, dead: true }] };
const TOWN = [tile([T3, X4], [{ x: 992, y: 940, t: 3 }])];
// path(t সেকেন্ড) → {x, y, h}; প্রতি সেকেন্ডে এক মাপ
function walk(path, secs, { tiles = TOWN, acc = 6, noise = () => [0, 0], g = createMapGuide({ tiles }) } = {}) {
  const ev = []; for (let t = 0; t <= secs; t++) { const p = path(t), n = noise(t), e = g.update({ ...at(p.x + n[0], p.y + n[1], p.acc || acc) }, p.h, 1e6 + t * 1000); if (e) ev.push({ t, y: p.y, ...e }); } return { ev, g };
}
const north = (t) => ({ x: 1000, y: 880 + t, h: 2 });
const juncs = (r) => r.ev.filter((e) => e.type === 'junction');

test('decode: মোড়, বাহু, বিন্দু ঠিকঠাক ফেরত আসে; ভাঙা ফাইলে ভুল ধরা পড়ে', () => {
  const t = TOWN[0]; assert.equal(t.key, '95_151'); assert.equal(t.junctions.length, 2); assert.deepEqual(t.junctions.map((j) => j.kind), [3, 4]);
  assert.deepEqual(t.junctions[0].arms, [{ b: 0, k: 1 }, { b: 90, k: 2 }, { b: 180, k: 1 }]); assert.equal(t.points[0].type, 'overbridge');
  assert.throws(() => decode(Uint8Array.from([1, 2, 3, 4]))); assert.throws(() => decode(Uint8Array.from([80, 77, 1, 95, 151, 1, 5, 0, 1])));
});
test('kindOf: বড় মোড়ে গলি গোনা হয় না, ছোট মোড়ে হয়, ৫-এর বেশি = ৫', () => {
  assert.equal(kindOf([0, 0, 0, 0, 2]), 4); assert.equal(kindOf([0, 0, 2]), 3); assert.equal(kindOf([2, 2, 2, 3]), 3); assert.equal(kindOf([1, 1, 1, 1, 1, 2]), 5);
});
test('sideOf: স্পষ্ট দিক, আর মাঝামাঝি কোণে কোনো দিক নয়', () => {
  assert.equal(sideOf(-90, MAP_CFG), 'left'); assert.equal(sideOf(90, MAP_CFG), 'right'); assert.equal(sideOf(10, MAP_CFG), 'ahead'); assert.equal(sideOf(175, MAP_CFG), 'behind');
  assert.equal(sideOf(38, MAP_CFG), null); assert.equal(sideOf(-142, MAP_CFG), null);
});
test('near: উত্তরে গেলে গলি ডানে, দক্ষিণে ফিরলে বামে; মিটার ফেরত যায় না', () => {
  const a = near(at(1001, 980), 5, TOWN); assert.equal(a.junction.kind, 3); assert.equal(a.junction.zone, 'near'); assert.deepEqual(sides(a.junction), { 0: 'ahead', 1: 'right', 2: 'behind' });
  const b = near(at(999, 1020), 183, TOWN); assert.equal(b.junction.kind, 3); assert.deepEqual(sides(b.junction), { 0: 'behind', 1: 'left', 2: 'ahead' });
  assert.ok(!/dist|meter|"d"/.test(JSON.stringify(a)));
});
test('near: মোড়ে দাঁড়ালে "এখানে", দূরে থাকলে কিছু নয়', () => {
  assert.equal(near(at(1000, 996), 0, TOWN).junction.zone, 'here'); assert.equal(near(at(1000, 900), 0, TOWN).junction, null);
});
test('near: GPS খারাপ, কম্পাস নেই, বা রাস্তা থেকে দূরে', () => {
  assert.equal(near(at(1000, 985, 40), 0, TOWN).why, 'accuracy'); assert.equal(near({ lat: NaN, lon: 1, acc: 5 }, 0, TOWN).why, 'position'); assert.equal(near(at(1000, 985), 0, []).why, 'map');
  const n = near(at(1000, 995), null, TOWN); assert.equal(n.junction.kind, 3); assert.ok(n.junction.arms.every((a) => a.side === null));
  assert.equal(near(at(1300, 700), 0, TOWN).why, 'offroad');
});
test('near: কম্পাস রাস্তার সাথে না মিললে বাম-ডান নয়', () => {
  const j = near(at(1000, 980), 48, TOWN).junction; if (j) assert.ok(j.arms.every((a) => a.side === null));
});
test('near: দুই মোড়ের মাঝে সমান দূরে, দিক না জানলে আন্দাজ নয়', () => {
  assert.equal(near(at(1000, 1050, 20), null, TOWN).junction, null);
});
test('near: ওভারব্রিজের পাশ শুধু আড়াআড়ি দূরত্ব স্পষ্ট হলে', () => {
  const W = [tile([T3, X4], [{ x: 985, y: 960, t: 3 }])];
  const a = near(at(1000, 960, 6), 0, W).overbridge; assert.equal(a.side, 'left'); assert.equal(near(at(1000, 960, 20), 0, W).overbridge.side, null); assert.equal(near(at(1000, 890, 6), 0, W).overbridge, null);
});
test('guide: সোজা হাঁটায় প্রতি মোড় একবার, আগে থেকে, ঠিক পাশসহ', () => {
  const r = walk(north, 260), j = juncs(r); assert.deepEqual(j.map((e) => e.kind), [3, 4]);
  assert.ok(j[0].y < 1000 && j[0].y > 965); assert.ok(j[1].y < 1100 && j[1].y > 1065);
  assert.deepEqual(sides(j[0]), { 0: 'ahead', 1: 'right', 2: 'behind' }); assert.equal(j[0].through, true); assert.deepEqual(sides(j[1]), { 0: 'ahead', 1: 'right', 2: 'behind', 3: 'left' });
  assert.equal(r.ev.filter((e) => e.type === 'overbridge').length, 1);
});
test('guide: ফিরে এসে কয়েক মিনিটের মধ্যে একই মোড় আবার নয়, পরে আবার', () => {
  const back = (t) => t < 140 ? north(t) : t < 260 ? { x: 1000, y: 1020 - (t - 140), h: 181 } : { x: 1000, y: 900 + (t - 260), h: 1 };
  const j = juncs(walk(back, 360)).filter((e) => e.kind === 3); assert.equal(j.length, 1);
  const later = (t) => t < 140 ? north(t) : t < 500 ? { x: 1000, y: 1020, h: 181 } : { x: 1000, y: 1020 - (t - 500), h: 181 };
  assert.ok(juncs(walk(later, 560)).filter((e) => e.kind === 3).length >= 1);
});
test('guide: GPS ২৫ মিটারের বেশি ভুল বললে পুরো চুপ', () => { assert.equal(walk((t) => ({ ...north(t), acc: 30 }), 260).ev.length, 0); });
test('guide: অবস্থান লাফালে চুপ', () => {
  const hop = (t) => Math.floor(t / 6) % 2 ? [45, 10] : [-5, 0]; assert.equal(juncs(walk(north, 260, { noise: hop })).length, 0);
});
test('guide: গাড়ির গতিতে চুপ', () => { assert.equal(walk((t) => ({ x: 1000, y: 850 + 6 * t, h: 0 }), 60).ev.length, 0); });
test('guide: কম্পাস এলোমেলো ঘুরলে মোড় বলা গেলেও বাম-ডান নয়', () => {
  const j = juncs(walk((t) => ({ ...north(t), h: (t * 97) % 360 }), 260)); assert.ok(j.every((e) => !e.sides && e.arms.every((a) => a.side === null)));
});
test('guide: কম্পাস ছাড়া কোনো পাশ দাবি করা হয় না', () => { assert.ok(walk((t) => ({ ...north(t), h: null }), 260).ev.every((e) => e.type === 'junction' ? !e.sides : e.side === null)); });
test('guide: অ্যাপ "থেমে আছে" বললে চুপ; বাজে মাপে ভাঙে না', () => {
  const g = createMapGuide({ tiles: TOWN }); let n = 0;
  for (let t = 0; t < 120; t++) if (g.update({ ...at(1000, 985), moving: false }, 0, 1e6 + t * 1000)) n++;
  assert.equal(n, 0); assert.equal(g.status().quiet, 'still');
  for (const p of [null, {}, { lat: 'x' }, { lat: 23, lon: 90 }, { lat: 23, lon: 90, acc: NaN }]) assert.equal(g.update(p, NaN, 2e6), null);
  assert.equal(createMapGuide().update(at(1000, 1000), 0, 1), null);
});
test('guide: পাশাপাশি দুই গলি ২০ মিটার দূরে, GPS ২০ মিটার ভুল: পাশের গলির মোড় বলা হয় না', () => {
  const line = (x, k) => ({ x, y: 1000, arms: [{ b: 0, k: 2, len: 150, dead: true }, { b: k, k: 2, len: 40, dead: true }, { b: 180, k: 2, len: 150, dead: true }] });
  const W = [tile([line(1000, 270), line(1020, 90)])]; let wrong = 0, seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 * 2 - 1;
  for (let k = 0; k < 20; k++) { let ex = rnd() * 14, ey = rnd() * 14; for (const e of juncs(walk((t) => ({ x: 1000, y: 880 + t, h: rnd() * 15 }), 130, { tiles: W, acc: 20, g: createMapGuide({ tiles: W, seed: k + 1 }), noise: () => { ex += rnd() * 3 - ex * 0.04; ey += rnd() * 3 - ey * 0.04; return [ex, ey]; } }))) if (e.arms.some((a) => a.side === 'right')) wrong++; }
  assert.ok(wrong <= 3, `ভুল ${wrong}/20`);
});
test('টাইল বদলালে (setTiles) হাঁটার স্মৃতি থাকে, টাইলের সীমানায় রাস্তা জোড়া লাগে', () => {
  const W = 2500 * MX, a = { x: W - 30, y: 1000, arms: [{ b: 0, k: 1, len: 60, dead: true }, { b: 90, k: 1, len: 60 }, { b: 270, k: 1, len: 150, dead: true }] };
  const b = { x: 90 - (W - Math.round(W / MX) * MX), y: 1000, arms: [{ b: 0, k: 1, len: 60, dead: true }, { b: 90, k: 1, len: 100, dead: true }, { b: 270, k: 1, len: 60 }] };
  const A = tile([a]), B = tile([b], [], TX + 1), g = createMapGuide({ tiles: [A] }), ev = [];
  for (let t = 0; t < 230; t++) { if (t === 90) g.setTiles([A, B]); const e = g.update(at(W - 150 + t, 1000), 90, 1e6 + t * 1000); if (e) ev.push(e); }
  assert.equal(ev.length, 2); assert.deepEqual(ev.map((e) => sides(e)[0]), ['left', 'left']); assert.notEqual(ev[0].tile, ev[1].tile);
});

// ---- আসল তথ্য: মানচিত্রে হাতে মিলিয়ে দেখা মোড়
const load = (la, lo, r = 300) => tileKeys(la, lo, r).filter((k) => HEAD.t[k]).map((k) => decode(raw(k)));
const real = [ // নাম, জায়গা, কয় রাস্তা, বড় রাস্তার বাহুর দিক
  ['শাহবাগ', 23.73812, 90.39589, 4, [6, 93, 191, 273]], ['মিরপুর ১০', 23.80708, 90.36875, 4, [81, 161, 256, 345]], ['গুলশান ২', 23.79482, 90.41425, 4, [69, 159, 246, 337]], ['গুলশান ১', 23.78036, 90.41676, 4, [93, 184, 269, 346]],
  ['পল্টন', 23.73008, 90.41, 4, [3, 90, 172, 263]], ['জিরো পয়েন্ট', 23.72768, 90.41054, 4, [92, 162, 274, 351]], ['কাঁটাবন', 23.73879, 90.39096, 4, [21, 99, 201, 279]], ['শাপলা চত্বর', 23.72649, 90.42155, 3, [29, 179, 303]], ['কারওয়ান বাজার', 23.74994, 90.39306, 5, [73, 157, 189, 282, 342]],
];
for (const [name, la, lo, kind, brg] of real) test(`আসল মোড়: ${name} = ${kind} রাস্তা`, () => {
  const X = (lo - 88) / 1e-5, Y = (la - 20) / 1e-5, J = load(la, lo).flatMap((t) => t.junctions).sort((a, b) => Math.hypot(a.x - X, a.y - Y) - Math.hypot(b.x - X, b.y - Y))[0];
  assert.ok(Math.hypot(J.x - X, J.y - Y) < 15); assert.equal(J.kind, kind);
  for (const b of brg) assert.ok(J.arms.some((a) => Math.abs(((a.b - b + 540) % 360) - 180) < 8), `${b}° বাহু নেই: ${JSON.stringify(J.arms)}`);
});
test('আসল হাঁটা: দক্ষিণ থেকে কাঁটাবন মোড়, চারদিকে রাস্তা, নামসহ', () => {
  const tiles = load(23.7385, 90.3909), g = createMapGuide({ tiles }), ev = [], b = 21 * D;
  for (let t = 0; t < 120; t++) { const d = 112 - t, e = g.update({ lat: 23.73874 - d * Math.cos(b) / 110760, lon: 90.39085 - d * Math.sin(b) / 101900, acc: 7 }, 21, 1e6 + t * 1000); if (e && e.type === 'junction' && e.kind === 4) ev.push(e); }
  assert.equal(ev.length, 1); assert.deepEqual(ev[0].arms.map((a) => a.side).sort(), ['ahead', 'behind', 'left', 'right']);
});
test('সব টাইল পড়া যায়; সব শহর মিলে ২ MB-র কম', () => {
  const all = Object.keys(HEAD.t); let n = 0;
  for (const k of all) { const t = decode(raw(k)); n += t.junctions.length; for (const j of t.junctions) assert.ok(j.arms.length >= 3 && j.kind >= 3 && j.tracks.every((q) => q.pts.length >= 2 && q.arm < j.arms.length)); }
  assert.ok(n > 20000 && all.length > 250 && PACK.length < 2e6, String(n)); assert.match(HEAD.attribution, /OpenStreetMap contributors/);
});
