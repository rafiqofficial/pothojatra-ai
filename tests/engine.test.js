// ইঞ্জিন আর প্রশ্ন-বোঝার পরীক্ষা (ক্যামেরা ছাড়া, সাজানো বাক্স দিয়ে)। চালানো: node --test tests/*.test.js*.test.js
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..');
const ctx = { module: undefined, performance: { now: () => 0 } }; vm.createContext(ctx);
for (const f of ['phrases', 'clips', 'thresholds', 'engine', 'street', 'money', 'intents', 'listen']) vm.runInContext(fs.readFileSync(`${root}/js/${f}.js`, 'utf8'), ctx);
vm.runInContext('this.X = { PHRASES, CLIPS, createEngine, zoneWithSlack, timeToReach, intentOf, COCO_BN, decodeBoxes, mergeDets, clearLanes, createNoteReader, noteWindow, createEndpointer, createQuickGo };', ctx);
const { PHRASES, CLIPS, createEngine, zoneWithSlack, timeToReach, intentOf, decodeBoxes, mergeDets, clearLanes, createNoteReader, noteWindow, createEndpointer, createQuickGo } = ctx.X;

const box = (cx, h, bottom, w = h * 0.6) => ({ x1: cx - w / 2, x2: cx + w / 2, y1: bottom - h, y2: bottom });
const det = (cls, cx, h, bottom, w) => ({ cls, score: 0.8, box: box(cx, h, bottom, w) });
// scene(t) → সনাক্তকরণ; fps হারে চালিয়ে বলা কথা ফেরত
function play(scene, ms, { fps = 6, verbosity = 'normal', busyMs = 1600 } = {}) {
  const said = []; let now = 0, busy = 0, ticks = 0;
  const e = createEngine({ say: (x, o = {}) => { const ids = [].concat(x); said.push({ id: ids[0], go: ids.find((x) => /^(go_|wait_slow|search_on)/.test(x)) || null, t: now, ...o }); busy = now + busyMs * ids.length; }, isBusy: () => now < busy, tick: () => ticks++ });
  e.setVerbosity(verbosity);
  let res;
  // scene ফেরত দেয় বাক্সের তালিকা, অথবা { dets, clear }
  for (; now <= ms; now += 1000 / fps) { const s = scene(now); res = Array.isArray(s) ? e.update(s, now) : e.update(s.dets || [], now, s.clear, s.scene); }
  return { said, ids: said.map((s) => s.id), e, res, ticks };
}
const lanes3 = (raw, lim) => { const { left, center, right } = clearLanes(raw, lim); return { left, center, right }; };
const jitter = (i, a) => a * Math.sin(i * 12.9898);

