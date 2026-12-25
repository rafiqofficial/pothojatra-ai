import json,sys,numpy as np,collections
CL=['2','5','10','20','50','100','200','500','1000']; D=json.load(open(sys.argv[1]))
def vote(fr,t,n,zoom):
    v=collections.Counter()
    for r in fr:
        for m in (r if zoom else r[:1]):
            m=np.array(m)
            for c in np.where(m>=t)[0]: v[c]+=1
    q=v.most_common(2); return CL[q[0][0]] if q and q[0][1]>=n and q[0][1]>=3*(q[1][1] if len(q)>1 else 0) else None
def ev(fr,T,mg,zoom,cap=.98):     # প্রমাণ জমা: প্রতি ফ্রেমে log-odds
    s=np.zeros(9)
    for r in fr:
        for m in (r if zoom else r[:1]): m=np.clip(np.array(m),.02,cap); s+=np.maximum(0,np.log(m/(1-m))+.4)
        o=np.sort(s)[::-1]
        if o[0]>=T and o[0]-o[1]*mg>=T*.6: return CL[int(s.argmax())]
    return None
def show(n,f):
    for S in ('New','Old'):
        r=[(y,f(fr)) for y,s,fr in D if s==S]; print(n,S,f'ঠিক {np.mean([a==b for a,b in r]):.3f} ভুল {np.mean([b not in(None,a) for a,b in r]):.3f} ({sum(b not in(None,a) for a,b in r)}/{len(r)})',collections.Counter((a,b) for a,b in r if b not in(None,a)).most_common(3),end=' | ')
    print()
show('এখন: ১২ ফ্রেম',lambda fr:vote(fr[:12],.85,3,False)); show('এখন, জুমসহ',lambda fr:vote(fr,.85,3,True))
for t in (.6,.7): show(f'ভোট {t} জুম n4',lambda fr:vote(fr,t,4,True))
for T in (5,8,12,16): show(f'প্রমাণ {T} জুম',lambda fr:ev(fr,T,1.5,True))
