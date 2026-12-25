// ক্যামেরার পুরো ছবি তিন ভাগ: বাম | সামনে | ডান। সাহায্যকারী, কম-দৃষ্টির মানুষ আর দর্শকের জন্য।
// ভাষাটা ফুটপাতের হলুদ টাইলের: লম্বা দাগ = এদিকে চলুন (ছড়ি দিয়ে দেখে); গোল দানা = সামনে বাধা।
// খালি ভাগ মানে নিরাপদ নয়, তাই সবুজ নেই। শুধু ইঞ্জিনের আসল ফল দেখায়।
'use strict';

const Lanes = (() => {
  const root = document.getElementById('lanes');
  root.innerHTML = ['left', 'center', 'right'].map((d) => `<i class="lane" data-lane="${d}" data-state="none"><i class="tile-dots"></i><i class="tile-bars"></i></i>`).join('');
  const lanes = Object.fromEntries([...root.children].map((g) => [g.dataset.lane, g]));
  function show(state, way = null) {
    for (const d in lanes) {
      if (lanes[d].dataset.state !== state[d]) lanes[d].dataset.state = state[d];
      const go = String(way === d);
      if (lanes[d].dataset.go !== go) lanes[d].dataset.go = go;
    }
  }
  return { show, reset: () => show({ left: 'none', center: 'none', right: 'none' }) };
})();