test('খালি দৃশ্যে চুপ, শুধু ১৫ সেকেন্ডে টিক', () => {
  const r = play(() => [], 31000);
  assert.deepEqual(r.ids, []); assert.equal(r.ticks, 2);
});
test('সামনে কাছে গাড়ি: আধা সেকেন্ডের মধ্যে বিপদ', () => {
  const r = play(() => [det('car', 0.5, 0.55, 0.95, 0.6)], 2000);
  assert.equal(r.ids[0], 'car_near'); assert.ok(r.said[0].danger); assert.ok(r.said[0].t <= 500);
});
test('দ্রুত কাছে আসা বাস: "কাছে" হওয়ার আগেই সতর্ক, একবারই', () => {
  // ৪.৫ সেকেন্ডে পৌঁছায়: মাপ = k / বাকি সময়
  const r = play((t) => { const s = 0.42 / (4.5 - t / 1000); return [det('bus', 0.5, Math.min(0.9, s), Math.min(1, 0.55 + s * 0.45), Math.min(0.9, s))]; }, 3400);
  assert.equal(r.said.find((s) => s.danger).id, 'bigvehicle_coming');
  assert.ok(r.said.find((s) => s.danger).t < 3000);
});
test('দাঁড়ানো গাড়ি মাঝারি দূরত্বে (কাঁপা বাক্সসহ): মিথ্যা "কাছে চলে আসছে" নয়', () => {
  let i = 0;
  const r = play(() => [det('car', 0.5 + jitter(i, 0.01), 0.32 + jitter(++i, 0.012), 0.7, 0.35)], 20000);
  assert.ok(!r.ids.some((id) => id.includes('coming')), r.ids.join());
});
test('পাশ দিয়ে আসা গাড়ি: তথ্য, বিপ নয়', () => {
  const r = play((t) => { const s = 0.75 / (4.5 - t / 1000); return [det('car', 0.12, Math.min(0.6, s), 0.8, 0.22)]; }, 3600);
  const c = r.said.find((s) => s.id === 'car_left_coming');
  assert.ok(c, r.ids.join()); assert.ok(!c.danger);
});
test('সীমানায় কাঁপা অঞ্চল দোল খায় না', () => {
  assert.equal(zoneWithSlack(box(0.5, 0.48, 0.8), 'near'), 'near');
  assert.equal(zoneWithSlack(box(0.5, 0.40, 0.7), 'near'), 'mid');
  let i = 0;
  const r = play(() => [det('person', 0.5, 0.5 + jitter(++i, 0.03), 0.85, 0.2)], 20000);
  assert.ok(r.ids.filter((x) => x === 'person_near').length <= 3, r.ids.join());
});
test('একই সাধারণ কথা বারবার এলে ফাঁক বাড়ে', () => {
  // প্রতি ৬ সেকেন্ডে নতুন একজন মানুষ পাশ দিয়ে যায়, দুই মিনিট
  const r = play((t) => (t % 6000 < 3000 ? [det('person', 0.1, 0.35, 0.7, 0.12)] : []), 120000);
  const n = r.ids.filter((x) => x === 'person_left_mid').length;
  assert.ok(n >= 2 && n <= 7, String(n));
});
test('৩ সেকেন্ডের নিয়ম: বিপদ/থামুন ছাড়া দুটো কথার মাঝে অন্তত ৩ সেকেন্ড', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const objs = Array.from({ length: 7 }, () => ({ cls: ['person', 'car', 'chair', 'dog', 'bicycle'][Math.floor(rnd() * 5)], x: rnd(), h: 0.15 + rnd() * 0.5, v: rnd() * 0.1 - 0.05 }));
  const r = play((t) => objs.map((o) => det(o.cls, (o.x + (t / 1000) * o.v + 10) % 1, o.h, Math.min(1, 0.5 + o.h * 0.6), o.h * 0.5)), 120000);
  for (let i = 1; i < r.said.length; i++) {
    const s = r.said[i];
    if (!s.danger && !s.urgent) assert.ok(s.t - r.said[i - 1].t >= 3000, `${r.said[i - 1].id}→${s.id}`);
  }
});
test('ভিড়: ৬ জন হলে "অনেক ভিড়, থামুন"; দাঁড়িয়ে থাকলে ১০ সেকেন্ডের আগে আবার নয়, পরে ফাঁক বাড়ে', () => {
  const r = play(() => [0, 1, 2, 3, 4, 5].map((k) => det('person', 0.1 + k * 0.16, 0.4, 0.8, 0.1)), 60000);
  const at = r.said.filter((x) => x.id === 'crowd_many').map((x) => x.t);
  assert.ok(at[0] < 1000 && at.length <= 4, at.join());
  for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= 10000);
});
test('কম মাত্রায় শুধু বিপদ', () => {
  const r = play(() => [det('chair', 0.1, 0.4, 0.8, 0.2), det('person', 0.5, 0.35, 0.7, 0.15)], 10000, { verbosity: 'low' });
  assert.deepEqual(r.ids, []);
});
test('প্রশ্নের উত্তর: দিকভেদে আসল নাম, না থাকলে none', () => {
  const { e } = play(() => [det('chair', 0.12, 0.4, 0.8, 0.2), det('car', 0.5, 0.3, 0.7, 0.3)], 1500);
  assert.deepEqual([...e.query('left')], ['chair_left_mid']);
  assert.deepEqual([...e.query('center')], ['car_mid', 'go_right']); // বামে চেয়ার, তাই ডানে
  assert.deepEqual([...e.query('right')], ['none_right']);
});
test('পথের ছবি: সামনে কাছে গাড়ি = লাল, খালি = none', () => {
  const { res } = play(() => [det('car', 0.5, 0.55, 0.95, 0.4)], 1500);
  assert.equal(res.lanes.center, 'stop'); assert.equal(res.lanes.left, 'none');
});
test('পৌঁছানোর সময়: স্থির বস্তু = Infinity', () => {
  assert.equal(timeToReach([0, 300, 600, 900].map((t) => ({ t, h: 0.3 }))), Infinity);
});
test('কোথাও "নিরাপদ/পরিষ্কার/পেছনে যান/মিটার" বলা হয় না', () => {
  for (const [id, p] of Object.entries(PHRASES)) assert.ok(!/নিরাপদ|পরিষ্কার|পেছনে|পিছনে|পিছিয়ে|মিটার(?! মোটর)/.test(p.text) || id === 'what_parking_meter', id);
});
test('মুখের প্রশ্ন বোঝা', () => {
  const T = { 'আমার সামনে কি আছে': 'center', 'বাম পাশে কি আছে': 'left', 'আমার ডান পাশে কী আছে?': 'right', 'এটা কি': 'what', 'আমি কি সোজা হাঁটবো': 'guide',
    'আমার লোকেশনটা পাঠাও': 'location', 'আমার লোভেশনটা পাঠাও': 'location', 'এটা কিভাবে': 'what', 'আমার বাম বাসে কি আছে': 'left', 'সামনে বাস আছে': 'vehicle', 'সাহায্য কর': 'sos', 'এটা কত টাকার নোট': 'money', 'চারপাশে কি আছে': 'around', 'আজ আকাশ মেঘলা': null };
  for (const [q, want] of Object.entries(T)) assert.equal(intentOf(q), want, q);
});

