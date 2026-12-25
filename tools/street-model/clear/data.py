import sys,glob,json,os,cv2,numpy as np; sys.path.insert(0,'/root/depth'); from dhlab import *
cv2.setNumThreads(1)
TH=np.array([1.0,1.4,1.8,2.3,3.0,4.0,5.0,7.0],np.float32); NCOL=16
KP=(1.0,.755,.5,.5)          # খাড়া ৩:৪ ফোন: পাশে ৫৩°, উপর-নিচে ৬৭°
def dmap(Z,K,pl,ok=None,band=(.22,2.0)):   # প্রতি পিক্সেলে বাধার দূরত্ব (বাধা না হলে ৯৯)
    h,w=Z.shape; R=rays(h,w,K); g=np.isfinite(Z)&(Z>.25); g=g if ok is None else g&ok; P=R*np.where(g,Z,0)[...,None]; N,H=pl[0],pl[1]; ht=H-P@N; D=P[...,2]*N[1]-P[...,1]*N[2]
    m=g&(ht>np.maximum(band[0],.035*Z+.12))&(ht<band[1]); return np.where(m,D,99.).astype(np.float32)
def build(kind,part=0,n=1):
    out=[]
    if kind=='dh':
        I=json.load(open('/root/train/items.json'))['items']
        for f in sorted(glob.glob('/root/depth/dh/*.npz'))[part::n]:
            i=int(os.path.basename(f)[:-4]); 
            try: q=np.load(f); d=q['d'].astype(np.float32); W,H=q['wh']
            except Exception: continue
            r0=1.0 if (W==H) else None; K=KP if W<=H else (.755,1.0,.5,.5)   # ৬৪০×৬৪০ ছবিগুলো খাড়া ছবি চেপে বানানো
            r=rel2z(d,K)
            if r is None or r[1][2]<.35: continue
            im=cv2.imread(I[i]['f']); ok=cv2.resize((im.max(2)>14).astype(np.uint8),(d.shape[1],d.shape[0]),interpolation=cv2.INTER_AREA)>0; ok=cv2.erode(ok.astype(np.uint8),np.ones((5,5)))>0 if W==H else np.ones_like(ok)
            D=dmap(r[0],K,r[1],ok); out.append((I[i]['f'],cv2.resize(im,(384,512) if W<=H else (512,384),interpolation=cv2.INTER_AREA),cv2.resize(D,(96,128) if W<=H else (128,96),interpolation=cv2.INTER_NEAREST).astype(np.float16),np.array(K,np.float32),I[i]['p']=='test'))
    else:
        S=json.load(open('/root/depth/sessions.json')); te={s.split('/')[-2] for s in S[::9]}
        for f in sorted(glob.glob('/root/depth/sanpo/*_h_*.jpg'))[part::n]:
            z=np.load(f[:-3]+'npz'); Z=z['z'].astype(np.float32); K=tuple(z['k']); R=rays(*Z.shape,K); ok=np.isfinite(Z)&(Z>.25); P=R*np.where(ok,Z,0)[...,None]; pl=plane(P,ok,np.random.default_rng(0)); 
            if pl is None or pl[2]<.3: continue
            # পাশের বাড়তি অংশ বাদ: ৭৮° চওড়া থেকে ৬৬°
            D=dmap(Z,K,pl); I=cv2.imread(f); out.append((f,I,cv2.resize(D,(228,128),interpolation=cv2.INTER_NEAREST).astype(np.float16),np.array(K,np.float32),os.path.basename(f)[:-13] in te))
    return out
def label(D,nmin=.010):     # D: কাটা অংশের দূরত্ব-ছবি → ১৬ কলামে সবচেয়ে কাছের বাধা
    h,w=D.shape; e=(np.arange(NCOL+1)*w/NCOL).round().astype(int); o=np.empty(NCOL,np.float32)
    for k in range(NCOL):
        v=D[:,e[k]:max(e[k]+1,e[k+1])].ravel(); n=max(2,int(nmin*len(v))); o[k]=np.partition(v,n)[n]
    return o
def sample(it,rng,train=True,size=(352,256)):
    f,I,D,K,_=it; h,w=I.shape[:2]; fx,fy=K[0],K[1]; s=1.0
    # জানালা: phone fx=1.0, fy=.755 (ভাগ হিসেবে)। s = কতটা বড় করে দেখা
    if train:
        r=rng.random(); s=rng.uniform(1,1.35) if r<.65 else rng.uniform(1.35,1.9) if r<.85 else rng.uniform(1.9,3.2)
    cw=fx/(KP[0]*s); ch=fy/(KP[1]*s)       # মূল ছবির কত ভাগ
    if cw>1: k=cw; 
    m=max(cw/1.0,1.0); 
    if m>1: s*=m; cw/=m; ch/=m
    pad=0.
    if ch>1: pad=1-1/ch if (not train or rng.random()<.6) else 0.
    if ch>1 and not pad: s*=ch; cw/=ch; ch=1.
    ch=min(ch,1.)
    x0=rng.uniform(0,1-cw) if train else (1-cw)/2; y0=(rng.uniform(0,1-ch) if train else (1-ch)*.5)
    if train and s>1.6:      # কাছের জিনিসের উপর জানালা
        q=np.argwhere(D<6)
        if len(q): y,x=q[rng.integers(len(q))]; x0=np.clip((x+.5)/D.shape[1]-cw/2,0,1-cw); y0=np.clip((y+.5)/D.shape[0]-ch*rng.uniform(.35,.65),0,1-ch)
    a,b,c,d=int(x0*w),int(y0*h),max(8,int(cw*w)),max(8,int(ch*h)); J=I[b:b+d,a:a+c]; H0,W0=size; ph=int(round(pad*H0)); J=cv2.resize(J,(W0,H0-ph),interpolation=cv2.INTER_AREA if J.shape[0]>H0 else cv2.INTER_LINEAR)
    if ph: J=np.vstack([np.full((ph,W0,3),J[:4].mean((0,1)) if rng.random()<.7 else rng.integers(0,255,3),np.uint8),J])
    dh,dw=D.shape; E=D[int(y0*dh):max(int(y0*dh)+4,int((y0+ch)*dh)),int(x0*dw):max(int(x0*dw)+NCOL,int((x0+cw)*dw))].astype(np.float32); o=label(E)/s
    if train:
        if rng.random()<.5: J=J[:,::-1]; o=o[::-1]
        J=J.astype(np.float32)*rng.uniform(.55,1.35)*rng.uniform(.88,1.12,3)+rng.uniform(-18,18); 
        if rng.random()<.35: k=int(rng.integers(3,9)); M=np.zeros((k,k),np.float32); M[k//2]=1/k; J=cv2.filter2D(np.ascontiguousarray(J),-1,M if rng.random()<.5 else M.T)
        J=np.clip(J,0,255).astype(np.uint8)
    return np.ascontiguousarray(J),np.ascontiguousarray(o)
if __name__=='__main__':
    import pickle; k,p,n=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); o=build(k,p,n); pickle.dump(o,open(f'/root/depth/{k}{p}.pkl','wb'),4); print(k,p,len(o),sum(x[4] for x in o))
