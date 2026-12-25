// মডেলের উত্তর → অ্যাপের আসল js (মেলানো, সীমা, ইঞ্জিন) → কী বলত, কখন। play.cjs <dump.json> <repo> <in|out> [v]
const fs=require('fs'),vm=require('vm');const [,,df,root,mode='in',verbose]=process.argv;const D=JSON.parse(fs.readFileSync(df));const ctx={console,localStorage:{getItem(){return null},setItem(){}}};vm.createContext(ctx);
for(const f of ['phrases','clips','thresholds','engine','street'])vm.runInContext(fs.readFileSync(`${root}/js/${f}.js`,'utf8'),ctx);
vm.runInContext('this.X={PHRASES,Thresholds,createEngine,mergeDets,clearLanes,CLASS_TO_GROUP,createQuickGo:typeof createQuickGo=="undefined"?null:createQuickGo,ENGINE_CFG};',ctx);const X=ctx.X;const LEN=JSON.parse(fs.readFileSync('/root/sim/len.json'));const TH=[1.0,1.4,1.8,2.3,3.0,4.0,5.0,7.0];
const dur=id=>{const p=X.PHRASES[id];if(!p)return 1500;if(p.parts)return p.parts.reduce((a,q)=>a+dur(q),0);return LEN[p.file]||(p.instead?p.instead.reduce((a,q)=>a+dur(q),0):1400)};
const conv=(L,skip=[])=>L.map(d=>({cls:d[0],score:d[1],box:{x1:d[2],y1:d[3],x2:d[4],y2:d[5]}})).filter(d=>!skip.includes(d.cls));
const SK=['stall','obstacle','barrier','bump'].concat((process.env.SKIP||'').split(',').filter(Boolean));let total=0,sayN=0,names={},ms=0;
const seqs=mode==='in'?[['ঘর',Object.values(D).flat()]]:Object.entries(D);const quick=X.createQuickGo?X.createQuickGo():(x=>x);
for(const [k,F] of seqs){let now=0,busy=0;const log=[];const e=X.createEngine({say:(id,o={})=>{const ids=[].concat(quick(id,now));const d=ids.reduce((a,q)=>a+dur(q),0);busy=now+d;log.push([now,ids,o.level||0,d,o.danger?'!':'']);},isBusy:()=>now<busy,tick(){}});let held=[],i=0;
 for(const f of F){now=i*200;const fresh=i%2===0;if(fresh)held=conv(f.g,(process.env.SKIPG||'').split(','));const all=X.mergeDets(conv(f.s,SK),held,!fresh);const dets=all.filter(d=>d.score>=X.Thresholds.of(d.cls));e.update(dets,now,X.clearLanes(f.c,TH),f.k==null?null:f.k);i++;}
 ms+=now;let said=0;for(const l of log){sayN++;said+=l[3];for(const q of l[1])names[q]=(names[q]||0)+1;if(verbose)console.log(k,(l[0]/1000).toFixed(1),l[2],l[4],l[1].map(q=>X.PHRASES[q].text).join(' + '));}total+=said;}
console.log(JSON.stringify({sec:Math.round(ms/1000),says:sayN,perMin:+(sayN/ms*60000).toFixed(1),talkPct:Math.round(100*total/ms),names:Object.fromEntries(Object.entries(names).sort((a,b)=>b[1]-a[1]))}));
