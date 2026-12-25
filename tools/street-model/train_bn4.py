import json,random,time,math,copy,torch.nn.functional as F; from common import *
import torch.utils.data as tud
Z=json.load(open('bnitems.json')); CL=Z['cl']; NC=len(CL); KN=Z['kn']; IT=Z['items']; S=416; cv2.setNumThreads(0)
IMG=np.load('bn448.npy',mmap_mode='r')
NEG=[i for i,x in enumerate(json.load(open('items.json'))['items']) if x['p']=='train']; NI=np.load('img448.npy',mmap_mode='r')
SC=np.load('scan.npy',mmap_mode='r'); SL=json.load(open('scan.json')); STR=[[i for i,l in enumerate(SL) if l[1]=='train' and l[0]==c] for c in range(NC)]; HANDS=[i for i in range(len(IT)) if IT[i]['p']=='train']
# সোজা ধরা আসল ছবির নোট: এগুলো থেকেও ভাঁজ করা নোট বানানো হয় (শুধু শেখানোর ভাগ থেকে)
FLAT=[[] for _ in range(NC)]
for i in HANDS:
    if len(IT[i]['b'])==1:
        c_,x0_,y0_,x1_,y1_=IT[i]['b'][0]; w_,h_=(x1_-x0_)*IT[i]['wh'][0],(y1_-y0_)*IT[i]['wh'][1]
        if max(w_,h_)/min(w_,h_)>1.7: FLAT[c_].append(i)
def real(c):
    i=random.choice(FLAT[c]); _,x0,y0,x1,y1=IT[i]['b'][0]; W0,H0=IT[i]['wh']; im=np.asarray(IMG[i][int(y0*448):max(int(y0*448)+8,int(y1*448)),int(x0*448):max(int(x0*448)+8,int(x1*448))]); w,h=(x1-x0)*W0,(y1-y0)*H0
    k=448/max(w,h); im=cv2.resize(im,(max(8,int(w*k)),max(8,int(h*k)))); return np.ascontiguousarray(np.rot90(im) if h>w else im)