// ---------- ঢাকার রাস্তার মডেল ----------
const flat = (cls, cx, bottom, w = 0.4, h = 0.08) => ({ cls, score: 0.8, box: { x1: cx - w / 2, x2: cx + w / 2, y1: bottom - h, y2: bottom } });
test('সামনে গর্ত: মাঝারি দূরত্বেই থামতে বলে; পায়ের নিচ দিয়ে বেরিয়ে গেলে "সরে গেছে" বলে না', () => {
  const r = play((t) => (t < 4000 ? [flat('hole', 0.5, 0.72 + t / 20000)] : []), 12000);
  assert.equal(r.ids[0], 'hole_mid');
  assert.ok(r.said[0].urgent && r.said[0].t <= 500);
  assert.ok(!r.ids.includes('obstacle_gone'));
});
test('দূরের লম্বা খুঁটি বড় দেখালেও "কাছে" নয়; গোড়া কাছে এলে থামতে বলে', () => {
  const pole = (bottom) => ({ cls: 'pole', score: 0.8, box: { x1: 0.45, x2: 0.55, y1: 0, y2: bottom } });
  assert.deepEqual(play(() => [pole(0.6)], 6000).ids, []);
  assert.equal(play(() => [pole(0.9)], 2000).ids[0], 'pole_near');
});
test('সামনে কাছে রিকশা: বিপদ', () => {
  const r = play(() => [det('rickshaw', 0.5, 0.6, 0.95, 0.5)], 2000);
  assert.equal(r.ids[0], 'rickshaw_near'); assert.ok(r.said[0].danger);
});
test('held ফল নতুন দেখা নয়: এক ফ্রেমের ভুল থেকে কথা আসে না', () => {
  let i = 0;
  const chair = det('couch', 0.5, 0.6, 0.95, 0.5);
  assert.deepEqual(play(() => (i++ === 0 ? [chair] : i === 2 ? [{ ...chair, held: true }] : []), 3000).ids, []);
  i = 0; // সত্যিকারের চেয়ার: এক ফ্রেম পরপর নতুন, মাঝে held
  assert.equal(play(() => [i++ % 2 ? { ...chair, held: true } : chair], 2000).ids[0], 'blocked_ahead');
});
test('দুটো মডেল মেলানো: রিকশাকে COCO মোটরসাইকেল বা যাত্রীকে মানুষ বললে বাদ, আলাদা মানুষ থাকে', () => {
  const at = (cls, x1, y1, x2, y2) => ({ cls, score: 0.7, box: { x1, y1, x2, y2 } });
  const out = mergeDets([at('rickshaw', 0.3, 0.3, 0.7, 0.9)],
    [at('motorcycle', 0.32, 0.35, 0.68, 0.88), at('person', 0.45, 0.35, 0.55, 0.7), at('person', 0.8, 0.3, 0.95, 0.9)], true);
  assert.deepEqual(Array.from(out, (d) => d.cls), ['rickshaw', 'person']);
  assert.equal(out[1].held, true);
});
test('মডেলের কাঁচা উত্তর → বাক্স, একই জিনিসের দুই বাক্স থেকে একটি', () => {
  const H = 64, W = 64, C = 7, raw = new Float32Array((64 + 16 + 4) * C);
  const put = (i, v) => raw.set(v, i * C);
  put(8 * 4 + 4, [0, 0, Math.log(4), Math.log(2), 0.9, 0.1, 0.9]);     // s=8, (4,4): মাঝ ০.৫, চওড়া ০.৫, উঁচু ০.২৫
  put(8 * 4 + 5, [-0.9, 0, Math.log(4), Math.log(2), 0.8, 0.1, 0.9]);  // প্রায় একই বাক্স
  const d = decodeBoxes(raw, H, W, ['a', 'b'], 0.3);
  assert.equal(d.length, 1); assert.equal(d[0].cls, 'b');
  assert.ok(Math.abs(d[0].score - 0.81) < 1e-6);
  assert.deepEqual([d[0].box.x1, d[0].box.x2, d[0].box.y1, d[0].box.y2].map((v) => +v.toFixed(3)), [0.25, 0.75, 0.375, 0.625]);
});
test('টাকার নোট: কয়েকবার দেখে প্রমাণ জমলে তবেই বলে; দোটানায় বলে না; একসাথে দুই নোটে "একাধিক"', () => {
  const B = { x1: 0.1, y1: 0.1, x2: 0.5, y2: 0.4 }, B2 = { x1: 0.5, y1: 0.6, x2: 0.9, y2: 0.9 };
  const f = (...a) => a.map(([cls, score, box = B]) => ({ cls, score, box }));
  const read = (n, make) => { const r = createNoteReader(); let out = null, k = 0; while (k < n && !(out = r.add(make(k)))) k++; return [out, k + 1]; };
  assert.deepEqual(read(12, () => [f(['500', 0.95]), f(['500', 0.95])]), ['500', 3]);       // স্পষ্ট: তিন ফ্রেমেই
  assert.equal(read(12, () => [f(['500', 0.7]), f(['500', 0.75])])[0], '500');               // একটু ভাঁজ: কয়েক ফ্রেম লাগে
  assert.equal(read(1, () => [f(['500', 0.98])])[0], null);                                   // এক ঝলকে নয়
  assert.equal(read(20, (k) => [f([k % 2 ? '20' : '100', 0.85])])[0], null);                  // ২০ না ১০০ দোটানা
  assert.equal(read(20, () => [f(['50', 0.3])])[0], null);                                    // সবসময় অনিশ্চিত
  assert.equal(read(20, () => [f(['500', 0.9], ['100', 0.9, B2])])[0], 'many');
});
test('নোট কোনায় বা ছোট থাকলেও কাছ থেকে দেখার জানালা ছবির ভেতরেই থাকে', () => {
  for (const b of [{ x1: 0, y1: 0, x2: 0.2, y2: 0.1 }, { x1: 0.8, y1: 0.9, x2: 1, y2: 1 }, { x1: 0, y1: 0.2, x2: 1, y2: 0.7 }]) {
    const [x, y, s] = noteWindow(b, 480, 640); assert.ok(x >= 0 && y >= 0 && s >= 120 && x + s <= 480 && y + s <= 640, [x, y, s].join());
  }
});
test('নতুন প্রশ্ন', () => {
  for (const [q, a] of [['এখানে কত টাকার নোট', 'money'], ['ফুটপাত কোথায়', 'footpath'], ['ফুটপাত কোন দিকে', 'footpath'], ['সামনে কী আছে', 'center']]) assert.equal(intentOf(q), a);
});

