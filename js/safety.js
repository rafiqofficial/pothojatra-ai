// নিরাপত্তা চেক (সেটিংসে চালু/বন্ধ, শুরুতে বন্ধ)।
// ফোন অনেকক্ষণ একদম স্থির → "আপনি কি ঠিক আছেন? ঠিক থাকলে স্ক্রিনে ট্যাপ করুন"।
// ৩০ সেকেন্ডে ট্যাপ না পেলে → জোরে অ্যালার্ম + "সাহায্য দরকার" বারবার, আর SOS মেসেজ তৈরি রাখা।
// নিজে থেকে কখনো কিছু পাঠায় না।
//
// "স্থির" কীভাবে মাপা হয়:
//  - ফোনের গতি-সেন্সর (DeviceMotion) পাওয়া গেলে সেটাই: ঘোরা আর ঝাঁকুনি খুব কম হলে স্থির।
//  - না পেলে ক্যামেরার ছবি: পরপর দুই ছবির পার্থক্য খুব কম হলে স্থির।
// সীমার মানগুলো আন্দাজে বসানো — debug লেখায় আসল মান দেখায়, মাঠে পরীক্ষা করে ঠিক করতে হবে।
'use strict';

const Safety = (() => {
  // পরীক্ষা মোড: লিংকের শেষে ?test=safety দিলে ১৫ সেকেন্ড স্থির → প্রশ্ন, ১০ সেকেন্ড → অ্যালার্ম
  const TEST = /[?&]test=safety\b/.test(location.search);
  const STILL_MS = TEST ? 15000 : 120000;
  const ANSWER_MS = TEST ? 10000 : 30000;
  const ASK_REPEAT_MS = TEST ? 5000 : 10000;
  const ALARM_CYCLE_MS = 4000;
  const ROT_STILL = 2.0;     // ডিগ্রি/সেকেন্ড — এর কম ঘুরলে স্থির
  const ACC_STILL = 0.15;    // m/s² — পরপর মাপের সবচেয়ে বড় পার্থক্য এর কম হলে স্থির
  const CAM_STILL = 2.5;     // ০–২৫৫ — ছোট ছবির গড় পার্থক্য এর কম হলে স্থির

  let enabled = localStorage.getItem('safetyCheck') === 'on';
  let stage = 'idle';        // idle | asked | alarm
  let stillSince = null;
  let sampleTimer = null, askRepeat = null, answerTimer = null, alarmTimer = null;
  let lastAck = -Infinity;

  // ---------- গতি-সেন্সর ----------
  const motion = { seen: false, prevAcc: null, maxAcc: 0, maxRot: 0, listening: false };
  function onMotion(e) {
    const a = e.accelerationIncludingGravity;
    const r = e.rotationRate;
    if (!a || a.x == null) return;
    motion.seen = true;
    if (motion.prevAcc) {
      const d = Math.hypot(a.x - motion.prevAcc.x, a.y - motion.prevAcc.y, a.z - motion.prevAcc.z);
      if (d > motion.maxAcc) motion.maxAcc = d;
    }
    motion.prevAcc = { x: a.x, y: a.y, z: a.z };
    if (r && r.alpha != null) {
      const rot = Math.hypot(r.alpha, r.beta || 0, r.gamma || 0);
      if (rot > motion.maxRot) motion.maxRot = rot;
    }
  }
  function listenMotion() {
    if (motion.listening || !('DeviceMotionEvent' in window)) return;
    window.addEventListener('devicemotion', onMotion);
    motion.listening = true;
  }
  // iPhone-এ অনুমতি লাগে, আর তা চাইতে হয় বোতাম চাপার মুহূর্তেই
  function askMotionPermission() {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      // অনুমতি না মিললেও শোনা চালু রাখি: তখন ঘটনা আসে না, আর ক্যামেরা দিয়ে মাপা হয়
      DeviceMotionEvent.requestPermission().catch(() => {}).finally(listenMotion);
    } else {
      listenMotion();
    }
  }

  // ---------- ক্যামেরা ----------
  const cv = document.createElement('canvas');
  cv.width = 32; cv.height = 24;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  let prevGray = null;
  function cameraDiff() {
    const v = document.getElementById('video');
    if (!v || !v.videoWidth) return null;
    cx.drawImage(v, 0, 0, 32, 24);
    const px = cx.getImageData(0, 0, 32, 24).data;
    const gray = new Float32Array(32 * 24);
    for (let i = 0; i < gray.length; i++) gray[i] = (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]) / 3;
    let diff = null;
    if (prevGray) {
      let s = 0;
      for (let i = 0; i < gray.length; i++) s += Math.abs(gray[i] - prevGray[i]);
      diff = s / gray.length;
    }
    prevGray = gray;
    return diff;
  }

  // ---------- প্রতি সেকেন্ডে মাপ ----------
  const last = { cam: null, acc: null, rot: null, still: false, by: '' };
  function sample() {
    const now = performance.now();
    last.cam = cameraDiff();
    if (motion.seen) {
      last.acc = motion.maxAcc; last.rot = motion.maxRot;
      motion.maxAcc = 0; motion.maxRot = 0;
      last.still = last.acc < ACC_STILL && last.rot < ROT_STILL;
      last.by = 'সেন্সর';
    } else {
      last.still = last.cam != null && last.cam < CAM_STILL;
      last.by = 'ক্যামেরা';
    }
    if (stage !== 'idle') return;
    // SOS পর্দা খোলা থাকলে চেক থামানো
    if (!last.still || sosOpen) { stillSince = null; return; }
    if (stillSince == null) stillSince = now;
    if (now - stillSince >= STILL_MS) ask();
  }

  function ask() {
    stage = 'asked';
    Sound.stopAll();
    if ('vibrate' in navigator) navigator.vibrate([400, 200, 400]);
    Sound.say('safety_ask');
    setMsg('❓ আপনি কি ঠিক আছেন? ঠিক থাকলে স্ক্রিনে ট্যাপ করুন');
    askRepeat = setInterval(() => { if (!Sound.isBusy()) Sound.say('safety_ask'); }, ASK_REPEAT_MS);
    answerTimer = setTimeout(alarm, ANSWER_MS);
  }

  function alarm() {
    clearInterval(askRepeat); askRepeat = null;
    stage = 'alarm';
    setMsg('🚨 সাহায্য দরকার — অ্যালার্ম');
    // মেসেজ তৈরি রাখা, কিন্তু নিজে খোলা নয় (খুললে iPhone-এ অ্যালার্ম থেমে যায়), পাঠানো তো নয়ই
    openSos(null, { autoOpen: false, alarm: true });
    const cycle = () => {
      Sound.stopAll();
      if ('vibrate' in navigator) navigator.vibrate([500, 200, 500, 200, 500]);
      const ms = Sound.siren(1500);
      setTimeout(() => { if (stage === 'alarm') Sound.say('help_needed'); }, ms + 100);
    };
    cycle();
    alarmTimer = setInterval(cycle, ALARM_CYCLE_MS);
  }

  // ব্যবহারকারী সাড়া দিয়েছেন (ট্যাপ) — সব থামানো
  function acknowledge(silent) {
    if (stage === 'idle') return false;
    const wasAlarm = stage === 'alarm';
    clearInterval(askRepeat); clearTimeout(answerTimer); clearInterval(alarmTimer);
    askRepeat = answerTimer = alarmTimer = null;
    stage = 'idle';
    stillSince = null;
    lastAck = performance.now();
    Sound.stopAll();
    if ('vibrate' in navigator) navigator.vibrate(0);
    document.getElementById('btn-alarm-stop').hidden = true;
    if (!silent) Sound.say('safety_ok');
    setMsg('✅ ঠিক আছে — চলছে');
    if (wasAlarm && !silent) document.getElementById('sos-state').textContent += '\nঅ্যালার্ম বন্ধ। দরকার না হলে "বাতিল" চাপুন।';
    return true;
  }

  function setMsg(t) { const el = document.getElementById('last-msg'); if (el) el.textContent = t; }

  // প্রশ্ন বা অ্যালার্মের সময় পর্দার যেকোনো ট্যাপ = "ঠিক আছি"। সেই ট্যাপ অন্য কাজ করে না।
  // (অ্যালার্মের সময় শুধু মেসেজ বোতাম চাপলে অ্যালার্ম থামে, মেসেজও খোলে।)
  function swallow(e) {
    if (stage !== 'idle') {
      const toSms = e.target && e.target.closest && e.target.closest('#sos-sms, #sos-calls a');
      acknowledge(false);
      if (!toSms) { e.preventDefault(); e.stopPropagation(); }
      return;
    }
    // যে ট্যাপে "ঠিক আছি" হলো, তার ক্লিক অন্য কাজ করবে না (মেসেজ/ফোন লিংক ছাড়া)
    const toLink = e.target && e.target.closest && e.target.closest('#sos-sms, #sos-calls a');
    if (!toLink && performance.now() - lastAck < 800 && e.type === 'click') { e.preventDefault(); e.stopPropagation(); }
  }
  document.addEventListener('pointerdown', swallow, true);
  document.addEventListener('click', swallow, true);
  document.addEventListener('keydown', (e) => { if (stage !== 'idle') { acknowledge(false); e.preventDefault(); } }, true);
  document.getElementById('btn-alarm-stop').addEventListener('click', () => acknowledge(false));

  // ---------- চালু/বন্ধ ----------
  function startWatching() {
    stopWatching();
    if (!enabled) return;
    prevGray = null; stillSince = null;
    sampleTimer = setInterval(sample, 1000);
  }
  function stopWatching() {
    clearInterval(sampleTimer); sampleTimer = null;
    acknowledge(true);
  }

  function render() {
    const t = 'নিরাপত্তা চেক: ' + (enabled ? 'চালু' : 'বন্ধ');
    const b = document.getElementById('btn-safety');
    b.textContent = t;
    b.setAttribute('aria-label', t);
  }
  document.getElementById('btn-safety').addEventListener('click', () => {
    enabled = !enabled;
    localStorage.setItem('safetyCheck', enabled ? 'on' : 'off');
    if (enabled) askMotionPermission();
    render();
    document.getElementById('safety-status').textContent = enabled
      ? `চালু ✅ — ফোন ${STILL_MS / 1000} সেকেন্ড স্থির থাকলে জিজ্ঞেস করবে।` + (TEST ? ' (পরীক্ষা মোড)' : '')
      : 'বন্ধ।';
    if (running) startWatching();
  });
  // শুরু চাপার মুহূর্তে (iPhone-এর অনুমতির জন্য) সেন্সর চালু, তারপর চলা শুরু হলে দেখা শুরু
  document.getElementById('btn-start').addEventListener('click', () => {
    if (!enabled) return;
    askMotionPermission();
    const wait = setInterval(() => { if (running) { clearInterval(wait); startWatching(); } }, 300);
    setTimeout(() => clearInterval(wait), 60000);
  });
  document.getElementById('btn-stop').addEventListener('click', stopWatching);
  render();
  if (TEST && enabled) document.getElementById('safety-status').textContent = 'পরীক্ষা মোড: ১৫ সেকেন্ড স্থির → প্রশ্ন, ১০ সেকেন্ড → অ্যালার্ম।';

  // debug লেখার জন্য আসল মাপ
  function debug() {
    if (!enabled) return '';
    const f = (x, d) => (x == null ? '-' : x.toFixed(d));
    const s = stillSince != null ? Math.round((performance.now() - stillSince) / 1000) + 's' : '0s';
    return `নিরাপত্তা: ${stage} | স্থির ${s}/${STILL_MS / 1000}s (${last.by}) | ক্যামেরা ${f(last.cam, 1)} গতি ${f(last.acc, 2)} ঘোরা ${f(last.rot, 1)}`;
  }

  return { acknowledge, debug, stage: () => stage };
})();

// জরুরি টিপস ভয়েসে শোনা (সেটিংসের বোতাম)
document.getElementById('btn-tips').addEventListener('click', async () => {
  try { await Sound.unlock(); } catch (e) { /* শব্দ না খুললেও লেখা আছে */ }
  Sound.stopAll();
  Sound.say('tips_emergency');
});
