"""রাস্তার মডেলের মাথাটা আবার শেখানো: ঢাকার ছবির সাথে ঘর আর সাধারণ ছবি, যাতে ঘরে "রিকশা" বা "গর্ত" না বলে। শরীর জমানো।
train_street_head.py <epochs> <per epoch> <out>"""
import sys; A_=sys.argv[:]; sys.argv=['x']
from train3 import *; import onnxruntime as ort
Z0=json.load(open('items.json')); XC=Z0['cl']; BB='/root/train/w/bb_dyn.onnx'   # জমানো শরীর: mix7 (পথ খোলা মাথাও এর ওপর, তাই সেটা অক্ষত)
for c in XC:
    if c not in ID: ID[c]=len(CL); CL.append(c)
XI={ID[c]:k for k,c in enumerate(XC)}; NC=len(CL)
for x in json.load(open('room_items.json')):
    if os.path.exists(x['f']): IT.append({**x,'b':[[ID[b[0]],*b[1:]] for b in x['b']]})
class _Lz:
    def __getitem__(s,f): return cv2.resize(cv2.imread(f),(448,448),interpolation=cv2.INTER_AREA)
AR['L']=_Lz()
def xhead(): h=build(len(XC)).head; w=torch.load('runs/mix7.pt',map_location='cpu')['ema']; h.load_state_dict({k[5:]:v for k,v in w.items() if k.startswith('head.')}); return h
_S=None
def feat(x):
    global _S
    if _S is None: q=ort.SessionOptions(); q.intra_op_num_threads=1; q.inter_op_num_threads=1; _S=ort.InferenceSession(BB,q,providers=['CPUExecutionProvider'])
    return _S.run(None,{'x':x[None]})
class XD(DS):
    def __init__(s,idx): super().__init__(idx)
    def __getitem__(s,k):
        x,t,kv=super().__getitem__(k); q=torch.zeros(40,5); n=0
        for r in t.tolist():
            if r[3]>0 and int(r[0]) in XI and n<40: q[n]=torch.tensor([XI[int(r[0])],*r[1:]]); n+=1
        return (*[torch.from_numpy(f[0]) for f in feat(x.numpy())],q,kv[[ID[c] for c in XC]])
def xsampler(ep,n):
    rng=np.random.default_rng(3000+ep); dn={'nav':.4,'k7/u':.07,'obs':.07,'man':.08,'room_in':.18,'room_out':.12,'sp':.02,'oi':.06}
    tr=[i for i,x in enumerate(IT) if x['p']=='train' and x['d'] in dn]
    boost={ID[c]:f for c,f in dict(stairs=2,pillar=2,obstacle=2,stall=2,bicycle=2,pole=1.8,hole=1.6,van=2,cng=1.5).items()}
    w=np.array([max([boost.get(b[0],1) for b in IT[i]['b']]+[1]) for i in tr],float); d=np.array([IT[i]['d'] for i in tr])
    for k,f in dn.items(): w[d==k]*=f/w[d==k].sum()
    return [tr[j] for j in rng.choice(len(tr),n,p=w/w.sum())]
if __name__=='__main__':
    LR=float(os.environ.get('LR','6e-4')); EP,PER,BS=int(A_[1]),int(A_[2]),16; out=A_[3]; torch.manual_seed(0); torch.set_num_threads(int(os.environ.get('NT','2')))
    h=xhead(); os.environ.get('FROM') and h.load_state_dict(torch.load(os.environ['FROM'],map_location='cpu')['ema']); h.use_l1=False; bce=MaskBCE(); h.bcewithlog_loss=bce; gl=h.get_losses
    def hook(imgs,xs,ys,es,labels,outputs,*a,**k): bce.cls=outputs[:,:,5:]; bce.A=outputs.shape[1]; return gl(imgs,xs,ys,es,labels,outputs,*a,**k)
    h.get_losses=hook; ge=[p for p in h.parameters() if p.dim()>1]; gn=[p for p in h.parameters() if p.dim()<=1]
    opt=torch.optim.AdamW([dict(params=ge,weight_decay=.03),dict(params=gn,weight_decay=0)],lr=LR); ema=copy.deepcopy(h.state_dict()); it=0; T=EP*(PER//BS); img=torch.zeros(BS,3,416,416)
    for ep in range(EP):
        dl=tud.DataLoader(XD(xsampler(ep,PER)),BS,num_workers=4,drop_last=True,worker_init_fn=lambda w:random.seed(ep*100+w),prefetch_factor=2); t0=time.time(); A=np.zeros(4); h.train()
        for *f,t,K in dl:
            lr=LR*min(1,(it+1)/200)*(.03+.97*.5*(1+math.cos(math.pi*it/T))); [g.__setitem__('lr',lr) for g in opt.param_groups]; bce.K=K
            o=h(f,t,img); L=o[0]; opt.zero_grad(set_to_none=True); L.backward(); torch.nn.utils.clip_grad_norm_(h.parameters(),20.); opt.step(); it+=1; A+=[float(o[j]) for j in(0,1,2,3)]; dd=min(.999,(1+it)/(20+it))
            with torch.no_grad():
                for k,v in h.state_dict().items(): ema[k].mul_(dd).add_(v,alpha=1-dd) if v.dtype.is_floating_point else ema[k].copy_(v)
            if it%int(os.environ.get('LOG','100'))==0: print(f'ep{ep} it{it} {(time.time()-t0)/(it-ep*(PER//BS)):.2f}s/it',(A/(it-ep*(PER//BS))).round(2),flush=True)
        torch.save(dict(ema=ema,cl=XC,ep=ep+1),out); print(f'== ep{ep} {time.time()-t0:.0f}s',(A/(PER//BS)).round(2),flush=True)
