"""বানানো গলি: দেয়াল, মাটি আর আকাশের আসল ছবির টুকরো দিয়ে, দূরত্ব একদম জানা। synth(rng) → (৩৫২×২৫৬ ছবি, ১৬ ফালির দূরত্ব)
শুধু শেখানোর জন্য; কোনো ফল এই ছবিতে মাপা হয় না।"""
import json,os,cv2,numpy as np
_T={}; FRONT=float(os.environ.get('FRONT','0')); _WC=[]
def wtex(rng):      # আসল দেয়ালের সমান টুকরো (শুধু শেখানোর অংশ থেকে)
    if not _WC: _WC.append([r for r in json.load(open('/root/v10/wl/crops.json')) if r['s']=='train']); _WC.append({})
    L,c=_WC; r=L[int(rng.integers(len(L)))]
    if r['k'] not in c:
        im=cv2.imread(f"/root/v10/wl/img/{r['k']}.jpg"); x,y,w,h=r['box']
        if len(c)>500: c.pop(next(iter(c)))
        c[r['k']]=cv2.resize(im[y:y+h,x:x+w],(192,192),interpolation=cv2.INTER_AREA)
    t=c[r['k']]
    if rng.random()<.2: t=np.clip(cv2.GaussianBlur(t,(0,0),float(rng.uniform(2,14))).astype(np.float32)+rng.normal(0,rng.uniform(0,10),(192,192,1)),0,255).astype(np.uint8)
    return t
def tex(kind,rng):
    if kind=='wall' and FRONT and rng.random()<.75: return wtex(rng)
    if not _T:
        O=json.load(open('/root/v10/oi/items.json')); W=[k for k,v in O.items() if v['s']!='test' and any(l in v['l'] for l in('wall','brick','stonewall'))]; G=[k for k,v in O.items() if v['s']!='test' and any(l in v['l'] for l in('dirt','rubble','walkway','street','lane'))]
        _T['wall']=sorted(W); _T['floor']=sorted(G); _T['c']={}
    L=_T[kind]; k=L[int(rng.integers(len(L)))]; c=_T['c']; key=kind+k
    if key not in c:
        im=cv2.imread(f'/root/v10/oi/img/{k}.jpg')
        if im is None: return np.full((64,64,3),rng.integers(60,200,3),np.uint8)
        if kind=='floor': im=im[int(im.shape[0]*.68):]
        im=cv2.resize(im,(192,192),interpolation=cv2.INTER_AREA)
        if len(c)>500: c.pop(next(iter(c)))
        c[key]=im
    im=c[key]
    if rng.random()<.35: im=np.clip(cv2.GaussianBlur(im,(0,0),float(rng.uniform(2,12))).astype(np.float32)+rng.normal(0,rng.uniform(0,10),(192,192,1)),0,255).astype(np.uint8)  # রং করা সমান দেয়াল
    return im
def world(rng):
    """উপর থেকে দেখা দেয়াল: [x0,z0,x1,z1,উচ্চতা,টেক্সচার]"""
    S=[]; kind=rng.choice(['alley','alley','alley','one','dead','bend','open','front']) if rng.random()>=FRONT else rng.choice(['front','front','front','dead']); w=rng.uniform(1.0,3.6); off=rng.uniform(.3,max(.31,w-.3)); L=-off; R=w-off
    def side(x,s,z0=-1.5,z1=22):
        z=z0; t=tex('wall',rng); H=rng.uniform(2.2,7); cx=x
        while z<z1:
            n=z+rng.uniform(1.2,7); r=rng.random()
            if r<.3: S.append([cx,z,cx,n,H,t])
            else:
                nx=x+s*rng.uniform(-.25,.9)*(rng.random()<.45); S.append([cx,z,nx,z,H,t]); 
                if rng.random()<.3: t=tex('wall',rng); H=rng.uniform(1.0,7)
                S.append([nx,z,nx,n,H,t]); cx=nx
            z=n
            if rng.random()<.08: z+=rng.uniform(1,3)     # পাশের গলির মুখ
    if kind in('alley','dead','bend'): side(L,-1); side(R,1)
    elif kind=='one': side(L,-1) if rng.random()<.5 else side(R,1)
    if kind in('dead','bend','front'):
        d=rng.uniform(.7,7) if rng.random()>=FRONT else rng.uniform(.45,3.2); a=rng.uniform(-.5,.5) if kind!='front' else rng.uniform(-.9,.9); S.append([-9,d-9*a,9,d+9*a,rng.uniform(1.8,6),tex('wall',rng)])
    for _ in range(int(rng.choice([0,0,1,1,2,3]))):     # পথে রাখা জিনিস: বাক্স, বস্তা, খুঁটি
        z=rng.uniform(.8,9); x=rng.uniform(L,R) if kind!='open' else rng.uniform(-2.5,2.5); b=rng.uniform(.06,.5); H=rng.uniform(.4,1.7) if b>.12 else rng.uniform(2,6); t=tex('wall' if rng.random()<.5 else 'floor',rng); S+=[[x-b,z,x+b,z,H,t],[x-b,z,x-b,z+b,H,t],[x+b,z,x+b,z+b,H,t]]
    return np.array([q[:5] for q in S],np.float32).reshape(-1,5),[q[5] for q in S]
