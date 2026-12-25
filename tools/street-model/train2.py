import json,random,time,math,copy,torch.nn.functional as F; from common import *
import torch.utils.data as tud
Z=json.load(open('items.json')); CL=Z['cl']; NC=len(CL); KN=Z['kn']; IT=Z['items']; S=416; cv2.setNumThreads(0)
_A,_B=np.load('img448.npy',mmap_mode='r'),np.load('/root/data/oi/oi448.npy',mmap_mode='r')
class Both:  # আগের ছবি + Open Images-এর সিঁড়ির ছবি (oi_get.py)
    def __getitem__(s,i): return _A[i] if i<len(_A) else _B[i-len(_A)]
IMG=Both(); IT=IT+json.load(open('/root/data/oi/oi.json')); KN['oi']=[11]
KM={d:torch.tensor([float(i in k) for i in range(NC)]) for d,k in KN.items()}
class DS(tud.Dataset):
    def __init__(s,idx): s.idx=idx; s.by={}; [s.by.setdefault(IT[i]['d'],[]).append(i) for i in range(len(IT)) if IT[i]['p']=='train']
    def __len__(s): return len(s.idx)
    def warp(s,i,canvas,cx,cy,sc,ar,flip):
        im=IMG[i]; w=S*sc*math.sqrt(ar); h=S*sc/math.sqrt(ar); x0=cx-w/2; y0=cy-h/2
        M=np.float32([[w/448,0,x0],[0,h/448,y0]])
        cv2.warpAffine(np.asarray(im),M,(S,S),dst=canvas,flags=cv2.INTER_LINEAR if sc>.6 else cv2.INTER_AREA,borderMode=cv2.BORDER_TRANSPARENT)
        return [[b[0],b[1]*w+x0,b[2]*h+y0,b[3]*w+x0,b[4]*h+y0] for b in IT[i]['b']],(x0,y0,x0+w,y0+h)
    def __getitem__(s,k):
        i=s.idx[k]; d=IT[i]['d']; R=random; can=np.full((S,S,3),114,np.uint8); L=[]
        if R.random()<(.5 if d!='man' else .65):
            px,py=R.uniform(.3,.7)*S,R.uniform(.3,.7)*S; q=[i]+R.choices(s.by[d],k=3); R.shuffle(q)
            for j,(t,(qx,qy,qX,qY)) in enumerate(zip(q,((0,0,px,py),(px,0,S,py),(0,py,px,S),(px,py,S,S)))):
                qx,qy,qX,qY=int(qx),int(qy),int(qX),int(qY); tmp=np.full((S,S,3),114,np.uint8); W,H=qX-qx,qY-qy
                ar=math.exp(R.uniform(-.35,.35)); sc=max(W/math.sqrt(ar),H*math.sqrt(ar))/S*R.uniform(.75,1.6)
                b,_=s.warp(t,tmp,(qx+qX)/2+R.uniform(-.15,.15)*W,(qy+qY)/2+R.uniform(-.15,.15)*H,sc,ar,0)
                can[qy:qY,qx:qX]=tmp[qy:qY,qx:qX]
                L+=[[c,x0,y0,x1,y1,qx,qy,qX,qY] for c,x0,y0,x1,y1 in b]
        else:
            ar=math.exp(R.uniform(-.45,.45)); sc=math.exp(R.uniform(math.log(.45 if d in('man','obs') else .8),math.log(1.7)))
            m=S*max(0,sc-1)/2+20; b,_=s.warp(i,can,S/2+R.uniform(-m,m),S/2+R.uniform(-m,m),sc,ar,0); L=[[*x,0,0,S,S] for x in b]
        out=[]
        for c,x0,y0,x1,y1,qx,qy,qX,qY in L:
            X0,Y0,X1,Y1=max(x0,qx),max(y0,qy),min(x1,qX),min(y1,qY); w,h=X1-X0,Y1-Y0
            if w<4 or h<4 or w*h<.25*(x1-x0)*(y1-y0): continue
            out.append([c,X0,Y0,X1,Y1])
        if R.random()<.5: can=can[:,::-1]; out=[[c,S-x1,y0,S-x0,y1] for c,x0,y0,x1,y1 in out]
        can=can.astype(np.float32)
        can=(can-128)*R.uniform(.65,1.35)+128+R.uniform(-35,35); can*=np.float32([R.uniform(.9,1.1),1,R.uniform(.9,1.1)])
        if R.random()<.15: g=can.mean(2,keepdims=True); can=g+(can-g)*R.uniform(0,.6)
        can=np.clip(can,0,255)
        if R.random()<.2:
            n=R.choice((3,5,7)); K=np.zeros((n,n),np.float32); (K.__setitem__((n//2,slice(None)),1/n) if R.random()<.5 else K.__setitem__((slice(None),n//2),1/n)); can=cv2.filter2D(can,-1,K)
        t=torch.zeros(60,5); R.shuffle(out)
        for j,(c,x0,y0,x1,y1) in enumerate(out[:60]): t[j]=torch.tensor([c,(x0+x1)/2,(y0+y1)/2,x1-x0,y1-y0])
        return torch.from_numpy(np.ascontiguousarray(can.transpose(2,0,1),np.float32)),t,KM[d]
def collate(b): return torch.stack([x[0] for x in b]),torch.stack([x[1] for x in b]),torch.stack([x[2] for x in b])
class MaskBCE(nn.Module):
    """শুধু সেই শ্রেণির ভুল গোনা, যেগুলো ওই ডেটাসেটে চিহ্নিত করা আছে।"""
    def forward(s,p,t):
        l=F.binary_cross_entropy_with_logits(p,t.to(p.dtype),reduction='none')
        if p.shape[1]==1 and p.shape[0]==s.K.shape[0]*s.A:
            s.fg=t[:,0]>0; c=s.cls.detach().sigmoid(); K=s.K[:,None,:]
            u=(c*(1-K)).amax(2); k=(c*K).amax(2); w=torch.where(u>k,(1-u).clamp(min=.05),torch.ones_like(u)).reshape(-1,1)
            w=torch.where(t>0,torch.ones_like(w),w); return l*w
        im=torch.arange(s.K.shape[0]).repeat_interleave(s.A)[s.fg]; return l*s.K[im]
def make():
    m=build(NC); w=torch.load('w/yolox_nano.pth',map_location='cpu')['model']; own=m.state_dict()
    src=dict(person=0,rickshaw=1,cng=2,van=7,bus=5,car=2,truck=7,motorcycle=3,bicycle=1,stall=7,obstacle=13)
    for k,v in w.items():
        if own[k].shape==v.shape: own[k]=v
        else:
            n=own[k].clone(); n.normal_(0,.01) if n.dim()>1 else n.fill_(-4.6)
            for c,i in src.items(): n[CL.index(c)]=v[i]
            own[k]=n
    m.load_state_dict(own); return m
def sampler(ep,n):
    rng=np.random.default_rng(ep); tr=[i for i,x in enumerate(IT) if x['p']=='train']; dn={'nav':.46,'k7/u':.14,'obs':.12,'man':.13,'oi':.15}; cnt={}
    for i in tr: cnt[IT[i]['d']]=cnt.get(IT[i]['d'],0)+1
    boost={CL.index(c):f for c,f in dict(stairs=5,pillar=2,obstacle=2.5,stall=2.5,bicycle=2,pole=1.5,hole=1.6,van=2,cng=1.3).items()}
    w=np.array([max([boost.get(b[0],1) for b in IT[i]['b']]+[1]) for i in tr],float); d=np.array([IT[i]['d'] for i in tr])
    for k,f in dn.items(): w[d==k]*=f/w[d==k].sum()
    return [tr[j] for j in rng.choice(len(tr),n,p=w/w.sum())]
AMP=os.environ.get('AMP','1')=='1'
if __name__=='__main__':
    EP,PER,BS=int(sys.argv[1]),int(sys.argv[2]),16; out=sys.argv[3]; torch.manual_seed(0); random.seed(0); torch.set_num_threads(4)
    m=make(); m.load_state_dict(torch.load('runs/street-final.pt',map_location='cpu')['ema']); m=m.to(memory_format=torch.channels_last); m.head.use_l1=False; bce=MaskBCE(); m.head.bcewithlog_loss=bce; gl=m.head.get_losses
    def hook(imgs,xs,ys,es,labels,outputs,*a,**k):
        with torch.autocast('cpu',enabled=False):
            outputs=outputs.float(); bce.cls=outputs[:,:,5:]; bce.A=outputs.shape[1]; k['dtype']=torch.float32; return gl(imgs,xs,ys,es,labels,outputs,*a,**k)
    m.head.get_losses=hook
    ge=[p for n,p in m.named_parameters() if p.dim()>1]; gn=[p for n,p in m.named_parameters() if p.dim()<=1]
    opt=torch.optim.AdamW([dict(params=ge,weight_decay=.03),dict(params=gn,weight_decay=0)],lr=1e-3); ema=copy.deepcopy({k:v for k,v in m.state_dict().items()}); it0=0; ep0=0; T=EP*(PER//BS)
    if os.path.exists(out): c=torch.load(out); m.load_state_dict(c['m']); opt.load_state_dict(c['o']); ema=c['ema']; it0=c['it']; ep0=c['ep']; print('resume',ep0,flush=True)
    it=it0
    for ep in range(ep0,EP):
        dl=tud.DataLoader(DS(sampler(ep,PER)),BS,num_workers=4,collate_fn=collate,drop_last=True,worker_init_fn=lambda w:random.seed(ep*100+w),prefetch_factor=3); t0=time.time(); A=np.zeros(4); m.train()
        for x,t,K in dl:
            lr=6e-4*min(1,(it+1)/200)*(.04+.96*.5*(1+math.cos(math.pi*it/T))); [g.__setitem__('lr',lr) for g in opt.param_groups]
            bce.K=K
            with torch.autocast('cpu',dtype=torch.bfloat16,enabled=AMP): o=m(x.to(memory_format=torch.channels_last),t)
            opt.zero_grad(set_to_none=True); o['total_loss'].backward(); torch.nn.utils.clip_grad_norm_(m.parameters(),20.); opt.step(); it+=1
            A+=[float(o[k]) for k in('total_loss','iou_loss','conf_loss','cls_loss')]
            dd=min(.9992,(1+it)/(20+it))
            with torch.no_grad():
                for k,v in m.state_dict().items():
                    if v.dtype.is_floating_point: ema[k].mul_(dd).add_(v,alpha=1-dd)
                    else: ema[k]=v.clone()
            if it%int(os.environ.get('LOG','50'))==0: print(f'ep{ep} it{it} {(time.time()-t0)/(it-ep*(PER//BS)):.2f}s/it',(A/(it-ep*(PER//BS))).round(2),flush=True)
        torch.save(dict(m=m.state_dict(),o=opt.state_dict(),ema=ema,it=it,ep=ep+1),out+'.t'); os.replace(out+'.t',out); print(f'== ep{ep} {time.time()-t0:.0f}s',(A/(PER//BS)).round(2),flush=True)