// ---------- কোন দিকে চাপবেন ----------
const walkway = (a, b) => ({ cls: 'footpath', score: 0.8, box: { x1: a, x2: b, y1: 0.45, y2: 1 } });
const gos = (r) => r.said.filter((s) => s.go).map((s) => s.go);
test('দিক: ফুটপাতে একটু সামনে ডান-ঘেঁষা খুঁটি → সাথে সাথেই "একটু বামে চাপুন"', () => {
  const r = play(() => [det('pole', 0.56, 0.6, 0.78, 0.14), walkway(0, 0.7)], 2500);
  assert.equal(r.said[0].id, 'pole_mid'); assert.equal(r.said[0].go, 'go_left');
});
test('দিক: যে পাশে গাড়ি বা ফুটপাত নেই, সেদিকে কখনো পাঠায় না', () => {
  // ফুটপাত শুধু মাঝে আর বামে; ডানে রাস্তা
  let r = play(() => [det('pole', 0.44, 0.6, 0.78, 0.14), walkway(0, 0.66)], 12000);
  assert.ok(!gos(r).includes('go_right'), gos(r).join());
  // ফুটপাত দেখা যাচ্ছে না, ডানে দূরে গাড়ি
  r = play(() => [det('pole', 0.44, 0.6, 0.78, 0.14), det('car', 0.9, 0.12, 0.5, 0.15)], 12000);
  assert.ok(!gos(r).includes('go_right'), gos(r).join());
});
test('দিক: সামনে কাছে দাঁড়ানো রিকশা → "থামুন" আর একই সাথে কোন দিকে; ধেয়ে এলে শুধু "থামুন"', () => {
  let r = play(() => [det('rickshaw', 0.55, 0.6, 0.95, 0.5), walkway(0, 1)], 2500);
  assert.equal(r.said[0].id, 'rickshaw_near'); assert.ok(r.said[0].danger); assert.equal(r.said[0].go, 'go_left');
  r = play((t) => { const s = 0.42 / (4.5 - t / 1000); return [det('bus', 0.5, Math.min(0.9, s), Math.min(1, 0.55 + s * 0.45), Math.min(0.9, s))]; }, 3400);
  assert.equal(r.said.find((s) => s.danger).go, null);
});
test('দিক: সামনে আর দুই পাশে বাধা → "থামুন, পথ খুঁজুন", কোনো দিকে পাঠায় না', () => {
  const r = play(() => [det('couch', 0.5, 0.6, 0.95, 0.3), det('couch', 0.12, 0.5, 0.9, 0.2), det('couch', 0.88, 0.5, 0.9, 0.2)], 15000);
  assert.equal(r.ids[0], 'blocked_ahead'); assert.equal(r.said[0].go, 'search_on'); assert.equal(r.res.way, null); // "সামনে বাধা, থামুন। আশপাশেও বাধা, …"
  assert.ok(!r.said.some((s) => ['go_left', 'go_right', 'go_middle'].includes(s.go)));
});
test('দিক: দুই পাশে বাধা, মাঝখান খালি → মাঝখান দিয়ে', () => {
  const r = play(() => [det('chair', 0.12, 0.5, 0.9, 0.2), det('chair', 0.88, 0.5, 0.9, 0.2)], 5000);
  assert.ok(r.said.some((s) => s.id === 'sides_both' && s.go === 'go_middle'));
});
test('দিক: পাশ কাটানোর পর "সোজা এগোন" শুধু সামনে খোলা মাপা গেলে বা ফুটপাত দেখা গেলে; গর্তের পরে সাথে সাথে নয়', () => {
  const pass = (cls, clear, ...path) => play((t) => ({ dets: [...(t < 4000 ? [det(cls, 0.56, 0.6, 0.78, 0.14)] : []), ...path], clear }), 10000);
  const open = { left: 'none', center: 'none', right: 'none' };
  assert.equal(pass('chair', open).ids.filter((x) => x === 'go_on').length, 1);
  assert.equal(pass('chair', null, walkway(0, 1)).ids.filter((x) => x === 'go_on').length, 1);
  assert.ok(!pass('chair', null).ids.includes('go_on')); // সামনে কী আছে জানা নেই
  assert.ok(!pass('hole', open).ids.includes('go_on'));
});
test('দিক: বাধা কাঁপলেও দিক বারবার উল্টায় না, আর কথা ৩ সেকেন্ডের কমে নয়', () => {
  let i = 0;
  const r = play(() => [det('pole', 0.5 + jitter(++i, 0.05), 0.6, 0.78, 0.14)], 20000);
  const g = r.said.filter((s) => s.go === 'go_left' || s.go === 'go_right');
  for (let k = 1; k < g.length; k++) assert.ok(g[k].go === g[k - 1].go || g[k].t - g[k - 1].t >= 5000);
  const calm = r.said.filter((s) => !s.danger && !s.urgent);
  for (let k = 1; k < calm.length; k++) assert.ok(calm[k].t - calm[k - 1].t >= 3000);
});

