# Pothojatra AI (web app / PWA)
Assistive walking companion for visually impaired users in Bangladesh. Runs in Android Chrome. Never replaces the white cane.

## Stack
- Plain HTML/CSS/JavaScript PWA, no heavy framework, HTTPS hosting.
- On-device detection in the browser (start with COCO-SSD via TensorFlow.js; custom model later if time allows).
- Bangla voice: pre-made clips. `audio/ai/` (AI voice "Enzo", every phrase, made by hand in Google AI Studio's free page and cut with `tools/ai-voice/split_recording.py`; the same page and voice must be used for any new phrase, then bump `SPEECH` in sw.js) is the default; `audio/` (human recordings) can be chosen in settings; speechSynthesis is the last fallback.
- Own street model (`js/street.js`, `models/street/`, YOLOX-nano, ~1.8 MB) runs every frame next to COCO-SSD: rickshaw, CNG, pole, pillar, footpath, open manhole/hole, stairs. Measured results and limits: `tools/street-model/RESULTS.md`; classes that did not measure well are skipped in `js/street.js`. Never list something as recognised in the app or a pitch without a number in that file.
- "Go straight" (`go_ahead`) is spoken only while a footpath is seen ahead, never just because nothing was recognised.
- Banknotes (`js/money.js`, `models/taka/`) are experimental: an answer needs 3 agreeing frames at 0.85 or more, otherwise "can't tell". Do not lower the limit: a worn 20 is then read as 100. Never claim it detects fake notes.
- Spoken questions: offline Bangla speech recognition (`js/ask.js`, `js/voice-worker.js`, `models/voice-bn/`), downloaded once from settings. Tapping left / centre / right of the camera screen answers the same questions without it. Vibration: navigator.vibrate. GPS: geolocation. Keep screen on: Wake Lock.

## Rules
- Safety-critical warnings work offline. Online features are optional. Never put API keys in browser code.
- Silence is default. Speak only on change. One message per 3 s. Danger interrupts everything.
- Distance as zones (কাছে/মাঝারি/দূরে; spoken as "একদম সামনে / একটু সামনে / দূরে"), never exact meters. Never say "step back" or step counts: the camera cannot see behind, so say "থামুন".
- Directions (`go_*` phrases, `wayAround` in js/engine.js): "একটু বামে/ডানে চাপুন", "মাঝখান দিয়ে সোজা", "সোজা এগোন". Every one includes a cane check. Send people only to a side with no recognised near/mid object; if a footpath is visible, only onto the footpath; otherwise never toward vehicles. No open side: "থামুন… পথ খুঁজুন".
- No-response check (js/safety.js, on by default): ask → 10 s countdown → alarm. Shaking or walking cancels only the ask stage; the alarm stops only by a tap. Nothing is ever sent by itself.
- Crowd: 3-5 people -> one short notice; 6+ -> "অনেক ভিড়, থামুন, ধীরে এগোন"; cooldown 10 s.
- Setting: কথার মাত্রা (কম / স্বাভাবিক / বেশি).
- SOS: big button, prefilled SMS/tel (user must press send), clearly say it is not 999.
- Never present mock data as real results. Report real API results honestly.
- Big buttons, high contrast, Bangla UI, TalkBack-friendly.

## Workflow
- One small step at a time. After each step tell me exactly how to run and test it on my phone, then git commit.
- I am a beginner: explain in simple Bangla and give exact commands.
- Feature freeze 3 Jan 2027. Submit 5-8 Jan 2027.

## Code map
- `js/engine.js` decides what to say (tracking, zones, approach warning, `query(dir)`). `js/phrases.js` holds every phrase. After changing phrases run `node tools/gen-phrases.js` (rebuilds phrases.md and js/clips.js), then make the clips.
- `js/lanes.js` draws the tactile path. An empty lane never means "safe": keep it white, never green.
- `js/watch.js` warns about darkness, a covered lens or a tilted phone. `js/safety.js` is the no-response alarm.
- `sw.js`: raise `APP` when app files change, `SPEECH` when clips are remade, `HEAVY` when the model or libraries change.
- Tests: `node --test tests/*.test.js`.

## Design
- Idea "ভোরের ঢাকা" (chosen by the owner): dawn over a Dhaka street, a person with a white cane, tangled wires, a rickshaw, tactile paving. Violet-to-gold sky, plum #3A1033 panels, orange #FF8A4C accent, cane white, red only for danger/SOS. Galada for the title, Hind Siliguri for headings and buttons, Noto Sans Bengali for text. Camera screen: floating buttons at the bottom, no panel behind them.
