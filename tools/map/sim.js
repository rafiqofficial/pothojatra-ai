// হাঁটার পরীক্ষা: আসল (সরল না করা) রাস্তা ধরে হাঁটা, GPS আর কম্পাসে ভুল মিশিয়ে, map.js কী বলে তা সত্যের সাথে মেলানো
// চালানো: MAPWORK=... node sim.js n=100 seed=1 where=any|dense|main area=dhaka|chattogram [nasty=1|bias|jump] [nohead=1] [other=1] ['noise=[[আসল,ফোনের বলা],...]']
'use strict';
const fs = require('fs'), M = require('../map.js');
const arg = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const AREA = arg.area || 'dhaka', N = +(arg.n || 200), LEN = +(arg.len || 700), cfgOver = arg.cfg ? JSON.parse(arg.cfg) : {};
const truth = JSON.parse(fs.readFileSync(`${process.env.MAPWORK || '/tmp/mapwork'}/truth_${AREA}.json`));
const RAD = Math.PI / 180, lat0 = truth[0][0][1] / 1e7, KY = 110755, KX = 111412.88 * Math.cos(lat0 * RAD) - 93.5 * Math.cos(3 * lat0 * RAD), lon0 = truth[0][0][0] / 1e7;
const JJ = truth.map(([c, arms, tr], i) => ({ i, id: Math.round((c[0] / 1e7 - 88) / 1e-5) * 1048576 + Math.round((c[1] / 1e7 - 20) / 1e-5), c: [(c[0] / 1e7 - lon0) * KX, (c[1] / 1e7 - lat0) * KY], arms: arms.map((a) => ({ b: a[0], k: a[1] })), tr: [] }));
const ends = new Map();
truth.forEach(([, , tr], i) => tr.forEach(([arm, dead, f]) => {
  const p = []; for (let k = 0; k < f.length; k += 2) p.push([(f[k] / 1e7 - lon0) * KX, (f[k + 1] / 1e7 - lat0) * KY]);
  const t = { J: JJ[i], arm, dead, p, mate: null }; JJ[i].tr.push(t);
  if (!dead) { const key = f.slice(-2).map((v) => Math.round(v / 10)).join(); const o = ends.get(key); if (o && !o.mate) { o.mate = t; t.mate = o; } else ends.set(key, t); }
}));
let seed = 1; const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const ang = M.angDiff, n180 = (a) => { a = ((a % 360) + 360) % 360; return a > 180 ? a - 360 : a; };
const cache = new Map(), tilesFor = (la, lo) => M.tileKeys(la, lo).map((k) => { if (!cache.has(k)) { const f = `${__dirname}/../data/t/${k}.bin`; cache.set(k, fs.existsSync(f) ? M.decode(fs.readFileSync(f)) : null); } return cache.get(k); }).filter(Boolean);

