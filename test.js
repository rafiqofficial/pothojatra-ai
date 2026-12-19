// পথযাত্রা AI — ফোন সক্ষমতা পরীক্ষা
// নিয়ম: প্রতিটি ফলাফল আসল API থেকে আসে। কোনো নকল "পাস" নেই।
'use strict';

// ---------- ফলাফল তালিকা ----------
const TESTS = {
  camera: 'পেছনের ক্যামেরা',
  speech: 'বাংলা কণ্ঠ',
  vibe:   'কম্পন',
  geo:    'অবস্থান (GPS)',
  wake:   'স্ক্রিন চালু রাখা',
  motion: 'নড়াচড়া সেন্সর',
};
const LABEL = { pass: '✅ পাস', fail: '❌ ফেল', partial: '⚠️ আংশিক', wait: '⏳ এখনও পরীক্ষা হয়নি' };
const state = {};
for (const k of Object.keys(TESTS)) state[k] = 'wait';

function renderSummary() {
  const ul = document.getElementById('summary');
  ul.innerHTML = '';
  for (const [k, name] of Object.entries(TESTS)) {
    const li = document.createElement('li');
    li.className = state[k];
    li.textContent = `${name}: ${LABEL[state[k]]}`;
    ul.appendChild(li);
  }
}
function setResult(key, status, message) {
  state[key] = status;
  out(key, message);
  renderSummary();
}
function out(key, message) {
  document.getElementById('out-' + key).textContent = message;
}
const $ = (id) => document.getElementById(id);
const errText = (e) => (e && (e.name ? e.name + ': ' : '') + (e.message || '')) || String(e);

// ---------- HTTPS পরীক্ষা ----------
(function checkSecure() {
  const el = $('secure');
  if (window.isSecureContext) {
    el.textContent = 'নিরাপদ সংযোগ (HTTPS) আছে ✅';
  } else {
    el.textContent = 'সতর্কতা: পেজটি HTTPS-এ খোলা হয়নি। ক্যামেরা, অবস্থান ও Wake Lock কাজ করবে না।';
    el.classList.add('bad');
  }
})();

// ---------- ১. ক্যামেরা ----------
$('btn-camera').addEventListener('click', async () => {
  out('camera', 'ক্যামেরা চালু হচ্ছে…');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return setResult('camera', 'fail', 'এই ব্রাউজারে getUserMedia নেই (HTTPS না হলে এমন হয়)।');
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
    const video = $('video');
    video.srcObject = stream;
    video.classList.add('on');
    await video.play().catch(() => {});
    const track = stream.getVideoTracks()[0];
    const s = track.getSettings ? track.getSettings() : {};
    // ভিডিওর আসল মাপ পেতে একটু অপেক্ষা
    await new Promise((r) => (video.videoWidth ? r() : video.addEventListener('loadedmetadata', r, { once: true })));
    const info = `ক্যামেরা: ${track.label || 'নাম জানা নেই'}\nমাপ: ${video.videoWidth}×${video.videoHeight}\nদিক (facingMode): ${s.facingMode || 'ব্রাউজার জানায়নি'}`;
    if (s.facingMode === 'environment') {
      setResult('camera', 'pass', 'পেছনের ক্যামেরা চলছে।\n' + info);
    } else {
      setResult('camera', 'partial',
        'ক্যামেরা চলছে, কিন্তু এটি পেছনের ক্যামেরা কিনা ব্রাউজার নিশ্চিত করেনি। ছবি দেখে নিজে মিলিয়ে নিন।\n' + info);
    }
  } catch (e) {
    setResult('camera', 'fail', 'ক্যামেরা চালু হয়নি।\n' + errText(e) +
      (e && e.name === 'NotAllowedError' ? '\n(অনুমতি দেওয়া হয়নি। Chrome-এর সেটিংসে ক্যামেরার অনুমতি দিন।)' : ''));
  }
});

// ---------- ২. বাংলা কণ্ঠ ----------
const SPEECH_TEXT = 'সামনে প্রায় ৩ মিটার দূরে গর্ত, থামুন';

function loadVoices(timeoutMs = 3000) {
  return new Promise((resolve) => {
    const v = speechSynthesis.getVoices();
    if (v.length) return resolve(v);
    const done = () => resolve(speechSynthesis.getVoices());
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, timeoutMs);
  });
}
const isBn = (v) => /^bn([-_]|$)/i.test(v.lang);

