// নিরাপত্তা চেক (সেটিংসে চালু/বন্ধ, শুরুতে চালু)। ফোন একদম স্থির থাকলে ধাপে ধাপে:
//  ১. ডাক: কানে "আপনি কি ঠিক আছেন?" + পর্দায় বড় গোনা। ফোন নাড়লে, হাঁটা শুরু করলে বা যেকোনো ট্যাপে থামে।
//     এই সময়েই চুপচাপ লোকেশন খোঁজা শুরু হয়, যাতে মেসেজ তৈরি থাকে।
//  ২. শেষ ১০ সেকেন্ড: "সাড়া পাচ্ছি না…" আর প্রতি সেকেন্ডে উঁচু হওয়া বিপ।
//  ৩. অ্যালার্ম: সাইরেন + "একটু শুনুন…" (ইয়ারফোন থাকলে ফোনের স্পিকারে নেওয়ার চেষ্টা), জ্বলা-নেভা পর্দা ও বাতি,
//     আশপাশের মানুষের জন্য বড় লেখা, পরিবারকে ফোন আর মেসেজের বোতাম। এই ধাপ শুধু ট্যাপে থামে, কারণ তখন অন্য কেউও ফোন নাড়তে পারেন।
//  ৩ মিনিট পর সাইরেন একটু থেমে থেমে বাজে, যাতে ব্যাটারি শেষ না হয়।
// নিজে থেকে কখনো কিছু পাঠায় না: ব্রাউজার তা পারে না, Send কাউকে চাপতে হয়।
//
// "স্থির" কীভাবে মাপা হয়:
//  - ফোনের গতি-সেন্সর (DeviceMotion) পাওয়া গেলে সেটাই: ঘোরা আর ঝাঁকুনি খুব কম হলে স্থির।
//  - না পেলে ক্যামেরার ছবি: পরপর দুই ছবির পার্থক্য খুব কম হলে স্থির।
// সীমার মানগুলো আন্দাজে বসানো — debug লেখায় আসল মান দেখায়, মাঠে পরীক্ষা করে ঠিক করতে হবে।
'use strict';

