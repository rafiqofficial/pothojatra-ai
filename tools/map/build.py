"""raw parquet → মোড়ের গ্রাফ → ছোট binary টাইল। বিন্যাসের বর্ণনা: out/FORMAT.md"""
import os; HERE=os.path.dirname(os.path.abspath(__file__))+'/'; WORK=os.environ.get('MAPWORK','/tmp/mapwork')+'/'
import sys, re, json, math, os, collections, pickle, hashlib
import numpy as np, shapely, pyarrow.parquet as pq
from shapely import STRtree
from shapely.geometry import LineString, Point
from shapely.ops import polygonize, unary_union
W=WORK
AREAS=json.load(open(HERE+'areas.json'))
LAT0,LON0,U,TS=20.0,88.0,1e-5,2500          # বিশ্ব-গ্রিড: ১ একক = 0.00001°, এক টাইল = 2500 একক = 0.025°
MAIN={'trunk','primary','secondary'}; ORD={'tertiary','unclassified','residential'}
FOOT={'footway','path','pedestrian','steps'}
def clsof(c): return 0 if c in MAIN else 1 if c in ORD else 2
def angdiff(a,b): d=abs(a-b)%360; return min(d,360-d)
def brg(p,q): return math.degrees(math.atan2(q[0]-p[0],q[1]-p[1]))%360
def plen(P): return sum(math.dist(a,b) for a,b in zip(P,P[1:]))
def along(P,d):
    for a,b in zip(P,P[1:]):
        l=math.dist(a,b)
        if d<=l and l>0: t=d/l; return (a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t)
        d-=l
    return P[-1]
def cut(P,a,b):
    """polyline-এর [a,b] মিটার অংশ"""
    out=[along(P,a)]; s=0
    for p,q in zip(P,P[1:]):
        s+=math.dist(p,q)
        if a<s<b: out.append(q)
    out.append(along(P,b)); return out
def inside(ranges,at):
    return any(r is None or r[0]<=at<=r[1] for r in ranges)
class DSU(dict):
    def f(s,x):
        s.setdefault(x,x)
        while s[x]!=x: s[x]=s[s[x]]; x=s[x]
        return x
    def u(s,a,b): s[s.f(a)]=s.f(b)
def best_name(n):
    if not n: return None
    c=dict(n['common'] or []); p=n['primary']; isbn=lambda s: s and any('\u0980'<=ch<='\u09ff' for ch in s)
    for s in (c.get('bn'),p):
        if isbn(s): return s.strip()
    return (c.get('en') or p or '').strip() or None

def load():
    seg=pq.read_table(W+'segment.parquet').to_pylist(); con=pq.read_table(W+'connector.parquet',columns=['id','geometry']).to_pydict()
    inf=pq.read_table(W+'infra.parquet',columns=['id','class','geometry','source_tags']).to_pylist()
    inf=[i for i in inf if i['class'] in ('crossing','traffic_signals')]
    g=shapely.from_wkb(con['geometry']); cx=dict(zip(con['id'],zip(shapely.get_x(g),shapely.get_y(g))))
    return seg,cx,inf

