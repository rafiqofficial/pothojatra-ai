# নোটের দ্বিতীয় মত: কাছ থেকে কাটা চৌকো ছবিতে কোন নোট, নাকি নোটই নয়। trainnt.py <out> <iters> [size]
import sys,json,time,math,random,numpy as np,cv2,torch,torch.nn as nn,torch.nn.functional as F,timm; from concurrent.futures import ProcessPoolExecutor
cv2.setNumThreads(1); S=int(sys.argv[3]) if len(sys.argv)>3 else 160; R='/root/train/'
Z=json.load(open(R+'bnitems.json')); CL=Z['cl']+['none']; IT=Z['items']; IM=np.load(R+'bn448.npy',mmap_mode='r'); SC=np.load(R+'scan.npy',mmap_mode='r'); SJ=json.load(open(R+'scan.json')); NI=np.load(R+'img448.npy',mmap_mode='r'); NN=len(NI)
M=np.array([.485,.456,.406],np.float32)*255; SD=np.array([.229,.224,.225],np.float32)*255
SRC={p:[[] for _ in range(9)] for p in('train','test')}
for n,i in enumerate(IT): SRC[i['p']][i['b'][0][0]].append(('b'+i['s'],n))
for n,x in enumerate(SJ): SRC[x[1]][x[0]].append(('s',n))
def patch(k,n,g):
    if k=='s': return np.asarray(SC[n])
    c,x0,y0,x1,y1=IT[n]['b'][0]; w,h=IT[n]['wh']; m=g.uniform(-.02,.04); dx,dy=(x1-x0)*m,(y1-y0)*m; a=np.asarray(IM[n])[int(max(0,y0-dy)*448):int(min(1,y1+dy)*448)+1,int(max(0,x0-dx)*448):int(min(1,x1+dx)*448)+1]; r=(x1-x0)*w/max(1e-6,(y1-y0)*h); L=300
    return cv2.resize(a,(L,max(8,int(L/r))) if r>1 else (max(8,int(L*r)),L),interpolation=cv2.INTER_AREA)
def bgr(g):
    a=np.asarray(NI[int(g.integers(NN))]); q=int(g.uniform(.25,1)*448); x,y=g.integers(0,449-q,2); return cv2.resize(a[y:y+q,x:x+q],(S,S),interpolation=cv2.INTER_AREA)
def make(part,c,g,hard=True):
    bg=bgr(g)
    if c==9:
        if g.random()<.35: bg=cv2.GaussianBlur(np.uint8(np.clip(bg*.25+g.uniform(0,255,3)*.75,0,255)),(0,0),2)   # একরঙা কাগজ, কাপড়, হাতের তালু
        im=bg.astype(np.float32)
    else:
        L=SRC[part][c]; ks=sorted({k for k,_ in L}); k=ks[int(g.choice(len(ks),p=[(.2 if q=='s' else 1)/sum(.2 if z=='s' else 1 for z in ks) for q in ks]))]; L=[x for x in L if x[0]==k]; a=patch(*L[int(g.integers(len(L)))],g)
        if g.random()<.35:      # ভাঁজ: লম্বা দিকের একটা অংশ
            f=g.uniform(.45,.8); h,w=a.shape[:2]
            if w>=h: q=int(w*f); x=0 if g.random()<.45 else w-q if g.random()<.8 else int(g.integers(0,w-q+1)); a=a[:,x:x+q]
            else: q=int(h*f); y=0 if g.random()<.45 else h-q if g.random()<.8 else int(g.integers(0,h-q+1)); a=a[y:y+q]
        h,w=a.shape[:2]; k=S*g.uniform(.66,1.12)/max(h,w); ang=math.radians(g.normal(0,11)+90*int(g.choice(4,p=[.5,.15,.2,.15]))); ca,sa=math.cos(ang)*k,math.sin(ang)*k; P=np.float32([[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]]); Q=P@np.float32([[ca,sa],[-sa,ca]])
        Q=Q+g.normal(0,.035*S,(4,2)).astype(np.float32)+np.float32([S/2,S/2])+g.normal(0,.05*S,2).astype(np.float32); H=cv2.getPerspectiveTransform(np.float32([[0,0],[w,0],[w,h],[0,h]]),np.float32(Q)); big=k<.7
        if big: f=max(.34,k); a=cv2.resize(a,None,fx=f,fy=f,interpolation=cv2.INTER_AREA); H=cv2.getPerspectiveTransform(np.float32([[0,0],[a.shape[1],0],[a.shape[1],a.shape[0]],[0,a.shape[0]]]),np.float32(Q))
        o=cv2.warpPerspective(a,H,(S,S),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT); mk=cv2.warpPerspective(np.full(a.shape[:2],255,np.uint8),H,(S,S))[...,None]/255.; im=(bg*(1-mk)+o*mk).astype(np.float32)
    if g.random()<.5:           # আঙুল
        for _ in range(int(g.integers(1,4))):
            col=np.array([[120,150,200],[90,120,175],[60,85,135],[45,62,100]][int(g.integers(4))],float)*g.uniform(.8,1.15); cx,cy=(g.uniform(0,S),g.choice([.08,.92])*S) if g.random()<.5 else (g.choice([.08,.92])*S,g.uniform(0,S)); m=np.zeros((S,S),np.float32); cv2.ellipse(m,(int(cx),int(cy)),(int(S*g.uniform(.05,.1)),int(S*g.uniform(.12,.28))),float(g.uniform(0,180)),0,360,1.,-1); m=cv2.GaussianBlur(m,(0,0),1.2)[...,None]; im=im*(1-m)+col*m
    if hard:
        if g.random()<.25:      # চকচকে আলো
            m=np.zeros((S,S),np.float32); cv2.ellipse(m,(int(g.uniform(0,S)),int(g.uniform(0,S))),(int(S*g.uniform(.1,.3)),int(S*g.uniform(.05,.2))),float(g.uniform(0,180)),0,360,1.,-1); m=cv2.GaussianBlur(m,(0,0),S*.05)[...,None]*g.uniform(.4,.9); im=im*(1-m)+255*m
        if g.random()<.4:
            k=int(g.integers(3,8)); K=np.zeros((k,k),np.float32); a=g.uniform(0,math.pi)
            for t in np.linspace(-k/2,k/2,2*k): K[int(np.clip(k/2+t*math.sin(a),0,k-1)),int(np.clip(k/2+t*math.cos(a),0,k-1))]=1
            im=cv2.filter2D(im,-1,K/K.sum())
        if g.random()<.2: q=int(S*g.uniform(.4,.8)); im=cv2.resize(cv2.resize(im,(q,q),interpolation=cv2.INTER_AREA),(S,S))
        im=im*g.normal(1,.09,3)       # বাতির রং: রঙের উপর একা ভরসা নয়
        if g.random()<.3: m=im.mean(2,keepdims=True); im=m+(im-m)*g.uniform(.25,1.3)
        if g.random()<.3: im=255*(np.clip(im,0,255)/255)**g.uniform(1.2,2.2)*g.uniform(.5,.9)+g.normal(0,g.uniform(2,9),im.shape)
        else: im=im*g.uniform(.7,1.25)+g.uniform(-20,20)
    return ((np.clip(im,0,255)[:,:,::-1]-M)/SD).transpose(2,0,1).astype(np.float32)
