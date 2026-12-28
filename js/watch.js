// ক্যামেরা কি ঠিকমতো দেখছে? অন্ধকারে ফোনের বাতি জ্বালানো (js/torch.js); তবু অন্ধকার, ঢাকা লেন্স বা কাত ফোন হলে
// জানানো — নইলে অ্যাপের চুপ থাকাকে কেউ "সামনে কিছু নেই" ভাবতে পারেন।
// ফোন কোন দিকে মুখ করে আছে (কম্পাস) সেটাও এখানে মাপা হয়: থামার পর খোলা দিক খুঁজতে আর মোড় চিনতে লাগে।
// সীমার মানগুলো আন্দাজে বসানো, মাঠে পরীক্ষা করে ঠিক করতে হবে।
'use strict';

const Watch = (() => {
  const DARK = 30, COVERED = 14, FLAT = 8;    // ০–২৫৫: গড় আলো, আর ছবির তারতম্য
  const HOLD_MS = 4000, REPEAT_MS = 60000;
  const cv = document.createElement('canvas');
  cv.width = 32; cv.height = 24;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  let beta = null, yaw = null, poseAt = 0, badSince = 0, badId = null, auto = Torch.createAuto(), handled = null, lampNews = false;
  let north = null;                           // yaw-এর সাথে এটা যোগ করলে আসল দিক (উত্তর = ০)
  const saidAt = {};

  // ক্যামেরা যেদিকে তাকিয়ে আছে তার দিক (ডিগ্রি, ডানে ঘুরলে বাড়ে)। ফোন খাড়া থাকলে alpha একা দিয়ে হয় না, তিনটা কোণই লাগে।
  function yawOf(a, b, g) {
    const r = Math.PI / 180, ca = Math.cos(a * r), sa = Math.sin(a * r), sb = Math.sin(b * r), cg = Math.cos(g * r), sg = Math.sin(g * r);
    const x = -(ca * sg + sa * sb * cg), y = -(sa * sg - ca * sb * cg);
    return Math.hypot(x, y) < 0.3 ? null : (Math.atan2(x, y) / r + 360) % 360; // সোজা উপর বা নিচে তাকালে দিক নেই
  }
  // iPhone-এ এই ঘটনা আসে শুধু গতি-সেন্সরের অনুমতি থাকলে ("শুরু" চাপলে একবার চাওয়া হয়, js/safety.js)
  function onPose(e) {
    if (e.beta == null) return;
    beta = e.beta; poseAt = performance.now();
    if (e.alpha != null) yaw = yawOf(e.alpha, e.beta, e.gamma || 0);
    // আসল উত্তর: Android-এর absolute ঘটনা, বা iPhone-এর কম্পাস (ফোন খুব খাড়া থাকলে সেটা উল্টে যায়, তাই শুধু হেলানো অবস্থায়)
    if (yaw == null) return;
    if (e.absolute && e.alpha != null) setNorth(0);
    else if (e.webkitCompassHeading >= 0 && e.webkitCompassAccuracy >= 0 && e.webkitCompassAccuracy <= 30 && beta > 10 && beta < 65) setNorth(e.webkitCompassHeading - yaw, 0.1);
  }
  function setNorth(v, k = 1) { const d = north == null ? 0 : ((v - north + 540) % 360) - 180; north = north == null ? (v + 360) % 360 : (north + k * d + 360) % 360; }
  // Android-এ আসল উত্তরসহ আলাদা ঘটনা থাকতে পারে; সেটা এলে সাধারণটা বাদ
  let absAt = -Infinity;
  window.addEventListener('deviceorientationabsolute', (e) => { if (e.alpha != null) { absAt = performance.now(); onPose(e); } });
  window.addEventListener('deviceorientation', (e) => { if (performance.now() - absAt > 1000) onPose(e); });

  function light() {
    if (!video.videoWidth) return null;
    cx.drawImage(video, 0, 0, 32, 24);
    const px = cx.getImageData(0, 0, 32, 24).data, n = px.length / 4;
    let s = 0, ss = 0;
    const all = new Float32Array(n);
    for (let i = 0; i < px.length; i += 4) { const g = 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]; s += g; ss += g * g; all[i / 4] = g; }
    const mean = s / n;
    return { mean, low: all.sort()[Math.floor(n * 0.3)], sd: Math.sqrt(Math.max(0, ss / n - mean * mean)) };
  }
  // ফোন সোজা ধরলে beta ≈ ৯০; টেবিলে শোয়ানো ০; আকাশের দিকে > ১৪০
  function judge(l, b) {
    if (l && l.mean < COVERED && l.sd < FLAT) return 'cam_covered';
    if (b != null && (b < 30 || b > 140)) return 'hold_upright';
    if (l && l.mean < DARK) return 'low_light';
    return null;
  }
  const fresh = () => performance.now() - poseAt < 2000;
  function tell(id, now) { Sound.say(id); engine.noteSpoken(now); caption(PHRASES[id].text); }

  async function lamp(l, now) {
    if (!l || Safety.stage() !== 'idle') return;       // অ্যালার্ম নিজে বাতি জ্বালায়-নেভায়
    if (!Torch.can()) return;
    const act = auto.step(l, now);
    if (!act) return;
    const ok = await Torch.set(act === 'on');
    lampNews = ok && act === 'on' && now - (saidAt.torch_on ?? -Infinity) > REPEAT_MS;
  }
  // মুখে বলা: "বাতি জ্বালাও" / "বাতি বন্ধ করো" → কী বলতে হবে
  async function torch(on) {
    const ok = await Torch.set(on);
    auto.force(ok && on, performance.now());
    lampNews = false;
    return ok ? (on ? 'torch_on' : 'torch_off') : 'torch_no';
  }

  setInterval(() => {
    if (!running || sosOpen || document.visibilityState !== 'visible') { badId = null; return; }
    const now = performance.now(), l = light();
    lamp(l, now);
    const id = judge(l, fresh() ? beta : null);
    handled = id;
    if (asking) { badId = null; return; }
    // বাতি জ্বলার সময় অন্য কথা চললে খবরটা হারায় না, কথা শেষ হলে বলে
    if (lampNews && !Sound.isBusy()) { lampNews = false; saidAt.torch_on = now; badId = null; tell('torch_on', now); return; }
    if (id !== badId) { badId = id; badSince = now; return; }
    if (!id || now - badSince < HOLD_MS || Sound.isBusy() || now - (saidAt[id] ?? -Infinity) < REPEAT_MS) return;
    saidAt[id] = now;
    tell(id, now);
  }, 1000);
  $('btn-start').addEventListener('click', () => { for (const k in saidAt) delete saidAt[k]; auto = Torch.createAuto(); lampNews = false; });
  // অন্য অ্যাপ থেকে ফিরলে ফোন বাতি নিভিয়ে দেয়: দরকার থাকলে আবার জ্বালানো
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && running && auto.on) setTimeout(() => Torch.set(true), 800); });

  return {
    judge, yawOf, torch, setNorth,
    // ইঞ্জিনের জন্য (js/engine.js): heading শুধু তুলনার জন্য, আসল উত্তর নয়; ok = ক্যামেরা সামনে দেখছে
    pose: () => ({ heading: fresh() ? yaw : null, ok: !handled && !(fresh() && (beta < 45 || beta > 130)) }),
    // আসল দিক (উত্তর = ০), জানা থাকলে
    compass: () => (fresh() && yaw != null && north != null ? (yaw + north) % 360 : null),
    yaw: () => (fresh() ? yaw : null),
    again: () => auto.on,
  };
})();
