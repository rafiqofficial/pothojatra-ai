// অডিও: তৈরি ক্লিপ (Web Audio API), না থাকলে speechSynthesis।
// একটাই কণ্ঠ: Enzo (audio/ai/), সব বাক্যের ক্লিপ আছে। বাছার সুযোগ নেই।
// বিপদে: বিপ অ্যালার্ম + (Android-এ) কম্পন, এবং চলমান কথা থামিয়ে দেয়।
'use strict';

const Sound = (() => {
  let ctx = null;
  const buffers = {};      // id → AudioBuffer অথবা null (ক্লিপ নেই)
  let current = null;      // এখন বাজছে এমন AudioBufferSourceNode (পরপর হলে শেষেরটি)
  let queued = [];         // পরপর বাজার জন্য সাজানো ক্লিপ
  localStorage.removeItem('voice'); // আগের সংস্করণে বাছা পুরনো কণ্ঠ আর মানা হয় না
  let bnVoice = null;
  let busyUntil = 0;       // বিপ বাজার সময় ব্যস্ত থাকা
  // আটকে যাওয়া ঠেকাতে: প্রতিটি কথার একটি শেষ সময়সীমা। অডিও থেমে গেলেও
  // (iPhone-এ ফোন কল, স্ক্রিন লক) এই সময় পার হলে আর "ব্যস্ত" ধরা হয় না।
  let clipDeadline = 0;
  let ttsDeadline = 0;
  // ভলিউম (সেটিংস): কথা, টিক আর ছোট বিপ এর মধ্য দিয়ে যায়।
  // বিপদের বিপ আর অ্যালার্ম সাইরেন সবসময় পুরো জোরে (ভলিউম সেটিং মানে না)।
  let out = null;
  let volume = 1;

  // অডিও বন্ধ/বাধাপ্রাপ্ত হলে আবার চালু করার চেষ্টা (ভুল হলে চুপচাপ উপেক্ষা)
  function wake() {
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {});
  }

  // প্রথম ট্যাপে ডাকতে হবে — ব্রাউজার অডিও খুলে দেয়
  async function unlock() {
    if (!ctx) {
      releaseMicRoute(); // iPhone: "playback" ধরনে রাখা, যাতে সাইলেন্ট সুইচ চালু থাকলেও কথা শোনা যায় (iOS 17+, ফোনে পরীক্ষা বাকি)
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      ctx.addEventListener('statechange', wake); // iPhone-এ 'interrupted' হলে
      out = ctx.createGain();
      out.gain.value = volume;
      out.connect(ctx.destination);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') wake();
      });
    }
    if (ctx.state !== 'running') await ctx.resume();
    // iPhone-এ speechSynthesis খুলতে একটি ফাঁকা কথা
    if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
      pickVoice();
      speechSynthesis.addEventListener('voiceschanged', pickVoice);
    }
  }

  function pickVoice() {
    const vs = speechSynthesis.getVoices();
    const bn = vs.filter((v) => /^bn([-_]|$)/i.test(v.lang));
    bnVoice = bn.find((v) => /bn[-_]BD/i.test(v.lang)) || bn.find((v) => /bn[-_]IN/i.test(v.lang)) || bn[0] || null;
  }

  // ধাপ ১ (পেজ খোলার সাথে সাথে): সব ক্লিপ নামিয়ে রাখা — অডিও খোলার অনুমতি লাগে না।
  let fetched = null;
  const urlFor = (id) => {
    const f = PHRASES[id].file;
    return CLIPS.ai.includes(f) ? 'audio/ai/' + f : null;
  };
  // রেকর্ড বাকি বাক্যের বদলে যা বাজবে (phrases.js, instead)
  const clipIds = (id) => (PHRASES[id].parts ? PHRASES[id].parts.flatMap(clipIds) : PHRASES[id].instead && !urlFor(id) ? PHRASES[id].instead.flatMap(clipIds) : [id]);
  const OWN = Object.keys(PHRASES).filter((id) => !PHRASES[id].parts); // নিজের ক্লিপ থাকার কথা যেগুলোর
  // একটা ক্লিপ নামানো; নেট একবার হোঁচট খেলে আরেকবার চেষ্টা
  async function grab(id) {
    const url = urlFor(id);
    for (let n = 0; url && n < 2; n++) {
      try { const res = await fetch(url); if (res.ok) return await res.arrayBuffer(); } catch (e) { /* আবার */ }
    }
    return null;
  }
  // একটা ক্লিপ তৈরি করা। "শুরু" চাপার আগে (যেমন সেটিংসে ভলিউম) কথা বলতে লাগে, যাতে যন্ত্রের কণ্ঠ না আসে।
  // খোলা (ডিকোড করা) ক্লিপ কাঁচা ফাইলের ~৩০ গুণ জায়গা নেয়: ৪০০টা একসাথে খুললে ২০০ MB, কম শক্তির ফোন আটকে যেত।
  //  তাই জরুরি কথাগুলো (HOT) আগেই খোলা থাকে, বাকিগুলো বলার মুহূর্তে খোলে (কয়েক মিলিসেকেন্ড), পুরনোগুলো সরে যায়।
  const MAX_OPEN = 60;     // HOT বাদে এত ক্লিপ খোলা থাকে
  const raws = {};         // id → নামানো ফাইল
  const opened = [];       // HOT নয় এমন খোলা ক্লিপ, পুরনো আগে
  // ২৪ kHz-এ খোলা (ক্লিপগুলো ২৪ kHz-এরই): জায়গা অর্ধেক, আর "শুরু" চাপার আগেই করা যায়
  let dec = null;
  function decoder() {
    if (!dec) { try { dec = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 24000); } catch (e) { dec = ctx; } }
    return dec || ctx;
  }
  async function open(raw) {
    try { return await decoder().decodeAudioData(raw.slice(0)); } catch (e) { return ctx ? ctx.decodeAudioData(raw.slice(0)).catch(() => null) : null; }
  }
  const opening = {};
  function ready(id) {
    if (buffers[id] !== undefined) return Promise.resolve();
    return (opening[id] ||= (async () => {
      const raw = raws[id] || (raws[id] = await grab(id));
      const buf = raw ? await open(raw) : null;
      if (!buffers[id]) buffers[id] = buf;
      delete opening[id];
      if (buf && !HOT.has(id)) {
        opened.push(id);
        while (opened.length > MAX_OPEN) delete buffers[opened.shift()];
      }
    })());
  }
  function prefetch() {
    if (!fetched) {
      fetched = Promise.all(OWN.map(async (id) => { raws[id] = raws[id] || await grab(id); }));
    }
    return fetched;
  }

  // ধাপ ২ ("প্রস্তুত হচ্ছে" চলার সময়েই): জরুরি কথাগুলো খুলে রাখা, যাতে "শুরু" চাপলে আর অপেক্ষা না লাগে।
  // আসল সংখ্যা ফেরত দেয় (কতগুলো পাওয়া গেছে)।
  const HOT = new Set(OWN.filter((id) => PHRASES[id].danger || /^(go_|walk_|scan_|block|side_|left_|right_|middle_|free_|wall_|crowd_|step_|road_|no_way|many_wait|bad_road|gone_|came_|uneven|hole_|broken_|stop_|cut_|wait_|search_|num_|start_soon|app_started|okay|which_off|voice_|light_|note_|money_|cam_|low_light|hold_upright|torch_|tap_|allow_ask|obstacle_|pole_|person_|rickshaw_|auto_|motorcycle_|car_|bigvehicle_)/.test(id)));
  async function preload() {
    await prefetch();
    for (const id of HOT) { if (buffers[id] === undefined) await ready(id); }
    return { found: OWN.filter((id) => raws[id]).length, total: OWN.length };
  }

  let dangerTimer = null;
  let dangerUntil = 0;     // এই সময় পর্যন্ত বিপদের বিপ/কথা চলছে
  let lastPlay = null;     // ডিবাগের জন্য: শেষ কোন বাক্য, কীভাবে বাজল

  function stopAll() {
    turn++;
    if (dangerTimer) { clearTimeout(dangerTimer); dangerTimer = null; }
    busyUntil = 0;
    // কথা মাঝপথে থামলে খট করে কাটে না: ৪০ মিলিসেকেন্ডে মিলিয়ে যায়, পরেরটা তার একটু পরে শুরু হয়
    if (queued.length && ctx) {
      const t = ctx.currentTime, g = voice;
      try { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(1, t); g.gain.linearRampToValueAtTime(0, t + 0.04); } catch (e) { /* পুরনো ব্রাউজার */ }
      if (current) freeAt = t + CUT_GAP;
      queued.forEach((s) => { s.onended = null; try { s.stop(t + 0.05); } catch (e) { /* আগেই থেমেছে */ } });
    }
    queued = [];
    current = null;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    clipDeadline = 0;
    ttsDeadline = 0;
  }

  function isBusy() {
    const now = performance.now();
    if (now < busyUntil) return true;
    if (current && now < clipDeadline) return true;
    if (current) current = null; // সময় পার — অডিও আটকে ছিল, ছেড়ে দিই
    return 'speechSynthesis' in window && speechSynthesis.speaking && now < ttsDeadline;
  }

  // স্পষ্ট বিপদ সংকেত: ২টি উঁচু বিপ (~০.৩ সেকেন্ড), যাতে বিপদের কথা দেরিতে না আসে
  function beep() {
    if (!ctx) return 0;
    wake();
    const t0 = ctx.currentTime + 0.02;
    for (let i = 0; i < 2; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 1000;
      const s = t0 + i * 0.15;
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(0.6, s + 0.01);
      g.gain.setValueAtTime(0.6, s + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.14);
      osc.connect(g).connect(ctx.destination);
      osc.start(s);
      osc.stop(s + 0.15);
    }
    return 300; // মিলিসেকেন্ড
  }

  // "অ্যাপ চলছে" বোঝানোর নরম টিক: ছোট (৪০ms), কোমল সাইন-তরঙ্গ, কম জোরে। কথা নয়।
  function tick() {
    if (!ctx) return;
    wake();
    const t0 = ctx.currentTime + 0.01;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1400, t0);
    osc.frequency.exponentialRampToValueAtTime(900, t0 + 0.04);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.04);
    osc.connect(g).connect(out);
    osc.start(t0);
    osc.stop(t0 + 0.05);
  }

  // ৩ সেকেন্ড চেপে ধরার সময় ধাপে ধাপে উঁচু হওয়া ছোট বিপ (level 1, 2, 3)
  function cue(level) {
    if (!ctx) return;
    wake();
    const t0 = ctx.currentTime + 0.01;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 500 + 300 * level;
    const len = level >= 3 ? 0.35 : 0.09;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.5, t0 + 0.01);
    g.gain.setValueAtTime(0.5, t0 + len - 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    osc.connect(g).connect(out);
    osc.start(t0);
    osc.stop(t0 + len + 0.02);
  }

  // জোরে অ্যালার্ম (উঁচু-নিচু সাইরেন)। ফোনের মিডিয়া ভলিউম যত, তত জোরে বাজে।
  function siren(ms = 1200) {
    if (!ctx) return 0;
    wake();
    const t0 = ctx.currentTime + 0.02;
    const len = ms / 1000;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    for (let t = 0, i = 0; t < len; t += 0.3, i++) osc.frequency.setValueAtTime(i % 2 ? 1500 : 950, t0 + t);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.9, t0 + 0.02);
    g.gain.setValueAtTime(0.9, t0 + len - 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + len + 0.02);
    busyUntil = performance.now() + ms;
    return ms;
  }

  function speakTTS(text) {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    if (bnVoice) { u.voice = bnVoice; u.lang = bnVoice.lang; } else { u.lang = 'bn-BD'; }
    u.rate = 1.05;
    u.volume = volume;
    // আনুমানিক কথার সময় + বাড়তি ফাঁক; এর বেশি "speaking" থাকলে আটকে গেছে ধরা হয়
    ttsDeadline = performance.now() + Math.min(10000, 1500 + 120 * text.length);
    speechSynthesis.speak(u);
  }

  // এক বা একাধিক বাক্য পরপর। একই বাক্যের জোড়া দেওয়া অংশের মাঝে খুব ছোট বিরতি, আলাদা দুটো কথার মাঝে দম নেওয়ার
  // মতো বিরতি (নইলে দুটো নির্দেশ একসাথে লেগে যেত)। সবগুলোর ক্লিপ থাকলে ক্লিপ, নইলে পুরোটা যন্ত্রের কণ্ঠে।
  const SEQ_GAP = 0.09, SAY_GAP = 0.38, CUT_GAP = 0.14;
  let voice = null;        // এখনকার কথার নিজের ভলিউম, থামানোর সময় মিলিয়ে দিতে
  let freeAt = 0;          // কাটা কথার পরে নতুন কথা এর আগে শুরু হয় না (ctx-এর সময়)
  const WAIT_MS = { urgent: 1000, other: 6000 }; // তৈরি না থাকা ক্লিপের জন্য সর্বোচ্চ অপেক্ষা (মিলিসেকেন্ড), তারপর যন্ত্রের কণ্ঠ
  let turn = 0;            // অপেক্ষার মধ্যে নতুন কথা এলে বা থামালে পুরনোটা আর বাজে না
  function playClip(idOrIds, limit = WAIT_MS.other) {
    const ids = idOrIds, mine = ++turn;
    const wait = ctx ? ids.filter((id) => buffers[id] === undefined) : [];
    if (!wait.length) { playNow(ids); return; }
    busyUntil = performance.now() + limit;
    Promise.race([Promise.all(wait.map((id) => ready(id))), new Promise((r) => setTimeout(r, limit))])
      .then(() => { if (mine === turn) { busyUntil = 0; playNow(ids); } });
  }
  function playNow(ids) {
    if (ctx && ids.every((id) => buffers[id])) {
      wake();
      let t = Math.max(ctx.currentTime + 0.01, freeAt);
      voice = ctx.createGain(); voice.connect(out);
      ids.forEach((id, i) => {
        const src = ctx.createBufferSource();
        src.buffer = buffers[id];
        src.connect(voice);
        src.onended = () => { queued = queued.filter((x) => x !== src); if (current === src) current = null; };
        src.start(t);
        t += buffers[id].duration + (ids.ends && ids.ends.has(i) ? SAY_GAP : SEQ_GAP);
        queued.push(src);
        current = src;
      });
      clipDeadline = performance.now() + (t - ctx.currentTime) * 1000 + 500;
      lastPlay = { id: ids.join('+'), how: 'ক্লিপ', at: performance.now() };
      return;
    }
    speakTTS(ids.map((id) => PHRASES[id].text).join('। '));
    lastPlay = { id: ids.join('+'), how: 'যন্ত্রের কণ্ঠ', at: performance.now() };
  }

  // অ্যালার্ম ফোনের স্পিকারে নেওয়ার চেষ্টা (ইয়ারফোন লাগানো থাকলে)।
  // ব্রাউজারে "স্পিকারে বাজাও" বলার নিশ্চিত উপায় নেই। দুটো পথ চেষ্টা করা হয়:
  //  ১) আউটপুট বাছাই (setSinkId) থাকলে নামে "speaker" আছে এমন যন্ত্র;
  //  ২) iPhone-এ মাইক্রোফোন চালু করলে শব্দ সাধারণত ফোনের স্পিকারে চলে যায় (WebKit bug 282939)।
  // ফেরত: 'sink' | 'mic' | 'none' — আসলে কোথায় বাজল তা অ্যাপ জানতে পারে না, কানে শুনে দেখতে হয়।
  let routeMic = null;
  async function loudspeaker(on) {
    if (!on) {
      if (routeMic) { routeMic.getTracks().forEach((t) => t.stop()); routeMic = null; }
      if (ctx && ctx.setSinkId && ctx.sinkId) ctx.setSinkId('').catch(() => {});
      releaseMicRoute();
      return 'none';
    }
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'auto';
      routeMic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } });
      if (ctx && ctx.setSinkId) {
        const outs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput');
        const sp = outs.find((d) => /speaker/i.test(d.label) && !/head|ear|blue/i.test(d.label));
        if (sp) { await ctx.setSinkId(sp.deviceId); return 'sink'; }
      }
      return 'mic';
    } catch (e) { return 'none'; }
  }
  // মাইক্রোফোন বন্ধের পর শব্দ আবার ইয়ারফোনে ফেরানো (iPhone)
  function releaseMicRoute() {
    if (!navigator.audioSession) return;
    try { navigator.audioSession.type = 'playback'; } catch (e) { /* পুরনো ব্রাউজার */ }
  }

  // id বলা। danger=true হলে আগের সব থামিয়ে বিপ + কম্পন, তারপর কথা।
  function say(id, { danger = false, urgent = false } = {}) {
    if (![].concat(id).every((x) => PHRASES[x])) return;
    // কোন ক্লিপের পরে একটা পুরো কথা শেষ: সেখানে দম নেওয়ার বিরতি
    const list = [], ends = new Set();
    for (const x of [].concat(id)) { list.push(...clipIds(x)); ends.add(list.length - 1); }
    if (!list.length) return;
    list.ends = ends; id = list;
    if (urgent && !danger) {
      // জরুরি কিন্তু বিপদ নয় (সামনে বাধা): চলমান কথা থামিয়ে সাথে সাথে, ছোট কম্পন
      if (dangerTimer) return; // বিপদের বিপ চলছে — সেটা আগে
      stopAll();
      if ('vibrate' in navigator) navigator.vibrate(200);
      playClip(id, WAIT_MS.urgent);
      return;
    }
    if (danger) {
      stopAll();
      dangerUntil = performance.now() + 2600;
      if ('vibrate' in navigator) navigator.vibrate([300, 100, 300, 100, 600]);
      const ms = beep();
      busyUntil = performance.now() + ms;
      dangerTimer = setTimeout(() => { dangerTimer = null; playClip(id, WAIT_MS.urgent); }, ms);
      return;
    }
    playClip(id);
  }

  return {
    unlock, prefetch, preload, ready, say, stopAll, isBusy, tick, cue, siren, loudspeaker, releaseMicRoute,
    inDanger: () => performance.now() < dangerUntil && isBusy(),
    opened: () => Object.keys(buffers).length, // পরীক্ষার জন্য: এখন কতগুলো ক্লিপ খোলা
    context: () => ctx,
    setVolume(v) { volume = v; if (out) out.gain.value = v; },
    lastPlay: () => lastPlay,
    hasClip: (id) => !!(buffers[id] || raws[id]),
    voiceInfo: () => (bnVoice ? `${bnVoice.name} (${bnVoice.lang})` : 'কোনো বাংলা কণ্ঠ পাওয়া যায়নি'),
  };
})();