def batch(a): part,cs,s,hard=a; return np.stack([make(part,int(c),np.random.default_rng(s+k),hard) for k,c in enumerate(cs)])
class Net(nn.Module):
    def __init__(s,b,n): super().__init__(); s.b=b; s.h=nn.Linear(1024,n); s.d=nn.Dropout(.2)
    def forward(s,x): f=s.b.forward_features(x); f=s.b.forward_head(f,pre_logits=True); return s.h(s.d(f))
if __name__=='__main__':
    out,N=sys.argv[1],int(sys.argv[2]); torch.set_num_threads(3); torch.manual_seed(0); rng=np.random.default_rng(0); net=timm.create_model('mobilenetv3_small_100',pretrained=False); net.load_state_dict(torch.load('/root/v12/mnv3s.pth',map_location='cpu')); m=Net(net,10); ema={k:v.detach().clone() for k,v in m.state_dict().items()}; B=48
    opt=torch.optim.AdamW([dict(params=[q for q in m.parameters() if q.ndim>1],weight_decay=.03),dict(params=[q for q in m.parameters() if q.ndim<2],weight_decay=0)],lr=1e-3); w=np.array([1,1,1.5,1,1.5,1.2,1,1,1,1.8]); w/=w.sum(); t0=time.time()
    with ProcessPoolExecutor(4) as ex:
        tc=np.repeat(np.arange(10),40); TX=np.concatenate(list(ex.map(batch,[('test',tc[i::16],10**9+i*1000,True) for i in range(16)]))); TY=np.concatenate([tc[i::16] for i in range(16)]); fu=[]
        def ev():
            sv={k:v.clone() for k,v in m.state_dict().items()}; m.load_state_dict(ema); m.eval()
            with torch.inference_mode(): P=torch.cat([m(torch.from_numpy(TX[i:i+100])).softmax(1) for i in range(0,len(TX),100)]).numpy()
            m.load_state_dict(sv); m.train(); p=P.argmax(1); C=np.zeros((10,10),int); np.add.at(C,(TY,p),1); q=P.max(1)>.8; return C,(p==TY).mean(),((p!=TY)&q&(p<9)).sum(),q.mean()
        m.train()
        for it in range(N+8):
            if it<N: cs=rng.choice(10,B,p=w); fu.append((cs,ex.submit(batch,('train',cs,it*1000+7,True))))
            if it<8: continue
            cs,f=fu.pop(0); j=it-8; lr=1e-3*min(1,(j+1)/200)*(.5+.5*math.cos(math.pi*j/N))+1e-6
            for gp in opt.param_groups: gp['lr']=lr
            l=F.cross_entropy(m(torch.from_numpy(f.result())),torch.from_numpy(cs),label_smoothing=.05); opt.zero_grad(); l.backward(); opt.step(); k=min(.998,(1+j)/(10+j))
            for a,b in m.state_dict().items(): ema[a].mul_(k).add_(b,alpha=1-k) if b.dtype.is_floating_point else ema[a].copy_(b)
            if (j+1)%100==0: print(j+1,N,round(l.item(),3),round(time.time()-t0),flush=True)
            if (j+1)%500==0 or j+1==N: C,a,wr,q=ev(); torch.save(dict(ema=ema,cl=CL,S=S),out); print('test',round(a,4),'sure-wrong',int(wr),'sure',round(q,3),C.tolist(),flush=True)
    print('done',flush=True)
