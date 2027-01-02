// ক্যামেরার উপরের শান্ত নির্দেশনা: সাহায্যকারী, কম-দৃষ্টির মানুষ আর দর্শকের জন্য (কণ্ঠই আসল নির্দেশ)।
//  ১) আলোর পথরেখা: যেদিকে ছড়ি দিয়ে দেখে এগোতে বলা হচ্ছে সেদিকে আস্তে বেঁকে যায়; কোনো দিক খোলা না পেলে গুটিয়ে
//     আড়াআড়ি দাগ হয় (থামুন); "পথ খোলা?" মাপ না থাকলে দেখানোই হয় না।
//  ২) নিচের তিন ঘর: বামে, সামনে, ডানে কী আছে তার নাম।
// কিছুই ঝলকায় না: অবস্থা অন্তত HOLD_MS একই থাকলে তবেই পর্দা বদলায়, আর বদলায় আস্তে।
'use strict';

const Lanes = (() => {
  const HOLD_MS = 450;
  const root = document.getElementById('lanes');
  root.innerHTML = `<svg viewBox="0 0 390 420" preserveAspectRatio="xMidYMax meet">
    <defs><linearGradient id="way-fade" gradientUnits="userSpaceOnUse" x1="0" y1="420" x2="0" y2="110"><stop offset="0" stop-color="#FFE9BD" stop-opacity="0"/><stop offset=".2" stop-color="#FFE9BD" stop-opacity=".94"/><stop offset=".75" stop-color="#FFE9BD" stop-opacity=".8"/><stop offset="1" stop-color="#FFE9BD" stop-opacity=".25"/></linearGradient><linearGradient id="way-edge" gradientUnits="userSpaceOnUse" x1="0" y1="390" x2="0" y2="140"><stop offset="0" stop-color="#1B120A" stop-opacity="0"/><stop offset=".5" stop-color="#1B120A" stop-opacity=".34"/><stop offset="1" stop-color="#1B120A" stop-opacity=".16"/></linearGradient></defs>
    <path class="way" fill="url(#way-fade)" stroke="url(#way-edge)"/><rect class="way-stop" x="85" y="262" width="220" height="30" rx="15"/></svg>`;
  const way = root.querySelector('.way');
  const cells = Object.fromEntries([...document.querySelectorAll('#zones .zone')].map((z) => [z.dataset.dir, z.querySelector('i')]));
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const BEND = { left: -1, center: 0, right: 1, stop: 0 };
  let at = { bend: 0, len: 0 }, to = { bend: 0, len: 0 }, raf = 0, last = 0;

  // পথরেখা: নিচে চওড়া, দূরে সরু, রাস্তার মতো; বলা দিকে নদীর মতো বেঁকে যায়
  function draw() {
    const { bend, len } = at, L = [], R = [], N = 28;
    if (len < 0.06) { way.setAttribute('d', ''); return; }
    const P = [[195, 420], [195 - bend * 6, 420 - 112 * len], [195 + bend * 172, 420 - 192 * len], [195 + bend * 52, 420 - 312 * len]];
    const pt = (t) => [0, 1].map((k) => (1 - t) ** 3 * P[0][k] + 3 * t * (1 - t) ** 2 * P[1][k] + 3 * t * t * (1 - t) * P[2][k] + t ** 3 * P[3][k]);
    const side = (t) => { // রেখার আড়াআড়ি একক দিক
      const d = [0, 1].map((k) => 3 * (1 - t) ** 2 * (P[1][k] - P[0][k]) + 6 * t * (1 - t) * (P[2][k] - P[1][k]) + 3 * t * t * (P[3][k] - P[2][k])), n = Math.hypot(d[0], d[1]) || 1;
      return [-d[1] / n, d[0] / n];
    };
    const off = (t, w, s) => { const a = pt(t), n = side(t); return (a[0] + s * n[0] * w).toFixed(1) + ' ' + (a[1] + s * n[1] * w).toFixed(1); };
    for (let i = 0; i <= N; i++) { const t = i / N, w = 34 * (1 - t) ** 1.1 + 10; L.push(off(t, w, 1)); R.unshift(off(t, w, -1)); }
    way.setAttribute('d', `M${L.join('L')}L${R.join('L')}Z`);
  }
  function step(now) {
    const k = calm.matches ? 1 : 1 - Math.exp(-Math.min(120, now - last) / 150);
    last = now;
    for (const f of ['bend', 'len']) at[f] += (to[f] - at[f]) * k;
    const done = Math.abs(to.bend - at.bend) < 0.01 && Math.abs(to.len - at.len) < 0.01;
    if (done) at = { ...to };
    draw();
    raf = done ? 0 : requestAnimationFrame(step);
  }
  // একটা মান বদলাতে হলে নতুনটা কিছুক্ষণ টিকতে হবে
  const steady = (set) => {
    let shown, cand, since = 0;
    return (v, now, ms = HOLD_MS) => {
      if (v === shown) { cand = undefined; return; }
      if (v !== cand) { cand = v; since = now; }
      if (now - since >= ms) { shown = v; cand = undefined; set(v); }
    };
  };
  const setWay = steady((v) => {
    root.dataset.way = v;
    if (v !== 'none') { if (at.len < 0.06) at.bend = BEND[v]; to = { bend: BEND[v], len: v === 'stop' ? 0 : 1 }; } else to = { ...at, len: 0 };
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
  });
  const setCell = Object.fromEntries(Object.keys(cells).map((d) => [d, steady((name) => {
    cells[d].textContent = name;
    cells[d].classList.toggle('long', name.length > 8);
    cells[d].closest('.zone').dataset.on = String(!!name);
  })]));

  // way: 'left' | 'center' | 'right' | null (কোনো দিক খোলা নয়); known: পথের মাপ চালু আছে?
  function show(names, dir, known, now = performance.now()) {
    setWay(dir === null ? 'stop' : dir === 'center' && !known ? 'none' : dir, now);
    for (const d in setCell) setCell[d](names[d] || '', now);
  }
  function reset() { const now = performance.now(); setWay('none', now, 0); for (const d in setCell) setCell[d]('', now, 0); }
  reset();
  return { show, reset };
})();
