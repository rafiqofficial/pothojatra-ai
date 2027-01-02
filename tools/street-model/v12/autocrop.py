# মাঝের চৌকো অংশে "এটা নোট?" — নিজে থেকে নোট বলার দরজা। autocrop.py <nt.pt>
import sys,json,random; A=sys.argv[:]; sys.argv=['x','/root/depth/bn4.onnx',A[1],'1','x','bn']; sys.path.insert(0,'/root/v12'); import note_sim12 as q; from multiprocessing import Pool; import numpy as np,cv2; n=q.n
Z=json.load(open('/root/train/items.json')); ST=[x for x in Z['items'] if x['p']=='test']; random.Random(4).shuffle(ST); ST=ST[:700]
def cen(f,s=1.0): h,w=f.shape[:2]; L=min(w,h)*s/1.2; return [0,0,(w/2-L/2)/w,(h/2-L/2)/h,(w/2+L/2)/w,(h/2+L/2)/h]
def go(j):
    k,i=j; rng=random.Random(i)
    if k=='bn': sc=n.scene(i,rng); f=n.frame(sc,rng); t=n.CL[n.IT[i]['b'][0][0]]
    elif k=='none': f=cv2.resize(np.asarray(n.NI[i]),(n.FW,n.FH)); t='none'
    else:
        f=cv2.imread(ST[i]['f']); t='street'
        if f is None: return None
        h,w=f.shape[:2]; W=min(w,int(h*.75)); H=min(h,int(W/.75)); f=cv2.resize(f[(h-H)//2:(h+H)//2,(w-W)//2:(w+W)//2],(n.FW,n.FH))
    r=[q.name(f,cen(f,s)) for s in (1.0,.7)]; return (k,t,r,i)
if __name__=='__main__':
    ix=[('bn',i) for i,x in enumerate(n.IT) if x['p']=='test'][::4]+[('none',i) for i in n.NEG[::4]]+[('st',i) for i in range(len(ST))]
    with Pool(3) as p: R=[r for r in p.map(go,ix,8) if r]
    json.dump(R,open('/tmp/autocrop.json','w'))
    for k in('bn','none','st'):
        for c,lab in((0,'1.0'),(1,'0.7')):
            v=np.array([1-r[2][c]['none'] for r in R if r[0]==k]); print(k,lab,len(v),[f'{t}:{(v>t).mean():.3f}' for t in(.5,.8,.9,.95,.98)])
