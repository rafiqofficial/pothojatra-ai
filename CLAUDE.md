# Pothojatra AI (web app / PWA)
Assistive walking companion for visually impaired users in Bangladesh. Runs in Android Chrome. Never replaces the white cane.

## Stack
- Plain HTML/CSS/JavaScript PWA, no heavy framework, HTTPS hosting.
- On-device detection in the browser with TensorFlow.js: three small YOLOX-nano models (`js/street.js`). COCO-SSD was replaced by the official YOLOX COCO weights (`models/general/`): it missed near people less and ran faster.
- Bangla voice: one voice only, "Enzo" (AI), pre-made clips for every phrase in `audio/ai/`. The owner asked for no other voice and no voice setting. Clips are made by hand in Google AI Studio's free page and cut with `tools/ai-voice/split_recording.py`. The same page and voice must be used for any new phrase, then bump `SPEECH` in sw.js; speechSynthesis is used only if a clip failed to load, so a warning is never lost.
- Own street model (`models/street/`) runs every frame: rickshaw, CNG, pole, pillar, footpath, open manhole/hole, stairs. `General` (`models/general/`) runs every other frame: people, vehicles, animals, furniture. `mergeDets` joins them: the more certain one wins; a "person" seen only by the street model is dropped (it called chairs and shoes people). Measured results and limits: `tools/street-model/RESULTS.md`; classes that did not measure well are skipped. Never list something as recognised in the app or a pitch without a number in that file.
- The street model's third output, `scene` (0 street, 1 room), decides indoors/outdoors. Indoors the names in `STREET_ONLY` (js/engine.js: rickshaw, hole, pole…) are not used at all, because the owner heard "rickshaw" and "hole" at home.
- The street model has a second output, "is the way open?" (`clear`, `clearLanes` in js/street.js): 16 vertical strips, how near anything is, without naming it. It catches walls, shop fronts, buckets and people too close to recognise. It is spoken as "বাধা" with a side. Its distances are estimates: never say metres.
- "Go straight" (`go_on`, `go_ahead`) is spoken only when that output or a visible footpath shows the middle open, always with the cane check, never after a hole or stairs.
- Its fourth output, `ground` (`groundBoxes`, `groundDoubt` in js/street.js): 22×16 cells × hole, broken road, heap, zebra, pole, stairs; touching cells become one box. A weak sign of a hole or stairs in the middle (`doubtHole`, `doubtStairs`) is not named, but it blocks every "walk" phrase. When retraining (`tools/street-model/ground/`), good Bangladeshi roads must be labelled broken=0, or the model learns that every local road is broken. Re-measure false "এবার হাঁটুন" with `replay/walkcheck.cjs` and names indoors with `replay/indoor8.cjs`.
- After "থামুন" (`st.halt` in js/engine.js) the app must not go silent: it asks to turn the phone slowly right and left (`scan_ask`), remembers open headings, and says a walk phrase (`scan_open`, `walk_*`), always with the cane check. It never says a road is safe to cross.
- Call, location and message by voice (js/act.js): a full-screen link, so one tap anywhere opens the phone, WhatsApp or SMS app. The web cannot send by itself; the user presses send. The lamp turns on by itself in the dark (js/torch.js) where the phone allows it.
- Junctions, lanes and foot bridges come from an offline map pack (`map/bd.bin`, js/map.js, js/where.js) for 11 cities. It speaks about them unasked unless turned off in settings; narrow-lane GPS errors have not been field-tested.
- Banknotes (`js/money.js`, `models/taka/`) are experimental: one question looks for up to 14 s, each look adds evidence (`NOTE_PROOF`, `NOTE_LEAD`), then an answer or "can't tell". Do not lower the limits: a worn 20 is then read as 100. Never claim it detects fake notes.
- Spoken questions: offline Bangla speech recognition (`js/ask.js`, `js/listen.js`, `js/voice-worker.js`, `models/voice-bn/`), downloaded once from settings. One tap on "প্রশ্ন করুন" keeps listening for many questions; one tap on the screen or "বন্ধ করো" ends it. While it is on the app says nothing about obstacles by itself (`setQuiet`), by the owner's wish, except a vehicle right ahead or closing in and a hole right ahead; something else very near in the middle gives one soft tick. "পথ দেখাও" / "গাইড করো" turns the automatic guidance back on, "চুপ করো" off. The app does not listen while it speaks, and ignores quieter (other people's) voices and talk that is not a known question (`js/intents.js`: rules first, then the nearest-sounding known question). Tapping left / centre / right of the camera screen answers the same questions without it. Vibration: navigator.vibrate. GPS: geolocation. Keep screen on: Wake Lock.

