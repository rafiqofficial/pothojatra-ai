// কোথায় আছি: GPS আর কম্পাস মিলিয়ে কাছের মোড়, পাশের গলি, ওভারব্রিজ (js/map.js + map/bd.bin, ইন্টারনেট ছাড়া)।
// আর "কোন দিকে যাবেন?": দিক বললে ফোন সেদিকে ঘোরাতে বলে, ঘোরানো হলে ক্যামেরায় সেদিকটা দেখে তারপর পথ বলে।
// মানচিত্র শুধু জানায় কী থাকার কথা। রাস্তা পার হওয়া নিরাপদ, এমন কথা এখান থেকে কখনো বলা হয় না।
'use strict';

// মোড়ের ঘটনা থেকে কী বলা হবে (আলাদা রাখা, যাতে পরীক্ষা করা যায়)
function junctionWords(ev) {
  if (ev.type === 'overbridge') return [ev.side === 'left' ? 'bridge_left' : ev.side === 'right' ? 'bridge_right' : 'bridge_near'];
  if (ev.type === 'crossing') return ['zebra_near'];
  if (ev.type === 'signal') return ['signal_near'];
  const road = (side) => { const a = (ev.arms || []).filter((x) => x.side === side); return a.length ? (a.every((x) => x.road === 'lane' || x.road === 'path') ? 'lane' : 'road') : null; };
  const L = road('left'), R = road('right'), out = [];
  const sides = L && R ? ['way_both'] : L ? ['way_left_' + L] : R ? ['way_right_' + R] : [];
  if (ev.kind >= 4) out.push(ev.kind === 4 ? 'junction_4' : 'junction_many');
  else if (ev.through === false || !sides.length) out.push('junction_3', ...sides);  // সামনে রাস্তা শেষ, ঘুরতেই হবে
  else out.push(...sides);                                                          // সোজা রাস্তার পাশে গলির মুখ
  if (ev.signal) out.push('signal_near');
  return out;
}
// ঘুরতেই হবে বা বড় মোড়: তখন "কোন দিকে যাবেন?"
const mustChoose = (ev) => ev.type === 'junction' && (ev.kind >= 4 || ev.through === false);

