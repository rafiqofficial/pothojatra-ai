// ক্যামেরা কি ঠিকমতো দেখছে? অন্ধকার, ঢাকা লেন্স বা কাত ফোন হলে জানানো —
// নইলে অ্যাপের চুপ থাকাকে কেউ "সামনে কিছু নেই" ভাবতে পারেন।
// সীমার মানগুলো আন্দাজে বসানো, মাঠে পরীক্ষা করে ঠিক করতে হবে।
'use strict';

const Watch = (() => {
  const DARK = 30, COVERED = 14, FLAT = 8;    // ০–২৫৫: গড় আলো, আর ছবির তারতম্য
  const HOLD_MS = 4000, REPEAT_MS = 60000;
  const cv = document.createElement('canvas');
  cv.width = 32; cv.height = 24;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  let beta = null, betaAt = 0, badSince = 0, badId = null;
  const saidAt = {};

  // iPhone-এ এই ঘটনা আসে শুধু গতি-সেন্সরের অনুমতি থাকলে (নিরাপত্তা চেক চালু করলে চাওয়া হয়)
  window.addEventListener('deviceorientation', (e) => { if (e.beta != null) { beta = e.beta; betaAt = performance.now(); } });

  function light() {
    if (!video.videoWidth) return null;
    cx.drawImage(video, 0, 0, 32, 24);
    const px = cx.getImageData(0, 0, 32, 24).data, n = px.length / 4;
    let s = 0, ss = 0;
    for (let i = 0; i < px.length; i += 4) { const g = 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]; s += g; ss += g * g; }
    const mean = s / n;
    return { mean, sd: Math.sqrt(Math.max(0, ss / n - mean * mean)) };
  }
  // ফোন সোজা ধরলে beta ≈ ৯০; টেবিলে শোয়ানো ০; আকাশের দিকে > ১৪০
  function judge(l, b) {
    if (l && l.mean < COVERED && l.sd < FLAT) return 'cam_covered';
    if (b != null && (b < 30 || b > 140)) return 'hold_upright';
    if (l && l.mean < DARK) return 'low_light';
    return null;
  }
  setInterval(() => {
    if (!running || sosOpen || asking || document.visibilityState !== 'visible') { badId = null; return; }
    const now = performance.now();
    const id = judge(light(), now - betaAt < 2000 ? beta : null);
    if (id !== badId) { badId = id; badSince = now; return; }
    if (!id || now - badSince < HOLD_MS || Sound.isBusy() || now - (saidAt[id] ?? -Infinity) < REPEAT_MS) return;
    saidAt[id] = now;
    Sound.say(id);
    engine.noteSpoken(now);
    caption(PHRASES[id].text);
  }, 1000);
  $('btn-start').addEventListener('click', () => { for (const k in saidAt) delete saidAt[k]; });

  return { judge };
})();
