"""মাটির বিপদের মাথা: জমানো mix7 শরীরের ওপর, প্রতি ১৬ পিক্সেলের ঘরে ৪টা শ্রেণি (২২×১৬ ঘর)। train.py <iters> <out>"""
import sys; sys.path.insert(0,'/root/train'); sys.path.insert(0,'/root/ground'); import os; A_=sys.argv[:]; sys.argv=['x']
from common import *; import torch.nn.functional as F, torch.utils.data as tud, json,random,math,time,copy,onnxruntime as ort
from net import GroundHead,CL
cv2.setNumThreads(0); H,W=352,256; R=random; IT=json.load(open('/root/ground/items_s.json'))
extra='/root/ground/team.json'
if os.path.exists(extra): IT+=json.load(open(extra))
_S=None
def feat(x):
    global _S
    if _S is None: q=ort.SessionOptions(); q.intra_op_num_threads=1; q.inter_op_num_threads=1; _S=ort.InferenceSession('/root/train/w/bb_dyn.onnx',q,providers=['CPUExecutionProvider'])
    return _S.run(None,{'x':x[None]})
def view(x,aug,rng=R):
    """→ ছবি (3,H,W), লক্ষ্য (4,22,16): ১/০, −১ = গোনা হবে না; ছবি-ভিত্তিক লেবেল (4): ১/০/−১"""
    im=cv2.imread(x['f']); h,w=im.shape[:2]; lvl=any(v==1 for v in x['y'].values() if not isinstance(v,(list,tuple)))
    s=rng.uniform(.8,1) if aug and lvl else math.exp(rng.uniform(math.log(.45),math.log(1.1))) if aug else 1
    # জানালা: খাড়া ৩:৪ অনুপাতের কাছে, দরকারে একটু চ্যাপ্টা
    wh=h*s; ww=wh*W/H*(math.exp(rng.uniform(-.2,.2)) if aug else 1)
    if ww>w*1.0: ww=w*(rng.uniform(.8,1) if aug else 1); wh=min(wh,ww*H/W*1.35) if not lvl else wh
    elif lvl: ww=min(w,ww*1.5)
    x0=rng.uniform(0,max(0,w-ww)) if aug else (w-ww)/2; y0=rng.uniform(0,max(0,h-wh)) if aug else (h-wh)
    sx,sy=W/ww,H/wh; M=np.float32([[sx,0,-x0*sx],[0,sy,-y0*sy]]); fl=aug and rng.random()<.5
    if fl: M=np.float32([[-sx,0,W+x0*sx],[0,sy,-y0*sy]])
    c=cv2.warpAffine(im,M,(W,H),flags=cv2.INTER_AREA if sx<.7 else cv2.INTER_LINEAR,borderValue=(114,114,114))
    T=-np.ones((6,22,16),np.float32); I=-np.ones(6,np.float32)
    for k,n in enumerate(CL):
        v=x['y'].get(n)
        if v is None: continue
        if v==0: T[k]=0; I[k]=0; continue
        if v==1: I[k]=1; continue
        T[k]=0
        if v[0]=='box':
            for b in v[1]:
                X=[M[0,0]*b[0]*w+M[0,2],M[0,0]*b[2]*w+M[0,2]]; a0,a1=min(X)/16,max(X)/16; b0,b1=(M[1,1]*b[1]*h+M[1,2])/16,(M[1,1]*b[3]*h+M[1,2])/16
                if a1<=0 or b1<=0 or a0>=16 or b0>=22: continue
                if (a1-a0)*(b1-b0)<.8: # খুব ছোট বা দূরের: গোনা হয় না
                    T[k,max(0,int(b0)-1):int(b1)+2,max(0,int(a0)-1):int(a1)+2]=-1; continue
                g=T[k,max(0,int(b0)):min(22,math.ceil(b1)),max(0,int(a0)):min(16,math.ceil(a1))]; g[g==0]=-1
                mx,my=.12*(a1-a0),.12*(b1-b0); i0,i1=max(0,int(round(a0+mx))),min(16,max(int(round(a0+mx))+1,int(round(a1-mx)))); j0,j1=max(0,int(round(b0+my))),min(22,max(int(round(b0+my))+1,int(round(b1-my)))); T[k,j0:j1,i0:i1]=1
        else:
            m=cv2.imread(v[1],0); mh,mw=m.shape; Q=M.copy(); Q[:,0]*=w/mw; Q[:,1]*=h/mh; m=cv2.warpAffine(m,Q,(W,H)); m=cv2.resize(m,(16,22),interpolation=cv2.INTER_AREA)/255.; T[k]=np.where(m>.5,1,np.where(m>.1,-1,0))
    c=c.astype(np.float32)
    if aug:
        c=(c-128)*rng.uniform(.6,1.35)+128+rng.uniform(-40,35); c*=np.float32([rng.uniform(.88,1.12),1,rng.uniform(.88,1.12)])
        if rng.random()<.12: c*=rng.uniform(.25,.6)
        if rng.random()<.15: g=c.mean(2,keepdims=True); c=g+(c-g)*rng.uniform(0,.6)
        c=np.clip(c,0,255)
        if rng.random()<.25: n=rng.choice((3,5,7)); K=np.zeros((n,n),np.float32); K[(n//2,slice(None)) if rng.random()<.5 else (slice(None),n//2)]=1/n; c=cv2.filter2D(c,-1,K)
    return np.ascontiguousarray(np.clip(c,0,255).transpose(2,0,1),np.float32),T,I
class DS(tud.Dataset):
    def __init__(s,idx): s.idx=idx
    def __len__(s): return len(s.idx)
    def __getitem__(s,k):
        x=IT[s.idx[k]]; c,T,I=view(x,True); return (*[torch.from_numpy(f[0]) for f in feat(c)],torch.from_numpy(T),torch.from_numpy(I),float(x.get('w',1)))
SH=dict(drain=.12,man=.08,gutter=.01,bdroad=.09,bdrs_pothole=.05,civic_pothole_yes=.06,obs=.03,obs_pole=.03,civic_garbage_yes=.10,bdrs_zebra_crossing=.06,fpv=.04,bdrs_manhole_cover=.05,bdrs_crack=.03,bdrs_speed_breaker=.05,civic_garbage_no=.03,civic_pothole_no=.02,nav=.07,nav_pole=.10,bollard=.01,room_in=.05,room_out=.05,oi=.07,stair7=.02,sanpo=.03,team=.05)
def loss(z,T,I):
    z=z.clamp(-12,12); ok=(T>=0).float(); t=T.clamp(min=0); p=z.sigmoid(); pos=ok*t; neg=ok*(1-t)
    lp=-(F.logsigmoid(z)*(1-p)**1.5*pos).sum((2,3))/pos.sum((2,3)).clamp(min=4); ln=-(F.logsigmoid(-z)*p**1.5*neg)
    # ভুল সতর্কতা কমাতে সবচেয়ে জোরালো ভুল ঘরগুলো বেশি গোনা
    ln=ln.sum((2,3))/neg.sum((2,3)).clamp(min=40)*3+ln.flatten(2).topk(6,2).values.mean(2)
    m=z.flatten(2).topk(6,2).values.mean(2); li=-F.logsigmoid(m)*(I==1).float()
    return lp,ln,li
if __name__=='__main__':
    N,out=int(A_[1]),A_[2]; BS=16; torch.manual_seed(0); torch.set_num_threads(2); h=GroundHead(); LR=2e-3
    if len(A_)>3: h.load_state_dict(torch.load(A_[3],map_location='cpu')); LR=1e-3   # আগের থেকে শুরু
    tr=[i for i,x in enumerate(IT) if x['p']=='train']; sr=np.array([IT[i]['src'] for i in tr]); w=np.array([IT[i].get('w',1) for i in tr],float)
    for s in set(sr): w[sr==s]*=SH.get(s,.02)/w[sr==s].sum()
    idx=[tr[j] for j in np.random.default_rng(1).choice(len(tr),N*BS,p=w/w.sum())]
    opt=torch.optim.AdamW(h.parameters(),lr=LR,weight_decay=.05); ema=copy.deepcopy(h.state_dict()); t0=time.time(); A=np.zeros(3)
    dl=tud.DataLoader(DS(idx),BS,num_workers=4,prefetch_factor=3,worker_init_fn=lambda q:random.seed(q+7)); h.train()
    for it,(a,b,c,T,I,_) in enumerate(dl):
        lr=LR*min(1,(it+1)/150)*(.02+.98*.5*(1+math.cos(math.pi*it/N))); opt.param_groups[0]['lr']=lr
        lp,ln,li=loss(h(a,b,c),T,I); L=(lp.sum()+ln.sum()+li.sum())/BS; opt.zero_grad(); L.backward(); torch.nn.utils.clip_grad_norm_(h.parameters(),5.); opt.step(); A+=[float(lp.detach().sum())/BS,float(ln.detach().sum())/BS,float(li.detach().sum())/BS]; d=min(.998,(1+it)/(20+it))
        with torch.no_grad():
            for k,v in h.state_dict().items(): ema[k].mul_(d).add_(v,alpha=1-d) if v.dtype.is_floating_point else ema[k].copy_(v)
        if (it+1)%200==0: print(it+1,f'{(time.time()-t0)/(it+1):.2f}s/it',(A/200).round(3),flush=True); A[:]=0; torch.save(ema,out)
    torch.save(ema,out); print('done',flush=True)
