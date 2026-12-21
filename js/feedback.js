// "ভুল ছিল": শেষ সতর্কতা ভুল হলে ব্যবহারকারী চাপেন। ফোনেই (localStorage) লেখা থাকে, কোথাও পাঠানো হয় না।
// পরে সেটিংস থেকে JSON ফাইল হিসেবে নেওয়া যায় — মাঠের ভুল দেখে জোন/মডেল ঠিক করতে।
'use strict';

(() => {
  const KEY = 'wrongAlerts';
  const MAX = 500;
  const load = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const save = (a) => localStorage.setItem(KEY, JSON.stringify(a.slice(-MAX)));

  function render() {
    const n = load().length;
    $('wrong-count').textContent = n ? `লগে ${n}টি ভুল সতর্কতা আছে।` : 'লগ খালি।';
    $('btn-wrong-export').disabled = !n;
    $('btn-wrong-clear').disabled = !n;
  }

  $('btn-wrong').addEventListener('click', () => {
    const now = Date.now();
    const s = lastSpoken;
    const entry = {
      time: new Date(now).toISOString(),
      said: s ? s.id : null,
      text: s ? PHRASES[s.id].text : null,
      secondsAgo: s ? Math.round((now - s.at) / 100) / 10 : null,
      decision: s ? s.decision || null : null,
      tracked: s ? s.present : [],           // ইঞ্জিনের বস্তু: দল:দিক:জোন (★ = মূল)
      detections: s ? s.raw || [] : [],      // মডেলের কাঁচা ফল: ক্লাস, নিশ্চয়তা, জোন, দিক, বাক্স
      nowTracked: lastResult ? lastResult.present : [],
      verbosity, inputSize,
      userAgent: navigator.userAgent,
    };
    const learned = Learn.noteWrong(s, s ? null : lastAllDets);
    entry.learned = learned;
    const a = load(); a.push(entry); save(a);
    Sound.stopAll();
    Sound.say('feedback_saved');
    $('last-msg').textContent = !s ? '📝 লেখা হলো (এখনো কোনো কথা বলা হয়নি)'
      : `📝 "${entry.text}" ভুল ছিল` + (learned && learned.raised ? ` — ${COCO_BN[learned.cls] || learned.cls}-এর সীমা এখন ${Math.round(learned.threshold * 100)}%` : '');
    render();
  });

  $('btn-wrong-export').addEventListener('click', () => {
    const data = JSON.stringify({ app: 'pothojatra-ai', exported: new Date().toISOString(), entries: load() }, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `pothojatra-wrong-alerts-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    $('wrong-count').textContent = 'ফাইল তৈরি হয়েছে — Downloads/Files দেখুন।';
  });

  $('btn-wrong-clear').addEventListener('click', () => {
    if (!confirm('ভুল সতর্কতার লগ মুছে ফেলবেন?')) return;
    localStorage.removeItem(KEY);
    render();
  });

  function renderLearn() {
    const list = Learn.summary();
    const ul = $('learn-list');
    ul.innerHTML = '';
    if (!list.length) { const li = document.createElement('li'); li.textContent = 'এখনো কিছু শেখা হয়নি।'; ul.appendChild(li); }
    list.forEach((x) => {
      const li = document.createElement('li');
      li.textContent = `${COCO_BN[x.cls] || x.cls}: ${x.wrong} বার ভুল — সীমা ${Math.round(x.base * 100)}% → ${Math.round(x.threshold * 100)}%`;
      ul.appendChild(li);
    });
    $('btn-learn-reset').disabled = !list.length;
  }
  $('btn-learn-reset').addEventListener('click', () => {
    if (!confirm('শেখা সব সীমা আগের মতো করবেন?')) return;
    Learn.reset();
    renderLearn();
  });
  $('btn-wrong').addEventListener('click', renderLearn);
  $('btn-stop').addEventListener('click', renderLearn);

  render();
  renderLearn();
})();
