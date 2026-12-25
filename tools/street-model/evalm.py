"""আলাদা রাখা ছবিতে ফল মাপা। evalm.py <ckpt> [H W]"""
import json; from common import *
Z=json.load(open('items.json')); CL=Z['cl']; NC=len(CL); IT=Z['items']; KN=Z['kn']; IMG=np.load('img448.npy',mmap_mode='r')
def iou(a,b):
    lt=np.maximum(a[:,None,:2],b[None,:,:2]); rb=np.minimum(a[:,None,2:],b[None,:,2:]); wh=np.clip(rb-lt,0,None); I=wh.prod(2); return I/((a[:,2:]-a[:,:2]).prod(1)[:,None]+(b[:,2:]-b[:,:2]).prod(1)[None]-I+1e-9)
def decode(o,H,W,th=.05):
    s=o[:,5:].max(1)*o[:,4]; k=np.where(s>th)[0]; o=o[k]; s=s[k]; c=o[:,5:].argmax(1); b=np.stack([(o[:,0]-o[:,2]/2)/W,(o[:,1]-o[:,3]/2)/H,(o[:,0]+o[:,2]/2)/W,(o[:,1]+o[:,3]/2)/H],1).clip(0,1); r=np.argsort(-s)[:300]; b,s,c=b[r],s[r],c[r]; keep=[]
    if len(b): M=iou(b,b)
    for i in range(len(b)):
        if len(keep)>=40: break
        if all(M[i,j]<=(.5 if c[i]==c[j] else .75) for j in keep): keep.append(i)
    return b[keep],s[keep],c[keep]
def predict(m,ix,H,W,bs=32):
    out=[]
    with torch.inference_mode():
        for s in range(0,len(ix),bs):
            x=np.stack([cv2.resize(IMG[i],(W,H),interpolation=cv2.INTER_AREA) for i in ix[s:s+bs]]).transpose(0,3,1,2)
            for o in m(torch.from_numpy(x).float()).numpy(): out.append(decode(o,H,W))
    return out
def report(ix,P,ds,minh=0,ths=(.3,.4,.5,.6),classes=None):
    rows={}
    for c in range(NC):
        sel=[(i,p) for i,p in zip(ix,P) if IT[i]['d'] in ds and c in KN[IT[i]['d']]]
        if not sel: continue
        ng=0; R=[]; nimg=len(sel)
        for i,(b,s,k) in sel:
            g=np.array([x[1:] for x in IT[i]['b'] if x[0]==c],float).reshape(-1,4); small=(g[:,3]-g[:,1])<minh; ng+=(~small).sum(); m=k==c; b,s=b[m],s[m]; used=np.zeros(len(g),bool); M=iou(b,g) if len(g) and len(b) else None
            for j in range(len(b)):
                t=-1
                if M is not None:
                    q=np.where(~used,M[j],-1); t=int(q.argmax()); t=t if q[t]>=.5 else -1
                if t>=0:
                    used[t]=True
                    if not small[t]: R.append((s[j],1))
                elif b[j,3]-b[j,1]>=minh: R.append((s[j],0))
        if ng==0: continue
        R.sort(reverse=True); tp=np.cumsum([r[1] for r in R]) if R else np.zeros(1); n=np.arange(1,len(tp)+1); pr=tp/n; rc=tp/ng; pr=np.maximum.accumulate(pr[::-1])[::-1]; ap=sum((rc[i]-(rc[i-1] if i else 0))*pr[i] for i in range(len(pr)))
        S=np.array([r[0] for r in R]); row=[ng,round(float(ap),3)]
        for t in ths:
            a=int((S>=t).sum()); row+= [f'{(tp[a-1]/ng if a else 0):.2f}/{(tp[a-1]/a if a else 0):.2f}']
        rows[CL[c]]=row
    print(f'  [{"+".join(ds)}] minh={minh}   n, AP50, recall/precision @'+' '.join(map(str,ths)))
    for k,v in rows.items(): print(f'   {k:11s}',*v)
    return rows
def loadm(p):
    m=build(NC); m.load_state_dict(torch.load(p,map_location='cpu')['ema']); m.eval(); return m
if __name__=='__main__':
    H,W=map(int,sys.argv[2:4]) if len(sys.argv)>3 else (416,416); torch.set_num_threads(int(os.environ.get('T','4'))); m=loadm(sys.argv[1]); step=int(os.environ.get('STEP','1'))
    ix=[i for i,x in enumerate(IT) if x['p']=='test'][::step]; P=predict(m,ix,H,W)
    for ds in (['nav'],['k7/u'],['obs'],['man']): report(ix,P,ds)
    report(ix,P,['nav'],.2)
    h=CL.index('hole'); neg=[p for i,p in zip(ix,P) if IT[i]['d']=='nav']; print('গর্ত নেই এমন',len(neg),'রাস্তার ছবিতে মিথ্যা গর্ত:',{t:sum(any((k==h)&(s>=t)) for b,s,k in neg) for t in (.3,.4,.5,.6)})
    neg=[p for i,p in zip(ix,P) if IT[i]['d']=='man' and not IT[i]['b']]; print('ঢাকনা/স্পিডব্রেকারের',len(neg),'ছবিতে মিথ্যা গর্ত:',{t:sum(any((k==h)&(s>=t)) for b,s,k in neg) for t in (.3,.4,.5,.6)})
    pos=[(IT[i]['b'],p) for i,p in zip(ix,P) if IT[i]['d']=='man' and IT[i]['b']]; print('খোলা গর্তের',len(pos),'ছবিতে গর্ত ধরা:',{t:sum(any((k==h)&(s>=t)) for b,s,k in [q[1] for q in pos]) for t in (.3,.4,.5,.6)})
