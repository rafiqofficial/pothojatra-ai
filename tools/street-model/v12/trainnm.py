# গাড়ির নাম চেনার ছোট মডেল (MobileNetV3-small, timm, ImageNet ওজন থেকে): trainnm.py <out> <epochs> [size]
import sys,json,time,math,random,numpy as np,cv2,torch,torch.nn as nn,torch.nn.functional as F,timm; from concurrent.futures import ThreadPoolExecutor
cv2.setNumThreads(1); torch.set_num_threads(4); D=json.load(open('/root/v12/crops.json')); CL=D['cl']; I=D['items']; S=int(sys.argv[3]) if len(sys.argv)>3 else 128; EP=int(sys.argv[2]); random.seed(0); np.random.seed(0); torch.manual_seed(0)
with ThreadPoolExecutor(4) as ex: X=list(ex.map(lambda r:cv2.imread('/root/v12/crops/'+r[0]),I,chunksize=64))
y=np.array([r[1] for r in I]); te=np.array([r[2]=='test' for r in I]); tr=np.where(~te)[0]; tv=np.where(te)[0]; print(len(tr),len(tv),flush=True)
M=np.array([.485,.456,.406],np.float32)*255; SD=np.array([.229,.224,.225],np.float32)*255
def aug(im,g):
    h=176; z=g.uniform(.72,1.0); n=int(h*z); ar=math.exp(g.uniform(-.12,.12)); w1=min(h,int(n*ar)); h1=min(h,int(n/ar)); x=g.integers(0,h-w1+1); yy=g.integers(0,h-h1+1); c=im[yy:yy+h1,x:x+w1]
    if g.random()<.5: c=c[:,::-1]
    if g.random()<.35: k=int(g.integers(26,90)); c=cv2.resize(c,(k,k),interpolation=cv2.INTER_AREA)      # দূরের/ছোট
    c=cv2.resize(c,(S,S),interpolation=cv2.INTER_LINEAR).astype(np.float32)
    if g.random()<.3:   # নড়াচড়ার ঝাপসা
        k=int(g.integers(3,9)); K=np.zeros((k,k),np.float32); a=g.uniform(0,math.pi)
        for t in np.linspace(-k/2,k/2,2*k): K[int(np.clip(k/2+t*math.sin(a),0,k-1)),int(np.clip(k/2+t*math.cos(a),0,k-1))]=1
        c=cv2.filter2D(c,-1,K/K.sum())
    if g.random()<.25: c=255*(c/255)**g.uniform(1.3,2.6)*g.uniform(.35,.8)+g.normal(0,g.uniform(2,11),c.shape)   # রাত
    else: c=c*g.uniform(.65,1.3)+g.uniform(-22,22)
    if g.random()<.25: m=c.mean(2,keepdims=True); c=m+(c-m)*g.uniform(0,1.5)
    c=c*g.uniform(.9,1.1,3)
    if g.random()<.3:   # সামনে কিছু এসে আংশিক ঢাকা
        a,b=g.integers(0,S,2); q=int(g.integers(S//6,S//2)); c[a:a+q,b:b+q]=g.uniform(0,255,3)
    return ((np.clip(c,0,255)[:,:,::-1]-M)/SD).transpose(2,0,1).astype(np.float32)
def plain(im,night=False,g=None):
    c=cv2.resize(im[12:164,12:164],(S,S),interpolation=cv2.INTER_AREA).astype(np.float32)
    if night: c=255*(c/255)**1.8*.55+g.normal(0,7,c.shape)
    return ((np.clip(c,0,255)[:,:,::-1]-M)/SD).transpose(2,0,1).astype(np.float32)
net=timm.create_model('mobilenetv3_small_100',pretrained=False); sd=torch.load('/root/v12/mnv3s.pth',map_location='cpu'); net.load_state_dict(sd); net.reset_classifier(0) if False else None
class Net(nn.Module):
    def __init__(s,b,n): super().__init__(); s.b=b; s.h=nn.Linear(1024,n); s.d=nn.Dropout(.2)
    def forward(s,x): f=s.b.forward_features(x); f=s.b.forward_head(f,pre_logits=True); return s.h(s.d(f))
m=Net(net,len(CL)); ema={k:v.detach().clone() for k,v in m.state_dict().items()}
cnt=np.bincount(y[tr],minlength=len(CL)); p=1/np.sqrt(cnt[y[tr]]); p[y[tr]==CL.index('auto')]*=1.3; p/=p.sum(); NB=len(tr)//64; B=64; TOT=NB*EP
opt=torch.optim.AdamW([dict(params=[q for q in m.parameters() if q.ndim>1],weight_decay=.03),dict(params=[q for q in m.parameters() if q.ndim<2],weight_decay=0)],lr=1e-3); pool=ThreadPoolExecutor(4); it=0; t0=time.time()
def ev(w):
    sv={k:v.clone() for k,v in m.state_dict().items()}; m.load_state_dict(w); m.eval(); out={}
    for nm in('day','night'):
        g=np.random.default_rng(0); P=[]
        with torch.inference_mode():
            for i in range(0,len(tv),256): P.append(m(torch.from_numpy(np.stack([plain(X[j],nm=='night',g) for j in tv[i:i+256]]))).argmax(1).numpy())
        P=np.concatenate(P); C=np.zeros((len(CL),)*2,int); np.add.at(C,(y[tv],P),1); out[nm]=C
    m.load_state_dict(sv); m.train(); return out
for e in range(EP):
    m.train(); o=np.random.choice(tr,NB*B,p=p); fu=[]
    mk=lambda q,s:np.stack([aug(X[j],np.random.default_rng(s+k)) for k,j in enumerate(q)])
    for i in range(NB+6):
        if i<NB: fu.append((o[i*B:i*B+B],pool.submit(mk,o[i*B:i*B+B],e*10**7+i*B)))
        if i<6: continue
        q,f=fu.pop(0); lr=1e-3*(min(1,it/200))*(.5+.5*math.cos(math.pi*it/TOT))+1e-6
        for gp in opt.param_groups: gp['lr']=lr
        l=F.cross_entropy(m(torch.from_numpy(f.result())),torch.from_numpy(y[q]),label_smoothing=.08); opt.zero_grad(); l.backward(); opt.step(); it+=1; k=min(.998,(1+it)/(10+it))
        for a,b in m.state_dict().items(): ema[a].mul_(k).add_(b,alpha=1-k) if b.dtype.is_floating_point else ema[a].copy_(b)
        if it%100==0: print(e,it,TOT,round(l.item(),3),round(time.time()-t0),flush=True)
    R=ev(ema); torch.save(dict(ema=ema,cl=CL,S=S),sys.argv[1])
    for nm,C in R.items(): print('ep',e,nm,'acc',round(C.trace()/C.sum(),4),{c:round(C[i,i]/max(1,C[i].sum()),3) for i,c in enumerate(CL)},flush=True)
    json.dump({k:v.tolist() for k,v in R.items()},open(sys.argv[1]+'.json','w'))
