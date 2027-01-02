// step_rule.cjs <files…>: js/street.js-এর stepBox দিয়ে ধরা আর ভুল, আলাদা আলাদা
const fs=require('fs');const src=fs.readFileSync('/root/work/pothojatra-ai/js/street.js','utf8');const a=src.indexOf('const STEP_CFG'),b=src.indexOf('// skip: যে');const {stepBox,STEP_CFG}=new Function(src.slice(a,b)+';return {stepBox,STEP_CFG}')();
const J=process.argv.slice(2).filter(x=>!x.startsWith('-')).flatMap(f=>JSON.parse(fs.readFileSync(f)));const V=process.argv.includes('-v');
for(const min of V?[STEP_CFG.min]:(process.env.TH||'.3,.35,.4,.45,.5,.55,.6').split(',').map(Number)){const T={};for(const r of J){const s=stepBox((y,x,k)=>r.z[(y*16+x)*3+k],{...STEP_CFG,min});const k=r.src+':'+r.k;const t=T[k]||=[0,0,{}];t[1]++;if(s&&s.box.y2>=.58){t[0]++;t[2][s.cls]=(t[2][s.cls]||0)+1;if(V)console.log(r.f,r.k,s.cls,s.score.toFixed(2),s.box.y2.toFixed(2));}}
console.log(min,Object.entries(T).map(([k,t])=>`${k} ${t[0]}/${t[1]} ${JSON.stringify(t[2])}`).join(' | '))}