const Safety = (() => {
  // পরীক্ষা মোড: লিংকের শেষে ?test=safety দিলে ১৫ সেকেন্ড স্থির → প্রশ্ন, ১২ সেকেন্ড → অ্যালার্ম
  const TEST = /[?&]test=safety\b/.test(location.search);
  const STILL_CHOICES = [1, 2, 5]; // মিনিট
  let stillMin = Number(localStorage.getItem('safetyMinutes')) || 2;
  const stillMs = () => (TEST ? 15000 : stillMin * 60000);
  const ANSWER_MS = TEST ? 12000 : 30000;
  const COUNT_MS = TEST ? 5000 : 10000;   // শেষের গোনা
  const SHAKE = 6;           // m/s²: এত জোরে নাড়লে "আমি ঠিক আছি"
  const LONG_ALARM_MS = 180000;
  const ASK_REPEAT_MS = TEST ? 5000 : 10000;
  const ALARM_CYCLE_MS = 7500;  // সাইরেন ১.৫ সেকেন্ড, তারপর "একটু শুনুন…" পুরোটা
  const ROT_STILL = 2.0;     // ডিগ্রি/সেকেন্ড — এর কম ঘুরলে স্থির
  const ACC_STILL = 0.15;    // m/s² — পরপর মাপের সবচেয়ে বড় পার্থক্য এর কম হলে স্থির
  const CAM_STILL = 2.5;     // ০–২৫৫ — ছোট ছবির গড় পার্থক্য এর কম হলে স্থির

  let enabled = localStorage.getItem('safetyCheck') !== 'off';
  let stage = 'idle';        // idle | asked | alarm
  let stillSince = null;
  let sampleTimer = null, countTimer = null, answerAt = 0, moving = 0, shakes = 0, alarmTimer = null, torchTimer = null;

  const torch = (on) => { Torch.set(on); }; // ফোনের বাতি জ্বালা-নেভা (যে ফোনে ব্রাউজার অনুমতি দেয়)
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
      if (stage === 'asked' && d > SHAKE && ++shakes >= 3) acknowledge(false);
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
      return DeviceMotionEvent.requestPermission().catch(() => {}).finally(listenMotion);
    }
    listenMotion();
    return Promise.resolve();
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
    // ডাকার পর আবার হাঁটা শুরু হলে (পরপর ৩ সেকেন্ড নড়া) ঠিক আছে ধরা হয়; শুধু সেন্সরের মাপে, ক্যামেরায় নয়
    if (stage === 'asked') {
      moving = motion.seen && !last.still ? moving + 1 : 0;
      if (moving >= 3) acknowledge(false);
      return;
    }
    if (stage !== 'idle') return;
    // SOS পর্দা খোলা থাকলে চেক থামানো
    if (!last.still || sosOpen) { stillSince = null; return; }
    if (stillSince == null) stillSince = now;
    if (now - stillSince >= stillMs()) ask();
  }

  const check = document.getElementById('check');
  function ask() {
    stage = 'asked'; moving = 0; shakes = 0;
    Sound.stopAll();
    if ('vibrate' in navigator) navigator.vibrate([400, 200, 400]);
    Sound.say('safety_ask');
    warmLocation();
    answerAt = performance.now() + ANSWER_MS;
    check.classList.remove('late'); check.hidden = false;
    check.style.setProperty('--count', ANSWER_MS / 1000 + 's');
    let warned = false, nextAsk = performance.now() + ASK_REPEAT_MS, shown = null;
    const step = () => {
      const now = performance.now(), left = answerAt - now, sec = Math.max(0, Math.ceil(left / 1000));
      if (sec === shown) return;
      shown = sec;
      document.getElementById('check-num').textContent = bnNum(sec);
      if (left <= 0) return alarm();
      if (left <= COUNT_MS) {
        if (!warned) { warned = true; check.classList.add('late'); Sound.stopAll(); Sound.say('safety_count'); }
        else Sound.cue(left < COUNT_MS / 3 ? 2 : 1);
        if ('vibrate' in navigator) navigator.vibrate(120);
      } else if (now >= nextAsk && !Sound.isBusy()) { nextAsk = now + ASK_REPEAT_MS; Sound.say('safety_ask'); }
    };
    countTimer = setInterval(step, 200); step();
  }

  function alarm() {
    clearInterval(countTimer); countTimer = null;
    check.hidden = true;
    stage = 'alarm';
    setMsg('সাহায্য দরকার', 'danger');
    // ইয়ারফোন থাকলেও যেন আশপাশের মানুষ শোনে (সব ফোনে হয় না)। সেটিংসের পরীক্ষায় মাইক্রোফোনের
    // অনুমতি আগে দেওয়া থাকলেই চেষ্টা, যাতে অ্যালার্মের মাঝে অনুমতির জানালা না ওঠে।
    if (localStorage.getItem('speakerRoute') === 'on') Sound.loudspeaker(true);
    let lit = false;
    torchTimer = setInterval(() => { lit = !lit; torch(lit); }, 1000);
    // মেসেজ তৈরি রাখা, কিন্তু নিজে খোলা নয় (খুললে iPhone-এ অ্যালার্ম থেমে যায়), পাঠানো তো নয়ই
    openSos(null, { autoOpen: false, alarm: true });
    const cycle = () => {
      Sound.stopAll();
      if ('vibrate' in navigator) navigator.vibrate([500, 200, 500, 200, 500]);
      const ms = Sound.siren(1500);
      setTimeout(() => { if (stage === 'alarm') Sound.say('help_public'); }, ms + 100);
    };
    cycle();
    const since = performance.now(); let n = 0;
    alarmTimer = setInterval(() => {
      if (performance.now() - since > LONG_ALARM_MS && ++n % 3) return; // অনেকক্ষণ পরে থেমে থেমে
      cycle();
    }, ALARM_CYCLE_MS);
  }

  // ব্যবহারকারী সাড়া দিয়েছেন (ট্যাপ) — সব থামানো
  function acknowledge(silent) {
    if (stage === 'idle') return false;
    const wasAlarm = stage === 'alarm';
    clearInterval(countTimer); clearInterval(alarmTimer);
    check.hidden = true;
    clearInterval(torchTimer);
    countTimer = alarmTimer = torchTimer = null;
    if (wasAlarm) { torch(Watch.again()); // অন্ধকারের জন্য জ্বলা থাকলে আবার জ্বালানো
       Sound.loudspeaker(false); }
    stage = 'idle';
    stillSince = null;
    lastAck = performance.now();
    Sound.stopAll();
    if ('vibrate' in navigator) navigator.vibrate(0);
    document.getElementById('btn-alarm-stop').hidden = true;
    document.getElementById('alarm-banner').hidden = true;
    if (!silent) Sound.say('safety_ok');
    setMsg('ঠিক আছে, চলছে');
    if (wasAlarm && !silent) document.getElementById('sos-state').textContent += '\nঅ্যালার্ম বন্ধ। দরকার না হলে "বাতিল" চাপুন।';
    return true;
  }

  function setMsg(t, kind) { caption(t, 'none', kind); }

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
    label('btn-safety-min', bnNum(stillMin) + ' মিনিট', `কতক্ষণ স্থির থাকলে ডাকবে: ${bnNum(stillMin)} মিনিট`);
    label('btn-safety', enabled ? 'চালু' : 'বন্ধ', 'নিরাপত্তা চেক: ' + (enabled ? 'চালু' : 'বন্ধ'));
  }
  document.getElementById('btn-safety').addEventListener('click', () => {
    enabled = !enabled;
    localStorage.setItem('safetyCheck', enabled ? 'on' : 'off');
    if (enabled) askMotionPermission();
    render();
    document.getElementById('safety-status').textContent = enabled
      ? `চালু। হাঁটার সময় ফোন ${bnNum(stillMin)} মিনিট স্থির থাকলে জিজ্ঞেস করবে।` + (TEST ? ' (পরীক্ষা মোড)' : '')
      : 'বন্ধ।';
    if (running) startWatching();
  });
  document.getElementById('btn-safety-min').addEventListener('click', () => {
    stillMin = STILL_CHOICES[(STILL_CHOICES.indexOf(stillMin) + 1) % STILL_CHOICES.length];
    localStorage.setItem('safetyMinutes', stillMin);
    render();
  });
  // শুরু চাপার মুহূর্তে (iPhone-এর অনুমতির জন্য) সেন্সর চালু, তারপর চলা শুরু হলে দেখা শুরু
  document.getElementById('btn-start').addEventListener('click', () => {
    if (!enabled) return;
    const wait = setInterval(() => { if (running) { clearInterval(wait); startWatching(); } }, 300);
    setTimeout(() => clearInterval(wait), 60000);
  });
  document.getElementById('btn-stop').addEventListener('click', stopWatching);

  // পরীক্ষা: ইয়ারফোন লাগিয়ে শুনে দেখা, অ্যালার্ম ফোনের স্পিকার থেকে আসে কিনা
  document.getElementById('btn-speaker-test').addEventListener('click', async () => {
    const s = document.getElementById('safety-status');
    try { await Sound.unlock(); await Sound.ready('help_public'); } catch (e) { /* শব্দ না খুললে নিচের ফল বলবে */ }
    Sound.stopAll();
    const how = await Sound.loudspeaker(true);
    localStorage.setItem('speakerRoute', how === 'none' ? 'off' : 'on');
    const ms = Sound.siren(1500);
    setTimeout(() => Sound.say('help_public'), ms + 100);
    s.textContent = how === 'none'
      ? 'মাইক্রোফোনের অনুমতি পাওয়া যায়নি, তাই স্পিকারে নেওয়া গেল না। ইয়ারফোন লাগানো থাকলে অ্যালার্ম শুধু কানেই বাজবে।'
      : 'শব্দটা ফোন থেকে এলে আশপাশের মানুষ শুনবে। শুধু ইয়ারফোনে এলে এই ফোনে এটা কাজ করে না, তখন ভরসা জ্বলা-নেভা পর্দা।';
    setTimeout(() => { if (stage !== 'alarm') Sound.loudspeaker(false); }, 8000);
  });
  render();
  if (TEST && enabled) document.getElementById('safety-status').textContent = 'পরীক্ষা মোড: ১৫ সেকেন্ড স্থির → প্রশ্ন, ১২ সেকেন্ড → অ্যালার্ম।';

  // debug লেখার জন্য আসল মাপ
  function debug() {
    if (!enabled) return '';
    const f = (x, d) => (x == null ? '-' : x.toFixed(d));
    const s = stillSince != null ? Math.round((performance.now() - stillSince) / 1000) + 's' : '0s';
    return `নিরাপত্তা: ${stage} | স্থির ${s}/${stillMs() / 1000}s (${last.by}) | ক্যামেরা ${f(last.cam, 1)} গতি ${f(last.acc, 2)} ঘোরা ${f(last.rot, 1)}`;
  }

  // হাঁটছেন কি না: গতি-সেন্সর না থাকলে undefined (জানা নেই)
  return { acknowledge, debug, askMotion: askMotionPermission, // ফোন কোন দিকে ঘুরছে সেটাও এই অনুমতিতেই, তাই নিরাপত্তা চেক বন্ধ থাকলেও চাওয়া হয়
    stage: () => stage, walking: () => (motion.seen ? last.acc == null || last.acc > 0.8 : undefined) };
})();

// জরুরি টিপস ভয়েসে শোনা (সেটিংসের বোতাম)
document.getElementById('btn-tips').addEventListener('click', async () => {
  try { await Sound.unlock(); } catch (e) { /* শব্দ না খুললেও লেখা আছে */ }
  Sound.stopAll();
  Sound.say('tips_emergency');
});