const Where = (() => {
  const FILE = 'map/bd.bin', CHOOSE_MS = 15000, ASK_GAP_MS = 60000, KEEP_MS = 5000, LOOK_MS = 14000, TURNED = 50;
  let pack = null, head = null, loading = null, tiles = new Map(), guide = null, watchId = null, pos = null, held = null, zebraFor = 0, zebraAt = -Infinity, choosing = 0, askedAt = -Infinity, look = null, last = null;
  const on = () => localStorage.getItem('mapTalk') !== 'off';   // সেটিংসে বন্ধ না করলে চালু

  function load() {
    return (loading = loading || fetch(FILE).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((b) => {
      const n = new DataView(b).getUint32(0, true); head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))); pack = new Uint8Array(b, 4 + n);
    }).catch((e) => { console.warn('map', e); loading = null; }));
  }
  function near(lat, lon) {
    const keys = MAPKIT.tileKeys(lat, lon).filter((k) => head.t[k]);
    for (const k of keys) if (!tiles.has(k)) tiles.set(k, MAPKIT.decode(pack.subarray(head.t[k][0], head.t[k][0] + head.t[k][1])));
    for (const k of tiles.keys()) if (!keys.includes(k)) tiles.delete(k);
    return keys.map((k) => tiles.get(k));
  }

  // ---------- GPS ----------
  function onPos(p) {
    const c = p.coords;
    noteFix(p); if (!allowed) showLoc();   // SOS আর "লোকেশন পাঠাও"-ও এটাই নেয় (js/sos.js)
    pos = { lat: c.latitude, lon: c.longitude, acc: c.accuracy, at: performance.now(), moving: Safety.walking() };
    // হাঁটার দিক জানা গেলে কম্পাসের ভুল কমে (ফোন সামনের দিকে ধরা থাকলে)
    if (c.speed > 0.8 && c.heading >= 0 && Watch.yaw() != null && Watch.pose().ok) Watch.setNorth(c.heading - Watch.yaw(), 0.08);
    if (!pack || !running || !on()) return;
    const list = near(pos.lat, pos.lon); if (!list.length) return;
    guide = guide || MAPKIT.createMapGuide(); guide.setTiles(list);
    const ev = guide.update(pos, Watch.compass(), performance.now());
    if (ev) held = { ev, at: performance.now() };
  }
  function start() {
    if (watchId != null || !('geolocation' in navigator)) return;
    load();
    watchId = navigator.geolocation.watchPosition(onPos, (e) => { if (e.code === 1) { locDenied = true; showLoc(); stop(); } }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 });
  }
  function stop() { if (watchId != null) navigator.geolocation.clearWatch(watchId); watchId = null; guide = null; held = null; look = null; choosing = 0; }
  // ক্যামেরা চালু হওয়ার পরে: একসাথে দুটো অনুমতি চাইলে ক্যামেরারটা আটকে যেতে পারে
  $('btn-start').addEventListener('click', () => { const t0 = Date.now(), w = setInterval(() => { if (running) { clearInterval(w); setTimeout(() => running && start(), 2000); } else if (Date.now() - t0 > 60000) clearInterval(w); }, 300); });
  $('btn-stop').addEventListener('click', stop);

  // ---------- বলা ----------
  function speak(ids) {
    Sound.say(ids); engine.noteSpoken(performance.now());
    const ask = ids.includes('which_way'), what = ids.filter((id) => id !== 'which_way').map((id) => PHRASES[id].text).join('। ');
    caption(ask ? 'কোন দিকে যাবেন? ট্যাপ করুন' : what, 'none', '', ask ? what : '');
  }
  setInterval(() => {
    if (!running) return;
    const now = performance.now();
    if (look) stepLook(now);
    seeZebra(now);
    if (!held) return;
    if (now - held.at > KEEP_MS) { held = null; return; }
    if (sosOpen || Act.open() || Sound.isBusy() || Money.busy() || Ask.hearing() || engine.stopped() || look) return; // বাধার কথা আগে
    const ev = held.ev, ids = junctionWords(ev); held = null; if (!ids.length) return;
    if (mustChoose(ev) && now - askedAt > ASK_GAP_MS) { ids.push('which_way'); askedAt = now; choosing = now + CHOOSE_MS; }
    last = ids; speak(ids);
  }, 300);

  // ---------- ক্যামেরায় জেব্রা ক্রসিং ----------
  // সামনে জেব্রা দেখা গেছে জানানো মানে পার হতে বলা নয়: সাথে সবসময় গাড়ির শব্দ শুনে, কাউকে সাথে নিয়ে পার হওয়ার কথা
  const zebraNow = () => { const z = Street.zebra(); return !!z && z.cells >= 4 && z.box.y2 > 0.5; };
  function seeZebra(now) {
    zebraFor = zebraNow() ? zebraFor + 1 : 0;
    if (zebraFor < 4 || !on() || now - zebraAt < 60000 || sosOpen || asking || Act.open() || Sound.isBusy() || Money.busy() || engine.stopped() || look) return;
    zebraAt = now; speak(['zebra_ahead', 'cross_help']);
  }
  const zebra = () => answer(zebraNow() ? ['zebra_ahead', 'cross_help'] : 'zebra_none');

  // ---------- "ডানে যাব": ফোন ডানে ঘোরানো, দেখা, তারপর পথ ----------
  function lookTo(dir) {
    choosing = 0;
    if (dir === 'center') { answer(engine.advise(), 'center'); return; }
    look = { dir, from: Watch.yaw(), at: performance.now(), prev: null, still: 0 };
    answer('look_' + dir, dir);
  }
  function stepLook(now) {
    const y = Watch.yaw(), d = y == null || look.from == null ? null : (((y - look.from + 540) % 360) - 180) * (look.dir === 'right' ? 1 : -1);
    const slow = d != null && look.prev != null && Math.abs(d - look.prev) < 5; look.prev = d; look.still = d != null && d >= TURNED && slow ? look.still + 1 : 0;
    // ঘুরে একটু স্থির হলে (ক্যামেরার নতুন ছবি দেখা হয়ে গেলে); কম্পাস না থাকলে সময় ধরে
    if (look.still >= 4 || (d == null && now - look.at > 6000) || now - look.at > LOOK_MS) {
      const turned = d == null || d >= TURNED; look = null;
      if (Sound.inDanger()) return;
      answer(turned ? engine.advise() : 'not_seen', 'center');
    }
  }

  // "আমি কোথায় আছি?", "এখানে কোন কোন রাস্তা?"
  async function tell() {
    if (!pos || performance.now() - pos.at > 20000) { answer('loc_wait'); start(); return; }
    await load();
    const r = pack ? MAPKIT.near(pos, Watch.compass(), near(pos.lat, pos.lon)) : {};
    const ids = [];
    if (r.junction) ids.push(...junctionWords({ type: 'junction', ...r.junction, through: r.junction.arms.some((a) => a.side === 'ahead'), signal: !!r.signal }));
    if (r.overbridge) ids.push(...junctionWords({ type: 'overbridge', ...r.overbridge }));
    else if (r.crossing && r.crossing.marked) ids.push('zebra_near');
    answer(ids.length ? ids.slice(0, 3) : 'where_none');
  }

  // ---------- সেটিংস ----------
  const show = () => label('btn-map', on() ? 'চালু' : 'বন্ধ', 'মোড় আর গলির কথা: ' + (on() ? 'চালু' : 'বন্ধ'));
  // ---------- লোকেশনের অনুমতি (সেটিংস) ----------
  // অনুমতি দেওয়া বা মনে রাখা শুধু ফোনের হাতে, ওয়েব অ্যাপ সেটা বদলাতে পারে না। এখানে এখনকার অবস্থা আর ধাপগুলো দেখানো হয়।
  let allowed = false;
  function showLoc(busy) {
    allowed = locDenied === false;
    const t = busy ? 'দেখছি…' : locDenied === null ? 'পরীক্ষা করুন' : locDenied ? 'বন্ধ' : 'চালু';
    label('btn-loc', t, 'লোকেশনের অনুমতি: ' + t);
    $('loc-steps').hidden = locDenied !== true;
  }
  $('btn-loc').addEventListener('click', async () => {
    showLoc(true);
    const r = await getLocation(12000); showLoc();
    $('loc-status').textContent = r.ok ? 'লোকেশন পাওয়া যাচ্ছে।' : r.denied ? 'ফোন অনুমতি দেয়নি। নিচের ধাপগুলো একবার করুন।' : `এখন লোকেশন পাওয়া গেল না (${r.why})। খোলা জায়গায় আবার চাপুন।`;
  });
  showLoc();
  $('btn-map').addEventListener('click', () => { localStorage.setItem('mapTalk', on() ? 'off' : 'on'); show(); });
  show();

  return { start, stop, tell, lookTo, zebra, choosing: () => running && performance.now() < choosing, _event: (ev) => { held = { ev, at: performance.now() }; }, status: () => (guide ? guide.status() : null), pos: () => pos, on };
})();
