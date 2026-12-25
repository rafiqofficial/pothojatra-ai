import sys,time,math,copy,pickle,glob,random; sys.path.insert(0,'/root/depth'); from head import *; import data as D, torch.utils.data as tud
AMP=os.environ.get('AMP','0')=='1'; TH=D.TH; NT=len(TH); T=torch.tensor(TH)
def loadall(part):
    X=[]; 
    for f in sorted(glob.glob('/root/depth/*.pkl')): X+= [x for x in pickle.load(open(f,'rb')) if x[4]==(part=='test')]
    return X
_S=None
def feat(im,n=1):
    global _S
    if _S is None:
        import onnxruntime as ort; q=ort.SessionOptions(); q.intra_op_num_threads=n; q.inter_op_num_threads=1; _S=ort.InferenceSession('/root/depth/bb.onnx',q,providers=['CPUExecutionProvider'])
    return _S.run(None,{'x':im.transpose(0,3,1,2).astype(np.float32)})
class DS(tud.Dataset):
    def __init__(s,X,n,seed,w): s.X=X; s.n=n; s.seed=seed; r=np.random.default_rng(seed); s.i=r.choice(len(X),n,p=w)
    def __len__(s): return s.n
    def __getitem__(s,k):
        im,o=D.sample(s.X[s.i[k]],np.random.default_rng(s.seed*1000003+k)); return (*[torch.from_numpy(f[0]) for f in feat(im[None])],torch.from_numpy(o))
def ev(m,h,X,scales=(1.,1.6,2.6),bs=32):
    P,O=[],[]; 
    for s in scales:
        B=[]
        for i,it in enumerate(X):
            rng=np.random.default_rng(i); B.append(sample_eval(it,s,rng))
        for a in range(0,len(B),bs):
            with torch.inference_mode(): P.append(h(*[torch.from_numpy(f) for f in feat(np.stack([b[0] for b in B[a:a+bs]]),4)]).float().sigmoid().numpy())
            O.append(np.stack([b[1] for b in B[a:a+bs]]))
    return np.concatenate(P),np.concatenate(O)
def sample_eval(it,s,rng):
    f,I,Dm,K,_=it; K2=D.KP; D_KP=D.KP; D.KP=(K2[0]*s,K2[1]*s,.5,.5)     # জানালা s গুণ বড় করে দেখা
    try: im,o=D.sample(it,rng,False)
    finally: D.KP=D_KP
    return im,o/s
LN=[(0,5),(5,11),(11,16)]
def lanes(P,O,j,thr,need=(2,2,2)):   # প্রতি ভাগে: j-তম সীমার কম দূরত্বে কিছু আছে?
    t=TH[j]; a=np.stack([(P[:,x:y,j]>thr).sum(1)>=n for (x,y),n in zip(LN,need)],1); g=np.stack([(O[:,x:y]<t).sum(1)>=2 for x,y in LN],1); far=np.stack([(O[:,x:y]>t*1.4).all(1) for x,y in LN],1); return a,g,far
def report(P,O,tag):
    for j in (2,4):
        s=f'{tag} <{TH[j]}m'
        for thr in (.4,.5,.6,.7):
            a,g,far=lanes(P,O,j,thr); s+=f' | {thr}: ধরা {a[g].mean():.3f} মাঝে {a[:,1][g[:,1]].mean():.3f} ভুল {a[far].mean():.3f} মাঝে {a[:,1][far[:,1]].mean():.3f}'
        print(s,f'(n {g.sum()} / {far.sum()})',flush=True)
if __name__=='__main__':
    EP,PER,out=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3]; torch.set_num_threads(int(os.environ.get('NT','4'))); torch.manual_seed(0)
    X=loadall('train'); Y=loadall('test'); sp=np.array(['sanpo' in x[0] for x in X]); w=np.where(sp,.5/max(1,sp.sum()),.5/max(1,(~sp).sum())); w/=w.sum(); print('train',len(X),sp.sum(),'test',len(Y),flush=True)
    m=None; h=ClearHead(NT).to(memory_format=torch.channels_last); opt=torch.optim.AdamW(h.parameters(),lr=2e-3,weight_decay=.02); BS=32; tot=EP*(PER//BS); it=0; ema=copy.deepcopy(h)
    for ep in range(EP):
        dl=tud.DataLoader(DS(X,PER,ep+1,w),BS,num_workers=3,drop_last=True); t0=time.time(); L=0; h.train()
        for *f,o in dl:
            for g in opt.param_groups: g['lr']=2e-3*min(1,(it+1)/60)*(.03+.97*.5*(1+math.cos(math.pi*it/tot)))
            f=[z.to(memory_format=torch.channels_last) for z in f]
            with torch.autocast('cpu',dtype=torch.bfloat16,enabled=AMP): y=h(*f)
            y=y.float(); t=torch.sigmoid((T.log()[None,None]-o.clamp(.2,99).log()[...,None])/.07); l=(F.binary_cross_entropy_with_logits(y,t,reduction='none')*(1+1.5*t)).mean()
            opt.zero_grad(); l.backward(); opt.step(); it+=1; L+=l.item(); it==40 and print('40 it',round(time.time()-t0,1),flush=True); d=min(.995,(1+it)/(10+it))
            with torch.no_grad():
                for a,b in zip(ema.state_dict().values(),h.state_dict().values()): a.mul_(d).add_(b,alpha=1-d) if a.dtype.is_floating_point else a.copy_(b)
        print(f'ep{ep} {L/(PER//BS):.4f} {time.time()-t0:.0f}s',flush=True); torch.save(ema.state_dict(),out)
        if ep in (EP//2,EP-1):
            ema.eval()
            for tag,Q in (('SANPO',[y for y in Y if 'sanpo' in y[0]]),('ঢাকা',[y for y in Y if 'sanpo' not in y[0]])):
                if Q: P,O=ev(m,ema,Q); report(P,O,tag); np.savez(f'/root/depth/ev_{"sp" if tag=="SANPO" else "dh"}.npz',P=P,O=O)
