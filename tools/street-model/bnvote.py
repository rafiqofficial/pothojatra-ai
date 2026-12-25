"""অ্যাপের মতো: একই নোটের কয়েকটা কাঁপা ফ্রেম, js/money.js-এর নিয়মে সিদ্ধান্ত। bnvote.py <ckpt>"""
import sys; A=sys.argv[1]; sys.argv=[sys.argv[0],A,'none']
import torch,random; exec(open('evalbn.py').read()); torch.set_num_threads(4); random.seed(0); K=6
def shake(im):
    s=random.uniform(.85,1.2); M=cv2.getRotationMatrix2D((W/2,H/2),random.uniform(-9,9),s); M[:,2]+=[random.uniform(-25,25),random.uniform(-25,25)]
    o=cv2.warpAffine(im,M,(W,H),flags=cv2.INTER_LINEAR,borderValue=(114,)*3).astype(np.float32)*random.uniform(.8,1.2)+random.uniform(-12,12)
    if random.random()<.3: o=cv2.blur(o,(3,1))
    return np.uint8(np.clip(o,0,255))
sets=[]
X=np.load('bn448.npy',mmap_mode='r')
for s in ('New','Old'): sets+=[(s,CL[IT[i]['b'][0][0]],frame(X[i],*IT[i]['wh'])) for i,x in enumerate(IT) if x['p']=='test' and x['s']==s and len({b[0] for b in x['b']})==1]
X=np.load('bnext.npy',mmap_mode='r'); E=json.load(open('bnext.json')); sets+=[('phone',e[1],frame(X[i],448,448)) for i,e in enumerate(E) if e[0]=='phone']
F=[shake(im) for _,_,im in sets for _ in range(K)]; R=[]
with torch.inference_mode():
    for s in range(0,len(F),24):
        for o in m(torch.from_numpy(np.stack(F[s:s+24]).transpose(0,3,1,2)).float()).numpy(): b,sc,c=decode(o,H,W,.3); R.append([(CL[k],float(v)) for k,v in zip(c,sc)])
json.dump([[s,y,R[i*K:i*K+K]] for i,(s,y,_) in enumerate(sets)],open('/tmp/vote.json','w'))
def decide(fr,t):
    v=collections.Counter(); mixed=0
    for d in fr:
        z={c for c,s in d if s>=t}
        if len(z)>1: mixed+=1
        else: v.update(z)
    if mixed>=3: return 'many'
    q=v.most_common(2); return q[0][0] if q and q[0][1]>=3 and q[0][1]>=3*(q[1][1] if len(q)>1 else 0) else None
for t in (.6,.7,.75,.8,.85):
    print(t,end=' ')
    for s in ('New','Old','phone'):
        r=[(y,decide(R[i*K:i*K+K],t)) for i,(q,y,_) in enumerate(sets) if q==s]; print(s,f'ঠিক {sum(a==b for a,b in r)/len(r):.2f} ভুল {sum(b not in (None,a) for a,b in r)}/{len(r)}',collections.Counter((a,b) for a,b in r if b not in(None,a)).most_common(3) if t in(.75,.85) else '',end=' | ')
    print()
