// phrases.md আর js/clips.js বানানো: js/phrases.js-এর সব বাক্য + audio/ai/ ফোল্ডারে কোনটার ক্লিপ আছে।
// ব্যবহার: node tools/gen-phrases.js
const fs=require("fs"),vm=require("vm");const c={};vm.createContext(c);
process.chdir(require("path").join(__dirname,".."));
vm.runInContext(fs.readFileSync("js/phrases.js","utf8")+";this.P=PHRASES;",c);
const all=Object.entries(c.P);const isSide=([id])=>/_(left|right)_/.test(id);
const old=all.filter(r=>!isSide(r)), side=all.filter(isSide);
const have=new Set(fs.readdirSync("audio/ai").filter(f=>f.endsWith(".mp3")));
const row=(n,[id,p])=>`| ${n} | ${p.parts?p.parts.join(" + "):`\`${p.file}\``} | ${p.text} | ${p.danger?"⚠️ বিপদ":""} | ${p.parts?"জোড়া":have.has(p.file)?"✅ আছে":(p.instead||p.soon)?"রেকর্ড বাকি":"—"} |\n`;
const head="| # | ফাইল নাম | বাক্য | ধরন | ক্লিপ |\n|---|---|---|---|---|\n";
let md=`# পথযাত্রা AI — অ্যাপ যত কথা বলে

মোট ${all.length}টি বাক্য। সব কথা একটাই কণ্ঠে: Enzo (Google AI Studio), ক্লিপ \`audio/ai/\` ফোল্ডারে।

- বাক্য বদলাতে চাইলে আগে \`js/phrases.js\` বদলান, তারপর \`node tools/gen-phrases.js\` চালান, তারপর ওই বাক্যের Enzo ক্লিপ আবার বানান।
- "বিপদ" লেখা বাক্যের আগে অ্যাপ নিজেই বিপ বাজায়, ক্লিপে বিপ থাকে না।
- কোনো বাক্যে মিটার বা পায়ের ধাপের সংখ্যা নেই। "সামনের পথ পরিষ্কার" বলা হয় না, কারণ অ্যাপ সব গর্ত বা দেয়াল দেখতে পায় না।

## ক. মূল বাক্য (সামনে, ভিড়, অ্যাপ)

${head}`;
old.forEach((r,i)=>md+=row(i+1,r));
md+=`
## খ. বাম/ডান দিকের বাক্য (${side.length}টি)

বাম/ডান শুধু তথ্য — কখনো বিপদ নয়, বিপ বাজে না, "থামুন" নেই। বাম/ডানে "দূরে" বলা হয় না, তাই সেই বাক্য নেই।

${head}`;
side.forEach((r,i)=>md+=row(old.length+i+1,r));
const missing=all.filter(([,p])=>!p.parts&&!have.has(p.file)), joined=all.filter(([,p])=>p.parts);
fs.writeFileSync("phrases.md",md);
// js/clips.js: কোন ক্লিপ সত্যিই ফোল্ডারে আছে (অ্যাপ আর service worker এটা দেখে, না-থাকা ফাইল চায় না)
const names=all.filter(([,p])=>p.file).map(([,p])=>p.file);
const lst=(s)=>JSON.stringify(names.filter(f=>s.has(f)).sort());
// models/-এ নিজেদের শেখানো কোন মডেল সত্যিই আছে (street, general, taka, vehicle, note, step); না থাকলে অ্যাপ সেই সুবিধা দেখায় না
const ours=["street","general","taka","vehicle","note","step"].filter(m=>fs.existsSync(`models/${m}/model.json`));
fs.writeFileSync("js/clips.js",`// tools/gen-phrases.js বানায়, হাতে বদলাবেন না\nconst CLIPS = {\n  ai: ${lst(have)},\n};\nconst OUR_MODELS = ${JSON.stringify(ours)};\n`);
console.log(`মোট ${all.length} বাক্য | ক্লিপ আছে ${all.length-missing.length-joined.length} | জোড়া ${joined.length} | রেকর্ড বাকি ${missing.filter(([,p])=>p.instead||p.soon).length} | ক্লিপ নেই (ভুল!) ${missing.filter(([,p])=>!p.instead&&!p.soon).length}`);