// ---------- রাস্তায় হেঁটে পাওয়া ভুলগুলো (২৫ ডিসেম্বর) ----------
const OPEN = { left: 'none', center: 'none', right: 'none' };
test('নামহীন বাধা (দেয়াল, দোকান, বালতি): সামনে কাছে এলে আধা সেকেন্ডে "সামনে বাধা" আর খোলা দিক', () => {
  const r = play((t) => ({ clear: { ...OPEN, center: 'near', right: 'near' } }), 1500);
  assert.equal(r.said[0].id, 'blocked_ahead'); assert.equal(r.said[0].go, 'go_left'); assert.ok(r.said[0].urgent && r.said[0].t <= 500);
});
test('একটা ফ্রেমের ভুল মাপে কথা আসে না', () => {
  let i = 0; assert.deepEqual(play(() => ({ clear: ++i % 5 === 0 ? { ...OPEN, center: 'near' } : OPEN }), 2400).ids, []);
});
test('পাশের একটু দূরের মানুষে পথ বন্ধ ধরা হয় না, গাড়িতে হয়; সব বন্ধ কিন্তু বাধা দূরে হলে ধীরে', () => {
  const near = { ...OPEN, center: 'near', right: 'near' }, man = det('person', 0.12, 0.45, 0.7, 0.1), car = det('car', 0.15, 0.5, 0.76, 0.25);
  assert.equal(play(() => ({ dets: [man], clear: near }), 1500).said[0].go, 'go_left');
  assert.equal(play(() => ({ dets: [car], clear: near }), 1500).said[0].go, 'search_on');
  assert.equal(play(() => ({ clear: { left: 'near', center: 'mid', right: 'near' } }), 2500).said[0].go, 'wait_slow');
});
test('ভাঙা ফুটপাতে মাঝেমধ্যে বা কম নিশ্চিত "সিঁড়ি": চুপ; সত্যিকারের সিঁড়ি বলে', () => {
  let i = 0; const st = (score) => ({ ...flat('stairs', 0.5, 0.92, 0.6, 0.3), score });
  assert.deepEqual(play(() => [st(0.35)], 6000).ids, []);
  assert.deepEqual(play(() => (++i % 3 === 0 ? [st(0.7)] : []), 6000).ids, []);
  assert.equal(play(() => [st(0.8)], 2000).ids[0], 'stairs_near');
});
test('সিঁড়ির পরে ডাস্টবিন বা মানুষ এলে আর "সিঁড়ি" বলে না', () => {
  const stairs = flat('stairs', 0.5, 0.95, 0.6, 0.4), man = det('person', 0.5, 0.7, 0.98, 0.4);
  const r = play((t) => (t < 3000 ? { dets: [stairs], clear: OPEN } : t < 6000 ? { dets: [man], clear: { ...OPEN, center: 'near' } } : { dets: [], clear: { ...OPEN, center: 'near' } }), 14000);
  const late = r.said.filter((s) => s.t > 3000).map((s) => s.id);
  assert.ok(late.includes('person_near'), late.join()); assert.ok(!late.some((x) => x.startsWith('stairs')), late.join());
});
test('বালতির মতো চওড়া জিনিসকে মডেল "খুঁটি" বললেও নাম বলে না, শুধু "বাধা"', () => {
  const b = { cls: 'pole', score: 0.7, box: { x1: 0.4, x2: 0.65, y1: 0.6, y2: 0.95 } };
  const r = play(() => ({ dets: [b], clear: { ...OPEN, center: 'near' } }), 3000);
  assert.equal(r.said[0].id, 'blocked_ahead'); assert.ok(!r.ids.some((x) => x.startsWith('pole')));
});
test('মানুষ একদম কাছে, বাক্স হারিয়ে গেলেও চুপ থাকে না', () => {
  const r = play((t) => (t < 1500 ? { dets: [det('person', 0.5, 0.35, 0.72, 0.15)], clear: OPEN } : { dets: [], clear: { left: 'near', center: 'near', right: 'none' } }), 4000);
  assert.equal(r.ids[0], 'person_mid'); assert.ok(r.said.some((s) => s.t > 1500 && s.t < 2300 && ['blocked_ahead', 'person_near'].includes(s.id) && s.go === 'go_right'), JSON.stringify(r.said));
});
test('তিন ভাগ: ডানে বাধা → বামে; বামে → ডানে; দুই পাশে → মাঝখান; ডান + মাঝখান → বামে', () => {
  const go = (c) => play(() => ({ clear: { ...OPEN, ...c } }), 2500).said[0];
  assert.deepEqual([go({ right: 'near' }).id, go({ right: 'near' }).go], ['obstacle_right_near', 'go_left']);
  assert.deepEqual([go({ left: 'near' }).id, go({ left: 'near' }).go], ['obstacle_left_near', 'go_right']);
  assert.deepEqual([go({ left: 'near', right: 'near' }).id, go({ left: 'near', right: 'near' }).go], ['sides_both', 'go_middle']);
  assert.equal(go({ right: 'mid', center: 'near' }).go, 'go_left');
});
test('ছবির উপরের দিকে থাকা জিনিসও ভাগের বাধা (আঁকা রাস্তার বাইরে হলেও)', () => {
  const r = play(() => [{ cls: 'person', score: 0.9, box: { x1: 0.35, x2: 0.65, y1: 0, y2: 0.62 } }], 1500);
  assert.equal(r.said[0].id, 'person_near');
});
test('সামনে ২-৩ জন মানুষ: "কয়েকজন মানুষ" + খোলা দিক; কোনো দিক না থাকলে অপেক্ষা', () => {
  const p = (x) => det('person', x, 0.4, 0.8, 0.14);
  let r = play(() => [p(0.45), p(0.6)], 1500);
  assert.equal(r.said[0].id, 'crowd_some'); assert.ok(['go_left', 'go_right'].includes(r.said[0].go));
  r = play(() => [p(0.15), p(0.5), p(0.85)], 1500);
  assert.equal(r.said[0].id, 'crowd_some'); assert.equal(r.said[0].go, 'wait_slow');
});
test('বলা দিকটা বন্ধ হয়ে গেলে নতুন দিক; দেয়াল ধরে হাঁটলে বারবার একই কথা নয়', () => {
  let r = play((t) => ({ clear: t < 4000 ? { ...OPEN, center: 'near', right: 'near' } : { ...OPEN, center: 'near', left: 'near' } }), 9000);
  assert.equal(r.said[0].go, 'go_left'); assert.ok(r.said.some((s) => s.t > 4000 && s.t < 8000 && s.go === 'go_right'), JSON.stringify(r.said));
  r = play(() => ({ clear: { ...OPEN, right: 'near' } }), 60000);
  assert.ok(r.said.length <= 2, r.ids.join());
});
test('বাধা না সরলে দিকটা মাঝেমাঝে আবার বলে, চুপ করে দাঁড় করিয়ে রাখে না', () => {
  const r = play(() => ({ clear: { ...OPEN, center: 'near', right: 'near' } }), 90000);
  assert.deepEqual(r.said.map((s) => s.go), ['go_left', 'go_left', 'go_left']); // প্রথমবার + দুবার মনে করানো, তারপর চুপ
  assert.ok(r.said[1].t - r.said[0].t >= 8000 && r.said[2].t - r.said[1].t >= 20000);
});
test('প্রশ্ন চালু থাকলে নিজে থেকে "ডানে বাধা, বামে বাধা" নয়: শুধু গাড়ির বিপদ আর একদম সামনে গর্ত; বন্ধ করলে আবার আগের মতো', () => {
  const said = [], nudges = []; let now = 0, dets = [], clear = { ...OPEN, center: 'near', right: 'near' };
  const e = createEngine({ say: (x) => said.push([].concat(x).join('+')), isBusy: () => false, tick: () => {}, nudge: () => nudges.push(now) });
  const run = (ms) => { for (const end = now + ms; now < end; now += 160) e.update(dets, now, clear); };
  e.setQuiet(true); run(20000);
  assert.deepEqual(said, []); assert.equal(nudges.length, 1); // কথা নয়, একবার ছোট শব্দ
  dets = [det('car', 0.5, 0.6, 0.95, 0.5)]; run(1500); assert.match(said[0], /^car_near/); assert.ok(!said[0].includes('go_'));
  dets = [flat('hole', 0.5, 0.95)]; run(3000); assert.equal(said[1], 'hole_near');
  dets = []; run(2000); said.length = 0;
  e.setQuiet(false); run(1500); assert.equal(said[0], 'blocked_ahead+go_left');
  // "আমাকে পথ দেখাও": উত্তরেই বলা হয়ে গেছে, তাই সাথে সাথে আবার নয়; ৯ সেকেন্ড পরে মনে করানো
  e.setQuiet(true); run(1000); said.length = 0; e.setQuiet(false, true, now); e.noteSpoken(now); run(8000); assert.deepEqual(said, []); run(3000); assert.deepEqual(said, ['go_left']);
});
test('প্রশ্নের উত্তর: "সামনে কী?", "আগাবো?", "বামে চাপব?" কী আছে আর কী করবেন, দুটোই বলে', () => {
  const ask = (clear, dets = []) => play(() => ({ dets, clear: { ...OPEN, ...clear } }), 2000).e;
  assert.deepEqual([...ask({}).query('center')], ['go_ahead']); assert.deepEqual([...ask({}).advise()], ['go_ahead']);
  let e = ask({ center: 'near', right: 'near' });
  assert.deepEqual([...e.query('center')], ['blocked_ahead', 'go_left']); assert.deepEqual([...e.advise()], ['blocked_ahead', 'go_left']);
  assert.deepEqual([...e.checkSide('left')], ['go_left']); assert.deepEqual([...e.checkSide('right')], ['obstacle_right_near', 'go_left']);
  e = ask({ left: 'near' }); assert.deepEqual([...e.checkSide('left')], ['obstacle_left_near', 'go_on']);
  assert.deepEqual([...ask({}, [det('person', 0.5, 0.2, 0.6, 0.08)]).query('center')], ['person_far', 'go_on']);
  // একটু আগে সামনে গর্ত ছিল: "সোজা এগোন" নয়
  e = play((t) => ({ dets: t < 2000 ? [flat('hole', 0.5, 0.9)] : [], clear: OPEN }), 4500).e; assert.deepEqual([...e.advise(4500)], ['none_center']);
});
test('ঘরের ভেতর: রিকশা, গর্তের নাম আসে না; কিছু থাকলে শুধু "বাধা"', () => {
  const see = (scene) => play(() => ({ dets: [det('rickshaw', 0.5, 0.6, 0.95, 0.5), flat('hole', 0.5, 0.95)], clear: { ...OPEN, center: 'near', tight: { ...OPEN, center: 'near' } }, scene }), 6000).ids;
  assert.ok(see(0.95).length > 0 && see(0.95).every((x) => !/rickshaw|hole|car/.test(x)), see(0.95).join());
  assert.ok(see(0.05).some((x) => /rickshaw/.test(x)));
});
test('শুরুতে সামনে খোলা থাকলে একবার "ছড়ি দিয়ে দেখে সোজা এগোন"', () => {
  assert.deepEqual(play(() => ({ clear: OPEN }), 14000).ids, ['go_ahead']);
});
test('দিক: কোথাও "পিছু", "মিটার" বা "নিরাপদ" নেই', () => {
  for (const p of Object.values(PHRASES)) assert.ok(!/পিছু হ|পিছিয়ে|মিটার দূর|পথ নিরাপদ|পরিষ্কার/.test(p.text), p.text);
});
test('দিক: পুরো বাক্য ৩০ সেকেন্ডে একবার, মাঝে ছোট করে', () => {
  const q = createQuickGo(30000), say = (ids, t) => [...q(ids, t)].join('+');
  assert.equal(say(['person_near', 'go_left'], 0), 'person_near+go_left');
  assert.equal(say(['pole_near', 'go_right'], 5000), 'pole_near+right_now');
  assert.equal(say('go_middle', 20000), 'middle_now');
  assert.equal(say('go_left', 31000), 'go_left');
  assert.equal(say('go_search', 32000), 'go_search');
});
test('ডাস্টবিন: নাম আর দিক জোড়া দিয়ে বলে, পাশ দিয়ে পাঠায়', () => {
  const r = play(() => [det('dustbin', 0.5, 0.45, 0.92, 0.25)], 2000);
  assert.equal(r.said[0].id, 'dustbin_near'); assert.ok(['go_left', 'go_right'].includes(r.said[0].go));
  assert.equal(PHRASES.dustbin_near.text, 'একদম সামনে ডাস্টবিন');
});
test('একটাই কণ্ঠ: প্রতিটি বাক্যের Enzo ক্লিপ আছে, অন্য কোনো কণ্ঠের ফাইল নেই', () => {
  const have = new Set(CLIPS.ai);
  // রেকর্ড বাকি বাক্যের বদলি ক্লিপ থাকতেই হবে
  const clips = (id) => (PHRASES[id].parts ? PHRASES[id].parts.flatMap(clips) : PHRASES[id].instead && !have.has(PHRASES[id].file) ? PHRASES[id].instead.flatMap(clips) : [PHRASES[id].file]);
  for (const id in PHRASES) for (const f of clips(id)) assert.ok(have.has(f), id + ': ' + f);
  const files = [...new Set(Object.values(PHRASES).filter((p) => !p.parts && (!p.instead || have.has(p.file))).map((p) => p.file))].sort();
  assert.deepEqual(fs.readdirSync(`${root}/audio/ai`).filter((f) => f.endsWith('.mp3')).sort(), files);
  assert.deepEqual([...CLIPS.ai].sort(), files); assert.deepEqual(Object.keys(CLIPS), ['ai']);
  for (const f of files) assert.ok(fs.statSync(`${root}/audio/ai/${f}`).size > 3000, f);
  assert.deepEqual(fs.readdirSync(`${root}/audio`).filter((f) => /\.(mp3|m4a|wav)$/.test(f)), []);
  for (const c of Object.keys(ctx.X.COCO_BN)) assert.ok(PHRASES['what_' + c.replace(/ /g, '_')], c);
});

