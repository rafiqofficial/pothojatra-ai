// evc.cjs <dump.json> [repo] : অ্যাপের আসল pathLanes দিয়ে: খোলা রাস্তা, বন্ধ রাস্তা, ভুল দিক, গলি
const fs=require('fs'),vm=require('vm');const R=process.argv[3]||'/root/work/pothojatra-ai';const ctx=vm.createContext({console,module:undefined});for(const f of['path','street'])vm.runInContext(fs.readFileSync(`${R}/js/${f}.js`,'utf8').replace(/if \(typeof module[\s\S]*$/,''),ctx);
vm.runInContext('this.X={pathLanes,planPath,groundSeen:typeof groundSeen=="undefined"?null:groundSeen}',ctx);const X=ctx.X,TH=[1,1.4,1.8,2.3,3,4,5,7];if(process.env.CFG)vm.runInContext(process.env.CFG,ctx);
const D=JSON.parse(fs.readFileSync(process.argv[2]));const G={};const add=(g,k,c,o)=>{const T=G[g]??={};(T[k]??=[0,0]);if(c){T[k][1]++;if(o)T[k][0]++;}};
for(const r of D){const g=/^(dsc|dhaka|sanpo)$/.test(r.src)?r.src:/alley|lane|slum|hood/.test(r.src)?'oi গলি/লেন':/^oi/.test(r.src)?'oi অন্য':r.src.slice(0,3);const t=X.planPath(r.O.map(v=>Math.min(8,v)));const seen=r.Z&&X.groundSeen?X.groundSeen((y,x)=>r.Z[y*16+x]):null;const p=X.groundSeen?X.pathLanes(r.P,TH,seen):X.pathLanes(r.P,TH);
 const go=p.center==='none'&&(!seen||seen.center==='yes');
 for(const k of [g,'সব']){add(k,'n',true,true);
 add(k,'১ সামনে ৩.৫+ খোলা → এগোনো যায় বলে',t.ahead>=3.5,go);add(k,'২ সামনে ৩.৫+ খোলা → ভুলে "বাধা"',t.ahead>=3.5,p.center!=='none');add(k,'৩ সামনে <১.৮ বাধা → এগোতে বলে (বিপদ)',t.ahead<1.8,go);add(k,'৪ সামনে <২.৫ বাধা → এগোতে বলে',t.ahead<2.5,go);
 if(p.center!=='none')for(const[s,v]of[['left',t.reachLeft],['right',t.reachRight]])add(k,'৫ যে পাশে যেতে বলে সেখানে ২ মি.-এ বাধা',p.pass[s],v<2);
 if(p.center!=='none')add(k,'৬ বন্ধ, পাশ খোলা ছিল, বলেনি',t.left||t.right,!p.pass.left&&!p.pass.right);add(k,'৭ গলি চিনেছে',t.lane&&t.ahead>=3,p.lane);add(k,'৮ গলি নয়, গলি বলেছে',!t.lane,p.lane);}}
const pc=([a,b])=>b?`${(100*a/b).toFixed(1)}% (${a}/${b})`:'-';const ks=Object.keys(G['সব']).filter(k=>k!=='n').sort();const only=process.env.ALL?Object.keys(G):['সব','dsc','dhaka','sanpo','oi গলি/লেন'];for(const g of only)if(G[g]){console.log('== '+g,G[g].n[0]);for(const k of ks)if(G[g][k])console.log('  '+k.padEnd(46),pc(G[g][k]));}