## Rules
- Safety-critical warnings work offline. Online features are optional. Never put API keys in browser code.
- Silence is default. Speak only on change. One message per 3 s. Danger interrupts everything.
- Say an obstacle once, remind about the way twice (after 9 s and 22 s), then stay quiet until something changes (`againMs`). With no open side, remind once. Check changes to these rules by replaying recorded walks, not only with unit tests.
- Distance as zones (কাছে/মাঝারি/দূরে; spoken as "একদম সামনে / একটু সামনে / দূরে"), never exact meters. Never say "step back" or step counts: the camera cannot see behind, so say "থামুন".
- The whole camera picture is split into left / middle / right thirds; an obstacle anywhere in a third counts. Directions (`go_*` phrases, `wayAround` in js/engine.js): "একটু বামে/ডানে চাপুন", "মাঝখান দিয়ে সোজা", "সোজা এগোন". Every one includes a cane check. Send people only to an open third; if a footpath is visible, only onto the footpath; never toward a near or approaching vehicle. No open third: "থামুন, ধীরে এগোন" (obstacle still a little ahead, or people) or "থামুন… পথ খুঁজুন" (right in front).
- Names need votes over several frames (`NAME_VOTES`); stairs and poles need more, because a broken footpath was called stairs and a bucket a pole in the owner's street test. Not sure of the name: say "বাধা" with the side, never a guessed name.
- No-response check (js/safety.js, on by default): ask → 10 s countdown → alarm. Shaking or walking cancels only the ask stage; the alarm stops only by a tap. Nothing is ever sent by itself.
- Crowd: 2-4 people ahead -> "সামনে কয়েকজন মানুষ" plus a way to go or "থামুন, ধীরে এগোন"; 5+ -> "অনেক ভিড়, থামুন, ধীরে এগোন"; cooldown 10 s.
- Setting: কথার মাত্রা (কম / স্বাভাবিক / বেশি).
- "এগোন" / "এবার হাঁটুন" need positive evidence: open ground actually seen ahead (`groundSeen` in js/path.js), not just nothing detected. A plain wall filling the frame has nothing to detect. Never offer a side that is a wall. "সামনে চেনা বাধা নেই" only when nothing at all is seen ahead, not even far away (`aheadIds`).
- SOS: big button, clearly say it is not 999. A web page cannot send an SMS or place a call by itself, so by default the whole screen is one tap that opens the call. Owner's wish (Dec 2026): no Send button to find. That works only through automation the phone's owner set up once (js/aid.js: Apple Shortcuts on iPhone after one tap anywhere; a MacroDroid webhook on Android after a 6 s cancel countdown). The app cannot know whether a message arrived: never say "পাঠানো হয়েছে". The MacroDroid link stays on the phone, never in the repo.
- Never present mock data as real results. Report real API results honestly.
- Big buttons, high contrast, Bangla UI, TalkBack-friendly.

## Workflow
- One small step at a time. After each step tell me exactly how to run and test it on my phone, then git commit.
- I am a beginner: explain in simple Bangla and give exact commands.
- Feature freeze 3 Jan 2027. Submit 5-8 Jan 2027.

## Code map
- `js/engine.js` decides what to say (tracking, zones, approach warning, `query(dir)`). `js/phrases.js` holds every phrase. After changing phrases run `node tools/gen-phrases.js` (rebuilds phrases.md and js/clips.js), then make the clips.
- `js/lanes.js` draws one white line that bends toward the suggested side, and the three labels at the bottom. No colour fills over the camera and nothing that flashes: the owner disliked the red and yellow stripes. Never green: open never means "safe".
- `js/path.js` reads the clearance and ground outputs (open sides, alleys, visible ground). `js/act.js` is the full-screen tap for calls and messages, `js/aid.js` the one-time help setup.
- `js/watch.js` warns about darkness, a covered lens or a tilted phone. `js/safety.js` is the no-response alarm.
- `sw.js`: raise `APP` when app files change, `SPEECH` when clips are remade, `HEAVY` when the model or libraries change.
- Tests: `node --test tests/*.test.js`.

## Design
- Idea "ভোরের ঢাকা" (chosen by the owner): dawn over a Dhaka street, a person with a white cane, tangled wires, a rickshaw, tactile paving. Violet-to-gold sky, plum #3A1033 panels, orange #FF8A4C accent, cane white, red only for vehicle danger/SOS. Galada for the title, Hind Siliguri for headings and buttons, Noto Sans Bengali for text. Camera screen: floating buttons at the bottom, no panel behind them.