// ---------- একটানা প্রশ্ন ----------
test('নানাভাবে করা প্রশ্ন (একটানা শোনার কড়া নিয়মেও)', () => {
  const T = {
    center: ['সামনে কী আছে', 'আমার সামনে কিছু আছে নাকি', 'সামনে কি দেখতে পাচ্ছো', 'সামনে কোনো বাধা আছে', 'সামনে গর্ত আছে কি', 'আগে কী আছে বলো'],
    left: ['বামে কী আছে', 'আমার বাম পাশে কে আছে', 'বাম দিকটা দেখো', 'বাঁ দিকে কী'], right: ['ডানে কি', 'ডাইনে কী আছে', 'ডান পাশটা খালি আছে'],
    guide: ['কোন দিকে যাব', 'এখন কোনদিকে যাবো', 'কোন দিক দিয়ে হাঁটব', 'আমি কি সোজা যাব', 'আমি কি যেতে পারি', 'কই যামু', 'রাস্তা খালি আছে'],
    money: ['এটা কত টাকার নোট', 'কত টাকা', 'এই নোটটা কত', 'টাকাটা দেখো'], what: ['এটা কী', 'এইটা কী জিনিস', 'ওটা কি'],
    around: ['আশেপাশে কী আছে', 'চারপাশে কি আছে বলো'], people: ['সামনে মানুষ আছে', 'কেউ আছে', 'কয়জন মানুষ'], vehicle: ['গাড়ি আসছে কি', 'কোনো রিকশা আছে'],
    cross: ['রাস্তা পার হব', 'রাস্তাটা পার হওয়া যাবে'], again: ['আবার বলো', 'কী বললে', 'আবার বলেন তো'], footpath: ['ফুটপাত কোথায়'],
    sos: ['আমাকে সাহায্য করো', 'বাঁচাও'], location: ['আমার লোকেশন পাঠাও'],
    ask_off: ['প্রশ্ন বন্ধ করো', 'এই সিস্টেমটি অফ করুন', 'এই প্রশ্নটা করা এখন বন্ধ করতে চাই', 'বন্ধ করো', 'এখন বন্ধ করো', 'অফ করো'], stop: ['অ্যাপ বন্ধ করো'],
  };
  for (const [want, qs] of Object.entries(T)) for (const q of qs) assert.equal(intentOf(q, true), want, q);
});
test('প্রশ্নের সময়: আগাবো?, বামে চাপব?, পথ দেখাও, বন্ধ করো (নানাভাবে বলা)', () => {
  const T = {
    ask_off: ['প্রশ্ন বন্ধ করো', 'বন্ধ করো', 'বন্ধ কর', 'এখন বন্ধ করো', 'অফ করো', 'আচ্ছা বন্ধ করো', 'ঠিক আছে এবার বন্ধ করো', 'প্রশ্ন করা বন্ধ করো', 'এই সিস্টেমটি অফ করুন', 'আর প্রশ্ন নাই', 'আর লাগবে না', 'প্রশ্ন শেষ', 'থামো', 'বন্ধ হও', 'বন্ধ করে দাও', 'আর শুনতে হবে না', 'মাইক বন্ধ করো', 'প্রশ্ন অফ করো', 'বন্ধ', 'এই অ্যাপের প্রশ্ন বন্ধ করো', 'এই প্রশ্নটা করা এখন বন্ধ করতে চাই আমি'],
    lead: ['আমাকে এখন পথ দেখাও', 'আমাকে গাইড করো', 'তুমি আমাকে এখন গাইড করো', 'আচ্ছা ঠিক আছে তুমি আমার সাথে বলিও', 'পথ দেখাও', 'রাস্তা দেখাও', 'দিক নির্দেশনা দাও', 'তুমি বলতে থাকো', 'নিজে থেকে বলো', 'আগের মতো বলো', 'আমাকে পথ বলে দাও', 'আবার শুরু করো', 'আমাকে নিয়ে চলো'],
    guide: ['কোন দিকে যাব', 'আগাবো কিনা', 'সামনে যাবো কিনা', 'আমি কি আগাবো', 'সামনে যাব', 'সামনে আগানো যাবে', 'কী করব কিছুই বুঝতেছি না', 'কি করব', 'আমি কিছু বুঝতে পারছি না', 'ডানে যাব না বামে যাব', 'বামে চাপবো নাকি ডানে চাপবো', 'আমি কি এগোতে পারি', 'সোজা যাব', 'এখন কি হাঁটব', 'আমি কি থামব', 'রাস্তা খালি আছে', 'এখন কী করি', 'কোনদিকে চাপব', 'আমি আটকে গেছি', 'যাওয়া যাবে'],
    go_left: ['বামে চাপবো', 'বামে চাপব কি', 'আমি কি বামে যাব', 'বাম দিকে যাওয়া যাবে', 'বামে সরব'],
    go_right: ['ডানে চাপবো', 'ডানে আমি কি চাপবো', 'ডান দিকে যেতে পারি', 'ডানে সরব নাকি'],
    center: ['সামনে কী', 'সামনে কি আছে', 'সামনে কিছু আছে', 'সামনে খালি আছে', 'সামনে কোনো বাধা আছে', 'বাধা কত দূরে আছে'],
    left: ['বামে কী আছে', 'বাম দিকে কি'],
    right: ['ডানে কি আছে', 'ডান পাশে কী দেখছো'],
    find: ['চেয়ারটা কোথায়', 'বসার জায়গা আছে', 'আমার ফোনটা কোথায়', 'ডাস্টবিন কোথায়'],
    quiet: ['চুপ করো', 'এখন কথা বলো না', 'আর বলতে হবে না'],
    less: ['কম কথা বলো'],
    stop: ['অ্যাপ বন্ধ করো', 'পথযাত্রা বন্ধ করো'],
    cross: ['রাস্তা পার হব', 'রাস্তাটা পার হওয়া যাবে', 'আমি রাস্তা পার হতে চাই'],
    again: ['আবার বলো', 'শুনতে পাইনি কী বললে'],
    none: ['ভাই সামনে যান', 'ডানে চাপেন মামা', 'আজকে অনেক গরম পড়ছে', 'বাম পাশে রাখেন', 'তুমি কালকে আসবা না', 'এই মামা যাবেন মিরপুর', 'সামনে নামব', 'চেয়ারটা নিয়ে আসো', 'কাল বাজার থেকে মাছ কিনে আনছি', 'আমার ছেলেটা স্কুলে গেছে সকালে', 'এই চা গরম এই চা গরম', 'আজকে কয়টা বাজে', 'দোকানটা বন্ধ হয়ে গেছে', 'এখন দোকান বন্ধ', 'ভাই বামে যাবেন', 'সামনে যাবেন নাকি মামা', 'ডানে যান', 'রাস্তাটা বন্ধ কেন'],
  };
  for (const [want, qs] of Object.entries(T)) for (const q of qs) assert.equal(intentOf(q, true) || 'none', want, q);
});
test('আশপাশের মানুষের কথা প্রশ্ন নয়', () => {
  for (const q of ['ভাই সামনে যান', 'ডানে চাপেন মামা', 'আজকে অনেক গরম পড়ছে', 'বাম পাশে রাখেন', 'তুমি কালকে আসবা না', 'এই মামা যাবেন মিরপুর', 'সামনে নামব', '']) assert.equal(intentOf(q, true), null, q);
});
const RATE = 16000, CH = 1024;
// ms ধরে নির্দিষ্ট মাত্রার শব্দ
const noise = (ms, level) => Array.from({ length: Math.round((ms / 1000) * RATE / CH) }, () => Float32Array.from({ length: CH }, (_, i) => level * 1.414 * Math.sin(i * 0.7)));
const listenTo = (chunks, muted = () => false) => { const ep = createEndpointer(RATE), out = []; chunks.forEach((c, i) => { const r = ep.feed(c, muted(i)); if (r) out.push(r); }); return out; };
test('শোনা: রাস্তার শব্দের মধ্যে মুখের কাছের প্রতিটি প্রশ্ন আলাদা ধরা পড়ে', () => {
  const street = () => noise(2000, 0.015), q = () => noise(1300, 0.12);
  const r = listenTo([...street(), ...q(), ...street(), ...q(), ...street()]);
  assert.equal(r.length, 2); assert.ok(r[0].snr > 5 && r[0].ms > 1300 && r[0].ms < 2500);
});
test('শোনা: দূরের কথা, হর্নের ছোট টোকা, একটানা গাড়ির শব্দ বাদ', () => {
  assert.equal(listenTo([...noise(2000, 0.02), ...noise(1300, 0.04), ...noise(2000, 0.02)]).length, 0); // মাত্র দ্বিগুণ জোরে
  assert.equal(listenTo([...noise(2000, 0.015), ...noise(130, 0.3), ...noise(2000, 0.015)]).length, 0);
  assert.equal(listenTo([...noise(2000, 0.015), ...noise(9000, 0.1), ...noise(1500, 0.015)]).length, 0);
});
test('শোনা: অ্যাপ নিজে কথা বলার সময় কিছু শোনে না', () => {
  const c = [...noise(1000, 0.01), ...noise(1500, 0.2), ...noise(1500, 0.01)], a = 1000 / 64, b = (2500 + 350) / 64;
  assert.equal(listenTo(c, (i) => i >= a - 1 && i <= b).length, 0);
});
test('প্রশ্ন চলার সময়: সাধারণ কথা অপেক্ষা করে, সামনে কাছের বাধা অপেক্ষা করে না', () => {
  const run = (clear) => { const said = []; const e = createEngine({ say: (x) => said.push([].concat(x)[0]), isBusy: () => false, hold: () => true, tick() {} }); for (let t = 0; t < 3000; t += 150) e.update([], t, clear); return said; };
  assert.deepEqual(run({ ...OPEN, right: 'near' }), []); assert.equal(run({ ...OPEN, center: 'near' })[0], 'blocked_ahead');
});

