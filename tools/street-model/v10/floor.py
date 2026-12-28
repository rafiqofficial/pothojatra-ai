"""খোলা মাটি: প্রতিটি শেখানো ছবির জন্য কোথায় হাঁটার মাটি দেখা যায় (১), কোথায় যায় না (০), অজানা (২)। floor.py → fl.pkl {ফাইল: মুখোশ}"""
import sys; sys.path[:0]=['/root/depth','/root/v10/scripts']; import data as D; from data import *; from geom import plane; import pickle
def gmask(Z,K,pl,ok=None):
    h,w=Z.shape; R=rays(h,w,K); g=np.isfinite(Z)&(Z>.25); g=g if ok is None else g&ok; P=R*np.where(g,Z,0)[...,None]; ht=pl[1]-P@pl[0]; m=np.zeros((h,w),np.uint8); q=g&(ht<=np.maximum(.22,.035*Z+.12)); m[q&(ht>-.6)&(Z<10)]=1; m[q&(Z>=10)]=2; m[~g]=2; return m
def sample2(it,M,rng,train=True,size=(352,256)):      # data.sample-এর মতোই, সাথে ২২×১৬ মাটির ছক (−১ = অজানা)
    f,I,D_,K=it[:4]; h,w=I.shape[:2]; fx,fy=K[0],K[1]; s=1.0
    if train: r=rng.random(); s=rng.uniform(1,1.35) if r<.72 else rng.uniform(1.35,1.9) if r<.9 else rng.uniform(1.9,3.2)
    cw=fx/(KP[0]*s); ch=fy/(KP[1]*s); m=max(cw,1.0)
    if m>1: s*=m; cw/=m; ch/=m
    pad=0.
    if ch>1: pad=1-1/ch if (not train or rng.random()<.6) else 0.
    if ch>1 and not pad: s*=ch; cw/=ch; ch=1.
    ch=min(ch,1.); x0=rng.uniform(0,1-cw) if train else (1-cw)/2; y0=(rng.uniform(0,1-ch) if train else (1-ch)*.5)
    if train and s>1.6:
        q=np.argwhere(D_<6)
        if len(q): y,x=q[rng.integers(len(q))]; x0=np.clip((x+.5)/D_.shape[1]-cw/2,0,1-cw); y0=np.clip((y+.5)/D_.shape[0]-ch*rng.uniform(.35,.65),0,1-ch)
    a,b,c,d=int(x0*w),int(y0*h),max(8,int(cw*w)),max(8,int(ch*h)); J=I[b:b+d,a:a+c]; H0,W0=size; ph=int(round(pad*H0)); J=cv2.resize(J,(W0,H0-ph),interpolation=cv2.INTER_AREA if J.shape[0]>H0 else cv2.INTER_LINEAR)
    if ph: J=np.vstack([np.full((ph,W0,3),J[:4].mean((0,1)) if rng.random()<.7 else rng.integers(0,255,3),np.uint8),J])
    dh,dw=D_.shape; cut=(slice(int(y0*dh),max(int(y0*dh)+4,int((y0+ch)*dh))),slice(int(x0*dw),max(int(x0*dw)+NCOL,int((x0+cw)*dw)))); o=label(D_[cut].astype(np.float32))/s; fl=np.full((22,16),-1.,np.float32)
    if M is not None:
        k=round(ph/16); e=M[cut]; g=cv2.resize((e==1).astype(np.float32),(16,22-k),interpolation=cv2.INTER_AREA); u=cv2.resize((e==2).astype(np.float32),(16,22-k),interpolation=cv2.INTER_AREA); t=np.where(g>.6,1.,np.where(g<.12,0.,-1.)); t[u>.3]=-1; fl[k:]=t
    if train:
        if rng.random()<.5: J=J[:,::-1]; o=o[::-1]; fl=fl[:,::-1]
        J=J.astype(np.float32)*rng.uniform(.55,1.35)*rng.uniform(.88,1.12,3)+rng.uniform(-18,18)
        if rng.random()<.35: k=int(rng.integers(3,9)); Q=np.zeros((k,k),np.float32); Q[k//2]=1/k; J=cv2.filter2D(np.ascontiguousarray(J),-1,Q if rng.random()<.5 else Q.T)
        J=np.clip(J,0,255).astype(np.uint8)
    return np.ascontiguousarray(J),np.ascontiguousarray(o),np.ascontiguousarray(fl)
if __name__=='__main__':
    R={}; small=lambda m,W,H: cv2.resize(m,(W,H),interpolation=cv2.INTER_NEAREST)
    I=json.load(open('/root/train/items.json'))['items']; T={x[0] for f in glob.glob('/root/depth/dh*.pkl') for x in pickle.load(open(f,'rb'))}
    for f in sorted(glob.glob('/root/depth/dh/*.npz')):
        i=int(os.path.basename(f)[:-4])
        if I[i]['f'] not in T: continue
        q=np.load(f); d=q['d'].astype(np.float32); W,H=q['wh']; K=KP if W<=H else (.755,1.0,.5,.5); r=rel2z(d,K)
        if r: R[I[i]['f']]=small(gmask(r[0],K,r[1]),*((96,128) if W<=H else (128,96)))
    n1=len(R)
    for x in json.load(open('/root/v10/pick.json'))+json.load(open('/root/v10/pick2.json')):
        p='/root/v10/d/'+os.path.basename(x['f'])[:-4]+'.npz'
        if not os.path.exists(p): continue
        z=np.load(p); d=z['d'].astype(np.float32); W,H=map(int,z['wh']); a=W/H; K=(1.0,1.0*a,.5,.5) if W<=H else (1.0/a,1.0,.5,.5) if a<2 else None
        if K is None: continue
        r=rel2z(d,K)
        if r is None or r[1][2]<.35: continue
        s2=128/max(H,W); R[x['f']]=small(gmask(r[0],K,r[1]),max(16,round(W*s2)),max(16,round(H*s2)))
    n2=len(R)
    for f in sorted(glob.glob('/root/depth/sanpo/*_h_*.jpg')):
        z=np.load(f[:-3]+'npz'); Z=z['z'].astype(np.float32); K=tuple(z['k']); R_=rays(*Z.shape,K); ok=np.isfinite(Z)&(Z>.25); pl=plane(R_*np.where(ok,Z,0)[...,None],ok,np.random.default_rng(0))
        if pl is None or pl[2]<.3: continue
        R[f]=small(gmask(Z,K,pl),228,128)
    pickle.dump(R,open('/root/v10/fl.pkl','wb'),4); print(n1,n2,len(R))