def area(name,box,seg,cx,inf):
    w,s,e,n=box; lat=(s+n)/2; KY=111132.95-559.85*math.cos(2*math.radians(lat)); KX=111412.88*math.cos(math.radians(lat))-93.5*math.cos(3*math.radians(lat))
    X=lambda p:((p[0]-w)*KX,(p[1]-s)*KY); XI=lambda p:(p[0]/KX+w,p[1]/KY+s)
    edges=[]; footb=[]; crosswalk=[]; ground=[]; stats=collections.Counter()
    pos={}
    for r in seg:
        if r['subtype']!='road': continue
        b=r['bbox']
        if b['xmin']>e or b['xmax']<w or b['ymin']>n or b['ymax']<s: continue
        c,sc=r['class'],r['subclass']
        P=[X(p) for p in shapely.get_coordinates(shapely.from_wkb(r['geometry']))]; L=plen(P)
        if L<=0: continue
        fl=collections.defaultdict(list)
        for f in r['road_flags'] or []:
            for v in f['values'] or []: fl[v].append(f['between'])
        lv=[(l['value'],l['between']) for l in r['level_rules'] or []]
        one=0; shut=False
        for a in r['access_restrictions'] or []:
            wh=a['when'] or {}; plain=not any(wh.get(k) for k in('during','using','recognized','vehicle','mode'))
            if a['access_type']=='denied' and plain and a['between'] is None:
                if wh.get('heading')=='backward': one=1
                elif wh.get('heading')=='forward': one=-1
                else: shut=True
            if a['access_type']=='denied' and 'foot' in (wh.get('mode') or []) and not wh.get('during'): shut=True
        # foot স্পষ্ট করে অনুমোদিত হলে বন্ধ নয়
        for a in r['access_restrictions'] or []:
            if a['access_type'] in('allowed','designated') and 'foot' in ((a['when'] or {}).get('mode') or []): shut=False
        cs=sorted((k['at'],k['connector_id']) for k in r['connectors'] or [])
        for (a0,i0),(a1,i1) in zip(cs,cs[1:]):
            if a1<=a0: continue
            m=(a0+a1)/2; Q=cut(P,a0*L,a1*L)
            for i,p in((i0,Q[0]),(i1,Q[-1])):
                if i not in pos: pos[i]=X(cx[i]) if i in cx else p
            Q[0]=pos[i0]; Q[-1]=pos[i1]
            br=inside(fl['is_bridge'],m); lev=max([v for v,bt in lv if inside([bt],m)] or [0],key=abs)
            E=dict(a=i0,b=i1,P=Q,L=plen(Q),c=c,sc=sc,k=clsof(c),one=one,link=inside(fl['is_link'],m),br=br,lev=lev,nm=best_name(r['names']))
            if E['L']<=0: continue
            if c in FOOT and (br or lev>=1) : footb.append(E); stats['foot bridge piece']+=1; continue
            if sc=='crosswalk': crosswalk.append(E); continue
            if inside(fl['is_under_construction'],m): stats['drop construction']+=1; continue
            if c in('motorway','unknown') : stats['drop motorway/unknown']+=1; continue
            if not br and lev<=0 and c not in FOOT: ground.append(E)
            if sc in('sidewalk','driveway','parking_aisle'): stats['drop '+sc]+=1; continue
            if shut: stats['drop closed']+=1; continue
            edges.append(E)
    # ---- ফ্লাইওভার: সেতু অংশের ঠিক নিচে সমান্তরাল রাস্তা থাকলে হাঁটার রাস্তা নয়
    gl=[LineString(E['P']) for E in ground]; gt=STRtree(gl)
    def under(E):
        k=max(2,int(E['L']//15)); hit=0
        for j in range(k):
            d=E['L']*(j+.5)/k; p=along(E['P'],d); q=along(E['P'],min(E['L'],d+3)); o=along(E['P'],max(0,d-3)); b=brg(o,q)
            for g in gt.query(Point(p).buffer(22)):
                G=ground[g]
                if G['k']>1 or G is E: continue
                ll=gl[g]; t=ll.project(Point(p)); 
                if ll.distance(Point(p))>22: continue
                bb=brg(along(G['P'],max(0,t-3)),along(G['P'],min(G['L'],t+3)))
                if min(angdiff(b,bb),angdiff(b,bb+180))<25: hit+=1; break
        return hit/k
    fly=set()
    for i,E in enumerate(edges):
        if (E['br'] or E['lev']>=1) and E['k']<=1 and (E['L']>25) and under(E)>0.5: fly.add(i)
    inc=collections.defaultdict(list)
    for i,E in enumerate(edges): inc[E['a']].append(i); inc[E['b']].append(i)
    # ফ্লাইওভারের ঢাল (bridge লেখা নেই): শাখা না আসা পর্যন্ত
    st=list(fly)
    while st:
        i=st.pop()
        for nd in(edges[i]['a'],edges[i]['b']):
            o=[j for j in inc[nd] if j!=i]
            if len(o)==1 and o[0] not in fly and edges[o[0]]['L']<250 and edges[o[0]]['k']<=1 and (edges[o[0]]['one'] or edges[o[0]]['br'] or edges[o[0]]['lev']>=1): fly.add(o[0]); st.append(o[0])
            for j in o:
                if j not in fly and edges[j]['k']<=1 and (edges[j]['br'] or edges[j]['lev']>=1): fly.add(j); st.append(j)
    stats['flyover pieces']=len(fly); stats['flyover km']=round(sum(edges[i]['L'] for i in fly)/1000,1)
    edges=[E for i,E in enumerate(edges) if i not in fly]
    # ---- খুব ছোট কানাগলি (<12 মি.) বাদ
    for _ in range(2):
        deg=collections.Counter()
        for E in edges: deg[E['a']]+=1; deg[E['b']]+=1
        k=[E for E in edges if not(E['L']<12 and (deg[E['a']]==1)!=(deg[E['b']]==1) and max(deg[E['a']],deg[E['b']])>=3)]
        stats['drop stub']+=len(edges)-len(k); edges=k
    # ---- মাঝের ২-প্রান্তের নোড জোড়া দিয়ে টানা রাস্তা (নইলে "ছোট টুকরো" চেনা যায় না)
    inc=collections.defaultdict(set)
    for i,E in enumerate(edges): inc[E['a']].add(i); inc[E['b']].add(i)
    for v in list(inc):
        if len(inc[v])!=2: continue
        i,j=inc[v]; A,B=edges[i],edges[j]
        if A['a']==A['b'] or B['a']==B['b'] or A['k']!=B['k']: continue
        fa=A['b']==v; fb=B['a']==v
        if A['one']*(1 if fa else -1)!=B['one']*(1 if fb else -1): continue
        a=A['a'] if fa else A['b']; b=B['b'] if fb else B['a']
        A=dict(A,a=a,b=b,P=(A['P'] if fa else A['P'][::-1])+(B['P'] if fb else B['P'][::-1])[1:],L=A['L']+B['L'],one=A['one']*(1 if fa else -1),link=A['link'] and B['link'],nm=A['nm'] or B['nm'],c=A['c'] if A['L']>=B['L'] else B['c'])
        edges[i]=A; edges[j]=None; inc[b].discard(j); inc[b].add(i); inc[a].add(i); del inc[v]
    edges=[E for E in edges if E]
    inc=collections.defaultdict(list)
    for i,E in enumerate(edges):
        inc[E['a']].append(i); inc[E['b']].append(i)
        if E['k']<=1 and E['nm'] and re.search(r'circle|roundabout|চত্ত?্?বর|গোলচ|golch|chattar|chottor',E['nm'],re.I) and E['L']<60: E['link']=True
    V3={v for v,l in inc.items() if len(l)>=3}
    def out(i,v):
        E=edges[i]; return E['P'] if E['a']==v else E['P'][::-1]
    def other(i,v): E=edges[i]; return E['b'] if E['a']==v else E['a']
    # ---- কাছাকাছি নোড জোড়া
    D=DSU(); mem=collections.defaultdict(set)
    for v in sorted(V3): D.f(v); mem[v]={v}
    def diam(A): 
        A=[pos[v] for v in A]; return max((math.dist(p,q) for p in A for q in A),default=0)
    def join(a,b,cap):
        a,b=D.f(a),D.f(b)
        if a==b: return
        M=mem[a]|mem[b]
        if diam(M)>cap: stats['merge blocked by cap']+=1; return
        D.u(a,b); r=D.f(a); mem[r]=M
    # (২,৪) গোলচত্বর / দ্বৈত রাস্তার ভেতরের ছোট চারকোনা / বাঁক-কাটা ত্রিভুজ: ছোট ঘেরা তল
    lines=[LineString(E['P']) for E in edges]; byg={}
    small=[i for i,E in enumerate(edges) if E['L']<150 and E['a']!=E['b']]
    # সমতল গ্রাফের তল হাঁটা: প্রতি নোডে কোণ অনুযায়ী সাজানো, half-edge ধরে
    order={v:sorted(l,key=lambda i:brg(pos[v],along(out(i,v),4))) for v,l in inc.items()}
    seen=set(); rb=[]
    for i in small:
        for v0 in(edges[i]['a'],edges[i]['b']):
            if (i,v0) in seen: continue
            cur,v=i,v0; path=[]; per=0
            while True:
                if (cur,v) in seen: path=None; break
                seen.add((cur,v)); path.append((cur,v)); per+=edges[cur]['L']; u=other(cur,v)
                if per>320 or len(path)>40: path=None; break
                o=order[u]; cur,v=o[(o.index(cur)+1)%len(o)],u
                if (cur,v)==(i,v0): break
            if not path or len({p[0] for p in path})<len(path): continue
            nodes=[v for _,v in path if v in V3]
            dirs=[edges[c]['one']*(1 if edges[c]['a']==v else -1) for c,v in path]
            ring=[]; 
            for c,v in path: ring+=out(c,v)[:-1]
            if len(ring)<3: continue
            A=shapely.Polygon(ring).area
            comp=4*math.pi*A/per**2; circ=comp>0.87 and len(ring)>=7 and per<300 and all(edges[c]['k']<=1 for c,_ in path)
            if circ or all(d==1 for d in dirs) or all(d==-1 for d in dirs):
                if circ or comp>0.45:
                    rb.append((A,per,nodes)); stats['circulating faces']+=1
                    for x in nodes[1:]: join(nodes[0],x,110)
            elif len(set(nodes))==3 and per<150 and any(edges[c]['link'] or edges[c]['one'] for c,_ in path):
                stats['slip triangles']+=1
                for x in nodes[1:]: join(nodes[0],x,75)
            elif A<110 and per<60:
                for x in nodes[1:]: join(nodes[0],x,30)
    # (৩) দ্বৈত রাস্তার দুই পাশ জোড়া দেওয়া ছোট টুকরো
    def dual_dir(v,skip):
        """v দিয়ে যাওয়া একমুখী রাস্তার চলার দিক"""
        ins=[];outs=[]
        for j in inc[v]:
            if j==skip or not edges[j]['one']: continue
            b=brg(pos[v],along(out(j,v),12)); fw=(edges[j]['a']==v)==(edges[j]['one']==1)
            (outs if fw else ins).append(b)
        for o in outs:
            for q in ins:
                if angdiff(o,q+180)<35: return o
        return None
    for i,E in sorted(enumerate(edges),key=lambda t:t[1]['L']):
        if E['L']>42 or E['a'] not in V3 or E['b'] not in V3 or E['a']==E['b']: continue
        x,y=dual_dir(E['a'],i),dual_dir(E['b'],i)
        if x is None or y is None or angdiff(x,y+180)>35: continue
        if min(angdiff(brg(pos[E['a']],pos[E['b']]),x),angdiff(brg(pos[E['a']],pos[E['b']]),x+180))<40: continue
        stats['carriageway links']+=1; join(E['a'],E['b'],80)
    # (৫) বড় মোড়: মূল রাস্তার শাখা-নোড, মাঝে একমুখী বা সংযোগ রাস্তার ছোট টুকরো
    mdeg={v:sum(edges[i]['k']==0 for i in inc[v]) for v in V3}
    for i,E in sorted(enumerate(edges),key=lambda t:t[1]['L']):
        if E['k']==0 and E['L']<=45 and (E['one'] or E['link']) and mdeg.get(E['a'],0)>=3 and mdeg.get(E['b'],0)>=3 and D.f(E['a'])!=D.f(E['b']):
            stats['main crossing pieces']+=1; join(E['a'],E['b'],110)
    # (১) ১২ মিটারের কম দূরের নোড, পথেও কাছাকাছি হলে
    vs=sorted(V3); 
    if vs:
        pts=[Point(pos[v]) for v in vs]; T=STRtree(pts); prs=[]
        A,B=T.query(pts,predicate='dwithin',distance=12.0)
        for a,b in zip(A,B):
            if a<b: prs.append((math.dist(pos[vs[a]],pos[vs[b]]),vs[a],vs[b]))
        def near_path(a,b,lim=36):
            S={a:0}; q=[a]
            while q:
                v=q.pop()
                for j in inc[v]:
                    u=other(j,v); d=S[v]+edges[j]['L']
                    if d<=lim and d<S.get(u,1e9): S[u]=d; q.append(u)
            return b in S
        for d,a,b in sorted(prs):
            if near_path(a,b) or (dual_dir(a,-1) is not None and dual_dir(b,-1) is not None): 
                stats['pairs <12 m joined']+=1; join(a,b,max(30,diam(mem[D.f(a)])+12,diam(mem[D.f(b)])+12) if diam(mem[D.f(a)])>30 or diam(mem[D.f(b)])>30 else 30)
            else: stats['pairs <12 m not connected']+=1
    # (৬) বড় মোড়ের (৩+ মূল রাস্তার বাহু) ৩৫ মিটারের মধ্যে মূল রাস্তার উপরের ছোট মোড় বড়টার অংশ
    def main_dirs(M):
        B=[]
        for v in sorted(M):
            for i in inc[v]:
                if edges[i]['k']==0 and not(other(i,v) in M and edges[i]['L']<max(60,1.3*diam(M))):
                    b=brg(pos[v],along(out(i,v),20))
                    if all(angdiff(b,x)>50 for x in B): B.append(b)
        return len(B)
    big=[r for r in list(mem) if D.f(r)==r and sum(mdeg.get(v,0) for v in mem[r])>=3 and main_dirs(mem[r])>=3]
    stats['big crossings']=len(big)
    for r in big:
        r=D.f(r); S={v:0 for v in sorted(mem[r])}; q=list(S)
        while q:
            v=q.pop()
            for j in inc[v]:
                if edges[j]['k']: continue
                u=other(j,v); d=S[v]+edges[j]['L']
                if d<=35 and d<S.get(u,1e9): S[u]=d; q.append(u)
        for u,d in sorted(S.items(),key=lambda t:(t[1],t[0])):
            if u in V3 and D.f(u)!=D.f(r): stats['absorbed into big']+=1; join(r,u,115)
    clusters={r:m for r,m in mem.items() if D.f(r)==r}
    # ---- বাহু
    owner={v:r for r,m in clusters.items() for v in m}; active=set(clusters)
    def trace(i,v,stop):
        """v থেকে i ধরে বেরিয়ে পরের সক্রিয় মোড় বা কানা প্রান্ত পর্যন্ত"""
        P=list(out(i,v)); u=other(i,v); E=edges[i]; ones={E['one']*(1 if E['a']==v else -1)}; k=E['k']; nm=E['nm']; used={i}; n=0
        while n<400:
            n+=1
            if u in owner and owner[u] in active: return P,u,ones,k,nm
            if stop and plen(P)>stop: return P,None,ones,k,nm
            o=[j for j in inc[u] if j not in used]
            if not o: return P,None,ones,k,nm
            b=brg(along(P[::-1],8),P[-1]); j=min(o,key=lambda j:angdiff(b,brg(pos[u],along(out(j,u),8))))
            if len(o)>1 and angdiff(b,brg(pos[u],along(out(j,u),8)))>75: return P,None,ones,k,nm
            used.add(j); P+=out(j,u)[1:]; ones.add(edges[j]['one']*(1 if edges[j]['a']==u else -1)); nm=nm or edges[j]['nm']; u=other(j,u)
        return P,None,ones,k,nm
    def arms_of(r):
        M=clusters[r]; ex=[]
        for v in sorted(M):
            for i in inc[v]:
                u=other(i,v); E=edges[i]
                if u in M and (E['L']<max(60,1.3*diam(M)) or E['a']==E['b']) : continue
                ex.append((i,v))
        L=[]; far=15 if diam(M)<=25 else 28
        for i,v in ex:
            P,_,_,k,nm=trace(i,v,40)
            if plen(P)<8 and len(M)>1: continue
            q=along(P,far); o1=edges[i]['one']*(1 if edges[i]['a']==v else -1)
            L.append(dict(b=brg(pos[v],q),k=k,o=o1,nm=nm,t=[(i,v)],p=q,len=plen(P),lk=edges[i]['link'] and k==0))
        # একই দিকে যাওয়া বাহু এক করা
        while True:
            bst=None
            for x in range(len(L)):
                for y in range(x+1,len(L)):
                    a,b=L[x],L[y]; d=angdiff(a['b'],b['b'])
                    ok=d<22 or (a['o']*b['o']==-1 and d<55 and a['k']==b['k'] and (a['nm']==b['nm'] or not a['nm'] or not b['nm']) and math.dist(a['p'],b['p'])<45)
                    ok=ok or (a['k']==b['k'] and d<60 and (a['o'] or b['o']) and a['nm'] and a['nm']==b['nm']) or (a['k']==b['k']==0 and d<42 and (a['lk']!=b['lk']) and len(M)>2)
                    if ok and (bst is None or d<bst[0]): bst=(d,x,y)
            if not bst: break
            _,x,y=bst; a,b=L[x],L[y]; wa,wb=len(a['t']),len(b['t'])
            if a['lk']!=b['lk']: wa,wb=(1,0) if b['lk'] else (0,1)
            elif a['k']!=b['k'] and a['o']*b['o']!=-1: wa,wb=(1,0) if a['k']<b['k'] else (0,1)
            sx=wa*math.sin(math.radians(a['b']))+wb*math.sin(math.radians(b['b'])); cy=wa*math.cos(math.radians(a['b']))+wb*math.cos(math.radians(b['b']))
            L[x]=dict(b=math.degrees(math.atan2(sx,cy))%360,k=min(a['k'],b['k']),o=0 if a['o']*b['o']==-1 else a['o'] or b['o'],nm=(a['nm'] if a['k']<=b['k'] else b['nm']) or a['nm'] or b['nm'],t=a['t']+b['t'],lk=a['lk'] and b['lk'],p=a['p'] if wa else b['p'],len=max(a['len'],b['len'])); L.pop(y)
        return sorted(L,key=lambda a:a['b'])
    arms={r:arms_of(r) for r in clusters}
    for r in sorted(active):
        if len(arms[r])<3: active.discard(r); stats['node <3 arms after merge']+=1
    arms={r:arms_of(r) for r in sorted(active)}
    J=[]; inb=lambda p:w<=p[0]<e and s<=p[1]<n
    for r in sorted(active):
        if len(arms[r])<3: continue
        M=[pos[v] for v in sorted(clusters[r])]; c=(sum(p[0] for p in M)/len(M),sum(p[1] for p in M)/len(M))
        if len(M)>2: c=((min(p[0] for p in M)+max(p[0] for p in M))/2,(min(p[1] for p in M)+max(p[1] for p in M))/2)
        if not inb(XI(c)): continue
        tr=[]
        for ai,a in enumerate(arms[r]):
            for i,v in a['t']:
                P,u,ones,_,_=trace(i,v,None); LL=plen(P)
                if u is None: tr.append((ai,1,P))
                else: tr.append((ai,0,cut(P,0,LL/2) if LL>0 else P))
        foot=[all(edges[i]['c'] in FOOT for i,_ in a['t']) for a in arms[r]]
        J.append(dict(foot=foot,c=XI(c),n=len(M),rad=max(math.dist(c,p) for p in M),arms=[(a['b'],3 if f else a['k'],a['nm'],a['o']) for a,f in zip(arms[r],foot)],tr=[(ai,d,[XI(p) for p in P]) for ai,d,P in tr],mem=[XI(p) for p in M]))
    # ---- পারাপার, সিগন্যাল, ওভারব্রিজ
    PT=[]
    def dedupe(L,rad):
        o=[]
        for p,f in sorted(L,key=lambda t:-t[1]):
            if all(math.dist(p,q)>rad for q,_ in o): o.append((p,f))
        return o
    cr=[];sg=[]
    for i in inf:
        g=shapely.from_wkb(i['geometry']); 
        if g.geom_type!='Point' or not inb((g.x,g.y)): continue
        t=dict(i['source_tags'] or []); p=X((g.x,g.y))
        if i['class']=='traffic_signals': sg.append((p,1)); 
        else:
            marked=(t.get('crossing') in('marked','zebra','uncontrolled','traffic_signals') and t.get('crossing:markings')!='no') or t.get('crossing:markings') not in(None,'no')
            cr.append((p,1 if marked else 0))
            if t.get('crossing')=='traffic_signals' or t.get('crossing:signals')=='yes': sg.append((p,1))
    raws=(len(cr),len(sg))
    allg=gl
    for E in crosswalk:
        l=LineString(E['P']); h=[l.intersection(allg[g]) for g in gt.query(l,predicate='intersects')]
        p=[x.centroid for x in h] or [l.interpolate(.5,normalized=True)]
        for q in p:
            if inb(XI((q.x,q.y))) and not any(math.dist((q.x,q.y),c[0])<12 for c in cr): cr.append(((q.x,q.y),1))
    for p,f in dedupe(cr,10): PT.append((XI(p),0 if f else 1))
    for p,f in dedupe(sg,30): PT.append((XI(p),2))
    # ওভারব্রিজ: হাঁটার সেতুর জোড়া টুকরো, যেটা অন্তত একটা মাটির গাড়ির রাস্তা পার হয়
    B=DSU(); 
    for E in footb: B.u(E['a'],E['b'])
    comp=collections.defaultdict(list)
    for E in footb: comp[B.f(E['a'])].append(E)
    fi=collections.defaultdict(list)
    for E in edges:
        if E['c'] in FOOT: fi[E['a']].append(E); fi[E['b']].append(E)
    nb=0; ent=0; canal=0; allroads=STRtree([LineString(E['P']) for E in ground]) 
    for C in comp.values():
        ls=[LineString(E['P']) for E in C]
        x=[ls[i].intersection(gl[g]) for i in range(len(ls)) for g in gt.query(ls[i],predicate='intersects') if ground[g]['k']<=1]
        if not x: canal+=1; continue
        d=collections.Counter()
        for E in C: d[E['a']]+=1; d[E['b']]+=1
        ends=[]
        for v,kk in d.items():
            st=[E for E in fi[v] if E['c']=='steps']
            if st: ends+= [pos[E['b'] if E['a']==v else E['a']] for E in st]
            elif kk==1: ends.append(pos[v])
        ends=[p for p,_ in dedupe([(p,1) for p in ends],8) if inb(XI(p))]
        if not ends: continue
        nb+=1; ent+=len(ends)
        for p in ends: PT.append((XI(p),3))
    stats.update({'footbridges over a road':nb,'footbridge entrances':ent,'foot bridges not over a road (canal, private) dropped':canal,'crossing nodes raw':raws[0],'signal nodes raw':raws[1]})
    return J,PT,stats

if __name__=='__main__':
    seg,cx,inf=load(); R={}
    for a,b in AREAS.items():
        J,PT,st=area(a,b,seg,cx,inf); R[a]=(J,PT,dict(st))
        k=collections.Counter(min(5,len(j['arms'])) for j in J); t=collections.Counter(p[1] for p in PT)
        print(a,'junctions',len(J),dict(k),'crossings marked/other',t[0],t[1],'signals',t[2],'bridge entrances',t[3]); print('   ',dict(st),flush=True)
    pickle.dump(R,open(WORK+'graph.pkl','wb'))