KM={d:torch.tensor([float(i in k) for i in range(NC)]) for d,k in KN.items()}
class DS(tud.Dataset):
    def __init__(s,idx): s.idx=idx; s.by={}; [s.by.setdefault(IT[i]['d'],[]).append(i) for i in range(len(IT)) if IT[i]['p']=='train']
    def __len__(s): return len(s.idx)
    def warp(s,i,canvas,cx,cy,sc,ar,flip):
        im=IMG[i]; W0,H0=IT[i]['wh']; B=IT[i]['b']; r=random.randrange(4); im=np.rot90(im,r)
        for _ in range(r): B=[[c,y0,1-x1,y1,1-x0] for c,x0,y0,x1,y1 in B]
        ar=ar*(H0/W0 if r%2 else W0/H0); w=S*sc*math.sqrt(ar); h=S*sc/math.sqrt(ar); x0=cx-w/2; y0=cy-h/2
        M=np.float32([[w/448,0,x0],[0,h/448,y0]])
        cv2.warpAffine(np.ascontiguousarray(im),M,(S,S),dst=canvas,flags=cv2.INTER_LINEAR if sc>.6 else cv2.INTER_AREA,borderMode=cv2.BORDER_TRANSPARENT)
        return [[b[0],b[1]*w+x0,b[2]*h+y0,b[3]*w+x0,b[4]*h+y0] for b in B],(x0,y0,x0+w,y0+h)
    def __getitem__(s,k):
        i=s.idx[k]; d=IT[max(i,0)]['d']; R=random; can=np.full((S,S,3),114,np.uint8); L=[]
        if i<0:  # স্ক্যান করা নোট (হাতে ধরার মতো করে) রাস্তার ছবি বা সাদামাটা পটভূমিতে বসানো
            if R.random()<.7: can[:]=cv2.resize(NI[R.choice(NEG)],(S,S))
            else: can[:]=np.uint8([R.randrange(30,235) for _ in range(3)])
            c=-1-i; L=[]
            for _ in range(1 if R.random()<.85 else 2):
                rl=bool(FLAT[c]) and R.random()<.5; n=(real(c) if rl else np.asarray(SC[R.choice(STR[c])])).astype(np.float32)
                if not rl and R.random()<.5: g=n.mean(2,keepdims=True); n=g+(n-g)*R.uniform(.35,1)      # CamScanner-এর চড়া রং কমানো
                n=n*np.float32([R.uniform(.75,1.15) for _ in range(3)]); n=np.uint8(np.clip((n-128)*R.uniform(.5,1)+128+R.uniform(-30,20),0,255)); H0,W0=n.shape[:2]
                if R.random()<.55:          # ভাঁজ করা: অর্ধেক বা তার একটু বেশি দেখা যায়, ভাঁজের দুপাশে আলো আলাদা
                    k=R.uniform(.4,.75); n=n[:,:int(W0*k)] if R.random()<.5 else n[:,int(W0*(1-k)):]
                    if R.random()<.2: n=n[:int(H0*R.uniform(.5,.8))] if R.random()<.5 else n[int(H0*R.uniform(.2,.5)):]
                    n=np.ascontiguousarray(n)
                if R.random()<.5: z=int(n.shape[1]*R.uniform(.2,.8)); q_=n.astype(np.float32); q_[:,:z]*=R.uniform(.7,1.25); q_[:,z:z+2]*=.8; n=np.uint8(np.clip(q_,0,255))
                h,w=n.shape[:2]; ww=S*math.exp(R.uniform(math.log(.3),math.log(1.25)))*w/W0; hh=ww*h/w*R.uniform(.85,1.1); a=R.uniform(0,2*math.pi); cx,cy=S*R.uniform(.3,.7),S*R.uniform(.3,.7)
                P=np.float32([[-ww/2,-hh/2],[ww/2,-hh/2],[ww/2,hh/2],[-ww/2,hh/2]]); P+=np.float32([[R.uniform(-.07,.07)*ww,R.uniform(-.1,.1)*hh] for _ in range(4)]); P=P@np.float32([[math.cos(a),math.sin(a)],[-math.sin(a),math.cos(a)]])+np.float32([cx,cy])
                M=cv2.getPerspectiveTransform(np.float32([[0,0],[w,0],[w,h],[0,h]]),P.astype(np.float32)); fl=cv2.INTER_LINEAR if ww>250 else cv2.INTER_AREA
                if ww<250: q=ww/w; n=cv2.resize(n,None,fx=max(q,.2),fy=max(q,.2),interpolation=cv2.INTER_AREA); M=M@np.diag([w/n.shape[1],h/n.shape[0],1.])
                cv2.warpPerspective(n,M,(S,S),dst=can,flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_TRANSPARENT); L.append([c,P[:,0].min(),P[:,1].min(),P[:,0].max(),P[:,1].max(),0,0,S,S])
                if R.random()<.55:      # আঙুল
                    col=np.array([R.uniform(60,140),R.uniform(90,170),R.uniform(130,220)]); e=P[R.randrange(4)]*.35+P[R.randrange(4)]*.65
                    for z in range(R.randrange(1,4)): cv2.ellipse(can,(int(e[0]+z*ww*.09),int(e[1]+z*4)),(int(ww*.05),int(ww*R.uniform(.12,.22))),R.uniform(0,360),0,360,tuple(float(v) for v in col),-1,cv2.LINE_AA)
                c=R.choice([c,c,R.randrange(NC)])
        elif R.random()<.12:
            can[:]=cv2.resize(NI[R.choice(NEG)],(S,S)); L=[]
        elif R.random()<.35:
            px,py=R.uniform(.3,.7)*S,R.uniform(.3,.7)*S; q=[i]+R.choices(s.by[d],k=3); R.shuffle(q)
            for j,(t,(qx,qy,qX,qY)) in enumerate(zip(q,((0,0,px,py),(px,0,S,py),(0,py,px,S),(px,py,S,S)))):
                qx,qy,qX,qY=int(qx),int(qy),int(qX),int(qY); tmp=np.full((S,S,3),114,np.uint8); W,H=qX-qx,qY-qy
                ar=math.exp(R.uniform(-.35,.35)); sc=max(W/math.sqrt(ar),H*math.sqrt(ar))/S*R.uniform(.75,1.6)
                b,_=s.warp(t,tmp,(qx+qX)/2+R.uniform(-.15,.15)*W,(qy+qY)/2+R.uniform(-.15,.15)*H,sc,ar,0)
                can[qy:qY,qx:qX]=tmp[qy:qY,qx:qX]
                L+=[[c,x0,y0,x1,y1,qx,qy,qX,qY] for c,x0,y0,x1,y1 in b]
        else:
            ar=math.exp(R.uniform(-.45,.45)); sc=math.exp(R.uniform(math.log(.6),math.log(1.8)))
            m=S*max(0,sc-1)/2+20; b,_=s.warp(i,can,S/2+R.uniform(-m,m),S/2+R.uniform(-m,m),sc,ar,0); L=[[*x,0,0,S,S] for x in b]
        out=[]
        for c,x0,y0,x1,y1,qx,qy,qX,qY in L:
            X0,Y0,X1,Y1=max(x0,qx),max(y0,qy),min(x1,qX),min(y1,qY); w,h=X1-X0,Y1-Y0
            if w<4 or h<4 or w*h<.25*(x1-x0)*(y1-y0): continue
            out.append([c,X0,Y0,X1,Y1])
        
        can=can.astype(np.float32)
        # রং দেখে অনুমান করা কমানো: পুরনো ময়লা ২০ টাকাকে ১০০ বলত। তাই রং এলোমেলো, লেখা আর নকশা দেখতেই হবে
        q=R.random()
        if q<.35: can=np.repeat(can@np.float32([[.114],[.587],[.299]]),3,2)*np.float32([R.uniform(.8,1.2) for _ in range(3)])
        elif q<.7:
            hv=cv2.cvtColor(np.uint8(np.clip(can,0,255)),cv2.COLOR_BGR2HSV); hv[...,0]=(hv[...,0].astype(np.int16)+R.randrange(-35,36))%180; can=cv2.cvtColor(hv,cv2.COLOR_HSV2BGR).astype(np.float32); g=can.mean(2,keepdims=True); can=g+(can-g)*R.uniform(.2,1.3)
        can=(can-128)*R.uniform(.5,1.4)+128+R.uniform(-50,40); can*=np.float32([R.uniform(.85,1.15) for _ in range(3)])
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
    src={}
    for k,v in w.items():
        if own[k].shape==v.shape: own[k]=v
        else:
            n=own[k].clone(); n.normal_(0,.01) if n.dim()>1 else n.fill_(-4.6)
            for c,i in src.items(): n[CL.index(c)]=v[i]
            own[k]=n
    m.load_state_dict(own); return m
def sampler(ep,n):
    rng=np.random.default_rng(ep); tr=[i for i,x in enumerate(IT) if x['p']=='train']; k=int(n*.5); return [int(v) for v in rng.permutation(np.concatenate([np.resize(rng.permutation(tr),n-k),-1-np.resize(np.arange(NC),k)]))]
AMP=os.environ.get('AMP','1')=='1'
if __name__=='__main__':
    EP,PER,BS=int(sys.argv[1]),int(sys.argv[2]),16; out=sys.argv[3]; torch.manual_seed(0); random.seed(0); torch.set_num_threads(4)
    m=make(); m.load_state_dict(torch.load('runs/bn3.pt',map_location='cpu')['ema']); m=m.to(memory_format=torch.channels_last); m.head.use_l1=False; bce=MaskBCE(); m.head.bcewithlog_loss=bce; gl=m.head.get_losses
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
            lr=8e-4*min(1,(it+1)/200)*(.04+.96*.5*(1+math.cos(math.pi*it/T))); [g.__setitem__('lr',lr) for g in opt.param_groups]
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
