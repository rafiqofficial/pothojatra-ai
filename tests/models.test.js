// নিজেদের মডেলের উত্তর পড়া আর দুই মডেলের ফল মেলানো
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
global.Thresholds = { of: () => 0.45 }; // ব্রাউজারে thresholds.js আগে খোলে
const { decodeBoxes, mergeDets, inputShape } = require('../js/street.js');

const box = (x1, y1, x2, y2) => ({ x1, y1, x2, y2 });

test('ইনপুটের মাপ: ৩২-এর গুণিতক, ছবির আকার মেনে', () => {
  assert.deepEqual(inputShape(720, 1280, 384 * 224), [384, 224]);
  assert.deepEqual(inputShape(480, 640, 384 * 224), [352, 256]);
  assert.deepEqual(inputShape(640, 480, 384 * 224), [256, 352]);
});
test('কাঁচা উত্তর থেকে বাক্স: জায়গা ঠিক, একই জিনিস দুবার নয়', () => {
  const H = 64, W = 64, classes = ['pole', 'hole'], C = 7, cells = 64 + 16 + 4;
  const raw = new Float32Array(cells * C);
  const put = (gx, gy, dx, obj, cls) => { const i = (gy * 8 + gx) * C; raw.set([dx, 0.5, Math.log(2), Math.log(4), obj], i); raw[i + 5 + cls] = 0.9; };
  put(3, 4, 0.5, 0.9, 0); put(4, 4, -0.4, 0.8, 0); put(7, 1, 0.5, 0.2, 1); // একই খুঁটি পাশের ঘর থেকেও, আর দুর্বল একটি
  const r = decodeBoxes(raw, H, W, classes, 0.3);
  assert.equal(r.length, 1); assert.equal(r[0].cls, 'pole');
  assert.ok(Math.abs((r[0].box.x1 + r[0].box.x2) / 2 - 3.5 / 8) < 1e-6);
  assert.ok(Math.abs(r[0].box.y2 - r[0].box.y1 - 0.5) < 1e-6);
});
test('দুই মডেল: রিকশাকে COCO সাইকেল বললেও একটাই থাকে, যাত্রী ভিড় বাড়ায় না, আলাদা মানুষ থাকে', () => {
  const street = [{ cls: 'rickshaw', score: 0.8, box: box(0.3, 0.3, 0.7, 0.8) }];
  const coco = [
    { cls: 'bicycle', score: 0.6, box: box(0.32, 0.4, 0.7, 0.8) },
    { cls: 'person', score: 0.7, box: box(0.4, 0.32, 0.55, 0.6) },
    { cls: 'person', score: 0.7, box: box(0.8, 0.3, 0.95, 0.8) },
  ];
  const r = mergeDets(street, coco, true);
  assert.deepEqual(r.map((d) => d.cls), ['rickshaw', 'person']);
  assert.equal(r[1].held, true); assert.equal(r[1].box.x1, 0.8);
});

test('নোটের ছাপা মুখ মানুষ নয়, আর খুঁটি না বালতি তর্কে বেশি নিশ্চিত নামটাই থাকে', () => {
  const d = (cls, score, ...b) => ({ cls, score, box: box(...b) });
  // নোটের ওপরের "মানুষ" বাদ (দুই মডেলেরই), পাশে দাঁড়ানো আসল মানুষ থাকে, আর নোট নিজে বাধা নয়
  let r = mergeDets([d('person', 0.8, 0.3, 0.4, 0.5, 0.6)],
    [d('note', 0.7, 0.2, 0.35, 0.65, 0.65), d('person', 0.6, 0.3, 0.4, 0.5, 0.62), d('person', 0.7, 0.7, 0.1, 0.95, 0.9)], false);
  assert.deepEqual(r.map((x) => [x.cls, x.score]), [['person', 0.7]]);
  r = mergeDets([d('pole', 0.45, 0.4, 0.4, 0.6, 0.9)], [d('bucket', 0.7, 0.4, 0.42, 0.6, 0.9)], false);
  assert.deepEqual(r.map((x) => x.cls), ['bucket']);
  r = mergeDets([d('pole', 0.8, 0.4, 0.4, 0.6, 0.9)], [d('bucket', 0.5, 0.4, 0.42, 0.6, 0.9)], false);
  assert.deepEqual(r.map((x) => x.cls), ['pole']);
});

test('রাস্তার মডেলের আন্দাজ অন্য মডেলের নিশ্চিত দেখাকে ঢেকে দেয় না (কাছের মানুষে চুপ থাকার কারণ ছিল এটাই)', () => {
  const d = (cls, score, ...b) => ({ cls, score, box: box(...b) });
  const near = [0.2, 0.05, 0.8, 1];
  let r = mergeDets([d('person', 0.27, ...near)], [d('person', 0.9, ...near)], false);
  assert.deepEqual(r.map((x) => [x.cls, x.score]), [['person', 0.9]]);
  r = mergeDets([d('rickshaw', 0.3, ...near)], [d('car', 0.8, ...near)], false);
  assert.deepEqual(r.map((x) => x.cls), ['car']);
  r = mergeDets([d('rickshaw', 0.6, ...near)], [d('car', 0.8, ...near)], false);
  assert.deepEqual(r.map((x) => x.cls), ['rickshaw']);
  // রিকশার সমান বড় "যাত্রী" আসলে সামনের মানুষ
  r = mergeDets([d('rickshaw', 0.6, ...near)], [d('person', 0.9, 0.22, 0.05, 0.78, 1)], false);
  assert.ok(r.some((x) => x.cls === 'person'));
});

test('রাস্তার মডেল একা "মানুষ" দেখলে নেওয়া হয় না (চেয়ার, জুতা); দুটোই দেখলে বা অন্যটা চালু না হলে নেওয়া হয়', () => {
  const d = (cls, score, ...b) => ({ cls, score, box: box(...b) });
  const P = d('person', 0.6, 0.3, 0.2, 0.7, 0.9), names = (g) => Array.from(mergeDets([P], g, false), (x) => x.cls);
  assert.deepEqual(names([d('chair', 0.87, 0.3, 0.2, 0.7, 0.9)]), ['chair']);
  assert.deepEqual(names([]), []); assert.deepEqual(names(null), ['person']);
  assert.deepEqual(names([d('person', 0.3, 0.3, 0.22, 0.7, 0.9)]), ['person']);
});
