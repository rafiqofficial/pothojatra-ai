"""dump8-এর মতো, তবে মাথা বদলানো যায়: SH=<street head.pt> CH=<clear head.pt> SC=<scene npz>; A[3]= vid:in|out বা dir:<ছবির ফোল্ডার> (প্রতিটি ছবি ১৫ ফ্রেম)"""
import sys,os,json,glob; A=sys.argv[:]; os.chdir('/root/train'); sys.path[:0]=['/root/ground','/root/train','/root/depth']; from common import *
from evalm import decode; from head import ClearHead; import torch, importlib.util
sp=importlib.util.spec_from_file_location('gnet','/root/ground/net.py'); N=importlib.util.module_from_spec(sp); sp.loader.exec_module(N); torch.set_num_threads(1)
def raw(m): m.eval(); m.head.decode_in_inference=False; return m
s=build(18); s.load_state_dict(torch.load('runs/mix7.pt',map_location='cpu')['ema']); Z=torch.load(os.environ.get('SH','runs/sb7.pt'),map_location='cpu'); SC=Z.get('cl') or json.load(open('items.json'))['cl']; hd=build(len(SC)).head; hd.load_state_dict(Z['ema']); s.head=hd; raw(s)
g=build(80); g.load_state_dict(torch.load('w/yolox_nano.pth',map_location='cpu')['model']); raw(g); src=open('export_general.py').read(); GC=src[src.index("N='")+3:src.index("'.split(',')")].split(',')
CK=torch.load(os.environ.get('CH','/root/depth/head_a.pt'),map_location='cpu'); FL='f.weight' in CK
import torch.nn as nn,torch.nn.functional as F
class Clear2(ClearHead):
    def __init__(s,n=8): super().__init__(n); s.f=nn.Conv2d(96,1,1)
    def forward(s,p2,p1,p0):
        x=s.m(torch.cat([F.avg_pool2d(s.a(p2),2),s.b(p1),F.interpolate(s.c(p0),scale_factor=2,mode='nearest')],1))
        for r in s.r: x=x+r(x)
        return s.t(s.h(s.q(x)))[:,:,0].transpose(1,2),s.f(x)[:,0]
h=Clear2() if FL else ClearHead(); h.load_state_dict(CK); h.eval(); G=N.GroundHead(); G.load_state_dict(torch.load(A[1],map_location='cpu')); G.eval()
H,W=352,256; gr=np.concatenate([np.stack([a.ravel(),b.ravel(),np.full(a.size,st)],1) for st in(8,16,32) for b,a in [np.mgrid[0:H//st,0:W//st]]])
def dets(o,C,th=.25):
    r=o.copy(); r[:,0]=(r[:,0]+gr[:,0])*gr[:,2]; r[:,1]=(r[:,1]+gr[:,1])*gr[:,2]; r[:,2:4]=np.exp(np.clip(r[:,2:4],-8,8))*gr[:,2:3]; b,sc,k=decode(r,H,W,th); return [[C[int(c)],round(float(v),3),*[round(float(z),3) for z in q]] for q,v,c in zip(b,sc,k)]
Q=np.load(os.environ.get('SC','/root/chk/scene_w.npz'))
def scene(f):
    if 'w' in Q: return float((f@Q['w']+Q['b']).ravel()[0])
    z=np.maximum(0,Q['w1']@((f-Q['m'])/Q['s'])+Q['b1']); return float((Q['w2']@z+Q['b2'])[0])
def one(im):   # im: 352x256 BGR
    x=torch.from_numpy(im.transpose(2,0,1)[None].copy()).float()
    with torch.inference_mode(): p=s.backbone(x); a=s.head(p)[0].numpy(); c=h(*p); fl=c[1].sigmoid()[0].numpy() if FL else None; c=(c[0] if FL else c).sigmoid()[0].numpy(); q=g.backbone(x); b=g.head(q)[0].numpy(); z=G(*p).sigmoid()[0].permute(1,2,0).numpy(); z=np.concatenate([z,fl[...,None]],-1) if FL else z
    k=float(1/(1+np.exp(-scene(p[2].mean((2,3)).numpy()[0])))); return dict(k=round(k,3),s=dets(a,SC,.15),g=dets(b,GC),c=[round(float(v),3) for v in c.ravel()],h=[round(float(v),2) for v in z.ravel()])
R={}
if A[3].startswith('seq:'):
    for d in sorted(glob.glob(A[3][4:]+'/*')): R[os.path.basename(d)]=[one(cv2.imread(f)) for f in sorted(glob.glob(d+'/*.jpg'))]
elif A[3].startswith('vid:'):
    for d in sorted(glob.glob(f'/root/sim/{A[3][4:]}/*')):
        R[os.path.basename(d)]=[one(cv2.resize(cv2.resize(cv2.imread(f),(2*W,2*H)),(W,H),interpolation=cv2.INTER_AREA)) for f in sorted(glob.glob(d+'/*.jpg'))]
else:
    for f in sorted(glob.glob(A[3][4:]+'/*.jpg')):
        im=cv2.imread(f); a,b=im.shape[:2]; w=min(b,int(a*W/H)); a2=min(a,int(w*H/W)); y=(a-a2); x=(b-w)//2; im=im[y:y+a2,x:x+w]; R[os.path.basename(f)]=[one(cv2.resize(cv2.resize(im,(2*W,2*H)),(W,H),interpolation=cv2.INTER_AREA))]*15
json.dump(R,open(A[2],'w')); print(A[2],len(R))
