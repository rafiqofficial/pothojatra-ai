# Pothojatra AI (web app / PWA)
Assistive walking companion for visually impaired users in Bangladesh. Runs in Android Chrome. Never replaces the white cane.

## Stack
- Plain HTML/CSS/JavaScript PWA, no heavy framework, HTTPS hosting.
- On-device detection in the browser (start with COCO-SSD via TensorFlow.js; custom model later if time allows).
- Bangla voice: pre-made clips. `audio/ai/` (AI voice, every phrase, made by `tools/ai-voice/generate.py`) is the default; `audio/` (human recordings) can be chosen in settings; speechSynthesis is the last fallback.
- Spoken questions: offline Bangla speech recognition (`js/ask.js`, `js/voice-worker.js`, `models/voice-bn/`), downloaded once from settings. Tapping left / centre / right of the camera screen answers the same questions without it. Vibration: navigator.vibrate. GPS: geolocation. Keep screen on: Wake Lock.

## Rules
- Safety-critical warnings work offline. Online features are optional. Never put API keys in browser code.
- Silence is default. Speak only on change. One message per 3 s. Danger interrupts everything.
- Distance as zones (কাছে/মাঝারি/দূরে), never exact meters. Never say "step back" or step counts.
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
- Idea: the yellow tactile paving of a footpath. Long bars = go on, domes = caution. Asphalt background, cane white and cane red. Anek Bangla for headings and buttons, Noto Sans Bengali for text.
