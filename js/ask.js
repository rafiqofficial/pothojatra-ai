// মুখে প্রশ্ন: "সামনে কী আছে?", "কোন দিকে যাব?", "এটা কত টাকার নোট?"। পুরোটাই ফোনে, ইন্টারনেট ছাড়া।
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
    worker = new Worker('js/voice-worker.js');
    worker.onmessage = ({ data }) => {
      if (data.type === 'ready') {
        state = 'ready'; show();
        standby();
        return;
      }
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
  let micReady = null;
  // মাইকের ছোট প্রোগ্রামটা আগেই খুলে রাখা, যাতে বোতাম চাপার পর দেরি না হয়
  const prepareMic = () => (micReady = micReady || Sound.context().audioWorklet.addModule('js/mic-worklet.js').catch((e) => { micReady = null; throw e; }));

  // ---------- একটানা প্রশ্ন ----------
  // একবার চাপলে (বা মুখে "ভয়েস চালু করো" বললে) চালু, যতবার খুশি প্রশ্ন করা যায়। বন্ধ হয় পর্দায় একবার ট্যাপ করলে, বা
  // "ভয়েস বন্ধ করো" বললে। এ সময় অ্যাপ নিজে থেকে "ডানে বাধা, বামে বাধা" বলে না, শুধু প্রশ্নের উত্তর দেয় (গাড়ির বিপদ
  // আর একদম সামনের বাধা বাদে, js/engine.js: quiet)। "পথ দেখাও" বললে নিজে থেকে বলা আবার চালু হয়, "চুপ করো" বললে থামে।
  // অ্যাপ কথা বলার সময় মাইকের শব্দ ফেলে দেওয়া হয়।
  const TAIL_MS = 350;          // অ্যাপের কথা শেষ হওয়ার পর ঘরের প্রতিধ্বনি থামার সময়
  const NEAR_SNR = 6;           // এতটা জোরে (মুখের কাছে) বলা অথচ বোঝা যায়নি → "বুঝতে পারিনি"
  const FAR_VOICE = 0.35;       // ব্যবহারকারীর গলার চেনা মাত্রার এর চেয়ে আস্তে = দূরের অন্য কেউ, বাদ
  const FAIL_GAP_MS = 12000;    // "বুঝতে পারিনি" এর চেয়ে ঘন ঘন নয়
  const WHICH_MS = 10000;       // "লাইট বন্ধ করব, নাকি ভয়েস?"-এর উত্তর এতক্ষণ ধরা হয়
  let live = null;              // ভয়েস চালু: { stream, src, node, ep, busy, mutedUntil }
  let ears = null;              // হাত ছাড়া শোনা: একই রকম, কিন্তু শুধু "ভয়েস চালু করো" ধরনের কয়টা কথা (js/intents.js: wakeIntent)
  let lastFailAt = -Infinity, lastAnswer = null, whichAt = -Infinity;
  let myLevel = 0;              // বোঝা প্রশ্নগুলো কত জোরে বলা হয়েছিল (ব্যবহারকারীর গলার মাত্রা)
  // হাত ছাড়া শোনা: রাস্তার শব্দে যেন ফোন সারাক্ষণ কথা চেনার কাজ না করে, তাই শুধু মুখের কাছের ছোট কথা
  const WAKE = { snr: 5, maxMs: 4200, gapMs: 900 };
  let handsFree = localStorage.getItem('handsFree') !== 'off';

  // ভয়েস চালু: প্রতিধ্বনি আর গোলমাল কমানো চালু। autoGainControl বন্ধ: চালু থাকলে দূরের মানুষের কথাও জোরে শোনায়।
  const ASK_MIC = { echoCancellation: true, noiseSuppression: true, autoGainControl: false };
  // হাত ছাড়া শোনা: সব বন্ধ, কারণ iPhone-এ এগুলো চালু থাকলে অ্যাপের নিজের কথা আস্তে শোনায়
  const WAKE_MIC = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  const stopTracks = (stream) => stream && stream.getTracks().forEach((t) => t.stop());
  const micRoute = () => { if (navigator.audioSession) { try { navigator.audioSession.type = 'play-and-record'; } catch (e) { /* পুরনো ব্রাউজার */ } } };
  async function attach(stream, ended) {
    await prepareMic();
    const ctx = Sound.context(), src = ctx.createMediaStreamSource(stream), node = new AudioWorkletNode(ctx, 'mic');
    src.connect(node);
    const l = { stream, src, node, ep: createEndpointer(ctx.sampleRate), busy: false, mutedUntil: 0, ranAt: -Infinity };
    node.port.onmessage = ({ data }) => heard(l, data);
    stream.getAudioTracks()[0].addEventListener('ended', ended); // ফোনকল বা অন্য অ্যাপ মাইক নিয়ে নিলে
    setTimeout(Torch.sync, 600);                                  // মাইক চালু হলে iPhone-এ বাতির অবস্থা বদলে যেতে পারে
    return l;
  }
  function detach(l) {
    if (!l) return;
    l.node.port.onmessage = null; l.src.disconnect(); l.node.disconnect();
    stopTracks(l.stream);
  }

  async function on() {
    if (!running || live || asking) return;
    if (state === 'stored') load();
    if (state !== 'ready') { answer(state === 'loading' ? 'loading' : 'ask_not_ready'); return; }
    asking = true;
    try {
      micRoute();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: ASK_MIC });
      if (!running || !asking) { stopTracks(stream); return; }
      detach(ears); ears = null; stopTracks(spare); spare = null;
      live = await attach(stream, () => off(true));
      showMode(true);
      engine.setQuiet(true);
      answer('voice_on');
    } catch (e) {
      console.warn('listen', e);
      asking = false; live = null; if (!ears) Sound.releaseMicRoute();
      answer('ask_no_mic');
    }
  }
  function off(quiet = false) {
    asking = false; whichAt = -Infinity;
    if (!live) return;
    const l = live; live = null;
    detach(l);
    Sound.releaseMicRoute();
    showMode(false);
    setTimeout(() => { if (!live) engine.setQuiet(false); }, quiet ? 0 : 1100); // "বন্ধ হয়েছে" শেষ হওয়ার পর
    if (!quiet && running) answer('voice_off');
    setTimeout(standby, 400);
  }
  // হাত ছাড়া শোনা চালু। spare: "শুরু" চাপার সময় ক্যামেরার সাথেই নেওয়া মাইক, যাতে আলাদা অনুমতি না লাগে
  let waking = false, spare = null;
  async function standby() {
    const want = () => running && !live && !asking && !ears && handsFree && state === 'ready' && document.visibilityState === 'visible';
    if (!want() || waking) return;
    waking = true;
    const given = spare && spare.getAudioTracks()[0].readyState === 'live' ? spare : null; spare = null;
    try {
      micRoute();
      const stream = given || await navigator.mediaDevices.getUserMedia({ audio: WAKE_MIC });
      if (!want()) { stopTracks(stream); return; }
      ears = await attach(stream, sleep);
      if (live || !running) sleep();
    } catch (e) { console.warn('hands free', e); if (!live) Sound.releaseMicRoute(); } finally { waking = false; }
  }
  function sleep() { const l = ears; ears = null; if (l) { detach(l); if (!live) Sound.releaseMicRoute(); } }
  // "শুরু" চাপার সময়ের মাইক: মডেল খুলতে বাকি থাকলে খোলা পর্যন্ত অপেক্ষা
  function adopt(stream) {
    if (!handsFree || state === 'none' || state === 'downloading') { stopTracks(stream); return; }
    spare = stream; standby();
  }
  function showMode(yes) {
    $('btn-ask').classList.toggle('listening', yes);
    $('btn-ask').setAttribute('aria-pressed', String(yes));
    $('run-screen').classList.toggle('asking', yes);
    label('btn-ask', yes ? 'শুনছি' : 'প্রশ্ন করুন', yes ? 'প্রশ্ন শোনা চলছে। বন্ধ করতে পর্দায় একবার চাপুন' : 'মুখে প্রশ্ন করুন। একবার চাপলে যতবার খুশি প্রশ্ন করা যায়');
  }

  async function heard(l, chunk) {
    if (l !== live && l !== ears) return;
    const now = performance.now(), awake = l === live;
    if (Sound.isBusy()) l.mutedUntil = now + TAIL_MS;
    const seg = l.ep.feed(chunk, now < l.mutedUntil);
    if (awake) $('btn-ask').style.setProperty('--level', Math.min(1, l.ep.level * 8).toFixed(2));
    // "এটা কত টাকার নোট?" বলতে বলতেই নোট সরে যেতে পারে: কথা চলার সময়েই কয়েকটা ছবি তুলে রাখা (js/money.js), অন্য কথা হলে মুছে যায়
    if (awake ? l.ep.speaking() : l.ep.strong(WAKE.snr)) Money.keep();
    if (!seg) return;
    if (l.busy || seg.level < myLevel * FAR_VOICE || (!awake && (seg.snr < WAKE.snr || seg.ms > WAKE.maxMs || now - l.ranAt < WAKE.gapMs))) { if (!l.busy) Money.forget(); return; }
    l.busy = true;
    try {
      const r = await recognize(to16k(seg.chunks, Sound.context().sampleRate));
      l.ranAt = performance.now();
      if (awake ? live !== l : ears !== l) return;
      const intent = r.type !== 'text' ? null : awake ? intentOf(r.text, true) : wakeIntent(r.text);
      Ask.last = { text: r.text, ms: r.ms, intent, snr: +seg.snr.toFixed(1), len: Math.round(seg.ms), awake, shown: !awake && !intent };
      if (intent !== 'money') Money.forget();
      if (awake) handle(intent, r.text || '', seg);
      else if (intent === 'voice_on') on();
      else if (intent && !Act.open() && !sosOpen) ACTIONS[intent]();
    } finally { l.busy = false; }
  }
  function handle(intent, text, seg) {
    // "লাইট বন্ধ করব, নাকি ভয়েস?"-এর পরে শুধু "লাইট" বা "ভয়েস" বললেও হয়
    if (performance.now() - whichAt < WHICH_MS && (!intent || intent === 'off_any')) intent = whichOff(text) || intent;
    if (intent) { myLevel = myLevel ? myLevel * 0.7 + seg.level * 0.3 : seg.level; 
      // মোড়ে "কোন দিকে যাবেন?"-এর উত্তর: "ডানে", "বামে যাব", "সোজা"
      const dir = Where.choosing() && { left: 'left', go_left: 'left', right: 'right', go_right: 'right', center: 'center', guide: 'center' }[intent];
      if (dir) Where.lookTo(dir); else ACTIONS[intent]();
      return;
    }
    // প্রশ্ন নয়: চুপ। শুধু মুখের কাছে জোরে বলা, প্রশ্নের মতো ছোট কথা হলে জানানো হয় যে বোঝা যায়নি
    const words = text.trim().split(/\s+/).length, now = performance.now();
    if (seg.snr >= NEAR_SNR && words >= 2 && words <= 8 && soundsAsking(text) && now - lastFailAt > FAIL_GAP_MS) {
      lastFailAt = now;
      answer(words >= 3 ? 'ask_unknown' : 'ask_fail'); // কথাটা বোঝা গেছে কিন্তু উত্তর জানা নেই, নাকি শোনাই যায়নি
    }
  }

  // ---------- প্রশ্ন থেকে কাজ ----------
  const seen = (groups) => engine.nearest(groups);
  const afterDanger = (f) => { if (Sound.inDanger()) setTimeout(() => { if (running) afterDanger(f); }, 250); else f(); }; // বিপদের কথা আগে শেষ হোক
  const ACTIONS = {
    ask_off: () => off(),
    voice_on: () => answer('voice_on'),
    // শুধু "বন্ধ করো": লাইট আর ভয়েস দুটোই চালু থাকলে কোনোটাই বন্ধ হয় না, জিজ্ঞেস করা হয়
    off_any: () => { if (Torch.lit) { whichAt = performance.now(); answer('which_off'); } else off(); },
    sos: () => { off(true); Act.start('sos'); },
    location: () => Act.start('location', Ask.last.text),
    message: () => Act.start('message', Ask.last.text),
    call: () => Act.start('call', Ask.last.text),
    where: () => Where.tell(),
    zebra: () => afterDanger(Where.zebra),
    turn_left: () => Where.lookTo('left'),
    turn_right: () => Where.lookTo('right'),
    cancel: () => { if (Act.open()) { Act.close(); answer('act_cancel'); } },
    torch_on: () => Watch.torch(true).then((id) => answer(id)),
    torch_off: () => { whichAt = -Infinity; Watch.torch(false).then((id) => answer(id)); },
    money: () => (OUR_MODELS.includes('taka') ? Money.ask() : Sound.say('ask_fail')),
    footpath: () => answerFootpath(),
    // "আগাবো?", "কোন দিকে যাব?", "কী করব বুঝতেছি না": কী বাধা আর কোন দিকে
    guide: () => afterDanger(() => answer(engine.advise(), 'center')),
    go_left: () => afterDanger(() => answer(engine.checkSide('left'), 'left')),
    go_right: () => afterDanger(() => answer(engine.checkSide('right'), 'right')),
    // "আমাকে পথ দেখাও": এখনই দিক, আর এরপর থেকে নিজে থেকেই বলতে থাকে (প্রশ্নও করা যায়)
    lead: () => afterDanger(() => { const ids = ['okay', ...engine.advise()]; engine.setQuiet(false, true); answer(ids, 'center'); }),
    quiet: () => { engine.setQuiet(true); answer('okay'); },
    find: () => afterDanger(() => {
      const want = findTarget(Ask.last.text), d = lastAllDets.filter((x) => want.includes(x.cls) && x.score >= Math.max(0.4, Thresholds.of(x.cls) - 0.05)).sort((a, b) => b.score - a.score)[0];
      if (!d && !General.knows(want[0]) && !Street.knows(want[0])) { answer('ask_unknown'); return; } // ডাস্টবিন, রাস্তার গাছ: মডেল চেনে না
      if (!d) { answer(PHRASES['name_' + want[0]] ? ['name_' + want[0], 'not_seen'] : 'not_seen'); return; }
      const dir = dirOf(d.box);
      answer([atId(dir, zoneOf(d.box, 1, byFoot(CLASS_TO_GROUP[d.cls] || 'obstacle'), CLASS_TO_GROUP[d.cls] || 'obstacle')), whatId(d.cls)], dir);
    }),
    // রাস্তা পার হওয়া: ক্যামেরা দূরের বা পাশের গাড়ি নিশ্চিত দেখে না, তাই কখনো "পার হোন" বলা হয় না
    cross: () => { const v = seen(['car', 'bigvehicle', 'motorcycle', 'bicycle', 'rickshaw', 'cng', 'van']); answer([...(v ? [v] : []), 'cross_help']); },
    vehicle: () => answer(seen(['car', 'bigvehicle', 'motorcycle', 'bicycle', 'rickshaw', 'cng', 'van']) || 'status_none'),
    people: () => answer(seen(['person']) || 'status_none'),
    left: () => answerDir('left'),
    right: () => answerDir('right'),
    center: () => answerDir('center'),
    around: () => {
      const all = ['center', 'left', 'right'].flatMap((d) => { const q = engine.query(d); return q[0].startsWith('none_') ? [] : q; });
      answer(all.length ? all : ['status_none']);
    },
    again: () => { if (lastAnswer) answer(lastAnswer); },
    what: whatIsThis,
    less: () => setVerbosity('low'),
    talk: () => setVerbosity('high'),
    stop: () => { off(true); $('btn-stop').click(); },
    help: () => answer('ask_help'),
  };
  // ব্যবহারকারী এই মুহূর্তে প্রশ্ন করছেন বা প্রশ্নটা বোঝা হচ্ছে (তখন সাধারণ কথা একটু অপেক্ষা করে; কাছের বাধা আর বিপদ নয়)
  const hearing = () => (!!live && (live.busy || live.ep.speaking())) || (!!ears && ears.ep.strong(WAKE.snr, 2600));

  $('btn-ask').addEventListener('click', () => (asking ? off() : on()));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') { off(true); sleep(); } else setTimeout(standby, 1200); });
  $('btn-stop').addEventListener('click', () => { stopTracks(spare); spare = null; sleep(); });
  const showHands = () => label('btn-hands', handsFree ? 'চালু' : 'বন্ধ', 'হাত না লাগিয়ে ভয়েস: ' + (handsFree ? 'চালু' : 'বন্ধ'));
  $('btn-hands').addEventListener('click', () => { handsFree = !handsFree; localStorage.setItem('handsFree', handsFree ? 'on' : 'off'); showHands(); });
  showHands();
  $('btn-voicepack').addEventListener('click', download);
  const known = stored().then((ok) => { state = ok ? 'stored' : 'none'; show(); });

  // এইমাত্র শোনা প্রশ্ন (পর্দায় দেখানোর জন্য), একবারই
  const heardText = () => { const t = Ask.last && !Ask.last.shown ? Ask.last.text : ''; if (Ask.last) Ask.last.shown = true; return t; };

  return { on, off, hearing, heardText, adopt, standby, active: () => !!live, listening: () => !!ears, remember: (ids) => { lastAnswer = ids; }, last: null, state: () => state, load,
    // ভয়েস প্যাক ফোনে আছে কি না জানা হলে; থাকলে "শুরু"-র সময়েই মাইকের অনুমতি নেওয়া যায়
    known, wantsMic: () => state === 'stored' || state === 'loading' || state === 'ready', WAKE_MIC };
})();
