// ইঞ্জিন আর প্রশ্ন-বোঝার পরীক্ষা (ক্যামেরা ছাড়া, সাজানো বাক্স দিয়ে)। চালানো: node --test tests/*.test.js*.test.js
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..');
const el = { addEventListener() {}, setAttribute() {}, querySelector: () => null };
const ctx = { module: undefined, performance: { now: () => 0 }, localStorage: { getItem: () => null, setItem() {} }, $: () => el, label() {} }; vm.createContext(ctx);
for (const f of ['phrases', 'clips', 'thresholds', 'engine', 'path', 'street', 'money', 'intents', 'listen']) vm.runInContext(fs.readFileSync(`${root}/js/${f}.js`, 'utf8'), ctx);
vm.runInContext('this.X = { PHRASES, CLIPS, createEngine, zoneWithSlack, timeToReach, intentOf, COCO_BN, decodeBoxes, mergeDets, clearLanes, pathLanes, stripDistances, planPath, groundSeen, createNoteReader, noteWindow, createEndpointer, createQuickGo, groundBoxes, groundDoubt, stepBox, whichOff, wakeIntent, createVehicleNamer };', ctx);
const { PHRASES, CLIPS, createEngine, zoneWithSlack, timeToReach, intentOf, decodeBoxes, mergeDets, clearLanes, pathLanes, stripDistances, planPath, groundSeen, createNoteReader, noteWindow, createEndpointer, createQuickGo } = ctx.X;

