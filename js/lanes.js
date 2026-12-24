// ক্যামেরার উপরে আঁকা ট্যাকটাইল পথ: বাম | সামনে | ডান। সাহায্যকারী, কম-দৃষ্টির মানুষ আর দর্শকের জন্য।
// লম্বা দাগ = কিছু চেনা যায়নি (নিরাপদ বলা নয়); হলুদ = চেনা বাধা, যত কাছে তত গাঢ়;
// দানা = কাছে; লাল দানা = থামুন। শুধু ইঞ্জিনের আসল ফল দেখায়।
'use strict';

const Lanes = (() => {
  const svg = document.getElementById('lanes');
  const W = 390, H = 250;
  // দূরে (উপরে) সরু, কাছে (নিচে) চওড়া
  const edge = (u, v) => {            // u: ০–১ বাম→ডান, v: ০ = দূরে, ১ = কাছে
    const l = 128 + (-34 - 128) * v, r = 262 + (424 - 262) * v;
    return [l + (r - l) * u, H * v];
  };
  const quad = (u1, u2, v1, v2) =>
    'M' + [edge(u1, v1), edge(u2, v1), edge(u2, v2), edge(u1, v2)].map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L') + 'Z';
  const lanes = {};
  let html = '';
  ['left', 'center', 'right'].forEach((dir, i) => {
    const a = i / 3 + 0.008, b = (i + 1) / 3 - 0.008, w = b - a;
    let ribs = '', dots = '';
    for (let k = 0; k < 3; k++) {
      const c = a + w * (k + 0.5) / 3;
      ribs += `<path class="rib" d="${quad(c - w * 0.07, c + w * 0.07, 0.05, 0.95)}"/>`;
    }
    for (let r = 0; r < 6; r++) for (let k = 0; k < 4; k++) {
      const v = 0.1 + 0.83 * (r / 5) ** 1.35, [x, y] = edge(a + w * (k + 0.5) / 4, v), s = 3 + 8 * v;
      dots += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${s.toFixed(1)}" ry="${(s * 0.6).toFixed(1)}"/>`;
    }
    html += `<g class="lane" data-lane="${dir}" data-state="none"><path class="slab" d="${quad(a, b, 0, 1)}"/>${ribs}<g class="dots">${dots}</g></g>`;
  });
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = html;
  svg.querySelectorAll('.lane').forEach((g) => { lanes[g.dataset.lane] = g; });
  function show(state) {
    for (const d in lanes) if (lanes[d].dataset.state !== state[d]) lanes[d].dataset.state = state[d];
  }
  return { show, reset: () => show({ left: 'none', center: 'none', right: 'none' }) };
})();
