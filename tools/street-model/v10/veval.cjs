// প্রতিটি আসল গাড়ির জায়গায় অ্যাপ কী নাম বলত। node veval.cjs <dump.json> [repo]
const fs=require('fs'),vm=require('vm'),R=process.argv[3]||'/root/work/pothojatra-ai',c=vm.createContext({console}); for(const f of['thresholds','phrases','street']) vm.runInContext(fs.readFileSync(R+'/js/'+f+'.js','utf8').replace("'use strict';",''),c);
const D=JSON.parse(fs.readFileSync(process.argv[2])); c.D=D;
const T=vm.runInContext(`(()=>{const o=(a)=>({cls:a[0],score:a[1],box:{x1:a[2],y1:a[3],x2:a[4],y2:a[5]}}),T={};
for(const r of D){ let m=mergeDets(r.s.filter(a=>a[1]>=(typeof VEHICLE_CFG==='undefined'?.25:VEHICLE_CFG.weak)).map(o),r.g.map(o)).filter(d=>CLASS_TO_GROUP[d.cls]&&d.score>=Thresholds.of(d.cls)&&d.cls!=='person');
 for(const g of r.G){ if(!g[5]) continue; const b={x1:g[1],y1:g[2],x2:g[3],y2:g[4]}; const h=m.filter(d=>boxIoU(d.box,b)>.35||(inside(d.box,b)>.8&&size(d.box)>.3*size(b))).sort((a,b)=>b.score-a.score);
  const k=r.d+' '+g[0]; (T[k]??={n:0}); T[k].n++; const say=h.length?(CLASS_TO_GROUP[h[0].cls]==='bigvehicle'?'বাস/ট্রাক':CLASS_TO_GROUP[h[0].cls]):'—'; T[k][say]=(T[k][say]||0)+1; } } return T;})()`,c);
const want={rickshaw:'rickshaw',cng:'cng',van:'van',bus:'বাস/ট্রাক',truck:'বাস/ট্রাক',car:'car',motorcycle:'motorcycle',bicycle:'bicycle',auto:'car'}; const S={};
for(const k of Object.keys(T).sort()){ const [d,g]=k.split(' '),t=T[k]; console.log(k.padEnd(16),String(t.n).padStart(4),'ঠিক',(100*(t[want[g]]||0)/t.n).toFixed(0).padStart(3)+'%','বাস/ট্রাক',(t['বাস/ট্রাক']||0),'চুপ',(t['—']||0),JSON.stringify(Object.fromEntries(Object.entries(t).filter(([a])=>a!=='n').sort((a,b)=>b[1]-a[1]).slice(0,5))));
 if(d!=='tx'){ const s=S[g]??={n:0,ok:0,big:0,none:0}; s.n+=t.n; s.ok+=t[want[g]]||0; s.big+=t['বাস/ট্রাক']||0; s.none+=t['—']||0; } }
console.log('— tx বাদে মোট'); for(const [g,s] of Object.entries(S)) console.log(g.padEnd(11),s.n,'ঠিক',(100*s.ok/s.n).toFixed(1)+'%','বাস/ট্রাক বলেছে',(100*s.big/s.n).toFixed(1)+'%','নাম নেই',(100*s.none/s.n).toFixed(1)+'%');
