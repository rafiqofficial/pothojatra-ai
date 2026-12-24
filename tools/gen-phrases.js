// phrases.md বানানো: js/phrases.js-এর সব বাক্য + audio/ ফোল্ডারে কোনটার ক্লিপ আছে।
// ব্যবহার: node tools/gen-phrases.js
const fs=require("fs"),vm=require("vm");const c={};vm.createContext(c);
process.chdir(require("path").join(__dirname,".."));
vm.runInContext(fs.readFileSync("js/phrases.js","utf8")+";this.P=PHRASES;",c);
const all=Object.entries(c.P);const isSide=([id])=>/_(left|right)_/.test(id);
const old=all.filter(r=>!isSide(r)), side=all.filter(isSide);
const have=new Set(fs.readdirSync("audio").filter(f=>f.endsWith(".mp3")));
const row=(n,[id,p])=>`| ${n} | \`${p.file}\` | ${p.text} | ${p.danger?"⚠️ বিপদ":""} | ${have.has(p.file)?"✅ আছে":"—"} |\n`;
const head="| # | ফাইল নাম | বাক্য | ধরন | রেকর্ড |\n|---|---|---|---|---|\n";
let md=`# পথযাত্রা AI — রেকর্ড করার বাক্যের তালিকা

মোট ${all.length}টি বাক্য (রেকর্ড হয়েছে ${all.filter(([,p])=>have.has(p.file)).length}টি)। প্রতিটি বাক্য রেকর্ড করে **ঠিক এই ফাইল নামে** \`audio/\` ফোল্ডারে রাখুন।
সেটিংসে "মানুষের রেকর্ড" বাছলে এই ক্লিপগুলো বাজে; কোনোটা না থাকলে তার জায়গায় AI কণ্ঠের ক্লিপ (\`audio/ai/\`) বাজে।

## রেকর্ডিং নির্দেশনা
- ফরম্যাট: MP3 (বা .m4a দিন, MP3 বানিয়ে নেওয়া হবে), মনো।
- শান্ত ঘরে, স্পষ্ট ও একটু দ্রুত গলায় বলুন। রেকর্ড চাপার সাথে সাথেই বলুন — শুরু ও শেষের নীরবতা যত কম তত ভালো।
- "বিপদ" লেখা বাক্যগুলোর আগে অ্যাপ নিজেই বিপ শব্দ বাজায় — রেকর্ডিংয়ে বিপ দেবেন না।
- কোনো বাক্যে মিটার বা পায়ের ধাপের সংখ্যা বলবেন না।
- বাক্য বদলাতে চাইলে আগে \`js/phrases.js\` বদলাতে হবে, তারপর এই ফাইল।

> **বাদ দেওয়া হয়েছে:** "সামনের পথ পরিষ্কার" (\`path_clear.mp3\`) আর বলা হয় না — অ্যাপ দেয়াল/দরজা/গর্ত দেখতে পায় না, তাই "পরিষ্কার" বলা বিপজ্জনক। কিছু না পেলে অ্যাপ চুপ থাকে। আগের রেকর্ডিংটি ফোল্ডারে থাকলেও ব্যবহার হয় না।

## ক. মূল বাক্য (সামনে, ভিড়, অ্যাপ)

${head}`;
old.forEach((r,i)=>md+=row(i+1,r));
md+=`
## খ. বাম/ডান দিকের বাক্য (${side.length}টি)

বাম/ডান শুধু তথ্য — কখনো বিপদ নয়, বিপ বাজে না, "থামুন" নেই। বাম/ডানে "দূরে" বলা হয় না, তাই সেই বাক্য নেই।
আগে রেকর্ড করার জন্য সবচেয়ে দরকারি: মানুষ, গাড়ি, মোটরসাইকেল, সাইকেল, বাধা — "কাছে" বাক্যগুলো।

${head}`;
side.forEach((r,i)=>md+=row(old.length+i+1,r));
const missing=all.filter(([,p])=>!have.has(p.file));
fs.writeFileSync("phrases.md",md);
// js/clips.js: কোন কণ্ঠে কোন ক্লিপ সত্যিই ফোল্ডারে আছে (অ্যাপ আর service worker এটা দেখে, না-থাকা ফাইল চায় না)
const names=all.map(([,p])=>p.file);
const ai=new Set(fs.existsSync("audio/ai")?fs.readdirSync("audio/ai"):[]);
const lst=(s)=>JSON.stringify(names.filter(f=>s.has(f)).sort());
// models/-এ নিজেদের শেখানো কোন মডেল সত্যিই আছে (street, taka); না থাকলে অ্যাপ সেই সুবিধা দেখায় না
const ours=["street","taka"].filter(m=>fs.existsSync(`models/${m}/model.json`));
fs.writeFileSync("js/clips.js",`// tools/gen-phrases.js বানায়, হাতে বদলাবেন না\nconst CLIPS = {\n  ai: ${lst(ai)},\n  recorded: ${lst(have)},\n};\nconst OUR_MODELS = ${JSON.stringify(ours)};\n`);
console.log("AI কণ্ঠ "+names.filter(f=>ai.has(f)).length+" | মানুষের রেকর্ড "+names.filter(f=>have.has(f)).length);
console.log(`মোট ${all.length} বাক্য | ক্লিপ আছে ${all.length-missing.length} | ক্লিপ নেই (যন্ত্রের কণ্ঠ) ${missing.length}`);
