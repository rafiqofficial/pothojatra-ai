"""আলাদা রাখা গাড়ির ছবিতে অ্যাপের দুই মডেলের উত্তর। vdump.py <head.pt> <out.json> [part n]"""
import sys,os,json,random; A=sys.argv[:]; os.chdir('/root/train'); sys.path[:0]=['/root/train']; from common import *; from evalm import decode; torch.set_num_threads(1); cv2.setNumThreads(1)
def raw(m): m.eval(); m.head.decode_in_inference=False; return m
Z=torch.load(A[1],map_location='cpu'); SC=Z.get('cl') or json.load(open('items.json'))['cl']; s=build(18); s.load_state_dict(torch.load('runs/mix7.pt',map_location='cpu')['ema']); hd=build(len(SC)).head; hd.load_state_dict(Z['ema']); s.head=hd; raw(s)
g=build(80); g.load_state_dict(torch.load('w/yolox_nano.pth',map_location='cpu')['model']); raw(g); src=open('export_general.py').read(); GC=src[src.index("N='")+3:src.index("'.split(',')")].split(',')
H,W=352,256; gr=np.concatenate([np.stack([a.ravel(),b.ravel(),np.full(a.size,st)],1) for st in(8,16,32) for b,a in [np.mgrid[0:H//st,0:W//st]]])
def dets(o,C,th):
    r=o.copy(); r[:,0]=(r[:,0]+gr[:,0])*gr[:,2]; r[:,1]=(r[:,1]+gr[:,1])*gr[:,2]; r[:,2:4]=np.exp(np.clip(r[:,2:4],-8,8))*gr[:,2:3]; b,sc,k=decode(r,H,W,th); return [[C[int(c)],round(float(v),3),*[round(float(z),3) for z in q]] for q,v,c in zip(b,sc,k)]
def crop(x):
    rnd=random.Random(x['f']); im=cv2.imread(x['f']); im=cv2.resize(im,(int(448*x['ar']**.5*1.0),int(448/x['ar']**.5)),interpolation=cv2.INTER_LINEAR); h,w=im.shape[:2]   # আসল অনুপাতে ফেরানো
    B=[b for b in x['b'] if b[0]!='person']; 
    if not B: return
    t=max(B,key=lambda b:(b[3]-b[1])*(b[4]-b[2])); x0,y0,x1,y1=t[1]*w,t[2]*h,t[3]*w,t[4]*h; bh=y1-y0
    if bh<40: return
    wh=min(h,bh/rnd.uniform(.35,.85)); ww=min(w,wh*W/H); wh=ww*H/W; cx=(x0+x1)/2+rnd.uniform(-.2,.2)*ww; cy=(y0+y1)/2-rnd.uniform(-.05,.1)*wh; X=min(max(0,cx-ww/2),w-ww); Y=min(max(0,cy-wh/2),h-wh)
    c=cv2.resize(im[int(Y):int(Y+wh),int(X):int(X+ww)],(W,H),interpolation=cv2.INTER_AREA if ww>W else cv2.INTER_LINEAR); G=[]
    for b in x['b']:
        q=[(b[1]*w-X)/ww,(b[2]*h-Y)/wh,(b[3]*w-X)/ww,(b[4]*h-Y)/wh]; v=[min(1,max(0,z)) for z in q]; a=(q[2]-q[0])*(q[3]-q[1])
        if a>0 and (v[2]-v[0])*(v[3]-v[1])>.35*a: G.append([b[0],*[round(z,3) for z in v],int(b is t)])
    return c,G
if __name__=='__main__':
    I=[x for x in json.load(open('/root/v10/items_v.json')) if x['p']=='test']; p,n=(int(A[3]),int(A[4])) if len(A)>4 else (0,1); R=[]
    for x in I[p::n]:
        q=crop(x)
        if not q or not any(b[-1] for b in q[1]): continue
        t=torch.from_numpy(q[0].transpose(2,0,1)[None].copy()).float()
        with torch.inference_mode(): a=s(t)[0].numpy(); b=g(t)[0].numpy()
        R.append(dict(d=x['d'],n=x['n'],G=q[1],s=dets(a,SC,.1),g=dets(b,GC,.25)))
    json.dump(R,open(A[2] if n==1 else A[2]+'.%d'%p,'w')); print(len(R))