test('"পথ খোলা?" মাপ → তিন ভাগ: নাম ছাড়াই কাছে/মাঝারি; একটা ফালির ভুলে বন্ধ হয় না', () => {
  const lim = [1, 1.4, 1.8, 2.3, 3, 4, 5, 7];
  const raw = (dist) => Float32Array.from({ length: 128 }, (_, i) => (dist[i >> 3] < lim[i % 8] ? 0.9 : 0.1));
  const row = (...parts) => parts.flatMap(([n, d]) => Array(n).fill(d));
  assert.deepEqual(lanes3(raw(row([16, 9])), lim), { left: 'none', center: 'none', right: 'none' });
  assert.deepEqual(lanes3(raw(row([5, 9], [6, 1.6], [5, 2])), lim), { left: 'none', center: 'near', right: 'mid' });
  assert.deepEqual(lanes3(raw(row([5, 1.2], [6, 2.6], [5, 9])), lim), { left: 'near', center: 'mid', right: 'none' });
  assert.equal(clearLanes(raw(row([7, 9], [1, 1.2], [8, 9])), lim).center, 'none');
});
test('নতুন জিনিস: গাছ দূর থেকে বড় দেখালেও দূরেই, আর নামের ক্লিপ না থাকলে "বাধা"', () => {
  // গাছের মাথা ছবির উপর পর্যন্ত, গোড়া দূরে: "একদম সামনে গাছ" বলা যাবে না
  assert.ok(!play(() => [det('tree', 0.5, 0.6, 0.62, 0.4)], 4000).ids.some((x) => /tree_(near|mid)/.test(x)));
  assert.equal(play(() => [det('tree', 0.5, 0.9, 0.93, 0.4)], 2000).ids[0], 'tree_near');
  assert.equal(play(() => [det('dustbin', 0.5, 0.5, 0.95, 0.3)], 2000).ids[0], 'dustbin_near');
  assert.deepEqual([...PHRASES.name_dustbin.instead], ['name_obstacle']);
  assert.deepEqual([...PHRASES.dustbin_left_near.parts], ['at_left_near', 'name_dustbin']);
});
