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

  // অডিও বন্ধ/বাধাপ্রাপ্ত হলে আবার চালু করার চেষ্টা (ভুল হলে চুপচাপ উপেক্ষা)
  function wake() {
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {});
  }

  // প্রথম ট্যাপে ডাকতে হবে — ব্রাউজার অডিও খুলে দেয়
  async function unlock() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      ctx.addEventListener('statechange', wake); // iPhone-এ 'interrupted' হলে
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

  // সব ক্লিপ লোড করার চেষ্টা। আসল সংখ্যা ফেরত দেয় (কতগুলো পাওয়া গেছে)।
  async function preload() {
    const ids = Object.keys(PHRASES);
    await Promise.all(ids.map(async (id) => {
      try {
        const res = await fetch('audio/' + PHRASES[id].file);
        if (!res.ok) { buffers[id] = null; return; }
        const data = await res.arrayBuffer();
        buffers[id] = await ctx.decodeAudioData(data);
      } catch (e) {
        buffers[id] = null;
      }
    }));
    return { found: ids.filter((id) => buffers[id]).length, total: ids.length };
  }

  function stopAll() {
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

  // স্পষ্ট বিপদ সংকেত: ৩টি উঁচু বিপ (~০.৬ সেকেন্ড)
  function beep() {
    if (!ctx) return 0;
    wake();
    const t0 = ctx.currentTime + 0.02;
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 1000;
      const s = t0 + i * 0.2;
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(0.6, s + 0.01);
      g.gain.setValueAtTime(0.6, s + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.14);
      osc.connect(g).connect(ctx.destination);
      osc.start(s);
      osc.stop(s + 0.15);
    }
    return 650; // মিলিসেকেন্ড
  }

  function speakTTS(text) {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    if (bnVoice) { u.voice = bnVoice; u.lang = bnVoice.lang; } else { u.lang = 'bn-BD'; }
    u.rate = 1.05;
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
      src.connect(ctx.destination);
      src.onended = () => { if (current === src) current = null; };
      current = src;
      src.start();
      return 'clip';
    }
    speakTTS(PHRASES[id].text);
    return 'tts';
  }

  // id বলা। danger=true হলে আগের সব থামিয়ে বিপ + কম্পন, তারপর কথা।
  function say(id, { danger = false } = {}) {
    if (!PHRASES[id]) return;
    if (danger) {
      stopAll();
      if ('vibrate' in navigator) navigator.vibrate([300, 100, 300, 100, 600]);
      const ms = beep();
      busyUntil = performance.now() + ms;
      setTimeout(() => playClip(id), ms);
      return;
    }
    playClip(id);
  }

  return {
    unlock, preload, say, stopAll, isBusy,
    hasClip: (id) => !!buffers[id],
    voiceInfo: () => (bnVoice ? `${bnVoice.name} (${bnVoice.lang})` : 'কোনো বাংলা কণ্ঠ পাওয়া যায়নি'),
  };
})();
