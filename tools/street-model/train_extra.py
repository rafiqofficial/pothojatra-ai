"""জমানো (frozen) রাস্তার মডেলের ওপর আলাদা ছোট মাথা: শুধু নতুন জিনিস শেখে, তাই মানুষ/রিকশা চেনা একটুও বদলায় না।
train_extra.py <epochs> <per epoch> <out>   (আগে: train_extra.py export)"""
import sys; A_=sys.argv[:]; sys.argv=['x']
from train3 import *; import onnxruntime as ort
XC='stairs dustbin tree note stall barrier bucket box sign cone'.split(); BB='/root/train/w/bbc_dyn.onnx'
for c in XC:
    if c not in ID: ID[c]=len(CL); CL.append(c)
XI={ID[c]:k for k,c in enumerate(XC)}; NC=len(CL)
# LVIS (COCO-র ছবি, মানুষের হাতে চিহ্ন): ডাস্টবিন, বালতি/ড্রাম, বাক্স, সাইনবোর্ড, কোন; "নেই" তালিকাও আছে
_L=[x for x in json.load(open('/root/data/lvis/pick.json')) if os.path.exists(f"/root/data/extra/lvis_{x['id']}.jpg")]
for x in _L: IT.append(dict(a='L',i=f"/root/data/extra/lvis_{x['id']}.jpg",f='lvis_'+x['id'],p=x['p'],d='lvis',ar=x['wh'][0]/x['wh'][1],kn=[k for k in x['kn'] if k!='pole']+['note'],b=[[ID[b[0]],*b[1:]] for b in x['b'] if b[0]!='pole']))
class _Lz:
    def __getitem__(s,f): return cv2.resize(cv2.imread(f),(448,448),interpolation=cv2.INTER_AREA)
AR['L']=_Lz()
def backbone():
    b=build(80); b.load_state_dict(torch.load('w/yolox_nano.pth',map_location='cpu')['model']); return b.eval().backbone   # আসল COCO মডেল, একটুও না বদলে
def xhead():
    h=build(len(XC)).head; w=torch.load('w/yolox_nano.pth',map_location='cpu')['model']; own=h.state_dict()
    for k in own:
        v=w['head.'+k]
        if own[k].shape==v.shape: own[k]=v
        else:
            n=own[k].clone(); n.normal_(0,.01) if n.dim()>1 else n.fill_(-4.6)
            own[k]=n
    h.load_state_dict(own); return h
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
    rng=np.random.default_rng(1000+ep); D_={'nav','obs','man','oi','oi2','lvis','bn','sp'}; tr=[i for i,x in enumerate(IT) if x['p']=='train' and x['d'] in D_]; dn={'nav':.08,'obs':.03,'man':.02,'oi':.19,'oi2':.2,'lvis':.37,'bn':.06,'sp':.03}
    boost={ID[c]:f for c,f in dict(stairs=2,stall=3,barrier=2,dustbin=1.6,bucket=2.2,cone=2,box=1.3,tree=1.2).items()}
    w=np.array([max([boost.get(b[0],1) for b in IT[i]['b']]+[1]) for i in tr],float); d=np.array([IT[i]['d'] for i in tr])
    for k,f in dn.items(): w[d==k]*=f/w[d==k].sum()
    return [tr[j] for j in rng.choice(len(tr),n,p=w/w.sum())]
if __name__=='__main__':
    if A_[1]=='export':
        class W(nn.Module):
            def __init__(s,b): super().__init__(); s.b=b
            def forward(s,x): return s.b(x)
        torch.onnx.export(W(backbone()),torch.zeros(1,3,416,416),BB,input_names=['x'],output_names=['p2','p1','p0'],dynamic_axes={k:{0:'n',2:'h',3:'w'} for k in('x','p2','p1','p0')},opset_version=14,dynamo=False); sys.exit()
    EP,PER,BS=int(A_[1]),int(A_[2]),16; out=A_[3]; torch.manual_seed(0); torch.set_num_threads(int(os.environ.get('NT','2')))
    h=xhead(); os.environ.get('FROM') and h.load_state_dict(torch.load(os.environ['FROM'],map_location='cpu')['ema']); h.use_l1=False; bce=MaskBCE(); h.bcewithlog_loss=bce; gl=h.get_losses
    def hook(imgs,xs,ys,es,labels,outputs,*a,**k): bce.cls=outputs[:,:,5:]; bce.A=outputs.shape[1]; return gl(imgs,xs,ys,es,labels,outputs,*a,**k)
    h.get_losses=hook; ge=[p for p in h.parameters() if p.dim()>1]; gn=[p for p in h.parameters() if p.dim()<=1]
    opt=torch.optim.AdamW([dict(params=ge,weight_decay=.03),dict(params=gn,weight_decay=0)],lr=2e-3); ema=copy.deepcopy(h.state_dict()); it=0; T=EP*(PER//BS); img=torch.zeros(BS,3,416,416)
    for ep in range(EP):
        dl=tud.DataLoader(XD(xsampler(ep,PER)),BS,num_workers=4,drop_last=True,worker_init_fn=lambda w:random.seed(ep*100+w),prefetch_factor=2); t0=time.time(); A=np.zeros(4); h.train()
        for *f,t,K in dl:
            lr=2e-3*min(1,(it+1)/200)*(.03+.97*.5*(1+math.cos(math.pi*it/T))); [g.__setitem__('lr',lr) for g in opt.param_groups]; bce.K=K
            o=h(f,t,img); L=o[0]; opt.zero_grad(set_to_none=True); L.backward(); torch.nn.utils.clip_grad_norm_(h.parameters(),20.); opt.step(); it+=1; A+=[float(o[j]) for j in(0,1,2,3)]; dd=min(.999,(1+it)/(20+it))
            with torch.no_grad():
                for k,v in h.state_dict().items(): ema[k].mul_(dd).add_(v,alpha=1-dd) if v.dtype.is_floating_point else ema[k].copy_(v)
            if it%int(os.environ.get('LOG','100'))==0: print(f'ep{ep} it{it} {(time.time()-t0)/(it-ep*(PER//BS)):.2f}s/it',(A/(it-ep*(PER//BS))).round(2),flush=True)
        torch.save(dict(ema=ema,cl=XC,ep=ep+1),out); print(f'== ep{ep} {time.time()-t0:.0f}s',(A/(PER//BS)).round(2),flush=True)
