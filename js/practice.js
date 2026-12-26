// প্র্যাকটিস মোড: ক্যামেরা ছাড়া অ্যাপের সব শব্দ ও কথা শুনে চেনা।
// এখানে কিছু সনাক্ত হয় না — শুধু শোনার জন্য।
'use strict';

(() => {
  // প্রথমে সতর্ক শব্দগুলো (কথা ছাড়া), তারপর বাক্যগুলো দলে ভাগ করে
  const SOUNDS = [
    { label: 'বিপদের বিপ (কাছে যানবাহন)', play: () => Sound.say('car_near', { danger: true }) },
    { label: '"সামনে বাধা, থামুন" (চলমান কথা থামিয়ে)', play: () => Sound.say('blocked_ahead', { urgent: true }) },
    { label: 'অ্যাপ চলছে, নরম টিক (প্রতি ১৫ সেকেন্ডে)', play: () => Sound.tick() },
    { label: 'SOS-এর জন্য চেপে ধরা: ১ সে, ২ সে, ৩ সে-এর বিপ', play: () => { Sound.cue(1); setTimeout(() => Sound.cue(2), 700); setTimeout(() => Sound.cue(3), 1400); } },
    { label: 'নিরাপত্তা চেকের জোরে অ্যালার্ম (সাইরেন)', play: () => { const ms = Sound.siren(1500); setTimeout(() => Sound.say('help_public'), ms + 100); } },
  ];
  const sections = [
    ['সামনে (মাঝের অংশ)', (id) => /^(person|car|bigvehicle|motorcycle|bicycle|rickshaw|cng|van|dog|cow|animal|pole|stairs|hole|obstacle)_(near|mid|far)$/.test(id) || id === 'blocked_ahead'],
    ['কোন দিকে যাবেন', (id) => /^(go_|stop_now|search_on|wait_slow|sides_both|obstacle_gone|scan_|walk_|look_)/.test(id)],
    ['কাছে চলে আসা গাড়ি', (id) => /_coming$/.test(id)],
    ['বামে / ডানে', (id) => /_(left|right)_/.test(id) && !id.startsWith('at_')],
    ['মোড় আর গলি', (id) => /^(junction_|way_|bridge_|signal_near|zebra_near|which_way|where_none)/.test(id)],
    ['কল, লোকেশন, মেসেজ, বাতি', (id) => /^(tap_|act_|loc_|torch_)/.test(id)],
    ['প্রশ্নের উত্তর', (id) => /^(at_|none_|ask_|footpath_)/.test(id)],
    ['টাকার নোট', (id) => /^(note_|money_)/.test(id)],
    ['ভিড় ও অবস্থা', (id) => /^(crowd_|obstacle_gone|status_none)/.test(id)],
    ['এটা কী? (বস্তুর নাম)', (id) => id.startsWith('what_')],
    ['SOS ও নিরাপত্তা', (id) => /^(sos_|safety_|help_|loc_ready|tips_)/.test(id)],
    ['অ্যাপের অন্যান্য কথা', () => true],
  ];

  function button(text, aria, onClick) {
    const b = document.createElement('button');
    b.className = 'row';
    b.textContent = text;
    b.setAttribute('aria-label', aria);
    b.addEventListener('click', onClick);
    return b;
  }

  function build() {
    const box = $('practice-list');
    box.innerHTML = '';
    const h = (t) => { const e = document.createElement('h2'); e.textContent = t; box.appendChild(e); };
    h('সতর্ক শব্দ');
    SOUNDS.forEach((s) => box.appendChild(button(s.label, s.label + ' শুনুন', () => { Sound.stopAll(); s.play(); })));
    // যে মডেল অ্যাপে নেই, তার কথা এখানে দেখানো হয় না
    const absent = (id) => (!OUR_MODELS.includes('taka') && /^(note_|money_)/.test(id))
      || (!OUR_MODELS.includes('street') && /^(what_)?(rickshaw|cng|van|pole|pillar|hole|stairs|footpath)(_|$)/.test(id))
      || /^(what_|name_)?(stall|barrier|bump|dustbin|bucket|box|cone|sign|tree)(_|$)|^what_obstacle$|^cut_/.test(id); // মডেল এগুলো এখনো ভালো চেনে না, তাই বলাও হয় না
    const used = new Set(Object.keys(PHRASES).filter(absent));
    for (const [title, test] of sections) {
      const ids = Object.keys(PHRASES).filter((id) => !used.has(id) && test(id));
      if (!ids.length) continue;
      h(title);
      ids.forEach((id) => {
        used.add(id);
        const p = PHRASES[id];
        const how = (p.instead || p.soon) && !Sound.hasClip(id) ? ' (রেকর্ড বাকি)' : '';
        box.appendChild(button(p.text + how, p.text, () => { Sound.stopAll(); Sound.say(id, { danger: p.danger }); }));
      });
    }
  }

  let opener = null;
  $('btn-practice').addEventListener('click', async (ev) => {
    opener = ev.currentTarget;
    try { await Sound.unlock(); await Sound.preload(); } catch (e) { /* ক্লিপ না পেলে যন্ত্রের কণ্ঠ */ }
    build();
    $('practice-screen').hidden = false;
    $('practice-title').setAttribute('tabindex', '-1');
    $('practice-title').focus();
  });
  const close = () => {
    Sound.stopAll();
    $('practice-screen').hidden = true;
    if (opener) opener.focus();
  };
  $('btn-practice-close').addEventListener('click', close);
  $('btn-practice-close2').addEventListener('click', close);
})();
