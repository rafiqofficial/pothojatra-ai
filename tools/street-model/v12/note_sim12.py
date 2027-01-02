# নোটের দুই মডেল মিলিয়ে অনুকরণ: note_sim12.py <det.onnx> <nt.pt> <step> <out.json> <bn|fold|ext|none> [ফ্রেম]
import sys,os,json; A=sys.argv[:]; K=int(A[6]) if len(A)>6 else 6
if A[5]=='fold': os.environ['FOLD']='1'
sys.argv=['x',A[1],str(K)]; sys.path.insert(0,'/root/depth'); import note_sim as n; import random,math,numpy as np,cv2; from multiprocessing import Pool
_N=None
def net():
    global _N
    if _N is None:
        import torch; torch.set_num_threads(1); src=open('/root/v12/export_mnv3.py').read().split("\ndef num(a)")[0].replace('from export_tfjs import X; ',''); ns={}; exec(src,ns); _N=ns['load'](A[2])+(torch,)
    return _N
M=np.array([123.675,116.28,103.53],np.float32); SD=np.array([58.395,57.12,57.375],np.float32)
def name(f,b):
    m,D,torch=net(); S=D['S']; h,w=f.shape[:2]; L=max((b[4]-b[2])*w,(b[5]-b[3])*h)*1.2; cx,cy=(b[2]+b[4])/2*w,(b[3]+b[5])/2*h; k=2*S/L; o=cv2.resize(cv2.warpAffine(f,np.float32([[k,0,S-cx*k],[0,k,S-cy*k]]),(2*S,2*S),borderValue=(114,114,114)),(S,S),interpolation=cv2.INTER_AREA)
    with torch.inference_mode(): p=m(torch.from_numpy(((o[:,:,::-1].astype(np.float32)-M)/SD).transpose(2,0,1)[None])).softmax(1)[0].numpy()
    return {c:round(float(v),4) for c,v in zip(D['cl'],p)}
box=lambda b:dict(x1=b[2],y1=b[3],x2=b[4],y2=b[5])
def top(b,n_=12): return [dict(cls=n.CL[x[1]],score=round(x[0],3),box=box([0,0]+[round(float(v),3) for v in x[2:]])) for x in b[:n_]]
E=json.load(open('/root/train/bnext.json')); X=np.load('/root/train/bnext.npy',mmap_mode='r')
def one(q):
    i,_=q; rng=random.Random(i); out=[]
    if A[5] in('bn','fold'): sc=n.scene(i,rng); t,s=n.CL[n.IT[i]['b'][0][0]],n.IT[i]['s']
    elif A[5]=='none': t,s='none','neg'; base=cv2.resize(np.asarray(n.NI[i]),(n.FW,n.FH))
    else: t,s=E[i][1],E[i][0]; t=n.CL[t] if isinstance(t,int) else str(t); base=cv2.resize(np.asarray(X[i]),(n.FW,n.FH))
    for _ in range(K):
        if A[5] in('bn','fold'): f=n.frame(sc,rng)
        else:
            a=rng.uniform(-4,4); z=rng.uniform(.9,1.1); R=cv2.getRotationMatrix2D((n.FW/2,n.FH/2),a,z); R[:,2]+=[rng.uniform(-15,15),rng.uniform(-15,15)]; f=cv2.warpAffine(base,R,(n.FW,n.FH),borderMode=cv2.BORDER_REFLECT); f=np.uint8(np.clip(f.astype(np.float32)*rng.uniform(.75,1.15),0,255))
            if rng.random()<.4: k=rng.choice([3,5]); f=cv2.blur(f,(k,1))
        m,b=n.run(f,480,352); fr=dict(looks=[top(b)],names=[])
        if b: fr['looks'].append(top(n.run(n.zoom(f,b[0]),352,352)[1])); fr['names']=[name(f,b[0])]
        out.append(fr)
    return dict(t=t,s=s,f=out,i=i)
if __name__=='__main__':
    st=int(A[3])
    if A[5] in('bn','fold'): ix=[i for i,x in enumerate(n.IT) if x['p']=='test'][::st]
    elif A[5]=='none': ix=n.NEG[::st][:200]
    else: ix=[i for i,e in enumerate(E) if e[0]=='phone'][::st]
    with Pool(int(os.environ.get("NP","3"))) as p: R=p.map(one,[(i,i) for i in ix],4)
    json.dump(R,open(A[4],'w')); print(A[5],len(R))