const box = (cx, h, bottom, w = h * 0.6) => ({ x1: cx - w / 2, x2: cx + w / 2, y1: bottom - h, y2: bottom });
const det = (cls, cx, h, bottom, w) => ({ cls, score: 0.8, box: box(cx, h, bottom, w) });
// কোন দিকে যেতে বলা হলো (নানা বাক্যে একই দিক): go_left | go_right | go_middle | wait_slow | scan_ask …
const WAY = { free_left: 'go_left', block_cr: 'go_left', free_right: 'go_right', block_cl: 'go_right', block_lr: 'go_middle', block_turn: 'scan_ask' };
const wayIn = (ids) => { const x = ids.find((x) => WAY[x] || /^(go_|wait_slow|scan_ask)/.test(x)); return x ? WAY[x] || x : null; };
// scene(t) → সনাক্তকরণ; fps হারে চালিয়ে বলা কথা ফেরত
function play(scene, ms, { fps = 6, verbosity = 'normal', busyMs = 1600 } = {}) {
  const said = []; let now = 0, busy = 0, ticks = 0;
  const e = createEngine({ say: (x, o = {}) => { const ids = [].concat(x); said.push({ ids, id: ids[0], go: wayIn(ids), t: now, ...o }); busy = now + busyMs * ids.length; }, isBusy: () => now < busy, tick: () => ticks++ });
  e.setVerbosity(verbosity);
  let res;
  // scene ফেরত দেয় বাক্সের তালিকা, অথবা { dets, clear }
  for (; now <= ms; now += 1000 / fps) { const s = scene(now); res = Array.isArray(s) ? e.update(s, now) : e.update(s.dets || [], now, s.clear, s.scene); }
  return { said, ids: said.map((s) => s.id), all: said.flatMap((s) => s.ids), e, res, ticks };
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
test('ভিড়: ৬ জন হলে "অনেক মানুষ, ধীরে ধীরে এগোন"; দাঁড়িয়ে থাকলে ১০ সেকেন্ডের আগে আবার নয়, পরে ফাঁক বাড়ে', () => {
  const r = play(() => [0, 1, 2, 3, 4, 5].map((k) => det('person', 0.1 + k * 0.16, 0.4, 0.8, 0.1)), 60000);
  const at = r.said.filter((x) => x.id === 'crowd_slow').map((x) => x.t);
  assert.ok(at[0] < 1000 && at.length <= 4, JSON.stringify(r.said));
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
test('কোথাও "নিরাপদ/পরিষ্কার/পেছনে যান/মিটার" বলা হয় না (শুধু "নিরাপদ মনে হচ্ছে না")', () => {
  for (const [id, p] of Object.entries(PHRASES)) assert.ok(!/নিরাপদ|পরিষ্কার|পেছনে|পিছনে|পিছিয়ে|মিটার(?! মোটর)/.test(p.text) || id === 'what_parking_meter' || (id === 'bad_road' && /নিরাপদ মনে হচ্ছে না/.test(p.text)), id);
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
test('দিক: সামনে আর দুই পাশে বাধা → "থামুন", তারপর ফোন ঘুরিয়ে পথ খোঁজা, কোনো দিকে পাঠায় না', () => {
  const r = play(() => [det('couch', 0.5, 0.6, 0.95, 0.3), det('couch', 0.12, 0.5, 0.9, 0.2), det('couch', 0.88, 0.5, 0.9, 0.2)], 15000);
  assert.equal(r.ids[0], 'block_turn'); assert.equal(r.res.way, null); // "সামনে বাধা আছে, থামুন। একবার ডানে, একবার বামে ঘুরে দেখুন"
  assert.ok(!r.said.some((s) => ['go_left', 'go_right', 'go_middle'].includes(s.go)));
});
test('দিক: দুই পাশে বাধা, মাঝখান খালি → মাঝখান দিয়ে', () => {
  const r = play(() => [det('chair', 0.12, 0.5, 0.9, 0.2), det('chair', 0.88, 0.5, 0.9, 0.2)], 5000);
  assert.ok(r.said.some((s) => /^(sides_both|block_lr)$/.test(s.id)));
});
test('দিক: পাশ কাটানোর পর "সোজা এগোন" শুধু সামনে খোলা মাপা গেলে বা ফুটপাত দেখা গেলে; গর্তের পরে সাথে সাথে নয়', () => {
  const pass = (cls, clear, ...path) => play((t) => ({ dets: [...(t < 4000 ? [det(cls, 0.56, 0.6, 0.78, 0.14)] : []), ...path], clear }), 10000);
  const open = { left: 'none', center: 'none', right: 'none' };
  assert.equal(pass('chair', open).ids.filter((x) => x === 'gone_far').length, 1);
  assert.equal(pass('chair', null, walkway(0, 1)).ids.filter((x) => x === 'gone_far').length, 1);
  assert.ok(!pass('chair', null).ids.some((x) => /go_on|gone_far|free_center/.test(x))); // সামনে কী আছে জানা নেই
  assert.ok(!pass('hole', open).ids.some((x) => /go_on|gone_far|free_center/.test(x)));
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
  assert.equal(play(() => ({ dets: [car], clear: near }), 1500).said[0].go, 'scan_ask');
  assert.equal(play(() => ({ clear: { left: 'near', center: 'mid', right: 'near' } }), 2500).said[0].id, 'obstacle_mid'); // কাছে এলে তখন থামতে বলবে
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
test('তিন ভাগ: ডানে বা বামে বাধা → পাশে কী, আর সামনে পথ খোলা; দুই পাশে → মাঝখান; ডান + মাঝখান → বামে', () => {
  const go = (c) => play(() => ({ clear: { ...OPEN, ...c } }), 2500).said[0];
  assert.deepEqual([go({ right: 'near' }).id, go({ right: 'near' }).ids[1]], ['obstacle_right_near', 'free_center']);
  assert.deepEqual([go({ left: 'near' }).id, go({ left: 'near' }).ids[1]], ['obstacle_left_near', 'free_center']);
  assert.deepEqual([go({ left: 'near', right: 'near' }).id, go({ left: 'near', right: 'near' }).go], ['block_lr', 'go_middle']);
  assert.equal(go({ right: 'mid', center: 'near' }).go, 'go_left');
});
test('ছবির উপরের দিকে থাকা জিনিসও ভাগের বাধা (আঁকা রাস্তার বাইরে হলেও)', () => {
  const r = play(() => [{ cls: 'person', score: 0.9, box: { x1: 0.35, x2: 0.65, y1: 0, y2: 0.62 } }], 1500);
  assert.equal(r.said[0].id, 'person_near');
});
test('সামনে ২-৩ জন মানুষ: "কয়েকজন মানুষ, ধীরে এগোন"; "থামুন" বা "রাস্তা নিরাপদ নয়" কখনো নয়', () => {
  const p = (x) => det('person', x, 0.4, 0.8, 0.14);
  let r = play(() => [p(0.45), p(0.6)], 1500);
  assert.equal(r.said[0].id, 'crowd_few');
  const q = (x) => det('person', x, 0.7, 0.98, 0.3);
  r = play(() => ({ dets: [q(0.15), q(0.5), q(0.85), q(0.4), q(0.6)], clear: { left: 'near', center: 'near', right: 'near' } }), 200000); // তিন মিনিটের বেশি সামনে ভিড়
  assert.equal(r.said[0].id, 'crowd_slow'); assert.ok(!r.all.some((x) => /bad_road|no_way|scan_|block_turn|stop_now|wait_slow/.test(x)), r.all.join()); assert.ok(r.said.length >= 4 && r.said.length <= 8, r.all.join());
});
test('বলা দিকটা বন্ধ হয়ে গেলে নতুন দিক; দেয়াল ধরে হাঁটলে বারবার একই কথা নয়', () => {
  let r = play((t) => ({ clear: t < 4000 ? { ...OPEN, center: 'near', right: 'near' } : { ...OPEN, center: 'near', left: 'near' } }), 9000);
  assert.equal(r.said[0].go, 'go_left'); assert.ok(r.said.some((s) => s.t > 4000 && s.t < 8000 && s.go === 'go_right'), JSON.stringify(r.said));
  r = play(() => ({ clear: { ...OPEN, right: 'near' } }), 60000);
  assert.ok(r.said.length <= 2, r.ids.join());
});
test('বাধা না সরলে দিকটা মাঝেমাঝে আবার বলে, চুপ করে দাঁড় করিয়ে রাখে না', () => {
  const r = play(() => ({ clear: { ...OPEN, center: 'near', right: 'near' } }), 90000);
  const n = r.said.map((s) => s.go || s.id); // দিকটা মাঝেমাঝে, আর না সরলে ফোন ঘুরিয়ে পথ খোঁজা; সব মিলিয়ে ৯০ সেকেন্ডে অল্প কথা
  assert.equal(n[0], 'go_left'); assert.ok(n.includes('scan_ask')); assert.ok(n.length >= 3 && n.length <= 7, n.join());
  for (let k = 1; k < r.said.length; k++) assert.ok(r.said[k].t - r.said[k - 1].t >= 3000);
});
test('প্রশ্ন চালু থাকলে নিজে থেকে "ডানে বাধা, বামে বাধা" নয়: শুধু গাড়ির বিপদ আর একদম সামনে গর্ত; বন্ধ করলে আবার আগের মতো', () => {
  const said = [], nudges = []; let now = 0, dets = [], clear = { ...OPEN, center: 'near', right: 'near' };
  const e = createEngine({ say: (x) => said.push([].concat(x).join('+')), isBusy: () => false, tick: () => {}, nudge: () => nudges.push(now) });
  const run = (ms) => { for (const end = now + ms; now < end; now += 160) e.update(dets, now, clear); };
  e.setQuiet(true); run(20000);
  assert.deepEqual(said, ['blocked_ahead']); // ২০ সেকেন্ডে একবারই, ছোট করে
  dets = [det('car', 0.5, 0.6, 0.95, 0.5)]; run(1500); assert.match(said[1], /^car_near/); assert.ok(!/go_|free_/.test(said[1]));
  dets = []; clear = OPEN; run(6000); dets = [flat('hole', 0.5, 0.95)]; run(3000); assert.equal(said[2], 'hole_near'); clear = { ...OPEN, center: 'near', right: 'near' };
  dets = []; run(2000); said.length = 0;
  e.setQuiet(false); run(1500); assert.equal(said[0], 'blocked_ahead+free_left');
  // "আমাকে পথ দেখাও": উত্তরেই বলা হয়ে গেছে, তাই সাথে সাথে আবার নয়; ৯ সেকেন্ড পরে মনে করানো
  e.setQuiet(true); run(1000); said.length = 0; e.setQuiet(false, true, now); e.noteSpoken(now); run(8000); assert.deepEqual(said, []); run(3000); assert.deepEqual(said, ['free_left']);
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
  // মোড় আর গলির বাক্যগুলোর ক্লিপ আসা পর্যন্ত সুবিধাটাই নিজে থেকে বন্ধ (js/where.js)
  const soon = (p) => p.soon && !have.has(p.file);
  for (const id in PHRASES) if (!soon(PHRASES[id])) for (const f of clips(id)) assert.ok(have.has(f), id + ': ' + f);
  const files = [...new Set(Object.values(PHRASES).filter((p) => !p.parts && !soon(p) && (!p.instead || have.has(p.file))).map((p) => p.file))].sort();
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
    ask_off: ['প্রশ্ন বন্ধ করো', 'এই সিস্টেমটি অফ করুন', 'এই প্রশ্নটা করা এখন বন্ধ করতে চাই', 'ভয়েস বন্ধ করো'], off_any: ['বন্ধ করো', 'এখন বন্ধ করো', 'অফ করো'], stop: ['অ্যাপ বন্ধ করো'],
  };
  for (const [want, qs] of Object.entries(T)) for (const q of qs) assert.equal(intentOf(q, true), want, q);
});
test('প্রশ্নের সময়: আগাবো?, বামে চাপব?, পথ দেখাও, বন্ধ করো (নানাভাবে বলা)', () => {
  const T = {
    ask_off: ['প্রশ্ন বন্ধ করো', 'প্রশ্ন করা বন্ধ করো', 'এই সিস্টেমটি অফ করুন', 'আর প্রশ্ন নাই', 'আর লাগবে না', 'প্রশ্ন শেষ', 'আর শুনতে হবে না', 'মাইক বন্ধ করো', 'প্রশ্ন অফ করো', 'এই অ্যাপের প্রশ্ন বন্ধ করো', 'এই প্রশ্নটা করা এখন বন্ধ করতে চাই আমি', 'ভয়েস বন্ধ করো'], off_any: ['বন্ধ করো', 'বন্ধ কর', 'এখন বন্ধ করো', 'অফ করো', 'আচ্ছা বন্ধ করো', 'ঠিক আছে এবার বন্ধ করো', 'থামো', 'বন্ধ হও', 'বন্ধ করে দাও', 'বন্ধ'],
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

// ---------- থামার পর আবার চলা (২৬ ডিসেম্বরের রাস্তার পরীক্ষা) ----------
const WALL = { left: 'near', center: 'near', right: 'near' };
const WALK = /^(walk_now|walk_foot|walk_car|scan_open|go_slow|left_open|right_open)$/;
// scene(t) → { dets, clear, pose }; বলা সব কথা: [{ t, ids }]
function walk(scene, ms, { fps = 6, busyMs = 1500 } = {}) {
  const said = []; let now = 0, busy = 0;
  const e = createEngine({ say: (x) => { const ids = [].concat(x); said.push({ t: now, ids }); busy = now + busyMs * ids.length; }, isBusy: () => now < busy, tick: () => {} });
  for (; now <= ms; now += 1000 / fps) { const s = scene(now); e.update(s.dets || [], now, s.clear || null, null, s.pose || null, s.doubt || null); }
  return { said, all: said.flatMap((s) => s.ids), at: (re) => said.filter((s) => s.ids.some((x) => re.test(x))).map((s) => s.t) };
}
test('থামার পর সামনে খুললে ২ সেকেন্ডের মধ্যে "এবার হাঁটুন", একবারই; আবার বাধা এলে আবার থামায়', () => {
  let r = walk((t) => ({ clear: t < 7000 ? { ...OPEN, center: 'near', left: 'near' } : OPEN }), 20000);
  assert.equal(r.at(WALK).length, 1, JSON.stringify(r.said)); assert.ok(r.at(WALK)[0] > 7000 && r.at(WALK)[0] <= 9000);
  r = walk((t) => ({ clear: t < 7000 || t > 12000 ? { ...OPEN, center: 'near', left: 'near' } : OPEN }), 15000);
  assert.ok(r.said.some((s) => s.t > 12000 && s.t < 13000 && /blocked_ahead|block_turn/.test(s.ids[0])), JSON.stringify(r.said));
});
test('তিন দিকেই বাধা: ফোন ঘোরাতে বলে; ঘোরানোর সময় খোলা দিক পেলে সেদিকে হাঁটতে বলে', () => {
  const r = walk((t) => ({ clear: t < 8000 ? WALL : OPEN }), 14000);
  assert.ok(r.said[0].ids.includes('block_turn')); assert.deepEqual(r.all.filter((x) => WALK.test(x)), ['scan_open']);
});
test('খোলা দিক এক ঝলক দেখে পেরিয়ে গেলে কম্পাস ধরে সেদিকে ফেরায়; একদম না পেলে মাঝেমাঝে মনে করায়, চুপ করে দাঁড় করিয়ে রাখে না', () => {
  // ২-৫ সেকেন্ডে ডানে ৯০°, ৫-১০-এ বামে −৬০° পর্যন্ত ঘোরে; ৪০°-৫৫° ডানে খোলা
  const head = (t) => (t < 2000 ? 0 : t < 5000 ? (t - 2000) * 0.03 : t < 10000 ? 90 - (t - 5000) * 0.03 : -60);
  const r = walk((t) => { const h = head(t); return { clear: h > 38 && h < 57 ? OPEN : WALL, pose: { heading: (h + 360) % 360, ok: true } }; }, 16000);
  // ৯০°-তে থাকতে খোলা দিকটা বামে, −৬০°-তে গেলে ডানে
  const back = r.said.filter((x) => /^scan_(left|right|open)$/.test(x.ids[0])); assert.ok(back.length, JSON.stringify(r.said));
  for (const x of back) if (x.ids[0] !== 'scan_open') assert.equal(x.ids[0], head(x.t) > 48 ? 'scan_left' : 'scan_right');
  const s = walk(() => ({ clear: WALL }), 90000);
  assert.ok(s.said.length >= 3 && s.said.length <= 6, JSON.stringify(s.said)); assert.ok(!s.all.some((x) => WALK.test(x)));
});
test('সামনে মানুষ সরে গেলে "এবার হাঁটুন"; এক-দুই ফ্রেমের ফাঁকে নয়', () => {
  const man = det('person', 0.5, 0.7, 0.98, 0.4);
  let r = walk((t) => (t < 5000 ? { dets: [man], clear: { ...OPEN, center: 'near' } } : { clear: OPEN }), 9000);
  assert.deepEqual(r.all.filter((x) => WALK.test(x)), ['walk_now']);
  let i = 0; r = walk(() => ({ clear: ++i % 8 < 2 ? OPEN : { ...OPEN, center: 'near', left: 'near' } }), 20000);
  assert.ok(!r.all.some((x) => WALK.test(x)), JSON.stringify(r.said));
});
test('গর্ত: ছবি থেকে সরে গেলেই "হাঁটুন" নয়; অন্য দিকে ঘুরলে বা ৮ সেকেন্ড পরে মাটি দেখে ধীরে', () => {
  const hole = flat('hole', 0.5, 0.92, 0.4, 0.2), sc = (turn) => (t) => ({ dets: t < 3000 ? [hole] : [], clear: OPEN, pose: { heading: t < 4000 ? 10 : 10 + turn, ok: true } });
  let r = walk(sc(0), 15000); assert.deepEqual(r.all.filter((x) => WALK.test(x)), ['walk_foot']); assert.ok(r.at(WALK)[0] >= 10500);
  r = walk(sc(60), 15000); assert.ok(r.at(WALK)[0] > 4000 && r.at(WALK)[0] < 7000);
});
test('"হাঁটুন" বলা হয় না: পথের মাপ না থাকলে, ফোন নিচু বা ঢাকা থাকলে, গাড়ি আসতে থাকলে', () => {
  const near = det('couch', 0.5, 0.6, 0.95, 0.3);
  assert.ok(!walk((t) => ({ dets: t < 4000 ? [near] : [], clear: null }), 12000).all.some((x) => WALK.test(x)));
  assert.ok(!walk((t) => ({ clear: t < 4000 ? WALL : OPEN, pose: { heading: null, ok: false } }), 12000).all.some((x) => WALK.test(x)));
  const bus = (t) => { const s = 0.42 / (9 - t / 1000); return det('bus', 0.5, Math.min(0.9, s), Math.min(1, 0.55 + s * 0.45), Math.min(0.9, s)); };
  const r = walk((t) => ({ dets: t < 3000 ? [near] : [bus(t)], clear: t < 3000 ? { ...OPEN, center: 'near' } : OPEN }), 8300);
  assert.ok(!r.said.some((s) => s.t > 6000 && WALK.test(s.ids[0])), JSON.stringify(r.said));
});

// ---------- মুখে বলে কাজ আর বাতি ----------
test('"কল করো", "লোকেশন পাঠাও", "মেসেজ পাঠাও", "বাতি জ্বালাও": আলাদা কাজ; আগের প্রশ্নগুলো ঠিক থাকে', () => {
  const T = {
    call: ['কল করো', 'এই নাম্বারে কল করো', 'মাকে কল করো', 'মাকে ফোন দাও', 'একটা ফোন দাও', 'যে নাম্বার সেট করা আছে সেই নাম্বারে কল করো', 'আমার ভাইকে ফোন করো'],
    location: ['আমার লোকেশনটা পাঠাও', 'আমার লোকেশন পাঠিয়ে দাও', 'লোকেশন পাঠান', 'আমার ঠিকানা পাঠাও'],
    message: ['মেসেজ পাঠাও', 'মাকে মেসেজ পাঠাও', 'ম্যাসেজটা পাঠিয়ে দাও', 'এসএমএস পাঠাও'],
    torch_on: ['বাতি জ্বালাও', 'টর্চ জ্বালাও', 'ফ্ল্যাশ লাইট চালু করো'], torch_off: ['বাতি বন্ধ করো', 'টর্চটা বন্ধ করো', 'লাইট নিভাও'],
    cancel: ['বাতিল', 'কল লাগবে না'],
    ask_off: ['প্রশ্ন বন্ধ করো', 'ভয়েস বন্ধ করো'], off_any: ['বন্ধ করো'], sos: ['সাহায্য করো'], find: ['আমার মোবাইল ফোন কোথায়'], center: ['সামনে কী আছে'],
  };
  for (const [want, qs] of Object.entries(T)) for (const q of qs) assert.equal(intentOf(q, true), want, q);
});
test('বাতি: অন্ধকারে জ্বলে, ৪০-৬০ সেকেন্ড একটানা আলো থাকলে নেভে, দপদপ করে না, আবার অন্ধকারে আবার জ্বলে', () => {
  const c = { module: undefined, $: () => ({}) }; vm.createContext(c); vm.runInContext(fs.readFileSync(`${root}/js/torch.js`, 'utf8') + ';this.T = Torch;', c);
  // world(t): বাতি ছাড়া আলো। lit: বাতি জ্বললে ছবির মাপ; রাস্তায় শুধু সামনের মাটি উজ্জ্বল হয়, দূর কালো থাকে
  const street = (v) => ({ mean: v + 60, low: v }), room = (v) => ({ mean: v + 150, low: v + 90 }), plain = (v) => ({ mean: v, low: v * 0.7 });
  const run = (world, ms, lit = street) => { const a = c.T.createAuto(), log = []; for (let t = 0; t <= ms; t += 1000) { const r = a.step(a.on ? lit(world(t)) : plain(world(t)), t); if (r) log.push([r, t / 1000]); } return log; };
  let log = run(() => 12, 600000); assert.equal(log.length, 1); assert.ok(log[0][0] === 'on' && log[0][1] <= 2);
  assert.deepEqual(run(() => 60, 60000), []);                                        // রাস্তার বাতি আছে: জ্বলে না
  log = run((t) => (t < 60000 ? 10 : 80), 180000);                                   // দোকানের আলোয় এলে (গড় ৮০, আগের সীমায় নিভত না)
  assert.deepEqual(log.map((x) => x[0]), ['on', 'off']); assert.ok(log[1][1] - 60 >= 40 && log[1][1] - 60 <= 60, String(log));
  log = run((t) => (t < 60000 || (t > 90000 && t < 97000) ? 10 : 80), 130000); assert.equal(log.length, 1); // আলো ৩০ সেকেন্ড থেকে চলে গেল: নেভে না
  log = run((t) => (t < 60000 || t % 9000 < 1000 ? 10 : 80), 115000); assert.equal(log.length, 2);          // মাঝে মাঝে এক পলক ছায়া: তবু নেভে
  log = run((t) => (Math.floor(t / 120000) % 2 ? 80 : 10), 480000); assert.deepEqual(log.map((x) => x[0]), ['on', 'off', 'on', 'off']); // প্রক্রিয়াটা চলতেই থাকে
  assert.deepEqual(run((t) => (t % 4000 < 1000 ? 20 : 60), 60000), []);              // ক্ষণিকের ছায়ায় জ্বলে না
  log = run(() => 12, 1800000, room); assert.ok(log.length <= 9, String(log));       // অন্ধকার ঘর: বাতির আলোতেই ঘর উজ্জ্বল; আধঘণ্টায় বড়জোর ৪ বার নিভিয়ে দেখা
});
test('ফোন কোন দিকে: খাড়া ধরে ডানে ঘোরালে দিক বাড়ে, সোজা নিচে তাকালে দিক নেই', () => {
  const src = fs.readFileSync(`${root}/js/watch.js`, 'utf8'), f = src.slice(src.indexOf('  function yawOf'), src.indexOf('  // iPhone-এ এই ঘটনা')), c = { Math }; vm.createContext(c); vm.runInContext(f + ';this.y = yawOf;', c);
  const near = (a, b) => Math.abs(((a - b + 540) % 360) - 180) < 0.01;
  assert.ok(near(c.y(0, 90, 0), 0)); assert.ok(near(c.y(270, 90, 0), 90)); assert.ok(near(c.y(270, 70, 0), 90)); assert.equal(c.y(0, 0, 0), null);
});

// ---------- মোড়, গলি, "কোন দিকে যাবেন?" ----------
test('মোড়ের কথা: পাশের গলি ছোট করে, ঘুরতেই হলে বা বড় মোড়ে "কোন দিকে যাবেন?"', () => {
  const src = fs.readFileSync(`${root}/js/where.js`, 'utf8'), c = {}; vm.createContext(c);
  vm.runInContext(src.slice(0, src.indexOf('const Where =')) + ';this.W = junctionWords; this.M = mustChoose;', c);
  const arm = (side, road) => ({ side, road }), J = (kind, through, ...arms) => ({ type: 'junction', kind, through, arms: [arm('behind', 'road'), ...arms] });
  const T = [
    [J(3, true, arm('left', 'lane'), arm('ahead', 'road')), ['way_left_lane'], false],
    [J(3, true, arm('right', 'main'), arm('ahead', 'road')), ['way_right_road'], false],
    [J(3, false, arm('right', 'road'), arm('left', 'lane')), ['junction_3', 'way_both'], true],
    [J(4, true, arm('right', 'road'), arm('left', 'road'), arm('ahead', 'road')), ['junction_4'], true],
    [{ ...J(5, null), signal: true }, ['junction_many', 'signal_near'], true],
    [{ type: 'overbridge', side: 'left' }, ['bridge_left'], false],
  ];
  for (const [ev, want, choose] of T) { assert.deepEqual([...c.W(ev)], want); assert.equal(c.M(ev), choose); for (const id of want) assert.ok(PHRASES[id], id); }
  // মোড় বা পারাপারের কোনো কথায় "পার হোন" বা "নিরাপদ" নেই
  for (const id in PHRASES) if (/^(junction_|way_|bridge_|signal_|zebra_|which_|where_|look_)/.test(id)) assert.ok(!/পার হোন|নিরাপদ|পিছ/.test(PHRASES[id].text), id);
});
test('"আমি কোথায়", "ডানে যেতে চাই": আলাদা কাজ, আর "ডানে যাব?" আগের মতোই', () => {
  const T = { zebra: ['সামনে জেব্রা ক্রসিং আছে', 'জেব্রা ক্রসিং কোথায়'], where: ['আমি কোথায় আছি', 'আমি এখন কোথায়', 'সামনে কি মোড় আছে', 'বামে গলি আছে', 'ওভারব্রিজ কোথায়'], turn_right: ['আমি ডানে যেতে চাই', 'ডানের গলিতে যাব'], turn_left: ['আমি বামে যেতে চাই', 'বামে মোড় নিব'],
    go_right: ['ডানে যাব', 'ডানে চাপব'], go_left: ['বামে যাব'], right: ['ডানে কী আছে'], location: ['আমার লোকেশন পাঠাও'], footpath: ['ফুটপাত কোথায়'], find: ['ডাস্টবিন কোথায়'] };
  for (const [want, qs] of Object.entries(T)) for (const q of qs) assert.equal(intentOf(q, true), want, q);
});

// ---------- ভাঙা রাস্তা আর স্তূপ (মাটির বিপদের মাথা) ----------
test('ঘরগুলো থেকে বাক্স: পাশাপাশি ঘর মিলে একটা, একলা এক ঘর বাদ, জেব্রা আলাদা', () => {
  const cl = ['hole', 'broken', 'heap', 'zebra'], raw = new Float32Array(22 * 16 * 4), set = (k, y, x, v) => { raw[(y * 16 + x) * 4 + k] = v; };
  for (let y = 16; y < 20; y++) for (let x = 5; x < 11; x++) set(1, y, x, 0.85);
  set(0, 10, 3, 0.95); set(2, 5, 1, 0.8); set(2, 6, 2, 0.75);
  const r = [...ctx.X.groundBoxes(raw, cl)];
  assert.deepEqual(r.map((d) => d.cls), ['broken', 'heap']);
  const b = r[0].box; assert.deepEqual([b.x1, b.x2, b.y1, b.y2].map((v) => +v.toFixed(3)), [5 / 16, 11 / 16, 16 / 22, 20 / 22].map((v) => +v.toFixed(3)));
});
test('ভাঙা রাস্তা সামনে, বাম খোলা: নাম আর দিক; পাশ কাটালে অল্পেই "এবার হাঁটুন"', () => {
  const D = (x1, x2) => ({ cls: 'broken', score: 0.8, box: { x1, y1: 0.7, x2, y2: 0.95 } });
  const free = { left: 'none', center: 'none', right: 'none' };
  const r = walk((t) => ({ dets: t < 4000 ? [D(0.36, 0.98)] : [], clear: free }), 12000);
  assert.deepEqual([...r.said[0].ids], ['broken_near', 'free_left']);
  assert.equal(r.at(WALK).length, 1, JSON.stringify(r.said)); assert.ok(r.at(WALK)[0] > 6000 && r.at(WALK)[0] < 9500, JSON.stringify(r.said));
});
test('পুরো রাস্তাই ভাঙা: আটকে রাখা নয়, "মাটি দেখে ধীরে এগোন"; বারবার একই কথা নয়', () => {
  const free = { left: 'none', center: 'none', right: 'none' };
  const r = walk(() => ({ dets: [{ cls: 'broken', score: 0.8, box: { x1: 0.02, y1: 0.7, x2: 0.98, y2: 0.95 } }], clear: free }), 30000);
  assert.equal(r.said[0].ids[1], 'go_rough'); assert.match(r.said[0].ids[0], /^broken_/); assert.ok(r.said.length <= 3, JSON.stringify(r.said)); assert.ok(!r.all.some((x) => /scan_|go_left|go_right|free_/.test(x)));
});
test('গর্তের সন্দেহ থাকলে "হাঁটুন" নয়; চুপ করে দাঁড় করিয়েও রাখে না, অন্য দিক দেখতে বলে; সন্দেহ কাটলে তবেই হাঁটতে বলে', () => {
  const free = { left: 'none', center: 'none', right: 'none' };
  const r = walk((t) => ({ clear: t < 5000 ? WALL : free, doubt: { hole: t > 5000 && t < 20000 ? 0.35 : 0.02, rough: 0.1 } }), 27000);
  assert.ok(r.at(WALK).length === 1 && r.at(WALK)[0] > 20000, JSON.stringify(r.said));
  assert.ok(r.at(/^(scan_|free_(left|right))/).some((t) => t > 5000 && t < 20000), JSON.stringify(r.said));
  // শুরুতেও "সোজা এগোন" নয়
  assert.deepEqual(walk(() => ({ clear: free, doubt: { hole: 0.3, rough: 0 } }), 12000).all, []);
});
test('রাস্তা ভাঙা মনে হলে "সোজা এগোন"-এর বদলে ধীরে এগোতে বলে', () => {
  const free = { left: 'none', center: 'none', right: 'none' }, first = (rough) => walk(() => ({ clear: free, doubt: { hole: 0, rough } }), 6000).all;
  assert.deepEqual(first(0.05), ['go_ahead']); assert.deepEqual(first(0.5), ['cut_slow']); assert.deepEqual(first(0.8), ['cut_slow']); // শুধু আভাস: "রাস্তাটা ভাঙা" বলা নয়, নরম কথা
});
test('মাটির সন্দেহ শুধু মাঝের ভাগের কাছের অংশ থেকে, আর এক ঘরের ঝলক নয়', () => {
  const cl = ['hole', 'broken'], raw = new Float32Array(22 * 16 * 2), set = (k, y, x, v) => { raw[(y * 16 + x) * 2 + k] = v; };
  set(0, 15, 7, 0.9); set(0, 3, 7, 0.9); set(0, 15, 1, 0.9); set(1, 18, 6, 0.6); set(1, 18, 7, 0.7);
  const d = ctx.X.groundDoubt(raw, cl); assert.equal(d.hole, 0); assert.ok(Math.abs(d.rough - 0.6) < 1e-6);
});
test('"গর্তটা আর দেখছি না" শুধু গর্তের পরে; সিঁড়ির পরে শুধু ধীরে এগোতে বলে', () => {
  const free = { left: 'none', center: 'none', right: 'none' }, D = (cls) => ({ cls, score: 0.9, box: { x1: 0.1, y1: 0.6, x2: 0.9, y2: 0.98 } });
  const after = (cls) => walk((t) => ({ dets: t < 6000 ? [D(cls)] : [], clear: t < 6000 ? WALL : free }), 22000).all;
  assert.ok(after('hole').includes('walk_foot'), String(after('hole')));
  const s = after('stairs'); assert.ok(s.includes('cut_slow') && !s.includes('walk_foot'), String(s));
});

// ---------- রিকশা, ভ্যান, ইজিবাইককে "বাস বা ট্রাক" নয় ----------
test('ছোট গাড়িকে বাস বা ট্রাক বলে না: সন্দেহ থাকলে শুধু "গাড়ি"', () => {
  const o = (cls, score, x1 = 0.2, x2 = 0.8) => ({ cls, score, box: { x1, y1: 0.3, x2, y2: 0.9 } }), names = (s, g) => mergeDets(s, g).map((d) => d.cls);
  assert.deepEqual(names([o('rickshaw', 0.2)], [o('bus', 0.9)]).filter((c) => c !== 'rickshaw'), ['car']);   // একটু রিকশা মনে হলেও আর "বাস" নয়
  assert.deepEqual(names([o('van', 0.6)], [o('truck', 0.7)]), ['van']);                                        // ভ্যান নিশ্চিত: ভ্যান
  assert.deepEqual(names([], [o('truck', 0.5)]), ['car']); assert.deepEqual(names([], [o('train', 0.8)]), ['car']);
  assert.deepEqual(names([], [o('bus', 0.8)]), ['bus']);                                                       // সত্যিকারের বাস বাসই
  assert.ok(names([o('bus', 0.3)], [o('bus', 0.5)]).includes('bus'));                                          // দুই মডেলই বাস বলছে
  assert.deepEqual(names([o('rickshaw', 0.2, 0.0, 0.1)], [o('bus', 0.9, 0.4, 1)]).filter((c) => c !== 'rickshaw'), ['bus']); // রিকশাটা অন্য জায়গায়
});
// ---------- দেয়াল আর গলি (js/path.js) ----------
// উপর থেকে দেখা দৃশ্য → মডেলের মতো কাঁচা উত্তর। wallL/wallR: পাশের দেয়াল কত মিটার দূরে, front: সামনে কত দূরে বন্ধ (left/right কিনারাসহ)
const LIM = [1, 1.4, 1.8, 2.3, 3, 4, 5, 7];
function street(o) { return pathLanes(street.raw(o), LIM); }
street.raw = ({ wallL = null, wallR = null, front = null, from = -9, to = 9 }) => {
  const raw = [];
  for (let k = 0; k < 16; k++) {
    const t = ((k + 0.5) / 16 * 2 - 1) * 0.5; let d = 9;
    if (wallL !== null && t < 0) d = Math.min(d, wallL / -t);
    if (wallR !== null && t > 0) d = Math.min(d, wallR / t);
    if (front !== null && front * t >= from && front * t <= to) d = Math.min(d, front);
    for (const l of LIM) raw.push(d <= l ? 0.93 : 0.06);
  }
  return raw;
};
test('গলি: দুপাশে দেয়াল, মাঝখান খোলা → একবার "দুই পাশে বাধা" + "মাঝখান দিয়ে", "সামনে বাধা" নয়', () => {
  for (const w of [0.7, 0.9, 1.2]) {
    const c = street({ wallL: w, wallR: w });
    assert.equal(c.center, 'none', `দেয়াল ${w}`); assert.ok(c.lane, `দেয়াল ${w}`);
    const r = play(() => ({ clear: c, scene: 0 }), 40000);
    assert.deepEqual(Array.from(r.said[0].ids), ['block_lr']);
    assert.equal(r.all.filter((x) => x === 'block_lr').length, 1);
    assert.ok(!r.all.some((x) => /block(ed|_turn|_c)|stop|scan|go_left|go_right|free_(left|right)|no_way/.test(x)), r.all.join());
  }
});
test('গলির মাঝে বাধা: দেয়ালের দিকে কখনো পাঠায় না, থামতে বলে', () => {
  const c = street({ wallL: 0.8, wallR: 0.8, front: 1.3 });
  assert.equal(c.center, 'near'); assert.ok(!c.pass.left && !c.pass.right);
  const r = play(() => ({ clear: c, scene: 0 }), 40000);
  assert.equal(r.ids[0], 'block_turn');
  assert.ok(!r.all.some((x) => /^(go_left|go_right|go_middle|free_\w+|block_c.|block_lr)$/.test(x)), r.all.join());
});
test('সামনে বন্ধ, এক পাশে দেয়াল: শুধু অন্য পাশে', () => {
  for (const [side, scene] of [['left', { wallR: 0.75, front: 1.4, from: -0.3 }], ['right', { wallL: 0.75, front: 1.4, to: 0.3 }]]) {
    const o = side === 'left' ? 'right' : 'left', r = play(() => ({ clear: street(scene), scene: 0 }), 20000);
    assert.ok(r.all.includes('free_' + side), r.all.join()); assert.ok(!r.all.some((x) => x === 'go_' + o || x === 'free_' + o || x === (o === 'left' ? 'block_cr' : 'block_cl')), r.all.join());
  }
});
test('পাশের দেয়াল কাছে না দেখালেও (আগের ভুল) সেদিকে নয়', () => {
  // দেয়াল আড়াআড়ি ১ মিটার দূরে: পুরনো মাপে ডান ভাগ "খোলা", অথচ এক পা সরলেই দেয়াল
  const c = street({ wallR: 1, front: 1.6, from: -0.35 });
  assert.ok(!c.pass.right); assert.ok(c.pass.left);
  const r = play(() => ({ dets: [det('person', 0.5, 0.6, 0.95, 0.3)], clear: c, scene: 0 }), 12000);
  assert.ok(!r.all.some((x) => /^(go_right|free_right|block_cl)$/.test(x)), r.all.join());
  assert.equal(r.e.checkSide('right', 12000).includes('go_right'), false);
});
test('সামনে বন্ধ কিন্তু একটু ঘুরলেই ফাঁকা: সেদিকে ঘুরতে বলে', () => {
  // গলিতে ফোন বাঁকা ধরা: ফাঁকাটা বাঁ দিকে
  const raw = []; for (let k = 0; k < 16; k++) { const d = [3.2, 3.6, 5, 9, 9, 9, 5, 3.4, 2.4, 1.7, 1.4, 1.2, 1, 0.9, 0.9, 0.8][k]; for (const l of LIM) raw.push(d <= l ? 0.93 : 0.06); }
  const c = pathLanes(raw, LIM);
  assert.equal(c.pass.right, false); assert.ok(c.turn <= -8, String(c.turn));
  const r = play(() => ({ clear: c, scene: 0 }), 5000);
  assert.ok(r.all.some((x) => x === 'scan_left' || x === 'free_left'), r.all.join()); assert.ok(!r.all.some((x) => /right/.test(x)), r.all.join());
});
test('খোলা রাস্তা: গলি নয়, চুপ', () => {
  const c = street({});
  assert.ok(!c.lane && c.center === 'none' && c.pass.left && c.pass.right);
  assert.ok(!play(() => ({ clear: c, scene: 0 }), 20000).all.some((x) => /sides_both|blocked|stop/.test(x)));
});
// ---------- সামনের দেয়াল: খোলা মাটি না দেখলে হাঁটতে বলা নয় ----------
// base(x): ওই কলামে ছবির নিচ থেকে কত ঘর খোলা মাটি (০ = মাটি নেই, দেয়াল পুরো ছবি জুড়ে)
const floorAt = (base) => (y, x) => (y >= 22 - base(x) ? 0.9 : 0.05);
const GO = /^(go_|walk_|scan_open|left_now|right_now|middle_now|cut_slow|none_center|free_|left_open|right_open|gone_far|block_c|block_lr|crowd_|came_near)/;
function seenStreet(scene, base) {
  const raw = street.raw(scene); return pathLanes(raw, LIM, groundSeen(floorAt(base)));
}
test('খোলা মাটির মাপ: পুরো মাটি yes, একদম নেই no, সামান্য থাকলে some; নিচের পা বা ছড়ি ধরা হয় না', () => {
  const v = (f) => { const g = groundSeen(floorAt(f)); return [g.left, g.center, g.right].join(); };
  assert.equal(v(() => 10), 'yes,yes,yes'); assert.equal(v(() => 0), 'no,no,no'); assert.equal(v(() => 2), 'some,some,some');
  assert.equal(v((x) => (x < 8 ? 9 : 0)).split(',')[0], 'yes'); assert.equal(v((x) => (x < 8 ? 9 : 0)).split(',')[2], 'no');
  assert.equal(groundSeen((y, x) => (y >= 20 && x > 5 && x < 9 ? 0.1 : y > 10 ? 0.9 : 0)).center, 'yes');
});
test('পুরো পর্দা জুড়ে দেয়াল: মাপ "খোলা" বললেও থামতে বলে, একবারও এগোতে নয়', () => {
  const c = seenStreet({}, () => 0);          // দূরত্বের মাপ ভুল করে সব খোলা বলছে
  assert.equal(c.center, 'near'); assert.ok(!c.pass.left && !c.pass.right && !c.lane);
  for (const scene of [0, 0.9]) {
    const r = play(() => ({ clear: c, scene }), 40000);
    assert.ok(/blocked_ahead|block_turn/.test(r.ids[0]), r.all.join()); assert.ok(!r.all.some((x) => GO.test(x)), r.all.join());
    assert.ok(r.said[0].t <= 1500, 'দেরি ' + r.said[0].t);
    for (const q of [r.e.guide(40000), r.e.query('center', 40000), r.e.advise(40000), r.e.checkSide('left', 40000), r.e.checkSide('right', 40000)]) assert.ok(!q.some((x) => GO.test(x)), q.join());
  }
});
test('মাটি একটুখানি দেখা যায়: হাঁটতে বলে না, প্রশ্নেও না; মাটি খুলে গেলে বলে', () => {
  const half = seenStreet({}, () => 2), open = seenStreet({}, () => 10);
  const r = play(() => ({ clear: half, scene: 0 }), 20000);
  assert.ok(!r.all.some((x) => GO.test(x)), r.all.join()); assert.deepEqual(Array.from(r.e.guide(20000)), ['scan_ask']);
  const b = play((t) => ({ clear: t < 8000 ? seenStreet({}, () => 0) : t < 14000 ? half : open, scene: 0 }), 26000);
  const go = b.said.filter((x) => Array.from(x.ids).some((i) => GO.test(i)));
  assert.ok(go.length >= 1 && go[0].t >= 14000, JSON.stringify(b.said));
});
test('সামনে বন্ধ, পাশে মাটি দেখা যায় না: সেদিকে পাঠায় না', () => {
  const c = seenStreet({ front: 1.4, from: -0.3, to: 0.3 }, (x) => (x < 8 ? 10 : 0));
  assert.ok(c.pass.left && !c.pass.right);
});
test('মাটিতে কী আছে নিশ্চিত না হলেও চুপ নয়: শুধু "বাধা", একবার; এক ঝলকের ভুলে চুপ', () => {
  const free = { left: 'none', center: 'none', right: 'none' };
  for (const d of [{ hole: 0.4, rough: 0, heap: 0, low: 0.7 }, { hole: 0, rough: 0, heap: 0.6, low: 0.7 }]) {
    const all = walk((t) => ({ clear: free, doubt: t > 3000 ? d : { hole: 0, rough: 0, heap: 0, low: 0 } }), 9000).all;
    assert.equal(all.filter((x) => x === 'obstacle_mid').length, 1, all.join()); assert.ok(!all.some((x) => /hole|heap/.test(x)), all.join());
  }
  const near = walk((t) => ({ clear: free, doubt: { hole: t > 3000 ? 0.45 : 0, rough: 0, heap: 0, low: 0.95 } }), 9000).all;
  assert.ok(near.includes('blocked_ahead'), near.join());
  const blink = walk((t) => ({ clear: free, doubt: { hole: Math.round(t / 200) % 10 === 0 ? 0.5 : 0, rough: 0, heap: 0, low: 0.7 } }), 20000).all;
  assert.ok(!blink.some((x) => /obstacle|blocked/.test(x)), blink.join());
});
test('পাশের মাটিতে গর্তের সন্দেহ থাকলে সেদিকে পাঠায় না', () => {
  const sides = (l, r) => ({ left: { hole: l, heap: 0 }, right: { hole: r, heap: 0 } });
  const go = (l, r) => walk(() => ({ clear: { left: 'none', center: 'near', right: 'none' }, doubt: { hole: 0, rough: 0, heap: 0, low: 0, sides: sides(l, r) } }), 8000).all;
  const L = /^(go|free)_left$|^block_cr$/, R = /^(go|free)_right$|^block_cl$/;
  assert.ok(go(0.5, 0).some((x) => R.test(x))); assert.ok(!go(0.5, 0).some((x) => L.test(x)));
  assert.ok(go(0, 0.5).some((x) => L.test(x))); assert.ok(!go(0, 0.5).some((x) => R.test(x)));
});
test('রাতের রাস্তাকে ঘর ভাবলেও খুব নিশ্চিত গর্ত চাপা পড়ে না, নাম ছাড়া "বাধা" বলে', () => {
  const hole = (score) => ({ cls: 'hole', score, box: { x1: 0.35, y1: 0.75, x2: 0.65, y2: 0.95 } }), free = { left: 'none', center: 'none', right: 'none' };
  const all = play(() => ({ dets: [hole(0.8)], clear: free, scene: 0.9 }), 6000).ids;
  assert.ok(all.includes('blocked_ahead'), all.join()); assert.ok(!all.some((x) => /hole/.test(x)));
  assert.deepEqual(play(() => ({ dets: [hole(0.4)], clear: free, scene: 0.9 }), 6000).ids.filter((x) => /blocked|obstacle|hole/.test(x)), []);
});
test('পাশ ধরে লম্বা গর্ত "খোলা ড্রেন"; ছোট গর্ত "গর্ত"-ই; ড্রেনের দিকে কখনো পাঠায় না', () => {
  const free = { left: 'none', center: 'none', right: 'none' };
  const see = (x1, x2, y1, y2) => play(() => ({ dets: [{ cls: 'hole', score: 0.8, box: { x1, x2, y1, y2 } }], clear: free }), 6000).all;
  for (const [d, o, x] of [['left', 'right', 0], ['right', 'left', 0.78]]) {
    const long = see(x, x + 0.22, 0.5, 0.98), small = see(x, x + 0.22, 0.82, 0.96);
    assert.ok(long.includes('drain_' + d), long.join()); assert.ok(!long.includes('go_' + d), long.join()); assert.ok(!long.some((i) => i.startsWith('hole_')), long.join());
    assert.ok(!small.some((i) => i.startsWith('drain')), small.join());
  }
  assert.ok(!see(0.35, 0.65, 0.5, 0.98).some((i) => i.startsWith('drain')));
});
test('সামনে দূরে কিছু দেখলে "চেনা বাধা নেই" বলে না: কী আছে, তারপর "দেখে সোজা এগোন"', () => {
  const free = { left: 'none', center: 'none', right: 'none' };
  const far = play(() => ({ dets: [det('car', 0.5, 0.16, 0.6, 0.2)], clear: free }), 6000);
  assert.deepEqual([...far.said[0].ids], ['car_far']); assert.ok(!far.all.includes('go_ahead'));
  assert.deepEqual([...far.e.advise(6000)], ['car_far', 'go_on']);
  assert.ok(play(() => ({ dets: [], clear: free }), 6000).all.includes('go_ahead'));
});
test('সাহায্যের পর্দা খোলা থাকলে সাধারণ বাধার কথা নয়, বিপদ তবু বলে; বন্ধ হলে আবার বলে', () => {
  const said = []; const e = createEngine({ say: (x, o = {}) => said.push({ ids: [].concat(x), ...o }), isBusy: () => false, tick() {} });
  const free = { left: 'none', center: 'none', right: 'none' }, wall = { left: 'near', center: 'near', right: 'near' };
  let now = 0; const run = (dets, clear, ms) => { for (const end = now + ms; now < end; now += 160) e.update(dets, now, clear); };
  e.setHold(true); run([], wall, 6000); assert.deepEqual(said.filter((s) => !s.danger).flatMap((s) => s.ids), []);
  run([det('car', 0.5, 0.55, 0.95, 0.6)], free, 2000); assert.ok(said.some((s) => s.danger && s.ids[0] === 'car_near'));
  run([], free, 6000); const n = said.length; e.setHold(false); run([], wall, 4000); assert.ok(said.length > n && said.slice(n).some((s) => s.ids[0] === 'block_turn'));
});

test('ভয়েস আর লাইট: শুধু "বন্ধ করো" আলাদা, বাকিগুলো স্পষ্ট', () => {
  const T = { voice_on: ['ভয়েস চালু করো', 'ভয়েস অপশনটা চালু করো', 'ভয়েস অন করো', 'মাইক চালু করো'], ask_off: ['ভয়েস বন্ধ করো', 'ফয়েজ বন্ধ করো', 'ভয়েস অফ করো'],
    torch_off: ['লাইট বন্ধ করো', 'লাইট অফ করো', 'লাইটটা বন্ধ করো'], torch_on: ['লাইট জ্বালাও', 'আবার লাইট জ্বালাও', 'লাইট চালু করো', 'লাইট জালিয়ে দিলাম', 'লাইট জালাও', 'লাইট জলাও', 'লাইট জ্বেলে দাও', 'লাইক জ্বালাও', 'বাতিটা জ্বালিয়ে দাও'], off_any: ['বন্ধ করো', 'বন্ধ করে দাও'] };
  for (const [want, qs] of Object.entries(T)) for (const q of qs) assert.equal(intentOf(q, true), want, q);
  assert.equal(ctx.X.whichOff('লাইট'), 'torch_off'); assert.equal(ctx.X.whichOff('ভয়েস'), 'ask_off'); assert.equal(ctx.X.whichOff('কিছু না'), null);
});

test('হাত ছাড়া শোনা: শুধু কয়েকটা কথায় কাজ, আশপাশের কথায় নয়', () => {
  for (const [q, want] of Object.entries({ 'ভয়েস চালু করো': 'voice_on', 'লাইট বন্ধ করো': 'torch_off', 'এটা কত টাকার নোট': 'money' })) assert.equal(ctx.X.wakeIntent(q), want, q);
  for (const q of ['সামনে কী আছে', 'সাহায্য করেন ভাই', 'ভাড়া কত টাকা', 'বন্ধ করো', 'অ্যাপ বন্ধ করো', 'মাকে কল করো', 'লোকেশন পাঠাও', 'ভাই সামনে যান', 'দোকান বন্ধ']) assert.equal(ctx.X.wakeIntent(q), null, q);
});

test('টর্চ: মুখে নেভালে অন্ধকারেও নিজে থেকে আর জ্বলে না, আলো দেখলে তবেই আবার স্বাভাবিক', () => {
  const c = { module: undefined, $: () => ({}) }; vm.createContext(c); vm.runInContext(fs.readFileSync(`${root}/js/torch.js`, 'utf8') + ';this.T = Torch;', c);
  const a = c.T.createAuto(), dark = { mean: 10, low: 5 }, day = { mean: 130, low: 90 }; let t = 0;
  const go = (l, s) => { const out = []; for (let i = 0; i < s; i++) { t += 1000; const r = a.step(l, t); if (r) out.push(r); } return out; };
  assert.deepEqual(go(dark, 5), ['on']);
  a.force(false, t); assert.deepEqual(go(dark, 120), []);          // ২ মিনিট অন্ধকারেও নেভানো থাকে
  assert.deepEqual(go(day, 12), []); assert.deepEqual(go(dark, 5), ['on']);
});

test('টর্চ: পরপর অনেকবার, মাঝে মাঝে ক্যামেরা না মানলেও শেষ হুকুমটাই থাকে', async () => {
  let real = false, n = 0;
  const track = { readyState: 'live', getCapabilities: () => (n > 4 ? {} : { torch: true }), applyConstraints: async (q) => { if (++n % 3 === 0) throw new Error('busy'); real = q.advanced[0].torch; } };
  const c = { module: undefined, $: () => ({ srcObject: { getVideoTracks: () => [track] } }), setTimeout: (f) => setTimeout(f, 0) }; vm.createContext(c);
  vm.runInContext(fs.readFileSync(`${root}/js/torch.js`, 'utf8') + ';this.T = Torch;', c);
  for (let i = 0; i < 12; i++) { const on = i % 2 === 0; assert.equal(await c.T.set(on), true); assert.equal(real, on, `বার ${i}`); }
  c.T.set(true); await c.T.set(false); assert.equal(real, false);   // একসাথে দুটো হুকুম
});

test('নোট: দুটো মডেল একমত না হলে টাকার কথা বলে না', () => {
  const b = { x1: 0.2, y1: 0.3, x2: 0.8, y2: 0.6 }, d = (cls, score) => [[{ cls, score, box: b }]];
  const read = (looks, names, n = 8) => { const r = createNoteReader(undefined, true); let out = null, k = 0; while (k < n && !(out = r.add(looks, names))) k++; return [out, k + 1]; };
  assert.deepEqual(read(d('50', 0.95), [{ 50: 0.9, 10: 0.05, none: 0.02 }]), ['50', 2]);
  assert.equal(read(d('10', 0.9), [{ 50: 0.7, 10: 0.2, none: 0.02 }])[0], null);       // একটা বলছে ১০, অন্যটা হয়তো ৫০
  assert.equal(read(d('10', 0.9), [{ 50: 0.9, 10: 0.05, none: 0.02 }], 4)[0], null);   // কয়েকটা ছবিতে মতভেদ: তাড়াহুড়ো নয়
  const pink = read(d('10', 0.65), [{ 50: 0.95, 10: 0.02, none: 0.01 }]); assert.equal(pink[0], '50'); assert.ok(pink[1] >= 3);   // রাস্তায় পাওয়া ভুল: গোলাপি ৫০-কে ১০
  assert.equal(read(d('10', 0.65), [{ 50: 0.6, none: 0.35 }], 18)[0], null);           // অনেকক্ষণ দেখলেও আধা-নিশ্চিত প্রমাণ জমে ভুল হয় না
  assert.equal(read(d('10', 0.9), [{ none: 0.9, 10: 0.05 }])[0], null);                // দ্বিতীয়টার মতে নোটই নয়
});

test('গাড়ির নাম: অটো "বাস বা ট্রাক" হয় না, অল্প নিশ্চিত অটো কাছ থেকে দেখে ধরা পড়ে', () => {
  const box = { x1: 0.1, y1: 0.1, x2: 0.9, y2: 0.9 }, V = () => ctx.X.createVehicleNamer();
  const run = (dets, p, n = 3) => { const v = V(); let out; for (let i = 0; i < n; i++) { const s = v.single(dets.map((x) => ({ ...x, box }))), k = v.pick(s, 480, 640); v.learn(k, k.map(() => p), i * 200); out = v.apply(s); } return out; };
  const P = (q) => ({ rickshaw: 0, auto: 0, cng: 0, van: 0, bus: 0, truck: 0, car: 0, motorcycle: 0, bicycle: 0, person: 0, other: 0, ...q });
  let r = run([{ cls: 'truck', score: 0.85 }], P({ auto: 0.8, truck: 0.1 })); assert.equal(r[0].cls, 'auto');
  r = run([{ cls: 'car', score: 0.3 }, { cls: 'motorcycle', score: 0.28 }], P({ auto: 0.9 })); assert.equal(r.length, 1); assert.equal(r[0].cls, 'auto'); assert.ok(r[0].score > 0.7);
  r = run([{ cls: 'car', score: 0.7 }], P({ bus: 0.5, truck: 0.35, car: 0.1 })); assert.equal(r[0].cls, 'bus');
  r = run([{ cls: 'bus', score: 0.7 }], P({ bus: 0.35, car: 0.3, auto: 0.1, other: 0.2 })); assert.equal(r[0].cls, 'car');   // নিশ্চিত নয়: শুধু "গাড়ি"
  r = run([{ cls: 'motorcycle', score: 0.4 }], P({ other: 0.9 })); assert.equal(r[0].cls, 'obstacle');
});
test('ধাপ চেনা: পথ জুড়ে আড়াআড়ি দাগ হলে তবেই, পাশ বরাবর লম্বা কিনারা নয়', () => {
  const grid = (f) => (y, x, k) => f(y, x, k) || 0, stepBox = ctx.X.stepBox;
  const line = (k1, k2) => grid((y, x, k) => (Math.abs(y - 16) <= 0 && x >= 2 && x < 14 ? [0.8, k1, k2][k] : 0.02));
  assert.equal(stepBox(line(0.7, 0.1)).cls, 'step_up'); assert.equal(stepBox(line(0.1, 0.7)).cls, 'step_down');
  assert.equal(stepBox(line(0.4, 0.35)).cls, 'step'); assert.equal(stepBox(line(0.1, 0.1)).cls, 'step');
  const b = stepBox(line(0.7, 0.1)).box; assert.ok(b.y2 > 0.7 && b.y2 < 0.8 && b.x1 <= 0.25 && b.x2 >= 0.75);
  assert.equal(stepBox(grid((y, x, k) => (k === 0 && y === 21 - Math.round((x - 2) * 1.4) ? 0.9 : 0))), null); // তেরছা, পাশ বরাবর
  assert.equal(stepBox(grid((y, x, k) => (k === 0 && y === 16 && x < 7 ? 0.9 : 0))), null);                   // পথের এক পাশে শুধু
  assert.equal(stepBox(grid((y, x, k) => (k === 0 && y === 8 ? 0.9 : 0))), null);                             // অনেক দূরে
});
test('ধাপের কথা: একবার, থামতে বলে না; ওঠা না নামা স্পষ্ট না হলে শুধু "ধাপ"', () => {
  const B = { x1: 0.2, x2: 0.85, y1: 0.68, y2: 0.77 }, st = (cls) => ({ cls, score: 0.8, box: B }), N = 'none', O = { left: N, center: N, right: N };
  const go = (f, ms = 6000) => play((t) => ({ dets: t > 1500 ? f(t) : [], clear: O }), ms);
  const up = go(() => [st('step_up')]); assert.equal(up.all.filter((x) => x === 'step_up').length, 1, up.all.join()); assert.ok(!up.all.some((x) => /block|stop|scan/.test(x)), up.all.join());
  let i = 0; const any = go(() => [st(i++ % 2 ? 'step_up' : 'step_down')]); assert.ok(any.all.includes('step_any') && !any.all.includes('step_up') && !any.all.includes('step_down'), any.all.join());
  let j = 0; const blip = go(() => (++j % 12 === 0 ? [st('step_up')] : [])); assert.ok(!blip.all.some((x) => /^step/.test(x)), blip.all.join());
  assert.ok([...up.e.query('center')].includes('step_up'));
});
test('প্রশ্নে সামনে সমান দেয়াল হলে "সামনে দেয়াল"; গর্ত বা চেনা জিনিস থাকলে নয়', () => {
  const C = { left: 'near', center: 'near', right: 'near', flat: true, pass: { left: false, right: false }, walls: { left: true, right: true } };
  assert.equal([...play(() => ({ dets: [], clear: C }), 3000).e.query('center')][0], 'wall_ahead');
  assert.notEqual([...play(() => ({ dets: [], clear: { ...C, flat: false } }), 3000).e.query('center')][0], 'wall_ahead');
  assert.ok(![...play(() => ({ dets: [det('hole', 0.5, 0.2, 0.9, 0.3)], clear: C }), 3000).e.query('center')].includes('wall_ahead'));
});
