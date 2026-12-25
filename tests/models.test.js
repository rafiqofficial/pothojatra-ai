// নিজেদের মডেলের উত্তর পড়া, দুই মডেলের ফল মেলানো, আর টাকার নোটের সিদ্ধান্ত
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { decodeBoxes, mergeDets, inputShape } = require('../js/street.js');
const { decideNote } = require('../js/money.js');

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
test('টাকা: কয়েক ফ্রেম না মিললে উত্তর নয়, দুই রকম নোট একসাথে হলে আলাদা উত্তর', () => {
  const f = (...n) => n.map(([cls, score]) => ({ cls, score }));
  assert.equal(decideNote([f(['500', 0.9]), f(['500', 0.8])]), null);
  assert.equal(decideNote([f(['500', 0.9]), f(['500', 0.8]), f(['500', 0.7])]), '500');
  assert.equal(decideNote([f(['500', 0.9]), f(['50', 0.8]), f(['500', 0.7]), f(['500', 0.7])]), '500');
  assert.equal(decideNote([f(['500', 0.9]), f(['50', 0.8]), f(['500', 0.7]), f(['50', 0.7]), f(['500', 0.7])]), null);
  assert.equal(decideNote([1, 2, 3].map(() => f(['500', 0.9], ['100', 0.8]))), 'many');
  assert.equal(decideNote([1, 2, 3].map(() => f(['500', 0.5]))), null);
});