// ঘন এলাকা: ১৫০ মিটারের মধ্যে ২৫+ মোড়
const gridc = new Map(); for (const J of JJ) { const k = Math.floor(J.c[0] / 150) * 1e5 + Math.floor(J.c[1] / 150); gridc.set(k, (gridc.get(k) || []).concat(J)); }
const dens = (J) => { let n = 0; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const K of gridc.get((Math.floor(J.c[0] / 150) + a) * 1e5 + Math.floor(J.c[1] / 150) + b) || []) if (Math.hypot(K.c[0] - J.c[0], K.c[1] - J.c[1]) < 150) n++; return n; };
const FILT = { any: null, dense: (J) => dens(J) >= 25, main: (J) => J.arms.filter((a) => a.k === 0).length >= 2 };
// ঘটনার id থেকে সত্যের মোড় (গোল করার গরমিলের জন্য ৩ মিটার ছাড়)
const byId = (id) => { const X = Math.floor(id / 1048576), Y = id % 1048576, x = (X * 1e-5 + 88 - lon0) * KX, y = (Y * 1e-5 + 20 - lat0) * KY; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const J of gridc.get((Math.floor(x / 150) + a) * 1e5 + Math.floor(y / 150) + b) || []) if (Math.hypot(J.c[0] - x, J.c[1] - y) < 2) return J; return null; };
function route(filter) {
  let J; do J = JJ[Math.floor(rnd() * JJ.length)]; while (!J.tr.length || (filter && !filter(J)));
  const pts = [], pass = []; let t = J.tr[Math.floor(rnd() * J.tr.length)], L = 0;
  const push = (q) => { for (const p of q) { const l = pts[pts.length - 1]; if (l) { const d = Math.hypot(p[0] - l[0], p[1] - l[1]); if (d < 0.05) continue; L += d; } pts.push([p[0], p[1], L, t.J.arms[t.arm].k]); } };
  while (L < LEN) {
    push(t.p); if (t.dead || !t.mate) break;
    t = t.mate; push(t.p.slice().reverse());
    const at = L, inn = t; let o = t.J.tr.filter((x) => x.arm !== inn.arm && !(x.dead && L < LEN - 60)); if (!o.length) break;
    const go = inn.J.arms[inn.arm].b + 180; o.sort((a, b) => ang(t.J.arms[a.arm].b, go) - ang(t.J.arms[b.arm].b, go));
    t = rnd() < 0.6 ? o[0] : o[Math.floor(rnd() * o.length)];
    push([t.p[0]]); pass.push({ J: inn.J, arm: inn.arm, at, end: L });
  }
  return { pts, pass, L };
}
const OFF = [6, 2.5, 0.8, 0.5]; // ফুটপাত মাঝরেখা থেকে কত দূরে
function place(r, s, side) {
  const P = r.pts; let a = 1; while (a < P.length - 1 && P[a][2] < s) a++;
  const p = P[a - 1], q = P[a], f = Math.max(0, Math.min(1, (s - p[2]) / ((q[2] - p[2]) || 1))), b = Math.atan2(q[0] - p[0], q[1] - p[1]) / RAD, o = OFF[q[3]] * side;
  return { x: p[0] + f * (q[0] - p[0]) + o * Math.cos(b * RAD), y: p[1] + f * (q[1] - p[1]) - o * Math.sin(b * RAD), b };
}
const sideTrue = (rel) => rel < 0 ? 'left' : 'right';
function walk(r, R, rep, st) {
  const g = M.createMapGuide({ ...cfgOver, seed: Math.floor(rnd() * 1e9) }), sd = R / 1.5, TAU = 25, HT = 40;
  let s = 0, ex = gauss() * sd, ey = gauss() * sd, hb = gauss() * 10, now = 1e6, head = null; const side = rnd() < 0.5 ? -1 : 1, v0 = 0.7 + rnd() * 0.5, nasty = arg.nasty && arg.nasty !== 'jump' ? (rnd() < 0.5 ? -30 : 30) : 0; let tl = [], jl = 0, jx = 0, jy = 0;
  while (s < r.L - 1) {
    now += 1000; if (rnd() > 0.05) s += Math.max(0, v0 + gauss() * 0.15);
    const a = Math.exp(-1 / TAU), b = Math.exp(-1 / HT); ex = ex * a + gauss() * sd * Math.sqrt(1 - a * a); ey = ey * a + gauss() * sd * Math.sqrt(1 - a * a); hb = hb * b + gauss() * 10 * Math.sqrt(1 - b * b);
    const p = place(r, s, side); head = head === null ? p.b : head + n180(p.b - head) * 0.6;
    if (arg.nasty && arg.nasty !== 'bias') { if (jl > 0) jl--; else { jx = jy = 0; if (rnd() < 1 / 60) { jl = 10 + rnd() * 10; const a = rnd() * 6.28, d = 25 + rnd() * 15; jx = d * Math.sin(a); jy = d * Math.cos(a); } } }
    const pos = { lat: lat0 + (p.y + ey + jy + gauss()) / KY, lon: lon0 + (p.x + ex + jx + gauss()) / KX, acc: rep }, hd = arg.nohead ? null : (head + hb + nasty + gauss() * 11 + 720) % 360;
    if (st.sec % 5 === 0) { tl = tilesFor(pos.lat, pos.lon); g.setTiles(tl); } st.sec++;
    if (st.sec % 10 === 0) { const q = M.near(pos, hd, tl); st.nq = (st.nq || 0) + 1; if (q.junction) { st.na = (st.na || 0) + 1; const J = byId(q.junction.id), n = r.pass.filter((z) => z.end + 12 >= s && z.at - s <= 60).slice(0, 2); if (n.some((z) => z.J === J) || (arg.nohead && J && Math.hypot(J.c[0] - p.x, J.c[1] - p.y) < 40)) { st.nr = (st.nr || 0) + 1; }
      const c = n.find((z) => z.J === J) || n[0], L = [...new Set(q.junction.arms.map((a) => a.side))].filter((a) => a === 'left' || a === 'right'); for (const a of L) { st.nc = (st.nc || 0) + 1; if (c && c.J.arms.some((z, k) => { const rel = n180(z.b - c.J.arms[c.arm].b - 180); return k !== c.arm && Math.abs(rel) > 25 && Math.abs(rel) < 155 && sideTrue(rel) === a; })) st.nco = (st.nco || 0) + 1; } } }
    const e = g.update(pos, hd, now); if (!e) continue;
    if (e.type !== 'junction') { const X = Math.floor(e.id / 1048576), Y = e.id % 1048576, dx = (X * 1e-5 + 88 - lon0) * KX - p.x, dy = (Y * 1e-5 + 20 - lat0) * KY - p.y, d = Math.hypot(dx, dy), rel = n180(Math.atan2(dx, dy) / RAD - p.b), o = st.pt[e.type] = st.pt[e.type] || { said: 0, within45m: 0, side: 0, sideOk: 0 };
      o.said++; if (d <= 45) o.within45m++; if (e.side) { o.side++; if (e.side === 'left' ? rel < -10 && rel > -170 : e.side === 'right' ? rel > 10 && rel < 170 : e.side === 'ahead' ? Math.abs(rel) < 60 : Math.abs(rel) > 120) o.sideOk++; } continue; }
    // ---- সত্যের সাথে মেলানো
    const said = byId(e.id); if (!said) { st.noid = (st.noid || 0) + 1; continue; } const next = r.pass.filter((q) => q.end + 8 >= s && q.at - s <= 60), cur = next[0], hit = next.find((q) => q.J === said);
    st.said++; const arms = e.arms.filter((x) => x.side === 'left' || x.side === 'right');
    if (hit === cur && hit) { st.right++; hit.said = true; if (e.kind === M.kindOf(hit.J.arms.map((x) => x.k))) st.kindOk++; } else if (hit) { st.early++; } else { st.wrong++; if (arg.dbg) { const Jw = said; const pl = place(r, s, 0); console.log('WRONG', R, 'at', (lat0 + p.y / KY).toFixed(6), (lon0 + p.x / KX).toFixed(6), 'dir', Math.round(p.b), 'said', e.kind, 'arms', JSON.stringify(Jw.arms), 'tr', Jw.tr.length, 'dist', Math.hypot(Jw.c[0] - p.x, Jw.c[1] - p.y).toFixed(0), 'gpserr', Math.hypot(ex, ey).toFixed(0), 'cur', cur ? JSON.stringify(cur.J.arms) + ' in ' + (cur.at - s).toFixed(0) : 'none'); } if (cur && M.kindOf(cur.J.arms.map((x) => x.k)) === e.kind) st.wrongSameKind++; }
    // পাশের দাবি: সামনের আসল মোড়ে ঐ পাশে সত্যিই বাহু আছে?
    const ref = hit || cur;
    if (e.sides && ref) {
      const go = ref.J.arms[ref.arm].b + 180, rel = ref.J.arms.map((x, n) => n === ref.arm ? null : n180(x.b - go)); let bad = 0;
      for (const L of new Set(arms.map((x) => x.side))) { st.claims++; if (rel.some((z) => z !== null && Math.abs(z) > 25 && Math.abs(z) < 155 && sideTrue(z) === L)) st.claimOk++; else { st.claimBad++; bad = 1; } }
      for (const L of ['left', 'right']) if (!arms.some((x) => x.side === L) && !e.arms.some((x) => x.side === null) && rel.some((z) => z !== null && Math.abs(z) > 45 && Math.abs(z) < 135 && sideTrue(z) === L)) st.omit++;
      st.withSides++; if (bad) st.badEvents++;
    } else if (e.sides) { st.claims += arms.length; st.claimBad += arms.length; if (arms.length) st.badEvents++; st.withSides++; }
  }
  for (const q of r.pass) { const big = q.J.arms.filter((x) => x.k === 0).length >= 1 || q.J.arms.length > 3; st.pass++; if (q.said) st.passSaid++; if (big) { st.big++; if (q.said) st.bigSaid++; } }
  st.m += s; 
}
// রাস্তা ছাড়া হাঁটা (বাজার, উঠান, আঁকা হয়নি এমন গলি): এলোমেলো দিকে সোজা; আর গাড়িতে
function offroad(R, rep, st) {
  let J; do J = JJ[Math.floor(rnd() * JJ.length)]; while (dens(J) < 12);
  const g = M.createMapGuide({ ...cfgOver, seed: Math.floor(rnd() * 1e9) }), sd = R / 1.5, b = rnd() * 360; let x = J.c[0], y = J.c[1], ex = gauss() * sd, ey = gauss() * sd, now = 1e6, hb = gauss() * 10;
  for (let s = 0; s < 300; s += 0.9) { now += 1000; x += 0.9 * Math.sin(b * RAD); y += 0.9 * Math.cos(b * RAD); const a = Math.exp(-1 / 25); ex = ex * a + gauss() * sd * Math.sqrt(1 - a * a); ey = ey * a + gauss() * sd * Math.sqrt(1 - a * a);
    const pos = { lat: lat0 + (y + ey + gauss()) / KY, lon: lon0 + (x + ex + gauss()) / KX, acc: rep }; if (st.sec++ % 5 === 0) g.setTiles(tilesFor(pos.lat, pos.lon)); const e = g.update(pos, (b + hb + gauss() * 11 + 720) % 360, now);
    if (e && e.type === 'junction') { st.said++; const Jt = byId(e.id); if (!Jt) { st.said--; continue; } const dx = Jt.c[0] - x, dy = Jt.c[1] - y, d = Math.hypot(dx, dy), rel = ang(Math.atan2(dx, dy) / RAD, b); if (d <= 40 && (d < 12 || rel < 45)) st.there = (st.there || 0) + 1; } }
  st.m += 300;
}
function ride(R, st) {
  const r = route(FILT.main), g = M.createMapGuide({ ...cfgOver, seed: 3 }), sd = R / 1.5; let s = 0, now = 1e6, ex = gauss() * sd, ey = gauss() * sd;
  while (s < r.L - 1) { now += 1000; s += 4 + rnd() * 4; const p = place(r, s, 0), a = Math.exp(-1 / 25); ex = ex * a + gauss() * sd * Math.sqrt(1 - a * a); ey = ey * a + gauss() * sd * Math.sqrt(1 - a * a); const pos = { lat: lat0 + (p.y + ey) / KY, lon: lon0 + (p.x + ex) / KX, acc: R }; g.setTiles(tilesFor(pos.lat, pos.lon)); if (g.update(pos, p.b, now)) st.said++; }
  st.m += s;
}
const pc = (a, b) => b ? `${(100 * a / b).toFixed(1)}%` : '–';
console.log(`${AREA} ${arg.where || 'any'}: ${N} routes ≤${LEN} m ${arg.cfg || ''}`);
if (arg.other) {
  for (const R of [5, 10, 20]) { seed = 5; const st = { sec: 0, said: 0, m: 0 }; for (let i = 0; i < N; i++) offroad(R, R, st); console.log(`off-road walk, ${R} m: ${st.said} junction claims in ${(st.m / 1000).toFixed(0)} km (${(st.said / st.m * 1000).toFixed(1)} per km), in ${pc(st.there, st.said)} that junction really is ahead within 40 m`); }
  for (const R of [10, 20]) for (const mv of [undefined, false]) { seed = 9; let said = 0, hrs = 0; for (let i = 0; i < 40; i++) { const J = JJ[Math.floor(rnd() * JJ.length)], g = M.createMapGuide({ ...cfgOver, seed: i + 1 }), sd = R / 1.5, a = Math.exp(-1 / 25), x = J.c[0] + gauss() * 15, y = J.c[1] + gauss() * 15, b = rnd() * 360; let ex = gauss() * sd, ey = gauss() * sd; g.setTiles(tilesFor(lat0 + y / KY, lon0 + x / KX));
    for (let t = 0; t < 1800; t++) { ex = ex * a + gauss() * sd * Math.sqrt(1 - a * a); ey = ey * a + gauss() * sd * Math.sqrt(1 - a * a); const e = g.update({ lat: lat0 + (y + ey) / KY, lon: lon0 + (x + ex) / KX, acc: R, moving: mv }, (b + gauss() * 15 + 720) % 360, 1e6 + t * 1000); if (e) said++; } hrs += 0.5; }
    console.log(`standing still, ${R} m, moving=${mv}: ${(said / hrs).toFixed(1)} announcements per hour`); }
  seed = 6; const st = { said: 0, m: 0 }; for (let i = 0; i < N; i++) ride(10, st); console.log(`vehicle 4-8 m/s: ${st.said} claims in ${(st.m / 1000).toFixed(0)} km`); process.exit();
}
for (const [R, rep] of (arg.noise ? JSON.parse(arg.noise) : [[5, 5], [10, 10], [20, 20], [20, 10], [30, 15]])) {
  seed = +(arg.seed || 7); const st = { sec: 0, said: 0, right: 0, early: 0, wrong: 0, wrongSameKind: 0, kindOk: 0, claims: 0, claimOk: 0, claimBad: 0, omit: 0, withSides: 0, badEvents: 0, pass: 0, passSaid: 0, big: 0, bigSaid: 0, m: 0, pt: {} }, t0 = Date.now();
  const rs = Array.from({ length: N }, () => route(FILT[arg.where || 'any']));
  for (const r of rs) walk(r, R, rep, st);
  console.log(`real ${R} m, phone says ${rep} m | km ${(st.m / 1000).toFixed(0)}, junctions passed ${st.pass} | said ${st.said} (1 per ${(st.m / st.said).toFixed(0)} m): right ${pc(st.right, st.said)}, next-but-one ${pc(st.early, st.said)}, wrong ${pc(st.wrong, st.said)} | L/R claims ${st.claims}: true ${pc(st.claimOk, st.claims)}, false ${pc(st.claimBad, st.claims)}, side arm not mentioned ${st.omit} | with sides ${pc(st.withSides, st.said)} | covered ${pc(st.passSaid, st.pass)} of all, ${pc(st.bigSaid, st.big)} of 4-way/main-road | ${JSON.stringify(st.pt)}${st.noid ? ' unmatched id ' + st.noid : ''} | near(): answers ${pc(st.na, st.nq)}, right junction ${pc(st.nr, st.na)}, L/R true ${pc(st.nco, st.nc)} | ${(1000 * (Date.now() - t0) / st.sec).toFixed(0)} µs/update`);
}
