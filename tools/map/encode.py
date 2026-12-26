"""graph.pkl → out/data/t/<x>_<y>.bin (মোড়), out/data/n/<x>_<y>.json (রাস্তার নাম, ঐচ্ছিক), out/data/index.json"""
import os; HERE=os.path.dirname(os.path.abspath(__file__))+'/'; WORK=os.environ.get('MAPWORK','/tmp/mapwork')+'/'
import pickle, json, math, os, shutil, collections, gzip
import numpy as np, shapely
from shapely.geometry import LineString
OUT=os.path.join(HERE,'..','data')+'/'; LAT0,LON0,U,TS=20.0,88.0,1e-5,2500; REL='2026-12-16.0'
AREAS=json.load(open(HERE+'areas.json')); R=pickle.load(open(WORK+'graph.pkl','rb'))
TITLE=dict(dhaka='ঢাকা',narayanganj='নারায়ণগঞ্জ',gazipur='গাজীপুর',chattogram='চট্টগ্রাম',sylhet='সিলেট',rajshahi='রাজশাহী',khulna='খুলনা',barishal='বরিশাল',rangpur='রংপুর',mymensingh='ময়মনসিংহ',cumilla='কুমিল্লা')
q=lambda p:(round((p[0]-LON0)/U),round((p[1]-LAT0)/U))
def uv(o,n):
    while n>127: o.append(n&127|128); n>>=7
    o.append(n)
zz=lambda n:(n<<1) if n>=0 else (-n<<1)-1
def kind(ks):
    m=sum(k==0 for k in ks); c=sum(k<=1 for k in ks) if m>=3 else (sum(k<=2 for k in ks) if sum(k<=2 for k in ks)>=3 else len(ks)); return min(5,c)
shutil.rmtree(OUT,ignore_errors=True); os.makedirs(OUT+'t'); os.makedirs(OUT+'n')
def simp(P):
    K=101900; L=LineString([(x*K,y*110900) for x,y in P]).simplify(2.5); return [(x/K,y/110900) for x,y in L.coords]
idx={'v':1,'release':REL,'attribution':'© OpenStreetMap contributors, Overture Maps Foundation','license':'ODbL-1.0','lat0':LAT0,'lon0':LON0,'unit':U,'tile':TS,'areas':[]}
T=collections.defaultdict(lambda:([],[])); area_t=collections.defaultdict(set)
for a,(J,PT,st) in R.items():
    for j in J:
        x,y=q(j['c']); t=(x//TS,y//TS); T[t][0].append((x,y,j)); area_t[a].add(t)
    for p,f in PT:
        x,y=q(p); t=(x//TS,y//TS); T[t][1].append((x,y,f)); area_t[a].add(t)
def morton(x,y):
    r=0
    for b in range(12): r|=(x>>b&1)<<2*b|(y>>b&1)<<2*b+1
    return r
sizes={}
for (tx,ty),(J,PT) in sorted(T.items()):
    o=bytearray(b'PM\x01'); uv(o,tx); uv(o,ty); uv(o,len(J)); uv(o,len(PT)); ox,oy=tx*TS,ty*TS
    J.sort(key=lambda t:morton(t[0]-ox,t[1]-oy)); names=[]; ni={}; nj={}
    for n,(x,y,j) in enumerate(J):
        x-=ox; y-=oy; arms=j['arms']; tr=[]; allc=True
        for ai,d,P in j['tr']:
            Q=[]; 
            for p in simp(P):
                c=q(p); c=(c[0]-ox-x,c[1]-oy-y)
                if not Q or Q[-1]!=c: Q.append(c)
            if len(Q)<2: Q=[Q[0],Q[0]]
            if Q[0]!=(0,0): allc=False
            tr.append((ai,d,Q))
        na=min(15,len(arms)); extra=len(tr)
        o+=bytes((x&255,(x>>8)|(y&15)<<4,y>>4)); o.append(na|(16 if allc else 0)|(32 if extra==na else 0))
        for b,k,_,_ in arms[:na]: o.append(round(b/5.625)%64|k<<6)
        if extra!=na: uv(o,extra)
        for ai,d,Q in tr:
            pts=Q[1:] if allc else Q; m=len(pts); o.append(min(ai,14)<<4|d<<3|min(m,7))
            if m>=7: uv(o,m-7)
            px=py=0
            for (cx,cy) in pts: uv(o,zz(cx-px)); uv(o,zz(cy-py)); px,py=cx,cy
        L=[]
        for _,_,nm,_ in arms[:na]:
            if nm:
                nm=nm[:60]
                if nm not in ni: names.append(nm); ni[nm]=len(names)
                L.append(ni[nm])
            else: L.append(0)
        if any(L): nj[n]=L
    for x,y,f in PT: x-=ox; y-=oy; o+=bytes((x&255,(x>>8)|(y&15)<<4,y>>4,f))
    open(f'{OUT}t/{tx}_{ty}.bin','wb').write(o); s=json.dumps({'n':names,'j':nj},ensure_ascii=False,separators=(',',':')).encode(); open(f'{OUT}n/{tx}_{ty}.json','wb').write(s)
    sizes[tx,ty]=(len(o),len(s),len(gzip.compress(bytes(o))),len(gzip.compress(s)))
tab=[]
for a,b in AREAS.items():
    ts=sorted(area_t[a]); J,PT,st=R[a]; k=collections.Counter(kind([x[1] for x in j['arms']]) for j in J); t=collections.Counter(p[1] for p in PT)
    c={'j3':k[3],'j4':k[4],'j5':k[5],'crossing_marked':t[0],'crossing_other':t[1],'signals':t[2],'overbridges':st['footbridges over a road'],'overbridge_ends':t[3]}
    idx['areas'].append({'id':a,'name':TITLE[a],'bbox':b,'tiles':[f'{x}_{y}' for x,y in ts],'bytes':sum(sizes[t][0] for t in ts),'nameBytes':sum(sizes[t][1] for t in ts),'counts':c})
    print(f"{a:12s} tiles {len(ts):3d}  bin {sum(sizes[t][0] for t in ts)/1024:7.0f} KB (gz {sum(sizes[t][2] for t in ts)/1024:5.0f})  names {sum(sizes[t][1] for t in ts)/1024:5.0f} KB (gz {sum(sizes[t][3] for t in ts)/1024:4.0f})  max tile {max(sizes[t][0] for t in ts)/1024:.1f} KB",c)
json.dump(idx,open(OUT+'index.json','w'),ensure_ascii=False,separators=(',',':'))
print('total bin',sum(s[0] for s in sizes.values()),'names',sum(s[1] for s in sizes.values()),'tiles',len(sizes),'index',os.path.getsize(OUT+'index.json'))
