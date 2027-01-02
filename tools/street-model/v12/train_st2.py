# পথ জুড়ে ধাপ বা কিনারা: আলাদা ছোট মডেল, শুরু থেকে শেষ পর্যন্ত শেখানো (MobileNetV3-small, timm, ImageNet ওজন থেকে)। train_st2.py <iters> <out>
# উত্তর ২২×১৬ ঘরে: [পথ জুড়ে ধাপ, ওঠা, নামা, যেকোনো কিনারা (শুধু শেখানোর সুবিধায়)]
import sys; A=sys.argv[:]; sys.argv=['x']; sys.path[:0]=['/root/v12']; import os,time,copy,torch,torch.nn as nn,torch.nn.functional as F,torch.utils.data as tud,timm
import step_data as sd; from step_data import *; cv2.setNumThreads(0)
M0=np.array([123.675,116.28,103.53],np.float32)[:,None,None]; S0=np.array([58.395,57.12,57.375],np.float32)[:,None,None]
def norm(c): return (c[::-1]-M0)/S0            # BGR ০–২৫৫ → মডেলের ইনপুট
POS=[x for x in sd.ITEMS if x['src']=='sanpo']; NEG=[x for x in sd.ITEMS if x['src']!='sanpo']; HARD=[]
for x in json.load(open('/root/v12/hard.json')): HARD.append(dict(f=x[0],m=None,p=x[1],src=x[2],ar=x[3],b=x[4]))
def view2(x,aug,rng=random):
    if x.get('ar'):                            # গাড়ির ছবি: আসল অনুপাতে ফিরিয়ে সবচেয়ে বড় গাড়িটার চারপাশ
        im=cv2.imread(x['f']); im=cv2.resize(im,(int(448*x['ar']**.5),int(448/x['ar']**.5))); h,w=im.shape[:2]; x0,y0,x1,y1=x['b']; r=rng if aug else random.Random(x['f']); bh=(y1-y0)*h; wh=min(h,max(60,bh/r.uniform(.35,1.05))); ww=min(w,wh*W/H); wh=ww*H/W
        cx=(x0+x1)/2*w+r.uniform(-.25,.25)*ww; cy=(y0+y1)/2*h-r.uniform(-.1,.15)*wh; X=min(max(0,cx-ww/2),w-ww); Y=min(max(0,cy-wh/2),h-wh); q='/dev/shm/_v%d.bmp'%os.getpid(); cv2.imwrite(q,im[int(Y):int(Y+wh)+1,int(X):int(X+ww)+1]); x=dict(f=q,m=None); c,T,k=view(x,aug)
    else: c,T,k=view(x,aug)
    Z=np.zeros((4,22,16),np.float32); Z[3]=T[0]
    if x['m']: Z[0],Z[1],Z[2]=LAST['x'],T[1],T[2]
    return c,Z,k
