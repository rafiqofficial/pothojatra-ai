# Pothojatra AI (web app / PWA)
Assistive walking companion for visually impaired users in Bangladesh. Runs in Android Chrome. Never replaces the white cane.

## Stack
- Plain HTML/CSS/JavaScript PWA, no heavy framework, HTTPS hosting.
- On-device detection in the browser (start with COCO-SSD via TensorFlow.js; custom model later if time allows).
- Bangla voice: speechSynthesis. Vibration: navigator.vibrate. GPS: geolocation. Keep screen on: Wake Lock.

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
