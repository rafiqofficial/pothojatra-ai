"""পথ-খোলা মাথা, সংস্করণ ১০: দূরত্ব + খোলা মাটির ছক। train_c10.py <iters> <out>. SANPO + ঢাকা + গলি/রাস্তা + পর্দাজোড়া দেয়াল + বানানো দৃশ্য, রাতসহ"""
import sys; A=sys.argv[:]; sys.argv=['x']; sys.path[:0]=['/root/depth','/root/v10/scripts']
import json,os,glob,pickle,time,math,copy; from train_head import *; from synth import night; from floor import sample2; import cv2
E=lambda k,d: float(os.environ.get(k,d)); NIGHT=E('NIGHT','.33'); SYN=E('SYN','.14'); WALL=E('WALL','.13')
class Clear2(ClearHead):
    def __init__(s,n=8): super().__init__(n); s.f=nn.Conv2d(96,1,1); nn.init.constant_(s.f.bias,-1.)
    def forward(s,p2,p1,p0):
        x=s.m(torch.cat([F.avg_pool2d(s.a(p2),2),s.b(p1),F.interpolate(s.c(p0),scale_factor=2,mode='nearest')],1))
        for r in s.r: x=x+r(x)
        return s.t(s.h(s.q(x)))[:,:,0].transpose(1,2),s.f(x)[:,0]
def wall(r,L):
    c=L[int(r.integers(len(L)))]; im=cv2.imdecode(c,1); h,w=im.shape[:2]; k=r.uniform(.55,1); hh,ww=int(h*k),int(w*k); y,x=int(r.uniform(0,h-hh+1)),int(r.uniform(0,w-ww+1)); im=cv2.resize(im[y:y+hh,x:x+ww],(256,352),interpolation=cv2.INTER_AREA if ww>256 else cv2.INTER_LINEAR)
    if r.random()<.5: im=im[:,::-1]
    im=im.astype(np.float32)*r.uniform(.5,1.4)*r.uniform(.88,1.12,3)+r.uniform(-20,20)
    if r.random()<.25: im=cv2.GaussianBlur(im,(0,0),float(r.uniform(1,6)))
    return np.clip(im,0,255).astype(np.uint8),np.full(16,r.uniform(.5,1.75),np.float32),np.zeros((22,16),np.float32)
class DS2(tud.Dataset):
    def __init__(s,X,w,M,SY,WL,n,seed): s.X=X; s.M=M; s.SY=SY; s.WL=WL; s.n=n; s.seed=seed; r=np.random.default_rng(seed); s.i=r.choice(len(X),n,p=w); s.k=r.random(n)
    def __len__(s): return s.n
    def __getitem__(s,k):
        r=np.random.default_rng(s.seed*1000003+k); q=s.k[k]
        if q<SYN:
            J,O,Fl=s.SY; j=int(r.integers(len(J))); im=cv2.imdecode(J[j],1); o=O[j].copy(); fl=Fl[j].copy()
            if r.random()<.5: im=im[:,::-1]; o=o[::-1].copy(); fl=fl[:,::-1].copy()
            im=np.clip(im.astype(np.float32)*r.uniform(.6,1.3)*r.uniform(.9,1.1,3)+r.uniform(-12,12),0,255).astype(np.uint8)
        else:
            if q<SYN+WALL: im,o,fl=wall(r,s.WL)
            else: x=s.X[s.i[k]]; im,o,fl=sample2(x,s.M.get(x[0]),r)
            if r.random()<NIGHT: im=night(im,r)
        return (*[torch.from_numpy(f[0]) for f in feat(np.ascontiguousarray(im)[None])],torch.from_numpy(o.astype(np.float32)),torch.from_numpy(fl.astype(np.float32)))
def load(pat): return [x for f in sorted(glob.glob(pat)) for x in pickle.load(open(f,'rb'))]
if __name__=='__main__':
    TOT,out=int(A[1]),A[2]; torch.set_num_threads(int(E('NT','2'))); torch.manual_seed(0); X=loadall('train'); M=pickle.load(open('/root/v10/fl.pkl','rb')); g=np.array([0 if 'sanpo' in x[0] else 1 for x in X])
    X2=[x for x in load('/root/v10/nw[0-9].pkl') if not x[4]]; X3=[x for x in load('/root/v10/nwd*.pkl') if not x[4]]; q=np.array([4. if x[5]=='oi_alley' else 2.2 if x[5] in('oi_slum','oi_lane','oi_hood') else 1. for x in X2]); w=np.concatenate([np.where(g==0,.33/(g==0).sum(),.22/(g==1).sum()),.25*q/q.sum(),np.full(len(X3),.20/max(1,len(X3)))]); w/=w.sum(); n0=len(X); X+=X2+X3
    SY=None
    for f in sorted(glob.glob('/root/v10/syn[0-9].pkl')):
        a=pickle.load(open(f,'rb')); a=a if len(a)==3 else (a[0],a[1],np.full((len(a[0]),22,16),-1.,np.float32)); SY=a if SY is None else (SY[0]+a[0],np.concatenate([SY[1],a[1]]),np.concatenate([SY[2],a[2]]))
    WL=[]
    for c in json.load(open('/root/v10/wl/crops.json')):
        if c['s']!='train': continue
        im=cv2.imread(f"/root/v10/wl/img/{c['k']}.jpg"); x,y,W_,H_=c['box']; WL.append(cv2.imencode('.jpg',im[y:y+H_,x:x+W_],[1,90])[1])
    print('train',n0,'নতুন',len(X2),'ঢাকা ফোন',len(X3),'মুখোশ',sum(x[0] in M for x in X),'বানানো',len(SY[0]),'দেয়াল',len(WL),flush=True)
    h=Clear2(NT); print(h.load_state_dict(torch.load(os.environ.get('FROM','/root/depth/head_a.pt'),map_location='cpu'),strict=False)); LR=E('LR','1.5e-3'); opt=torch.optim.AdamW(h.parameters(),lr=LR,weight_decay=.02); BS=32; ema=copy.deepcopy(h); dl=tud.DataLoader(DS2(X,w,M,SY,WL,TOT*BS,7),BS,num_workers=int(E('W','3'))); L=np.zeros(2); t0=time.time(); h.train()
    for it,(*f,o,fl) in enumerate(dl):
        for g_ in opt.param_groups: g_['lr']=LR*min(1,(it+1)/60)*(.03+.97*.5*(1+math.cos(math.pi*it/TOT)))
        y,z=h(*f); t=torch.sigmoid((T.log()[None,None]-o.clamp(.2,99).log()[...,None])/.07); l=(F.binary_cross_entropy_with_logits(y,t,reduction='none')*(1+1.5*t)).mean(); k=(fl>=0).float(); l2=(F.binary_cross_entropy_with_logits(z,fl.clamp(0,1),reduction='none')*k).sum()/k.sum().clamp(1); opt.zero_grad(); (l+.4*l2).backward(); opt.step(); L+=[l.item(),l2.item()]; d=min(.997,(1+it)/(10+it))
        with torch.no_grad():
            for a,b in zip(ema.state_dict().values(),h.state_dict().values()): a.mul_(d).add_(b,alpha=1-d) if a.dtype.is_floating_point else a.copy_(b)
        if (it+1)%100==0: print(it+1,(L/100).round(4),f'{(time.time()-t0)/(it+1):.2f}s/it',flush=True); L[:]=0; torch.save(ema.state_dict(),out)
    torch.save(ema.state_dict(),out); print('done',flush=True)
