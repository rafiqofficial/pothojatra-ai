// ইঞ্জিন আর প্রশ্ন-বোঝার পরীক্ষা (ক্যামেরা ছাড়া, সাজানো বাক্স দিয়ে)। চালানো: node --test tests/*.test.js*.test.js
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..');
const ctx = { module: undefined }; vm.createContext(ctx);
for (const f of ['phrases', 'clips', 'engine', 'intents']) vm.runInContext(fs.readFileSync(`${root}/js/${f}.js`, 'utf8'), ctx);
vm.runInContext('this.X = { PHRASES, CLIPS, createEngine, zoneWithSlack, timeToReach, intentOf, COCO_BN };', ctx);
const { PHRASES, CLIPS, createEngine, zoneWithSlack, timeToReach, intentOf } = ctx.X;

const box = (cx, h, bottom, w = h * 0.6) => ({ x1: cx - w / 2, x2: cx + w / 2, y1: bottom - h, y2: bottom });
const det = (cls, cx, h, bottom, w) => ({ cls, score: 0.8, box: box(cx, h, bottom, w) });
// scene(t) → সনাক্তকরণ; fps হারে চালিয়ে বলা কথা ফেরত
function play(scene, ms, { fps = 6, verbosity = 'normal', busyMs = 1600 } = {}) {
  const said = []; let now = 0, busy = 0, ticks = 0;
  const e = createEngine({ say: (id, o = {}) => { said.push({ id, t: now, ...o }); busy = now + busyMs; }, isBusy: () => now < busy, tick: () => ticks++ });
  e.setVerbosity(verbosity);
  let res;
  for (; now <= ms; now += 1000 / fps) res = e.update(scene(now), now);
  return { said, ids: said.map((s) => s.id), e, res, ticks };
}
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
  // প্রতি ৪ সেকেন্ডে নতুন একজন মানুষ পাশ দিয়ে যায়, দুই মিনিট
  const r = play((t) => (t % 4000 < 2500 ? [det('person', 0.1, 0.35, 0.7, 0.12)] : []), 120000);
  const n = r.ids.filter((x) => x === 'person_left_mid').length;
  assert.ok(n >= 3 && n <= 7, String(n));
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
test('ভিড়: ৬ জন হলে থামুন, ১০ সেকেন্ডের আগে আবার নয়', () => {
  const r = play(() => [0, 1, 2, 3, 4, 5].map((k) => det('person', 0.1 + k * 0.16, 0.4, 0.8, 0.1)), 12000);
  assert.equal(r.ids.filter((x) => x === 'crowd_many').length, 1);
});
test('কম মাত্রায় শুধু বিপদ', () => {
  const r = play(() => [det('chair', 0.1, 0.4, 0.8, 0.2), det('person', 0.5, 0.35, 0.7, 0.15)], 10000, { verbosity: 'low' });
  assert.deepEqual(r.ids, []);
});
test('প্রশ্নের উত্তর: দিকভেদে আসল নাম, না থাকলে none', () => {
  const { e } = play(() => [det('chair', 0.12, 0.4, 0.8, 0.2), det('car', 0.5, 0.3, 0.7, 0.3)], 1500);
  assert.deepEqual([...e.query('left')], ['at_left_mid', 'what_chair']);
  assert.deepEqual([...e.query('center')], ['car_mid']);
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
  const T = { 'আমার সামনে কি আছে': 'center', 'বাম পাশে কি আছে': 'left', 'আমার ডান পাশে কী আছে?': 'right', 'এটা কি': 'what', 'আমি কি সোজা হাঁটবো': 'center',
    'আমার লোকেশনটা পাঠাও': 'location', 'আমার লোভেশনটা পাঠাও': 'location', 'এটা কিভাবে': 'what', 'সাহায্য কর': 'sos', 'এটা কত টাকার নোট': 'money', 'চারপাশে কি আছে': 'around', 'আজ আকাশ মেঘলা': null };
  for (const [q, want] of Object.entries(T)) assert.equal(intentOf(q), want, q);
});
