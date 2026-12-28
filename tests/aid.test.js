// বিপদে সাহায্যের লিংকের পরীক্ষা (js/aid.js)। কোনো আসল বার্তা, কল বা ইন্টারনেট নয়। চালান: node --test tests/
'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), vm = require('vm'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'aid.js'), 'utf8').split('// ---------- সেটিংস')[0];
function load(store, { apple = false, onLine = true, fetch = async () => ({}) } = {}) {
  const ctx = { localStorage: { getItem: (k) => (k in store ? store[k] : null) }, navigator: { onLine }, fetch, isApple: () => apple, AbortController, setTimeout, clearTimeout };
  vm.createContext(ctx); vm.runInContext(src + '\nthis.X = { Aid, HOOK_RE, shortcutHref, hookHref };', ctx);
  return ctx.X;
}
const BODY = 'সাহায্য চাই & দ্রুত: https://maps.google.com/?q=23.75,90.39', HOOK = 'https://trigger.macrodroid.com/abcd1234-ef56/pothojatra-sos';

test('iPhone: লিংকে শর্টকাটের নাম আর পুরো বার্তা অক্ষত থাকে', () => {
  const u = new URL(load({}).shortcutHref('sos', BODY));
  assert.equal(u.protocol, 'shortcuts:'); assert.equal(u.searchParams.get('name'), 'Pothojatra SOS');
  assert.equal(u.searchParams.get('input'), 'text'); assert.equal(u.searchParams.get('text'), BODY);
});
test('Android: এক লিংক থেকে দুই কাজের ঠিকানা, বার্তা অক্ষত', () => {
  const { hookHref } = load({});
  for (const kind of ['sos', 'message']) {
    const u = new URL(hookHref(HOOK, kind, BODY));
    assert.equal(u.pathname, '/abcd1234-ef56/pothojatra-' + kind); assert.equal(u.searchParams.get('msg'), BODY);
  }
});
test('শুধু MacroDroid-এর ঠিক লিংক নেয়', () => {
  const { HOOK_RE } = load({});
  assert.ok(HOOK_RE.test(HOOK));
  for (const bad of ['', 'http://trigger.macrodroid.com/abcd1234/x', 'https://trigger.macrodroid.com.evil.com/abcd1234/x', 'https://evil.com/abcd1234/x', HOOK + '?a=1', 'javascript:alert(1)']) assert.ok(!HOOK_RE.test(bad), bad);
});
test('সেট না করলে কোনোটাই চালু নয়; বার্তার পথ আলাদা করে চালু করতে হয়', () => {
  for (const apple of [true, false]) { const { Aid } = load({}, { apple }); assert.ok(!Aid.ready('sos') && !Aid.ready('message')); }
  const a = load({ aidSos: '1' }, { apple: true }).Aid; assert.ok(a.ready('sos') && !a.ready('message'));
  const b = load({ aidHook: HOOK }).Aid; assert.ok(b.ready('sos') && !b.ready('message'));
  assert.ok(!load({ aidHook: 'https://evil.com/abcd1234/x' }).Aid.ready('sos'));
});
test('Android: ইন্টারনেট না থাকলে বা ডাক ব্যর্থ হলে false, গেলে একবারই ডাকে', async () => {
  const calls = [], ok = load({ aidHook: HOOK }, { fetch: async (u) => { calls.push(u); return {}; } });
  assert.equal(await ok.Aid.fire('sos', BODY), true); assert.equal(calls.length, 1);
  assert.equal(await load({ aidHook: HOOK }, { onLine: false, fetch: async () => { throw new Error('ডাকার কথা নয়'); } }).Aid.fire('sos', BODY), false);
  assert.equal(await load({ aidHook: HOOK }, { fetch: async () => { throw new Error('নেই'); } }).Aid.fire('sos', BODY), false);
});
