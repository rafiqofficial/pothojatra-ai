# ধাপ/কিনারা (SANPO) আর খালি ঢাকার রাস্তা → ছবি (3,352,256) + লক্ষ্য (3,22,16): কিনারা, ওঠার ধাপ, নামার ধাপ
import sys; sys.path[:0]=['/root/ground','/root/v10/scripts']; import glob,os,random,math,json,zlib,numpy as np,cv2
W,H=256,352
FILES=sorted(glob.glob('/root/v12/kb/*.jpg')); sid=lambda f:os.path.basename(f).split('_')[0]
ITEMS=[dict(f=f,m=f[:-4]+'.png',p='test' if zlib.crc32(sid(f).encode())%5==0 else 'train',src='sanpo') for f in FILES]
ITEMS+=[dict(f=x['f'],m=None,p=x['p'],src='dsc') for x in json.load(open('/root/v10/pick2.json')) if x['src']=='dsc_clean']
def kind(s):   # s: 352×256 মাস্ক। মাঝের পথ জুড়ে আড়াআড়ি কিনারা? উপরে ফুটপাত = ওঠা, নিচে ফুটপাত = নামা
    c=s[:,80:176]; k=c==2; cols=k[120:].any(0)
    if cols.mean()<.6: return 'none',None
    lo=np.array([np.where(k[:,i])[0].max() if k[:,i].any() else -1 for i in range(96)]); hi=np.array([np.where(k[:,i])[0].min() if k[:,i].any() else 999 for i in range(96)]); g=lo>=0; m=int(np.median(lo[g])); t=int(np.median(hi[g]))
    if np.percentile(lo[g],90)-np.percentile(lo[g],10)>75 or m<176: return 'none',None
    below=c[min(351,m+4):min(352,m+44)]; above=c[max(0,t-34):max(1,t-4)]; f=lambda a,v:np.isin(a,v).mean() if a.size else 0
    rb,sb,ra,sa=f(below,[1,5]),f(below,[3,6,17]),f(above,[1,5]),f(above,[3,6,17])
    return ('up' if sa>.45 and sa>ra and sb<.5 else 'down' if sb>.45 and ra>sa else 'any'),(t,m)
def view(x,aug,rng=random):
    im=cv2.imread(x['f']); h,w=im.shape[:2]; s=math.exp(rng.uniform(math.log(.5),0)) if aug else .9; wh=h*s; ww=wh*W/H*(math.exp(rng.uniform(-.2,.2)) if aug else 1); ww=min(w,ww)
    x0=(rng.uniform(.15,.85)*(w-ww) if aug else (w-ww)/2); y0=(rng.uniform(.3,1)*(h-wh) if aug else h-wh); sx,sy=W/ww,H/wh; M=np.float32([[sx,0,-x0*sx],[0,sy,-y0*sy]])
    if aug and rng.random()<.5: M=np.float32([[-sx,0,W+x0*sx],[0,sy,-y0*sy]])
    if aug: a=math.radians(rng.gauss(0,4)); Rm=np.float32([[math.cos(a),-math.sin(a),0],[math.sin(a),math.cos(a),0],[0,0,1]]); C=np.float32([[1,0,W/2],[0,1,H/2],[0,0,1]]); M=(C@Rm@np.linalg.inv(C)@np.vstack([M,[0,0,1]]))[:2].astype(np.float32)
    c=cv2.warpAffine(im,M,(W,H),flags=cv2.INTER_AREA if sx<.7 else cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE).astype(np.float32); T=np.zeros((3,22,16),np.float32); k='none'
    if x['m']:
        m=cv2.imread(x['m'],0); m=cv2.warpAffine(m,M,(W,H),flags=cv2.INTER_NEAREST,borderValue=255); q=cv2.resize((m==2).astype(np.float32),(16,22),interpolation=cv2.INTER_AREA); T[0]=np.where(q>.1,1,np.where(q>.015,-1,0)); T[0][cv2.resize((m==255).astype(np.float32),(16,22),interpolation=cv2.INTER_AREA)>.5]=-1
        k,b=kind(m)
        if k!='none':
            band=np.zeros((22,16),bool); band[max(0,b[0]//16-1):b[1]//16+2]=1; on=(T[0]==1)&band
            if k=='up': T[1][on]=1
            elif k=='down': T[2][on]=1
            else: T[1][on]=-1; T[2][on]=-1
            for j in(1,2): T[j][(T[0]==-1)&band]=-1
    else: T[0]=-1
    if aug:
        c=(c-128)*rng.uniform(.6,1.35)+128+rng.uniform(-40,35); c*=np.float32([rng.uniform(.88,1.12),1,rng.uniform(.88,1.12)])
        if rng.random()<.25: c*=rng.uniform(.25,.6)
        if rng.random()<.2: g=c.mean(2,keepdims=True); c=g+(c-g)*rng.uniform(0,.6)
        c=np.clip(c,0,255)
        if rng.random()<.35: n=rng.choice((3,5,7)); K=np.zeros((n,n),np.float32); K[(n//2,slice(None)) if rng.random()<.5 else (slice(None),n//2)]=1/n; c=cv2.filter2D(c,-1,K)
    return np.ascontiguousarray(np.clip(c,0,255).transpose(2,0,1),np.float32),T,k