def synth(rng,H=352,W=256):
    while True:
        A,TX=world(rng); yaw=np.deg2rad(rng.normal(0,9)); cam=rng.uniform(1.2,1.55); f=W*rng.uniform(.92,1.08); u=(np.arange(W)+.5-W/2)/f; ang=yaw+np.arctan(u); dx,dz=np.sin(ang),np.cos(ang)
        # প্রতি কলামে সবচেয়ে কাছের দেয়াল
        best=np.full(W,60.,np.float32); who=np.full(W,-1); pos=np.zeros(W,np.float32); layers=[]
        if len(A):
            x0,z0,x1,z1=A[:,0:1],A[:,1:2],A[:,2:3],A[:,3:4]; ex,ez=x1-x0,z1-z0; den=dx[None]*ez-dz[None]*ex; den=np.where(np.abs(den)<1e-6,1e-6,den); r=(x0*ez-z0*ex)/den; s=(x0*dz[None]-z0*dx[None])/den; s=np.where(np.abs(den)<1e-5,-1,s); ok=(r>.12)&(s>=0)&(s<=1); r=np.where(ok,r,99.)
            order=np.argsort(r,0)
        fwd=np.cos(np.arctan(u))
        v=(np.arange(H*2)+.5-H)/f            # উপর-নিচে বাড়তি জায়গা, পরে কাত করা হবে
        img=np.zeros((2*H,W,3),np.float32); depth=np.full((2*H,W),60.,np.float32); sky=rng.uniform(120,250,3) if rng.random()<.6 else rng.uniform(0,40,3); img[:]=sky
        ft=tex('floor',rng); vv=v[H:,None]; z=np.repeat(cam/np.maximum(vv,1e-3),W,1); rr=z/fwd[None]; X=rr*dx[None]; Z=rr*dz[None]; sc=rng.uniform(40,130); g=ft[(np.abs(Z)*sc).astype(int)%192,(np.abs(X+50)*sc).astype(int)%192].astype(np.float32); m=z<40; img[H:][m]=g[m]; depth[H:]=np.where(m,z,60.)
        col=np.arange(W); obs=np.full(W,99.,np.float32)
        if len(A):
            for k in range(min(4,len(A)))[::-1]:
                i=order[k]; d=r[i,col]; hit=d<90
                if not hit.any(): continue
                zf=d*fwd; hh=A[i,4]; ln=s[i,col]*np.hypot(A[i,2]-A[i,0],A[i,3]-A[i,1]); y=v[:,None]*zf[None]; inn=(y<=cam)&(y>=cam-hh[None])&hit[None]
                tsc=45 if not FRONT else float(np.exp(rng.uniform(np.log(45),np.log(190)))); tu=(ln*tsc).astype(int)%192; tv=((cam-y)*tsc).astype(int)%192; TT=np.stack(TX)
                c=TT[np.broadcast_to(i,(2*H,W)),191-tv,np.broadcast_to(tu,(2*H,W))].astype(np.float32); img[inn]=c[inn]; depth[inn]=np.broadcast_to(zf,(2*H,W))[inn]
            hgt=A[order,4][:4]; rs=np.take_along_axis(r,order,0)[:4]; zz=np.where((rs<90)&(hgt>.25),rs*fwd[None],99.); obs=zz.min(0)
        gm=np.zeros((2*H,W),np.float32); gm[(depth<59.9)&(np.arange(2*H)[:,None]>=H)&(np.abs(depth-cam/np.maximum(v[:,None],1e-3))<.02*depth)]=1; gm[(gm>0)&(depth>10)]=.35   # .৩৫ → অজানা
        # আলো
        if rng.random()<.5:                    # রাত: ফোনের বাতি বা একটা বাল্ব
            q=np.clip(rng.uniform(1.2,3.5)/np.maximum(depth,.8),0,1.3)**rng.uniform(.9,1.8); U,V=np.meshgrid(u,v); q=q*np.exp(-(U**2+V**2)/rng.uniform(.25,1.2)) if rng.random()<.6 else q; img=img*(q[...,None]*rng.uniform(.6,1.1)+rng.uniform(0,.12))*rng.uniform(.8,1.1,3)
        else: img=img*(rng.uniform(.5,1.1)+rng.uniform(-.5,.5)*u[None,:,None])
        p=np.deg2rad(rng.uniform(-14,16)); rl=np.deg2rad(rng.normal(0,3)); K2=np.array([[f,0,W/2],[0,f,H],[0,0,1]]); K1=np.array([[f,0,W/2],[0,f,H/2],[0,0,1]]); Rx=np.array([[1,0,0],[0,np.cos(p),-np.sin(p)],[0,np.sin(p),np.cos(p)]]); Rz=np.array([[np.cos(rl),-np.sin(rl),0],[np.sin(rl),np.cos(rl),0],[0,0,1]])
        J=cv2.warpPerspective(np.clip(img,0,255).astype(np.uint8),K1@Rz@Rx@np.linalg.inv(K2),(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
        FM=cv2.resize(cv2.warpPerspective(gm,K1@Rz@Rx@np.linalg.inv(K2),(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE),(16,22),interpolation=cv2.INTER_AREA); synth.floor=np.where(FM>.6,1,np.where(FM<.12,0,-1)).astype(np.float32)
        J=np.clip(J+rng.normal(0,rng.uniform(1,9),J.shape),0,255).astype(np.uint8); e=(np.arange(17)*W/16).astype(int); o=np.array([np.partition(obs[e[k]:e[k+1]],1)[1] for k in range(16)],np.float32)
        return J,o
def night(J,rng):
    """দিনের আসল ছবিকে রাতের মতো: অন্ধকার, মাঝখানে ফোনের বাতি বা রাস্তার বাতি, দানা, কাঁপা। দূরত্ব একই থাকে।"""
    h,w=J.shape[:2]; f=J.astype(np.float32)/255.; f=f**rng.uniform(1.2,2.2); y,x=np.mgrid[0:h,0:w].astype(np.float32); cx,cy=rng.uniform(.2,.8)*w,rng.uniform(.3,.95)*h; g=np.exp(-((x-cx)**2+(y-cy)**2)/(2*(rng.uniform(.25,.8)*w)**2)); a=rng.uniform(.03,.35); f=f*(a+rng.uniform(.5,1.3)*g)[...,None]*rng.uniform([.55,.8,.85],[1.1,1.1,1.2])
    for _ in range(int(rng.integers(0,4))):        # সামনের বাতির ঝলক
        lx,ly=rng.uniform(0,w),rng.uniform(.1,.55)*h; f+=(np.exp(-((x-lx)**2+(y-ly)**2)/(2*rng.uniform(2,14)**2))*rng.uniform(.4,1.3))[...,None]*rng.uniform([.6,.8,.9],[1,1,1])
    f+=rng.normal(0,rng.uniform(.005,.05),f.shape)
    if rng.random()<.4: k=int(rng.integers(3,8)); M=np.zeros((k,k),np.float32); M[k//2]=1/k; f=cv2.filter2D(f.astype(np.float32),-1,M if rng.random()<.5 else M.T)
    return np.clip(f*255,0,255).astype(np.uint8)
if __name__=='__main__' and len(__import__('sys').argv)>3:      # synth.py <seed> <n> <out.npz>
    import sys; rng=np.random.default_rng(int(sys.argv[1])); J,O,F=[],[],[]; os.makedirs('/root/v10/syn',exist_ok=True)
    for i in range(int(sys.argv[2])): j,o=synth(rng); J.append(cv2.imencode('.jpg',j,[cv2.IMWRITE_JPEG_QUALITY,93])[1]); O.append(o); F.append(synth.floor)
    import pickle; pickle.dump((J,np.stack(O),np.stack(F)),open(sys.argv[3],'wb'),4); print('ok',len(J)); sys.exit()
if __name__=='__main__':
    import sys,time; sys.path.insert(0,'/root/v10/scripts'); from sheet import *; rng=np.random.default_rng(int(sys.argv[1])); F=[]; t=time.time()
    for i in range(24):
        J,o=synth(rng); 
        for k in range(16): cv2.putText(J,'%.0f'%(o[k]*10) if o[k]<9 else '-',(k*16,346),0,.33,(0,255,255),1)
        F.append(J)
    print((time.time()-t)/24); sheet(F,'/root/v10/a9.jpg',12,160,220)
