"""ঘর না বাইরে: জমানো শরীরের গড় বৈশিষ্ট্যের ওপর একটা সরল রেখা (logistic)। scene.py feat|fit"""
import sys,os,json,random; os.chdir('/root/train'); sys.path.insert(0,'/root/train'); import numpy as np,cv2,torch,glob
from common import *; torch.set_num_threads(2); random.seed(3); H,W=352,256
def crop(im,ar):   # অ্যাপের মতো খাড়া ৩:৪
    h,w=im.shape[:2]
    if ar>.75: k=.75/ar; x=random.random()*(1-k); im=im[:,int(x*w):max(int(x*w)+8,int((x+k)*w))]
    else: k=ar/.75; y=random.random()*(1-k); im=im[int(y*h):int((y+k)*h)]
    return cv2.resize(cv2.resize(im,(2*W,2*H)),(W,H),interpolation=cv2.INTER_AREA)
if sys.argv[1]=='feat':
    R=json.load(open('room_items.json')); I=json.load(open('items3.json'))['items']; A=np.load('img448.npy',mmap_mode='r'); L=[]
    S=json.load(open('/root/data/scenes.json'))
    for p,ni,no,nn in(('train',1500,900,900),('test',679,400,350)):
        a=[x for x in R if x['p']==p and x['d']=='room_in']; b=[x for x in R if x['p']==p and S.get(x['f'].split('_')[-1][:-4].lstrip('0'))=='out']; c=[x for x in I if x['p']==p and x['d'] in('nav','k7/u','man','obs')]
        for q,n,y,t in((a,ni,1,'room'),(b,no,0,'coco'),(c,nn,0,'dhaka')): random.shuffle(q); L+=[(x,y,p,t) for x in q[:n]]
    for d in sorted(glob.glob('/root/sim/in/*/')): L+=[(dict(f=f,ar=.75),1,'vid',d.split('/')[-2]) for f in sorted(glob.glob(d+'*.jpg'))[::4]]
    for d in sorted(glob.glob('/root/sim/out/*/')): L+=[(dict(f=f,ar=.75),0,'vid','out'+d.split('/')[-2]) for f in sorted(glob.glob(d+'*.jpg'))[::6]]
    m=build(18); m.load_state_dict(torch.load('runs/mix7.pt',map_location='cpu')['ema']); m.eval(); F=[]; B=[]
    for k,(x,y,p,t) in enumerate(L):
        im=np.asarray(A[x['i']]) if x.get('a')=='A' else cv2.imread(x['f']); B.append(crop(im,x['ar']))
        if len(B)==16 or k==len(L)-1:
            with torch.inference_mode(): q=m.backbone(torch.from_numpy(np.stack(B).transpose(0,3,1,2)).float()); F.append(torch.cat([q[2].mean((2,3)),q[1].mean((2,3)),q[2].amax((2,3))],1).numpy()); B=[]
    np.savez('/root/chk/scene.npz',F=np.concatenate(F),y=[l[1] for l in L],p=[l[2] for l in L],t=[l[3] for l in L]); print(len(L))
else:
    z=np.load('/root/chk/scene.npz'); F,y,p,t=z['F'],z['y'],z['p'],z['t']; F=F[:,:256]; tr=p=='train'; mu,sd=F[tr].mean(0),F[tr].std(0)+1e-3; X=torch.tensor((F-mu)/sd,dtype=torch.float32); Y=torch.tensor(y,dtype=torch.float32); w=torch.zeros(X.shape[1],requires_grad=True); b=torch.zeros(1,requires_grad=True); o=torch.optim.LBFGS([w,b],max_iter=200,line_search_fn='strong_wolfe'); T=torch.tensor(tr)
    def cl(): o.zero_grad(); l=torch.nn.functional.binary_cross_entropy_with_logits(X[T]@w+b,Y[T])+float(os.environ.get('L2','.01'))*(w**2).sum(); l.backward(); return l
    o.step(cl); s=torch.sigmoid(X@w+b).detach().numpy()
    for q in('train','test'):
        for k in sorted(set(t[p==q])): m=(p==q)&(t==k); print(q,k,m.sum(),'ঘর বলেছে @.5 %.3f @.6 %.3f @.7 %.3f'%tuple((s[m]>v).mean() for v in(.5,.6,.7)))
    for k in sorted(set(t[p=='vid'])): m=(p=='vid')&(t==k); print(k,m.sum(),'গড় %.2f'%s[m].mean(),'সর্বনিম্ন %.2f সর্বোচ্চ %.2f'%(s[m].min(),s[m].max()))
    W_=(w.detach().numpy()/sd); np.savez('/root/chk/scene_w.npz',w=W_,b=float(b.detach()[0]-(W_*mu).sum()))
