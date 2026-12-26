"""তিন মডেল + মাটির মাথার উত্তর: ভিডিও (~/sim) বা আলাদা রাখা ছবি। dump8.py <ground.pt> <out.json> vid:<in|out> | test"""
import sys,os,json,glob; A=sys.argv[:]; os.chdir('/root/train'); sys.path[:0]=['/root/ground','/root/train','/root/depth']; from common import *
from evalm import decode; from head import ClearHead; import torch, importlib.util
sp=importlib.util.spec_from_file_location('gnet','/root/ground/net.py'); N=importlib.util.module_from_spec(sp); sp.loader.exec_module(N); torch.set_num_threads(1)
def raw(m): m.eval(); m.head.decode_in_inference=False; return m
s=build(18); s.load_state_dict(torch.load('runs/mix7.pt',map_location='cpu')['ema']); s.head.load_state_dict(torch.load('runs/sb7.pt',map_location='cpu')['ema']); raw(s); SC=json.load(open('items.json'))['cl']
g=build(80); g.load_state_dict(torch.load('w/yolox_nano.pth',map_location='cpu')['model']); raw(g); src=open('export_general.py').read(); GC=src[src.index("N='")+3:src.index("'.split(',')")].split(',')
h=ClearHead(); h.load_state_dict(torch.load('/root/depth/head_a.pt',map_location='cpu')); h.eval(); G=N.GroundHead(); G.load_state_dict(torch.load(A[1],map_location='cpu')); G.eval()
H,W=352,256; gr=np.concatenate([np.stack([a.ravel(),b.ravel(),np.full(a.size,st)],1) for st in(8,16,32) for b,a in [np.mgrid[0:H//st,0:W//st]]])
def dets(o,C):
    r=o.copy(); r[:,0]=(r[:,0]+gr[:,0])*gr[:,2]; r[:,1]=(r[:,1]+gr[:,1])*gr[:,2]; r[:,2:4]=np.exp(np.clip(r[:,2:4],-8,8))*gr[:,2:3]; b,sc,k=decode(r,H,W,.25); return [[C[int(c)],round(float(v),3),*[round(float(z),3) for z in q]] for q,v,c in zip(b,sc,k)]
Q=np.load('/root/chk/scene_w.npz')
def one(im):   # im: 352x256 BGR
    x=torch.from_numpy(im.transpose(2,0,1)[None].copy()).float()
    with torch.inference_mode(): p=s.backbone(x); a=s.head(p)[0].numpy(); c=h(*p).sigmoid()[0].numpy(); q=g.backbone(x); b=g.head(q)[0].numpy(); z=G(*p).sigmoid()[0].permute(1,2,0).numpy()
    k=float(1/(1+np.exp(-(p[2].mean((2,3)).numpy()[0]@Q['w']+Q['b'])))); return dict(k=round(k,3),s=dets(a,SC),g=dets(b,GC),c=[round(float(v),3) for v in c.ravel()],h=[round(float(v),2) for v in z.ravel()])
R={}
if A[3].startswith('vid:'):
    for d in sorted(glob.glob(f'/root/sim/{A[3][4:]}/*')):
        R[os.path.basename(d)]=[one(cv2.resize(cv2.resize(cv2.imread(f),(2*W,2*H)),(W,H),interpolation=cv2.INTER_AREA)) for f in sorted(glob.glob(d+'/*.jpg'))]
else:
    sys.argv=['x']; os.chdir('/root/ground'); sys.path.insert(0,'/root/ground'); [sys.modules.pop(k,None) for k in('data','net','train')]; import train as t
    assert hasattr(t,'view'); IT=[x for x in t.IT if x['p']=='test' and x['src'] not in('oi','stair7','sanpo')]; IT=IT[int(A[4])::int(A[5])] if len(A)>5 else IT; R=[]
    for x in IT:
        c,T,I=t.view(x,False); im=np.asarray(c).transpose(1,2,0).astype(np.uint8); o=one(im); o.update(src=x['src'],T=[[int(v) for v in np.unique(np.where(T[k]==1)[1])] for k in range(6)],low=[int(np.where(T[k]==1)[0].max()) if (T[k]==1).any() else -1 for k in range(6)],I=[int(v) for v in I]); R.append(o)
json.dump(R,open(A[2],'w')); print(A[2],len(R))
