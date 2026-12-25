import numpy as np
# Z: গভীরতা (মিটার), K: fx/W, fy/H, cx/W, cy/H. ফেরত: প্রতি কলামে সবচেয়ে কাছের বাধার দূরত্ব (মিটার), মাটি খোলা কতদূর, ক্যামেরার উচ্চতা
NC=16
def rays(h,w,K):
    u=((np.arange(w)+.5)/w-K[2])/K[0]; v=((np.arange(h)+.5)/h-K[3])/K[1]
    return np.stack(np.broadcast_arrays(u[None,:],v[:,None],np.ones((h,w))),-1).astype(np.float32)
def plane(P,ok,rng,hr=(.9,2.1),it=250):
    h,w=ok.shape; lo=np.zeros_like(ok); lo[int(h*.45):]=1; idx=np.argwhere(ok&lo&(P[...,2]<9))
    if len(idx)<150: return None
    Q=P[idx[:,0],idx[:,1]]; Q=Q[rng.choice(len(Q),min(1500,len(Q)),False)]; best=(0,None)
    T=Q[rng.integers(0,len(Q),(it,3))]; n=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]); L=np.linalg.norm(n,axis=1); g=L>1e-4; n=n[g]/L[g][:,None]; T=T[g]
    n*=np.sign(n[:,1:2]); H=(n*T[:,0]).sum(1); k=(n[:,1]>.72)&(np.abs(n[:,0])<.3)&(H>hr[0])&(H<hr[1]); n,H=n[k],H[k]
    if not len(n): return None
    e=np.abs(Q@n.T-H); tol=.04+.015*Q[:,2:3]; c=(e<tol).sum(0); b=int(c.argmax())
    if c[b]<.18*len(Q): return None
    q=Q[(e[:,b]<tol[:,0])]; m=q.mean(0); _,_,V=np.linalg.svd(q-m,full_matrices=False); N=V[2]*np.sign(V[2][1]); H=float(N@m)
    return (N,H,c[b]/len(Q)) if N[1]>.7 and hr[0]*.9<H<hr[1]*1.1 else None
def clear(Z,K,rng=np.random.default_rng(0),x0=0.,x1=1.,nc=NC,band=(.22,2.0),hr=(.9,2.1),pl=None):
    h,w=Z.shape; R=rays(h,w,K); ok=np.isfinite(Z)&(Z>.25); P=R*np.where(ok,Z,0)[...,None]; pl=pl or plane(P,ok,rng,hr); got=pl is not None
    N,H=(pl[0],pl[1]) if got else (np.array([0,.98,.17]),1.5)
    ht=H-P@N; F=np.stack([P[...,0],P[...,2]*N[1]-P[...,1]*N[2]],-1); D=F[...,1]            # সামনের অনুভূমিক দূরত্ব
    tolh=np.maximum(band[0],.035*Z+.12); ob=ok&(ht>tolh)&(ht<band[1])&(D<12); dr=ok&(ht<-np.maximum(.18,.05*Z+.1))&(D<6)
    o=np.full(nc,12.,np.float32); g=np.zeros(nc,np.float32); d=np.full(nc,12.,np.float32); need=max(6,int(.012*h*w/nc))
    c=np.minimum(nc-1,np.maximum(0,(((np.arange(w)+.5)/w-x0)/(x1-x0)*nc).astype(int))); inn=((np.arange(w)+.5)/w>=x0)&((np.arange(w)+.5)/w<x1)
    for k in range(nc):
        m=(c==k)&inn
        if not m.any(): continue
        q=np.sort(D[:,m][ob[:,m]]); 
        if len(q)>=need: o[k]=q[need-1]
        q=D[:,m][ok[:,m]&(np.abs(ht[:,m])<tolh[:,m])]; g[k]=np.percentile(q,95) if len(q)>need else 0
        q=np.sort(D[:,m][dr[:,m]]); 
        if len(q)>=need: d[k]=q[need-1]
    return dict(o=o,g=g,d=d,H=H,N=N,ok=got,inl=pl[2] if got else 0)
