// প্রতিটি আসল গাড়ির জায়গায় অ্যাপ কী নাম বলত: veval12.cjs <dump> <repo> ; দ্বিতীয়বার দেখা থাকলে সেটাসহ (৪ ফ্রেম একই ছবি)
const fs=require('fs'),vm=require('vm'),R=process.argv[3],c=vm.createContext({console}); for(const f of['thresholds','phrases','street']) vm.runInContext(fs.readFileSync(R+'/js/'+f+'.js','utf8').replace("'use strict';",''),c);
c.D=[0,1,2].flatMap(i=>JSON.parse(fs.readFileSync(process.argv[2]+'.'+i)));c.NOV=!!process.env.NOV;
const T=vm.runInContext(`(()=>{const o=(a)=>({cls:a[0],score:a[1],box:{x1:a[2],y1:a[3],x2:a[4],y2:a[5]}}),T={},has=typeof createVehicleNamer!=='undefined'&&!NOV;
for(const r of D){ let all=mergeDets(r.s.filter(a=>a[1]>=(typeof VEHICLE_CFG==='undefined'?.25:VEHICLE_CFG.weak)).map(o),r.g.map(o));
 if(has){const V=createVehicleNamer();all=V.single(all);const P=(d)=>{let b=null,v=0;for(const q of r.v||[]){const i=boxIoU({x1:q[0][0],y1:q[0][1],x2:q[0][2],y2:q[0][3]},d.box);if(i>v){v=i;b=q[1]}}return v>.95?b:null};for(let t=0;t<4;t++){const pk=V.pick(all,480,660).filter(P);V.learn(pk,pk.map(P),t*200)}all=V.apply(all)}
 const m=all.filter(d=>CLASS_TO_GROUP[d.cls]&&d.score>=Thresholds.of(d.cls)&&d.cls!=='person');
 for(const g of r.G){ if(!g[5]) continue; const b={x1:g[1],y1:g[2],x2:g[3],y2:g[4]}; const h=m.filter(d=>boxIoU(d.box,b)>.35||(inside(d.box,b)>.8&&size(d.box)>.3*size(b))).sort((a,b)=>b.score-a.score);
  const k=r.d+' '+g[0]; (T[k]??={n:0}); T[k].n++; const say=h.length?(CLASS_TO_GROUP[h[0].cls]==='bigvehicle'?'বাস/ট্রাক':CLASS_TO_GROUP[h[0].cls]):'—'; T[k][say]=(T[k][say]||0)+1; } } return T;})()`,c);
const S={}; for(const k in T){const [d,g]=k.split(' '),t=T[k]; if(d!=='tx'){const s=S[g]??={};for(const a in t)s[a]=(s[a]||0)+t[a]}}
for(const [g,s] of Object.entries(S)) console.log(g.padEnd(11),JSON.stringify(Object.fromEntries(Object.entries(s).sort((a,b)=>b[1]-a[1]).map(([a,v])=>[a,a==='n'?v:+(100*v/s.n).toFixed(1)]))));
