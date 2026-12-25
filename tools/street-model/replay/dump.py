"""ভিডিওর ফ্রেম থেকে তিন মডেলের উত্তর। dump.py <mix7|head.pt> <none|x.pt> <out.json> dir…"""
import sys,os,json,glob; os.chdir('/root/train'); sys.path[:0]=['/root/train','/root/depth']; from common import *; import torch.nn.functional as F
from evalm import decode; from head import ClearHead; import torch
A,X,out=sys.argv[1:4]; D=sys.argv[4:]; torch.set_num_threads(int(os.environ.get('T','2')))
def raw(m): m.eval(); m.head.decode_in_inference=False; return m
s=build(18); s.load_state_dict(torch.load('runs/mix7.pt',map_location='cpu')['ema']); A!='mix7' and s.head.load_state_dict(torch.load(A,map_location='cpu')['ema']); raw(s); SC=json.load(open('items.json'))['cl']
g=build(80); g.load_state_dict(torch.load('w/yolox_nano.pth',map_location='cpu')['model']); raw(g); src=open('export_general.py').read(); GC=src[src.index("N='")+3:src.index("'.split(',')")].split(',')
h=ClearHead(); h.load_state_dict(torch.load('/root/depth/head_a.pt',map_location='cpu')); h.eval(); xh=None
if X!='none': Z=torch.load(X,map_location='cpu'); XC=Z['cl']; xh=build(len(XC)).head; xh.load_state_dict(Z['ema']); xh.eval(); xh.decode_in_inference=False
H,W=352,256; gr=np.concatenate([np.stack([a.ravel(),b.ravel(),np.full(a.size,st)],1) for st in(8,16,32) for b,a in [np.mgrid[0:H//st,0:W//st]]])
def dets(o,C):
    r=o.copy(); r[:,0]=(r[:,0]+gr[:,0])*gr[:,2]; r[:,1]=(r[:,1]+gr[:,1])*gr[:,2]; r[:,2:4]=np.exp(np.clip(r[:,2:4],-8,8))*gr[:,2:3]; b,sc,k=decode(r,H,W,.25); return [[C[int(c)],round(float(v),3),*[round(float(z),3) for z in q]] for q,v,c in zip(b,sc,k)]
Q=np.load('/root/chk/scene_w.npz'); R={}
for d in D:
    L=[]
    for f in sorted(glob.glob(d+'/*.jpg')):
        im=cv2.imread(f); x=torch.from_numpy(cv2.resize(cv2.resize(im,(2*W,2*H)),(W,H),interpolation=cv2.INTER_AREA).transpose(2,0,1)[None].copy()).float()
        with torch.inference_mode(): p=s.backbone(x); a=s.head(p)[0].numpy(); c=h(*p).sigmoid()[0].numpy(); q=g.backbone(x); b=g.head(q)[0].numpy(); e=xh(q)[0].numpy() if xh else None
        k=float(1/(1+np.exp(-(p[2].mean((2,3)).numpy()[0]@Q['w']+Q['b'])))); L.append(dict(k=round(k,3),s=dets(a,SC),g=dets(b,GC)+(dets(e,XC) if xh else []),c=[round(float(v),3) for v in c.ravel()]))
    R[os.path.basename(d.rstrip('/'))]=L
json.dump(R,open(out,'w')); print(out,{k:len(v) for k,v in R.items()})
