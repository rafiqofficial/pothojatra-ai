# বাংলাদেশের ফুটপাতের কিনারা (ইট, ডোরা রং, সিমেন্ট) বানিয়ে দেখানো: শুধু শেখানোর ছবি থেকে। mk_syn.py <nA> <nB>
import sys; A=sys.argv[:]; sys.argv=['x']; sys.path[:0]=['/root/v12']; import step_data as sd,random,math,os,numpy as np,cv2; from multiprocessing import Pool
TR=[x for x in sd.ITEMS if x['src']=='sanpo' and x['p']=='train']; DK=[x for x in sd.ITEMS if x['src']!='sanpo' and x['p']=='train']; O='/root/v12/syn/'
def tex(h,w,r,bh):
    k=r.choice(['brick','brick','brick','stripe','stripe','plain']); g=np.random.default_rng(r.randrange(1<<30)); im=np.zeros((h,w,3),np.float32)
    if k=='brick':
        base=np.float32(r.choice([(52,68,138),(60,82,160),(70,90,130),(88,108,150),(60,70,105)])); mor=np.float32([130,138,145])*r.uniform(.6,1.15); bw=bh*r.uniform(1.6,3.2); m=max(1,int(round(bh*r.uniform(.06,.16))))
        im[:]=mor; upright=r.random()<.35
        if upright: bw=bh*r.uniform(.4,.6)
        for j in range(int(h/bh)+1):
            off=(j%2)*bw/2
            for i in range(-1,int(w/bw)+2): y0,x0=int(j*bh),int(i*bw+off); im[y0:int((j+1)*bh)-m,max(0,x0):max(0,int(x0+bw)-m)]=base*g.uniform(.72,1.25)+g.normal(0,6,3)
    elif k=='stripe':
        a,b=r.choice([((20,20,22),(40,190,225)),((25,25,25),(225,228,230)),((40,40,180),(225,225,228)),((30,30,30),(60,170,200))]); bw=bh*r.uniform(1.5,5); o=r.uniform(0,2*bw); im[:]=np.float32(a); im[:,((np.arange(w)+o)//bw%2)==1]=np.float32(b)
    else: im[:]=np.float32([150,155,160])*r.uniform(.55,1.25)
    n=cv2.resize(g.normal(0,1,(max(2,h//6),max(2,w//6))).astype(np.float32),(w,h),interpolation=cv2.INTER_CUBIC); im*=(1+.13*n)[...,None]; im+=g.normal(0,5,(h,w,1)); dirt=cv2.resize(g.random((3,max(2,w//40))).astype(np.float32),(w,h),interpolation=cv2.INTER_CUBIC)*r.uniform(0,.6); return np.clip(im*(1-dirt[...,None])+np.float32([70,85,95])*dirt[...,None],0,255)
def one(j):
    kind,i=j; r=random.Random(i*7+ord(kind)); q=O+f'{kind}{i:05d}'
    if kind=='A':
        x=TR[i%len(TR)]; im=cv2.imread(x['f']).astype(np.float32); m=cv2.imread(x['m'],0); k=m==2
        if k.sum()<400: return None
        h,w=m.shape; col=np.where(k.any(0))[0]; th=np.median(k.sum(0)[col]); t=tex(h,w,r,max(3.,th/r.choice([1,1,2,3]))); L=cv2.cvtColor(im.astype(np.uint8),cv2.COLOR_BGR2GRAY).astype(np.float32); s=np.clip(L/max(20,L[k].mean()),.4,1.7)[...,None]; z=cv2.GaussianBlur(k.astype(np.float32),(3,3),0)[...,None]*r.uniform(.75,1); im=im*(1-z)+t*s*z*(.5+.5*L[k].mean()/128)
        if r.random()<.5:                                            # ফুটপাতের মেঝেও ইট বা ধুলো রঙের
            u=np.isin(m,[3]); c=np.float32([r.uniform(.6,.95),r.uniform(.75,1),r.uniform(.95,1.25)]); im=np.where(u[...,None],im*c,im)
        cv2.imwrite(q+'.jpg',np.clip(im,0,255).astype(np.uint8),[1,92]); cv2.imwrite(q+'.png',m); return q+'.jpg'
    h,w=480,360; pick=lambda: r.choice(DK) if r.random()<.6 else r.choice(TR)
    def crop(x):
        im=cv2.imread(x['f']); H,W=im.shape[:2]; cw=min(W,int(H*.75)); ch=min(H,int(cw/.75)); x0=r.randint(0,W-cw); return cv2.resize(im[H-ch:,x0:x0+cw],(w,h),interpolation=cv2.INTER_AREA).astype(np.float32)
    a,b=(crop(r.choice(DK)),crop(r.choice(DK))) if kind=='C' else (crop(pick()),crop(pick())); up=r.random()<.72; y=r.uniform(.5,.86)*h; near=(y/h-.45)/.5; bd=(r.uniform(.03,.17) if up else r.uniform(.012,.04))*h*(.4+near); sl=math.tan(math.radians(r.gauss(0,5))); cv=r.uniform(-.00025,.00025); xs=np.arange(w); top=y+sl*(xs-w/2)+cv*(xs-w/2)**2; bot=top+bd*(1+r.uniform(-.15,.15)*(xs/w-.5)); Y=np.arange(h)[:,None]
    f0=r.uniform(.6,.85); s=b[int(f0*h):]; low=cv2.resize(s,(w,h),interpolation=cv2.INTER_LINEAR); lit=a[int(.6*h):].mean((0,1)).mean()/max(20,low.mean()); low*=np.clip(lit,.6,1.6)*(1 if up else 1); t=tex(h,w,r,max(3.,bd/r.choice([1,1,2,3,4]))); roll=np.zeros_like(t); base=int(top.min()); sh=np.clip(Y-top[None],0,h-1).astype(np.int32); t=t[sh,np.broadcast_to(xs,(h,w))]*np.clip(a[int(.6*h):].mean()/115,.5,1.3)*(r.uniform(.6,1) if up else r.uniform(.95,1.3))
    if kind=='C':                                                    # ধাপ নয়: সমান জোড়া, রাস্তার দাগ, ছায়া, পাতার কিনারা
        im=a.copy(); z=r.choice(['flush','flush','line','shadow','shadow']); soft=r.choice([1,1,3,7])
        if z=='flush': k=cv2.GaussianBlur((Y>=top).astype(np.float32),(soft*2+1,soft*2+1),0)[...,None]; im=im*(1-k)+low*k
        elif z=='line':
            k=((Y>=top)&(Y<top+max(4,bd*r.uniform(.5,1.6)))).astype(np.float32); k=cv2.GaussianBlur(k,(3,3),0)[...,None]*r.uniform(.5,.95); im=im*(1-k)+np.float32(r.choice([(215,220,222),(70,190,225)]))*np.clip(a[int(.6*h):].mean()/105,.4,1.15)*k*(.85+.15*np.random.default_rng(i).random((h,w,1)))
        else:
            e=top+r.uniform(.04,.5)*h if r.random()<.6 else np.full(w,h*2.); k=((Y>=top)&(Y<e)).astype(np.float32); k=cv2.GaussianBlur(k,(soft*2+1,soft*2+1),0)[...,None]*r.uniform(.3,.7); im*=1-k
        m=np.ones((h,w),np.uint8); cv2.imwrite(q+'.jpg',np.clip(im,0,255).astype(np.uint8),[1,90]); cv2.imwrite(q+'.png',m); return q+'.jpg'
    M1=(Y>=top)&(Y<bot); M2=Y>=bot; im=a.copy(); im[M2]=low[M2]; im[M1]=t[M1]
    if up:
        e=np.exp(-np.clip(Y-bot,0,None)/(2+bd*.25))*(Y>=bot); im*=(1-r.uniform(.2,.6)*e)[...,None]; g=np.abs(Y-top)<1.5; im[g]=im[g]*.6+np.float32([190,195,200])*.4*np.clip(a.mean()/115,.5,1.2)
    m=np.full((h,w),0,np.uint8); m[(Y<top)&(Y>.3*h)]=3 if up else 1; m[M1]=2; m[M2]=1 if up else 3
    if r.random()<.3:                                                # পাশে খানিকটা জায়গা ধাপ ছাড়া
        d=int(r.uniform(.05,.22)*w); z=slice(0,d) if r.random()<.5 else slice(w-d,w); im[:,z]=a[:,z]; m[:,z]=0
    im=cv2.GaussianBlur(im,(3,3),0) if r.random()<.6 else im; cv2.imwrite(q+'.jpg',np.clip(im,0,255).astype(np.uint8),[1,90]); cv2.imwrite(q+'.png',m); return q+'.jpg'
if __name__=='__main__':
    J=[('A',i) for i in range(int(A[1]))]+[('B',i) for i in range(int(A[2]))]+[('C',i) for i in range(int(A[3]))]
    with Pool(4) as p: R=[r for r in p.map(one,J,8) if r]
    print(len(R)); import glob; S=sorted(glob.glob(O+'B*.jpg'))[:8]+sorted(glob.glob(O+'C*.jpg'))[:12]+sorted(glob.glob(O+'A*.jpg'))[:12]; T=[cv2.resize(cv2.imread(f),(176,235)) for f in S]; cv2.imwrite('/tmp/syn.jpg',np.vstack([np.hstack(T[i:i+8]) for i in range(0,32,8)]))