$('btn-speech').addEventListener('click', async () => {
  $('confirm-speech').hidden = true;
  if (!('speechSynthesis' in window)) {
    return setResult('speech', 'fail', 'এই ব্রাউজারে speechSynthesis নেই।');
  }
  out('speech', 'কণ্ঠের তালিকা আনা হচ্ছে…');
  const voices = await loadVoices();

  const ul = $('voices');
  ul.innerHTML = '';
  voices.forEach((v) => {
    const li = document.createElement('li');
    li.textContent = `${v.name} — ${v.lang}${v.localService ? ' (অফলাইন)' : ' (অনলাইন)'}`;
    if (isBn(v)) li.className = 'bn';
    ul.appendChild(li);
  });

  const bnVoices = voices.filter(isBn);
  const voice = bnVoices.find((v) => /bn[-_]BD/i.test(v.lang)) ||
                bnVoices.find((v) => /bn[-_]IN/i.test(v.lang)) ||
                bnVoices[0];

  let msg = `মোট কণ্ঠ: ${voices.length}টি। বাংলা কণ্ঠ: ${bnVoices.length}টি।`;
  if (!voice) {
    return setResult('speech', 'fail', msg +
      '\nকোনো বাংলা (bn-BD / bn-IN) কণ্ঠ পাওয়া যায়নি।\nসমাধান: ফোনের Settings → Text-to-speech → Google → বাংলা ভয়েস ডাউনলোড করুন, তারপর আবার চেষ্টা করুন।');
  }
  msg += `\nব্যবহৃত কণ্ঠ: ${voice.name} (${voice.lang})${voice.localService ? ' — অফলাইনে চলে' : ' — ইন্টারনেট লাগতে পারে'}`;
  out('speech', msg + '\nবলা হচ্ছে…');

  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(SPEECH_TEXT);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = 1;
  let started = false;
  u.onstart = () => { started = true; };
  u.onend = () => {
    out('speech', msg + '\nকথা শেষ হয়েছে (ব্রাউজার জানিয়েছে)। নিচে জানান আপনি শুনেছেন কিনা।');
    $('confirm-speech').hidden = false;
  };
  u.onerror = (e) => setResult('speech', 'fail', msg + '\nকথা বলতে সমস্যা: ' + (e.error || 'অজানা'));
  speechSynthesis.speak(u);
  setTimeout(() => {
    if (!started && state.speech === 'wait') {
      out('speech', msg + '\n৫ সেকেন্ডেও কথা শুরু হয়নি। নিচে জানান আপনি শুনেছেন কিনা।');
      $('confirm-speech').hidden = false;
    }
  }, 5000);
});

// ---------- ৩. কম্পন ----------
const VIB = {
  short:  { pattern: 100, name: 'ছোট' },
  long:   { pattern: 600, name: 'লম্বা' },
  danger: { pattern: [300, 100, 300, 100, 300, 100, 800], name: 'বিপদ' },
};
for (const [k, v] of Object.entries(VIB)) {
  $('btn-vib-' + k).addEventListener('click', () => {
    if (!('vibrate' in navigator)) {
      return setResult('vibe', 'fail', 'এই ব্রাউজারে navigator.vibrate নেই।');
    }
    const ok = navigator.vibrate(v.pattern);
    if (!ok) {
      return setResult('vibe', 'fail', `${v.name} কম্পন: ব্রাউজার অনুরোধ নেয়নি (false দিয়েছে)।`);
    }
    out('vibe', `${v.name} কম্পন পাঠানো হয়েছে। ব্রাউজার রাজি হয়েছে, কিন্তু ফোন আসলেই কেঁপেছে কিনা শুধু আপনি বলতে পারবেন।\n(ফোন সাইলেন্ট/ব্যাটারি সেভার মোডে থাকলে কম্পন বন্ধ থাকতে পারে।)`);
    $('confirm-vibe').hidden = false;
  });
}

// ব্যবহারকারীর নিশ্চিতকরণ (কণ্ঠ ও কম্পন)
document.querySelectorAll('[data-confirm]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.confirm;
    const yes = btn.dataset.val === 'yes';
    $('confirm-' + key).hidden = true;
    const prev = $('out-' + key).textContent;
    setResult(key, yes ? 'pass' : 'fail', prev + (yes ? '\n\nআপনি নিশ্চিত করেছেন: কাজ করেছে।' : '\n\nআপনি জানিয়েছেন: কাজ করেনি।'));
  });
});

