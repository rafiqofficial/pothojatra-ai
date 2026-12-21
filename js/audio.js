// অডিও: audio/ ফোল্ডারের MP3 (Web Audio API), না থাকলে speechSynthesis।
// বিপদে: বিপ অ্যালার্ম + (Android-এ) কম্পন, এবং চলমান কথা থামিয়ে দেয়।
'use strict';

const Sound = (() => {
  let ctx = null;
  const buffers = {};      // id → AudioBuffer অথবা null (ক্লিপ নেই)
  let current = null;      // এখন বাজছে এমন AudioBufferSourceNode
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
  function prefetch() {
    if (!fetched) {
      fetched = Promise.all(Object.keys(PHRASES).map(async (id) => {
        try {
          const res = await fetch('audio/' + PHRASES[id].file);
          return [id, res.ok ? await res.arrayBuffer() : null];
        } catch (e) { return [id, null]; }
      }));
    }
    return fetched;
  }

  // ধাপ ২ (শুরু চাপার পর): নামানো ক্লিপগুলো ডিকোড করে বাজানোর জন্য তৈরি রাখা।
  // আসল সংখ্যা ফেরত দেয় (কতগুলো পাওয়া গেছে)।
  async function preload() {
    const ids = Object.keys(PHRASES);
    const raw = await prefetch();
    await Promise.all(raw.map(async ([id, data]) => {
      if (buffers[id] !== undefined) return;        // আগেই তৈরি
      if (!data) { buffers[id] = null; return; }
      try { buffers[id] = await ctx.decodeAudioData(data.slice(0)); } catch (e) { buffers[id] = null; }
    }));
    return { found: ids.filter((id) => buffers[id]).length, total: ids.length };
  }

  let dangerTimer = null;
  let lastPlay = null;     // ডিবাগের জন্য: শেষ কোন বাক্য, কীভাবে বাজল

  function stopAll() {
    if (dangerTimer) { clearTimeout(dangerTimer); dangerTimer = null; }
    busyUntil = 0;
    if (current) { try { current.stop(); } catch (e) {} current = null; }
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

  function playClip(id) {
    const buf = buffers[id];
    if (buf && ctx) {
      wake();
      clipDeadline = performance.now() + buf.duration * 1000 + 500;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(out);
      src.onended = () => { if (current === src) current = null; };
      current = src;
      src.start();
      lastPlay = { id, how: 'ক্লিপ', at: performance.now() };
      return 'clip';
    }
    speakTTS(PHRASES[id].text);
    lastPlay = { id, how: 'যন্ত্রের কণ্ঠ', at: performance.now() };
    return 'tts';
  }

  // id বলা। danger=true হলে আগের সব থামিয়ে বিপ + কম্পন, তারপর কথা।
  function say(id, { danger = false, urgent = false } = {}) {
    if (!PHRASES[id]) return;
    if (urgent && !danger) {
      // জরুরি কিন্তু বিপদ নয় (সামনে বাধা): চলমান কথা থামিয়ে সাথে সাথে, ছোট কম্পন
      if (dangerTimer) return; // বিপদের বিপ চলছে — সেটা আগে
      stopAll();
      if ('vibrate' in navigator) navigator.vibrate(200);
      playClip(id);
      return;
    }
    if (danger) {
      stopAll();
      if ('vibrate' in navigator) navigator.vibrate([300, 100, 300, 100, 600]);
      const ms = beep();
      busyUntil = performance.now() + ms;
      dangerTimer = setTimeout(() => { dangerTimer = null; playClip(id); }, ms);
      return;
    }
    playClip(id);
  }

  return {
    unlock, prefetch, preload, say, stopAll, isBusy, tick, cue, siren,
    setVolume(v) { volume = v; if (out) out.gain.value = v; },
    lastPlay: () => lastPlay,
    hasClip: (id) => !!buffers[id],
    voiceInfo: () => (bnVoice ? `${bnVoice.name} (${bnVoice.lang})` : 'কোনো বাংলা কণ্ঠ পাওয়া যায়নি'),
  };
})();
