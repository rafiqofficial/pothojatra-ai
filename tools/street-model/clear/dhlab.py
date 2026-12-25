import sys; sys.path.insert(0,'/root/depth'); from geom import *
def rel2z(d,K,H0=1.45,seed=0,y0=.5):
    h,w=d.shape; R=rays(h,w,K); a=int(h*y0); Q=np.stack(np.meshgrid(np.arange(w),np.arange(a,h)),-1).reshape(-1,2); V=d[a:].reshape(-1).astype(np.float32); U=R[Q[:,1],Q[:,0]]; rng=np.random.default_rng(seed)
    g=V>1e-3; V,U=V[g],U[g]
    if len(V)<500: return None
    i=rng.integers(0,len(V),(400,3)); A=U[i]; det=np.abs(np.linalg.det(A)); i,A=i[det>1e-4],A[det>1e-4]
    n=np.linalg.solve(A.astype(np.float64),V[i][...,None].astype(np.float64))[...,0]; s=np.linalg.norm(n,axis=1); k=(n[:,1]/s>.72)&(np.abs(n[:,0]/s)<.3); n=n[k]
    if not len(n): return None
    j=rng.choice(len(V),min(len(V),1500),False); e=np.abs(U[j]@n.T-V[j][:,None])/np.maximum(V[j][:,None],1e-3); c=(e<.05).sum(0); b=c.argmax(); n=n[b]; fr=c[b]/len(j)
    if fr<.2: return None
    s=np.linalg.norm(n); return H0*s/np.maximum(d.astype(np.float32),1e-3),(n/s,H0,fr)