LAST={}; _k=sd.kind
def kind2(m):                                  # view()-এর ভেতরে ডাকা হয়: সেখান থেকেই পথ জোড়া ঘরগুলো
    k,b=_k(m); q=cv2.resize((m==2).astype(np.float32),(16,22),interpolation=cv2.INTER_AREA); on=np.where(q>.1,1,np.where(q>.015,-1,0)).astype(np.float32); X=np.zeros((22,16),np.float32)
    if k!='none':
        r=slice(max(0,b[0]//16-1),b[1]//16+2); X[r]=on[r]; o=on.copy(); o[r]=0; X[o!=0]=-1
    elif (m[:,80:176]==2)[120:].any(0).mean()>=.4: X[on!=0]=-1
    X[cv2.resize((m==255).astype(np.float32),(16,22),interpolation=cv2.INTER_AREA)>.5]=-1; LAST['x']=X; return k,b
sd.kind=kind2
cb=lambda i,o,k=1,g=1: nn.Sequential(nn.Conv2d(i,o,k,1,k//2,groups=g,bias=False),nn.BatchNorm2d(o),nn.Hardswish())
class StepNet(nn.Module):
    def __init__(s,pre=True,c=72):
        super().__init__(); b=timm.create_model('mobilenetv3_small_100',pretrained=False)
        if pre: b.load_state_dict(torch.load('/root/v12/mnv3s.pth',map_location='cpu'))
        s.stem,s.bn1,s.blocks=b.conv_stem,b.bn1,nn.ModuleList(list(b.blocks)[:5])
        s.a=cb(16,24); s.b=cb(24,32); s.c=cb(48,48); s.d=cb(96,48); s.m=cb(152,c); s.r=nn.ModuleList([nn.Sequential(cb(c,c,5,c),cb(c,c)) for _ in range(3)]); s.t=nn.Conv2d(c,4,1); nn.init.constant_(s.t.bias,-3.)
    def forward(s,x):
        x=s.bn1(s.stem(x)); f=[]
        for i,k in enumerate(s.blocks):
            x=k(x)
            if i in(0,1,3,4): f.append(x)
        y=s.m(torch.cat([F.avg_pool2d(s.a(f[0]),4),F.avg_pool2d(s.b(f[1]),2),s.c(f[2]),F.interpolate(s.d(f[3]),scale_factor=2,mode='nearest')],1))
        for r in s.r: y=y+r(y)
        return s.t(y)
class DS(tud.Dataset):
    def __init__(s,I): s.i=I
    def __len__(s): return len(s.i)
    def __getitem__(s,k):
        x=s.i[k]
        for _ in range(8):
            c,T,kd=view2(x,True)
            if kd!='none' or random.random()<.3 or not x['m'] or x['src']=='syn': break
        return torch.from_numpy(np.ascontiguousarray(norm(c),np.float32)),torch.from_numpy(T)
def loss(z,T):
    ok=(T>=0).float(); t=T.clamp(min=0); l=F.binary_cross_entropy_with_logits(z,t,reduction='none'); pos=ok*t; neg=ok*(1-t)
    lp=(l*pos).sum((2,3))/pos.sum((2,3)).clamp(min=4); n=l*neg; ln=n.sum((2,3))/neg.sum((2,3)).clamp(min=40)*2+n.flatten(2).topk(10,2).values.mean(2)*.35; w=torch.tensor([1.5,.6,.6,.5]); return (lp*w).sum()/len(z),(ln*w).sum()/len(z)
if __name__=='__main__':
    N,out=int(A[1]),A[2]; BS=16; torch.manual_seed(0); random.seed(0); torch.set_num_threads(int(os.environ.get('TH','3'))); m=StepNet(); INIT=os.environ.get('INIT'); SYN=[dict(f=f,m=f[:-4]+'.png',p='train',src='syn') for f in sorted(glob.glob('/root/v12/syn/*.jpg'))] if INIT else []; [m.load_state_dict(torch.load(INIT,map_location='cpu'))] if INIT else 0; g=np.random.default_rng(1); pick=lambda L,n:[L[i] for i in g.integers(0,len(L),n)]; tr=lambda L:[x for x in L if x['p']=='train']
    P,Q,K=tr(POS),tr(NEG),tr(HARD); bs={s:[x for x in K if x['src']==s] for s in {x['src'] for x in K}}; print(len(P),len(Q),{s:len(v) for s,v in bs.items()},flush=True); I=[]; ks=sorted(bs)
    sb={c:[x for x in SYN if os.path.basename(x['f'])[0]==c] for c in 'ABC'}
    for _ in range(N): I+=(pick(P,5)+pick(sb['A'],1)+pick(sb['B'],3)+pick(sb['C'],1) if INIT else pick(P,10))+pick(Q,2)+[pick(bs[ks[int(j)]],1)[0] for j in g.integers(0,len(ks),4)]
    LR=float(os.environ.get('LR','1'))
    bb=[p for n,p in m.named_parameters() if n.startswith(('stem','bn1','blocks'))]; hd=[p for n,p in m.named_parameters() if not n.startswith(('stem','bn1','blocks'))]; opt=torch.optim.AdamW([dict(params=bb,lr=6e-4*LR),dict(params=hd,lr=2e-3*LR)],weight_decay=.03); base=[6e-4,2e-3]
    ema=copy.deepcopy(m.state_dict()); t0=time.time(); S=np.zeros(2); dl=tud.DataLoader(DS(I),BS,num_workers=int(os.environ.get('NW','2')),prefetch_factor=4,worker_init_fn=lambda q:random.seed(q+7)); m.train()
    for it,(x,T) in enumerate(dl):
        q=min(1,(it+1)/200)*(.02+.98*.5*(1+math.cos(math.pi*it/N)))
        for pg,l0 in zip(opt.param_groups,base): pg['lr']=l0*q
        lp,ln=loss(m(x),T); opt.zero_grad(); (lp+ln).backward(); torch.nn.utils.clip_grad_norm_(m.parameters(),5.); opt.step(); S+=[float(lp.detach()),float(ln.detach())]; d=min(.996,(1+it)/(10+it))
        with torch.no_grad():
            for k,v in m.state_dict().items(): ema[k].mul_(d).add_(v,alpha=1-d) if v.dtype.is_floating_point else ema[k].copy_(v)
        if (it+1)%100==0: print(it+1,f'{(time.time()-t0)/(it+1):.2f}s/it',(S/100).round(3),flush=True); S[:]=0; torch.save(ema,out)
    torch.save(ema,out); print('done',flush=True)
