# আসল ব্যবহারের মতো: নোট একটু দূরে, কোনায়, বাঁকা, হাতে কাঁপা। একবার দেখা বনাম "আগে খোঁজো, তারপর কাছে গিয়ে দেখো"
import os,json,sys,random,math,collections,numpy as np,cv2,onnxruntime as ort; from multiprocessing import Pool
R='/root/train/'; Z=json.load(open(R+'bnitems.json')); CL=Z['cl']; IT=Z['items']; IM=np.load(R+'bn448.npy',mmap_mode='r'); N=json.load(open(R+'items.json'))['items']; NI=np.load(R+'img448.npy',mmap_mode='r'); NEG=[i for i,x in enumerate(N) if x['p']=='test'][::3]
M=sys.argv[1]; K=int(sys.argv[2]); FW,FH=480,640; cv2.setNumThreads(1); S=None
def run(im,H,W):
    global S
    if S is None: o=ort.SessionOptions(); o.intra_op_num_threads=1; S=ort.InferenceSession(M,o,providers=['CPUExecutionProvider'])
    x=cv2.resize(cv2.resize(im,(2*W,2*H)),(W,H),interpolation=cv2.INTER_AREA).transpose(2,0,1)[None].astype(np.float32); o=S.run(None,{'x':x})[0][0]; g=[]
    for s in (8,16,32): yy,xx=np.mgrid[0:H//s,0:W//s]; g.append(np.stack([xx.ravel(),yy.ravel(),np.full(xx.size,s)],1))
    g=np.concatenate(g); sc=o[:,4:5]*o[:,5:]; k=sc.max(1).argsort()[::-1][:40]; b=[]
    for i in k:
        if sc[i].max()<.05: break
        cx,cy=(o[i,0]+g[i,0])*g[i,2]/W,(o[i,1]+g[i,1])*g[i,2]/H; w,h=math.exp(min(o[i,2],8))*g[i,2]/W,math.exp(min(o[i,3],8))*g[i,2]/H; b.append((float(sc[i].max()),int(sc[i].argmax()),cx-w/2,cy-h/2,cx+w/2,cy+h/2))
    return sc.max(0),b      # শ্রেণিভেদে সর্বোচ্চ, বাক্স
def scene(i,rng):
    it=IT[i]; w0,h0=it['wh']; c,x0,y0,x1,y1=max(it['b'],key=lambda b:(b[3]-b[1])*(b[4]-b[2])); im=IM[i]; bg=cv2.resize(NI[rng.choice(NEG)],(FW,FH)); L=max((x1-x0)*w0,(y1-y0)*h0); k=FW*rng.uniform(.4,1.0)/L; a=math.radians(rng.uniform(-25,25)+rng.choice([0,0,0,90,180])); cx,cy=(x0+x1)/2*448,(y0+y1)/2*448; tx,ty=FW*rng.uniform(.28,.72),FH*rng.uniform(.28,.72); sx,sy=k*w0/448,k*h0/448
    if os.environ.get('FOLD'):   # অর্ধেক ভাঁজ: নোটের লম্বা দিকের ৫০-৬৫% দেখা যায়, বাকিটা পেছনে
        X0,Y0,X1,Y1=[int(v*448) for v in (x0,y0,x1,y1)]; f=rng.uniform(.5,.65); e=rng.random()<.5
        if (x1-x0)*w0>=(y1-y0)*h0: q=int((X1-X0)*f); X0,X1=(X0,X0+q) if e else (X1-q,X1)
        else: q=int((Y1-Y0)*f); Y0,Y1=(Y0,Y0+q) if e else (Y1-q,Y1)
        im=np.ascontiguousarray(im[Y0:Y1,X0:X1]); cx,cy=(X1-X0)/2,(Y1-Y0)/2
    return im,bg,(cx,cy,sx,sy,a,tx,ty)
def frame(sc,rng):
    im,bg,(cx,cy,sx,sy,a,tx,ty)=sc; a+=math.radians(rng.uniform(-6,6)); z=rng.uniform(.9,1.12); tx+=rng.uniform(-18,18); ty+=rng.uniform(-18,18); c,s=math.cos(a),math.sin(a); A=np.float32([[c*sx*z,-s*sy*z,0],[s*sx*z,c*sy*z,0]]); A[:,2]=[tx-A[0,0]*cx-A[0,1]*cy,ty-A[1,0]*cx-A[1,1]*cy]; o=bg.copy(); cv2.warpAffine(np.ascontiguousarray(im),A,(FW,FH),dst=o,flags=cv2.INTER_LINEAR if sx>.7 else cv2.INTER_AREA,borderMode=cv2.BORDER_TRANSPARENT)
    o=o.astype(np.float32)*rng.uniform(.7,1.2)+rng.uniform(-15,15)
    if rng.random()<.4: k=rng.choice([3,5,7]); o=cv2.blur(o,(k,1) if rng.random()<.5 else (1,k))
    return np.uint8(np.clip(o,0,255))
def zoom(im,b):
    w,h=(b[4]-b[2])*FW,(b[5]-b[3])*FH; cx,cy=(b[2]+b[4])/2*FW,(b[3]+b[5])/2*FH; L=max(w,h)*1.2; L=min(max(L,120),FW); x=int(min(max(0,cx-L/2),FW-L)); y=int(min(max(0,cy-L/2),FH-L)); return im[y:y+int(L),x:x+int(L)]
def one(q):
    i,seed=q; rng=random.Random(seed); sc=scene(i,rng); out=[]
    for _ in range(K):
        f=frame(sc,rng); m,b=run(f,480,352); r=[m.round(3).tolist()]
        if b: 
            c=zoom(f,b[0]); r.append(run(c,352,352)[0].round(3).tolist())
        out.append(r)
    return CL[IT[i]['b'][0][0]],IT[i]['s'],out
if __name__=='__main__':
    ix=[i for i,x in enumerate(IT) if x['p']=='test' and len({b[0] for b in x['b']})==1][::int(sys.argv[3])]
    with Pool(int(sys.argv[5]) if len(sys.argv)>5 else 3) as p: json.dump(p.map(one,[(i,i) for i in ix],4),open(sys.argv[4],'w'))
    print(len(ix))
