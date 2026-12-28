"""ঘরের আর রাস্তা-নয় ছবিতে রাস্তার নাম কতবার ভুল আসে: পুরনো মাথা sb7 আর নতুন t10a, একই ভিত্তি"""
import sys,os,json,collections; os.chdir('/root/train'); sys.path.insert(0,'/root/train'); ST=int(sys.argv[1]); sys.argv=['x']; from common import *; from evalm import decode; torch.set_num_threads(2)
s=build(18); s.load_state_dict(torch.load('runs/mix7.pt',map_location='cpu')['ema']); s.eval(); C0=json.load(open('items.json'))['cl']; HD={}
for n,f in(('sb7','runs/sb7.pt'),('t10a','runs/t10a.pt')):
    Z=torch.load(f,map_location='cpu'); C=Z.get('cl') or C0; h=build(len(C)).head; h.load_state_dict(Z['ema']); h.eval(); h.decode_in_inference=False; HD[n]=(h,C)
H,W=352,256; gr=np.concatenate([np.stack([a.ravel(),b.ravel(),np.full(a.size,st)],1) for st in(8,16,32) for b,a in [np.mgrid[0:H//st,0:W//st]]])
L=[x for x in json.load(open('/root/data/lvis/pick.json')) if x['p']=='test']; SC=json.load(open('/root/data/scenes.json')); F=[(f"/root/data/extra/lvis_{x['id']}.jpg",'ঘর' if SC.get(x['id'].lstrip('0'))=='in' else 'অন্য') for x in L]
for x in json.load(open('/root/ground/items_s.json')):
    if x['p']=='test' and 'room' in x['src']: F.append((x['f'],'ঘর '+x['src']))
F=[q for q in F if os.path.exists(q[0])][::ST]; R=collections.defaultdict(list); T=collections.Counter(d for _,d in F)
with torch.inference_mode():
    for i in range(0,len(F),16):
        X=[]
        for f,_ in F[i:i+16]:
            im=cv2.imread(f); a,b=im.shape[:2]; w=min(b,int(a*W/H)); a2=min(a,int(w*H/W)); im=im[(a-a2)//2:(a-a2)//2+a2,(b-w)//2:(b-w)//2+w]; X.append(cv2.resize(im,(W,H),interpolation=cv2.INTER_AREA))
        p=s.backbone(torch.from_numpy(np.stack(X).transpose(0,3,1,2).copy()).float())
        for n,(h,C) in HD.items():
            O=h(p).numpy()
            for (f,d),r in zip(F[i:i+16],O):
                r=r.copy(); r[:,:2]=(r[:,:2]+gr[:,:2])*gr[:,2:3]; r[:,2:4]=np.exp(np.clip(r[:,2:4],-8,8))*gr[:,2:3]; b,sc,k=decode(r,H,W,.15); m={}
                for v,c in zip(sc,k): m[C[int(c)]]=max(m.get(C[int(c)],0),float(v))
                R[n,d].append(m)
print(dict(T)); json.dump({f'{a}|{b}':v for (a,b),v in R.items()},open('/tmp/fn10.json','w'))
TH=dict(rickshaw=.45,cng=.4,van=.45,car=.45,bus=.45,truck=.45,pole=.45,pillar=.45,hole=.3,stairs=.3,auto=.3)
for (n,d),v in sorted(R.items(),key=lambda q:q[0][1]):
    for lab,th in((n,TH),(n+' van.3',{**TH,'van':.3})): print(d,lab,len(v),{c:round(100*sum(m.get(c,0)>=t for m in v)/len(v),1) for c,t in th.items()},'কোনো একটা',round(100*sum(any(m.get(c,0)>=t for c,t in th.items() if c not in('car','bus','truck')) for m in v)/len(v),1))
