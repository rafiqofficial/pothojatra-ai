// মুখে প্রশ্ন: "সামনে কী আছে?", "বামে কী আছে?", "এটা কী?", "লোকেশন পাঠাও"। পুরোটাই ফোনে, ইন্টারনেট ছাড়া।
// প্যাক (~৪৩ MB) একবার নামাতে হয়। প্যাক না থাকলেও পর্দার বামে/মাঝে/ডানে ট্যাপে একই উত্তর মেলে।
'use strict';

const Ask = (() => {
  const CACHE = 'pothojatra-voicepack-v1';   // sw.js-এর KEEP তালিকায়ও আছে
  // বড় ফাইল ৪.৫ MB-র টুকরো: নামা মাঝপথে থামলে বাকি টুকরো থেকে শুরু হয়
  const FILES = [
    ['models/voice-bn/encoder.part0', 4500000],
    ['models/voice-bn/encoder.part1', 4500000],
    ['models/voice-bn/encoder.part2', 4500000],
    ['models/voice-bn/encoder.part3', 4500000],
    ['models/voice-bn/encoder.part4', 4500000],
    ['models/voice-bn/encoder.part5', 3714060],
    ['models/voice-bn/decoder.onnx', 2093080],
    ['models/voice-bn/joiner.onnx', 259483],
    ['models/voice-bn/tokens.txt', 6252],
    ['vendor/ort/ort-wasm.part0', 4500000],
    ['vendor/ort/ort-wasm.part1', 4500000],
    ['vendor/ort/ort-wasm.part2', 4500000],
    ['vendor/ort/ort-wasm.part3', 1348852],
    ['vendor/ort/ort-wasm-simd-threaded.mjs', 24738],
    ['vendor/ort/ort.wasm.min.js', 53796],
  ];
  const MAX_MS = 6000, SILENCE_MS = 900, NO_SPEECH_MS = 3500;
  let worker = null, state = 'none';   // none | downloading | stored | loading | ready
  let seq = 0;
  const waiting = new Map();

  // ---------- প্যাক ----------
  async function stored() {
    if (!('caches' in window)) return false;
    const c = await caches.open(CACHE);
    return (await Promise.all(FILES.map(([u]) => c.match(u)))).every(Boolean);
  }
  function show(text) {
    const val = { none: 'নামান', downloading: 'নামছে…', stored: 'আছে', loading: 'আছে', ready: 'আছে' }[state];
    label('btn-voicepack', val, 'প্রশ্ন শোনার প্যাক: ' + val);
    if (text !== undefined) $('voicepack-status').textContent = text;
  }
  async function download() {
    if (state !== 'none') return;
    state = 'downloading'; show('শুরু হচ্ছে…');
    const total = FILES.reduce((a, f) => a + f[1], 0);
    let got = 0, shown = -1;
    try {
      const c = await caches.open(CACHE);
      for (const [url, size] of FILES) {
        if (await c.match(url)) { got += size; continue; }
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error(url + ' ' + res.status);
        const reader = res.body.getReader(), parts = [];
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          parts.push(value); got += value.length;
          const pct = Math.min(99, Math.floor((got / total) * 100));
          if (pct >= shown + 5) { shown = pct; show(`নামছে: ${pct.toLocaleString('bn')}%`); }
        }
        await c.put(url, new Response(new Blob(parts), { headers: { 'Content-Type': res.headers.get('Content-Type') || 'application/octet-stream' } }));
      }
      state = 'stored';
      show('প্যাক প্রস্তুত। এখন ইন্টারনেট ছাড়াই মুখে প্রশ্ন করা যাবে।');
    } catch (e) {
      console.warn('voice pack', e);
      state = 'none';
      show('নামানো শেষ হয়নি। ইন্টারনেট দেখে আবার চাপুন, যতটা নেমেছে সেখান থেকে শুরু হবে।');
    }
  }

  // ---------- মডেল (আলাদা থ্রেড) ----------
  function load() {
    if (worker || state !== 'stored') return;
    state = 'loading'; show();
    if (Sound.context()) prepareMic().catch(() => {});
    worker = new Worker('js/voice-worker.js');
    worker.onmessage = ({ data }) => {
      if (data.type === 'ready') { state = 'ready'; show(); return; }
      const done = waiting.get(data.id);
      if (done) { waiting.delete(data.id); done(data); }
      if (data.type === 'error') {
        console.warn('voice', data.message);
        if (state === 'loading') { state = 'stored'; worker.terminate(); worker = null; show('প্রশ্ন শোনার প্যাক এই ফোনে খোলেনি।'); }
      }
    };
    worker.onerror = (e) => { console.warn('voice worker', e.message); state = 'stored'; worker = null; show('প্রশ্ন শোনার প্যাক এই ফোনে খোলেনি।'); };
    worker.postMessage({ type: 'load' });
  }
  const recognize = (samples) => new Promise((resolve) => {
    const id = ++seq;
    waiting.set(id, resolve);
    worker.postMessage({ type: 'run', id, samples }, [samples.buffer]);
  });

  // ---------- শোনা ----------
  function to16k(chunks, rate) {
    const n = chunks.reduce((a, c) => a + c.length, 0), all = new Float32Array(n);
    let o = 0;
    for (const c of chunks) { all.set(c, o); o += c.length; }
    if (rate === 16000) return all;
    const step = rate / 16000, out = new Float32Array(Math.floor(n / step));
    for (let i = 0; i < out.length; i++) { // গড় নিয়ে নামানো (উঁচু কম্পাঙ্কের গোলমাল কমে)
      const a = Math.floor(i * step), b = Math.max(a + 1, Math.min(n, Math.floor((i + 1) * step)));
      let s = 0;
      for (let k = a; k < b; k++) s += all[k];
      out[i] = s / (b - a);
    }
    return out;
  }
  let stopListening = null, micReady = null;
  // মাইকের ছোট প্রোগ্রামটা আগেই খুলে রাখা, যাতে বোতাম চাপার পর দেরি না হয়
  const prepareMic = () => (micReady = micReady || Sound.context().audioWorklet.addModule('js/mic-worklet.js').catch((e) => { micReady = null; throw e; }));
  // কথা শুরু হওয়ার পর একটু চুপ হলেই থামে। কথা না এলে null।
  async function listen() {
    const ctx = Sound.context();
    if (navigator.audioSession) { try { navigator.audioSession.type = 'play-and-record'; } catch (e) { /* পুরনো ব্রাউজার */ } }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    try {
      await prepareMic();
      const src = ctx.createMediaStreamSource(stream), node = new AudioWorkletNode(ctx, 'mic');
      src.connect(node);
      Sound.cue(2);
      return await new Promise((resolve) => {
        const chunks = [], t0 = performance.now();
        // সময় মাপা হয় শব্দের নমুনা গুনে, ঘড়ি দিয়ে নয়: ক্যামেরার হিসাবে পাতা আটকে গেলে টুকরোগুলো একসাথে আসে
        let heardN = 0, floor = 0.01, spoke = false, lastLoud = 0;
        const end = () => { clearInterval(guard); stopListening = null; node.port.onmessage = null; src.disconnect(); node.disconnect(); resolve(spoke ? to16k(chunks, ctx.sampleRate) : null); };
        const guard = setInterval(() => { if (performance.now() - t0 > MAX_MS + 4000) end(); }, 300);
        stopListening = () => { spoke = spoke || chunks.length > 0; end(); };
        node.port.onmessage = ({ data }) => {
          const t = (heardN / ctx.sampleRate) * 1000;
          heardN += data.length;
          if (t < 180) return;             // নিজের "বলুন" সংকেত বাদ
          chunks.push(data);
          let e = 0;
          for (const v of data) e += v * v;
          e = Math.sqrt(e / data.length);
          if (!spoke) floor = Math.min(0.05, floor * 0.98 + e * 0.02);
          const loud = e > Math.max(0.012, floor * 2.5);
          if (loud) { lastLoud = t; if (t > 250) spoke = true; }
          $('btn-ask').style.setProperty('--level', Math.min(1, e * 8).toFixed(2));
          if ((spoke && t - lastLoud > SILENCE_MS) || t > MAX_MS || (!spoke && t > NO_SPEECH_MS)) end();
        };
      });
    } finally {
      stream.getTracks().forEach((t) => t.stop());
      Sound.releaseMicRoute();
    }
  }

  // ---------- প্রশ্ন থেকে কাজ ----------
  const ACTIONS = {
    sos: () => openSos(null),
    location: () => openSos(null, { calm: true }),
    money: () => (OUR_MODELS.includes('taka') ? Money.ask() : Sound.say('ask_fail')),
    footpath: () => answerFootpath(),
    left: () => answerDir('left'),
    right: () => answerDir('right'),
    center: () => answerDir('center'),
    around: () => {
      const all = ['center', 'left', 'right'].flatMap((d) => { const q = engine.query(d); return q[0].startsWith('none_') ? [] : q; });
      answer(all.length ? all : ['status_none']);
    },
    what: whatIsThis,
    quiet: () => setVerbosity('low'),
    talk: () => setVerbosity('high'),
    stop: () => $('btn-stop').click(),
    help: () => answer('ask_help'),
  };
  async function ask() {
    if (!running) return;
    if (stopListening) { stopListening(); return; }
    if (asking) return;
    if (state === 'stored') load();
    if (state !== 'ready') { answer(state === 'loading' ? 'loading' : 'ask_not_ready'); return; }
    asking = true;
    Sound.stopAll();
    const btn = $('btn-ask');
    btn.classList.add('listening');
    label('btn-ask', 'শুনছি…');
    caption('শুনছি… বলুন');
    let run = () => answer('ask_fail');
    try {
      const samples = await listen();
      Sound.cue(1);
      if (samples) {
        caption('ভাবছি…');
        const r = await recognize(samples);
        const intent = r.type === 'text' ? intentOf(r.text) : null;
        Ask.last = { text: r.text, ms: r.ms, intent };
        if (intent) run = ACTIONS[intent];
      }
    } catch (e) {
      console.warn('listen', e);
      run = () => answer('ask_no_mic');
    }
    asking = false;
    btn.classList.remove('listening');
    label('btn-ask', 'প্রশ্ন করুন', 'মুখে প্রশ্ন করুন। যেমন: সামনে কী আছে?');
    if (running) run();
  }

  $('btn-ask').addEventListener('click', ask);
  $('btn-voicepack').addEventListener('click', download);
  $('btn-start').addEventListener('click', () => { // ক্যামেরা চালু হওয়ার পর পেছনে মডেল খোলা
    const w = setInterval(() => { if (running) { clearInterval(w); setTimeout(load, 1500); } }, 400);
    setTimeout(() => clearInterval(w), 60000);
  });
  stored().then((ok) => { state = ok ? 'stored' : 'none'; show(); });

  return { ask, last: null, state: () => state, load };
})();