// ---------- ৪. অবস্থান ----------
$('btn-geo').addEventListener('click', () => {
  if (!('geolocation' in navigator)) {
    return setResult('geo', 'fail', 'এই ব্রাউজারে geolocation নেই।');
  }
  out('geo', 'অবস্থান খোঁজা হচ্ছে… (খোলা জায়গায় দ্রুত পাওয়া যায়, ২০ সেকেন্ড পর্যন্ত লাগতে পারে)');
  navigator.geolocation.getCurrentPosition(
    (p) => {
      const c = p.coords;
      setResult('geo', 'pass',
        `অক্ষাংশ (lat): ${c.latitude.toFixed(6)}\nদ্রাঘিমাংশ (lng): ${c.longitude.toFixed(6)}\nআনুমানিক নির্ভুলতা: ±${Math.round(c.accuracy)} মিটার`);
    },
    (e) => {
      const why = { 1: 'অনুমতি দেওয়া হয়নি', 2: 'অবস্থান পাওয়া যায়নি (GPS বন্ধ?)', 3: 'সময় শেষ হয়ে গেছে' }[e.code] || '';
      setResult('geo', 'fail', `অবস্থান পাওয়া যায়নি: ${why}\n${e.message || ''}`);
    },
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
  );
});

// ---------- ৫. Wake Lock ----------
let wakeLock = null;
$('btn-wake').addEventListener('click', async () => {
  if (!('wakeLock' in navigator)) {
    return setResult('wake', 'fail', 'এই ব্রাউজারে Wake Lock API নেই।');
  }
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    setResult('wake', 'pass', 'Wake Lock চালু হয়েছে। এই পেজ খোলা থাকলে স্ক্রিন নিজে থেকে বন্ধ হওয়ার কথা নয়।\n(অ্যাপ বদলালে বা স্ক্রিন বন্ধ করলে এটি ছেড়ে যায় — সেটি স্বাভাবিক।)');
    wakeLock.addEventListener('release', () => {
      if (state.wake === 'pass') out('wake', 'Wake Lock ছেড়ে দেওয়া হয়েছে (পেজ লুকানো হয়েছিল)। আবার চালাতে বোতাম চাপুন।\nআগের পরীক্ষায় এটি কাজ করেছিল।');
    });
  } catch (e) {
    setResult('wake', 'fail', 'Wake Lock চালু হয়নি।\n' + errText(e));
  }
});

// ---------- ৬. DeviceMotion ----------
$('btn-motion').addEventListener('click', async () => {
  if (!('DeviceMotionEvent' in window)) {
    return setResult('motion', 'fail', 'এই ব্রাউজারে DeviceMotionEvent নেই।');
  }
  // iPhone-এ অনুমতি চাইতে হয়; Android Chrome-এ এটি থাকে না
  if (typeof DeviceMotionEvent.requestPermission === 'function') {
    try {
      const r = await DeviceMotionEvent.requestPermission();
      if (r !== 'granted') return setResult('motion', 'fail', 'সেন্সরের অনুমতি দেওয়া হয়নি।');
    } catch (e) {
      return setResult('motion', 'fail', 'সেন্সরের অনুমতি চাওয়া যায়নি: ' + errText(e));
    }
  }
  out('motion', '৩ সেকেন্ড ধরে শোনা হচ্ছে… ফোনটি একটু নাড়ান।');
  let count = 0, withData = 0, last = null;
  const onMotion = (ev) => {
    count++;
    const a = ev.accelerationIncludingGravity || ev.acceleration;
    if (a && a.x != null) { withData++; last = a; }
  };
  window.addEventListener('devicemotion', onMotion);
  setTimeout(() => {
    window.removeEventListener('devicemotion', onMotion);
    if (withData > 0) {
      setResult('motion', 'pass',
        `৩ সেকেন্ডে ${count}টি ঘটনা এসেছে, ${withData}টিতে আসল মান আছে।\nশেষ মান: x=${last.x.toFixed(2)}, y=${last.y.toFixed(2)}, z=${last.z.toFixed(2)}`);
    } else if (count > 0) {
      setResult('motion', 'partial', `${count}টি ঘটনা এসেছে, কিন্তু কোনোটিতে মান নেই (সেন্সর হয়তো নেই)।`);
    } else {
      setResult('motion', 'fail', '৩ সেকেন্ডে কোনো নড়াচড়ার ঘটনা আসেনি।\n(HTTPS না হলে বা Chrome-এর সেটিংসে Motion sensors বন্ধ থাকলে এমন হয়।)');
    }
  }, 3000);
});

renderSummary();
