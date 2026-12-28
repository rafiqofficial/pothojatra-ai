// সামনে দেয়াল: অ্যাপ কী বলত। wsay.cjs <dump.json> <repo> [v]
const {execFileSync}=require('child_process'); const [,,f,repo,v]=process.argv; const out=execFileSync('node',['/root/sim/play10.cjs',f,repo,'out','v'],{maxBuffer:1e9}).toString().split('\n'); const D=JSON.parse(require('fs').readFileSync(f)); const S={}; for(const k in D) S[k]=[];
for(const l of out){ const m=l.match(/^(\S+\.jpg) ([\d.]+) (\d) (\S*) ?(.*)$/); if(m) S[m[1]].push(m[5]||m[4]); }
const T={}; for(const [k,a] of Object.entries(S)){ const t=k.split('_')[0],s=a.join(' | '); const go=/সোজা এগোন|দেখে ধীরে এগোন|এবার হাঁটুন|সোজা হাঁটুন|পথ খোলা/.test(s), warn=/থামুন|বাধা|সামনে/.test(s)&&!go; const r=go?'এগোন':warn?'সতর্ক':a.length?'অন্য':'চুপ'; for(const q of [t,'মোট']){ (T[q]??={n:0}); T[q].n++; T[q][r]=(T[q][r]||0)+1; } if(v) console.log(k.slice(0,14),r,s.slice(0,130)); }
for(const [t,x] of Object.entries(T)) console.log(t.padEnd(8),JSON.stringify(x));
