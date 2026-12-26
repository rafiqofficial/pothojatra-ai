"""আসল ভিডিও আর ছবিতে নতুন মাথার উত্তর। fp.py <pt> <out.npz> : প্রতি ফ্রেমের ২২×১৬×n সম্ভাবনা; আর দেখার পাতা"""
import sys,glob,numpy as np,cv2,os; A=sys.argv[:]; sys.argv=['x']; sys.path.insert(0,'/root/ground'); from net import *; import onnxruntime as ort
q=ort.SessionOptions(); q.intra_op_num_threads=2; S=ort.InferenceSession('/root/train/w/bb_dyn.onnx',q,providers=['CPUExecutionProvider']); W,H=256,352
def prep(im):
    h,w=im.shape[:2]
    if h/w>1.4: k=round(w*4/3); t=(h-k)//2; im=im[t:t+k]
    elif h/w<1.2: k=round(h*3/4); l=(w-k)//2; im=im[:,l:l+k]
    return cv2.resize(cv2.resize(im,(2*W,2*H)),(W,H),interpolation=cv2.INTER_AREA)
def feats(fs):
    P=[[],[],[]]; I=[]
    for i in range(0,len(fs),16):
        b=[prep(cv2.imread(f)) for f in fs[i:i+16]]; I+=b
        for a,o in zip(P,S.run(None,{'x':np.stack(b).transpose(0,3,1,2).astype(np.float32)})): a.append(o.astype(np.float16))
    return I,[np.concatenate(p) for p in P]
def run(pt,F):
    h=GroundHead(); h.load_state_dict(torch.load(pt,map_location='cpu')); h.eval(); O=[]
    with torch.inference_mode():
        for i in range(0,len(F[0]),32): O.append(h(*[torch.from_numpy(a[i:i+32].astype(np.float32)) for a in F]).sigmoid().numpy())
    return np.concatenate(O)
COL=[(0,0,255),(0,140,255),(255,0,200),(255,255,0),(0,255,0),(255,80,80)]
def draw(im,o,th=.5):
    im=im.copy(); s=[]
    for k,c in enumerate(CL):
        m=o[k]>th
        for y,x in zip(*np.where(m)): cv2.rectangle(im,(x*16+k,y*16+k),(x*16+14-k,y*16+14-k),COL[k],1)
        if m.sum()>=2: s.append(f'{c[:4]}{np.sort(o[k].ravel())[-2]:.2f}')
    cv2.putText(im,' '.join(s),(2,12),0,.38,(255,255,255),2); cv2.putText(im,' '.join(s),(2,12),0,.38,(0,0,0),1); return im
def sheet(I,O,idx,out,n=10,th=.5):
    T=[draw(I[i],O[i],th) for i in idx]; T+=[np.zeros_like(T[0])]*(-len(T)%n); cv2.imwrite(out,np.vstack([np.hstack(T[i:i+n]) for i in range(0,len(T),n)]),[1,75])
if __name__=='__main__':
    pt=A[1]
    for name,g in(('out','/root/sim/out/*/*.jpg'),('in','/root/sim/in/*/*.jpg')):
        fs=sorted(glob.glob(g)); c=f'/root/ground/fp_{name}.npz'
        if not os.path.exists(c): I,F=feats(fs); np.savez(c,I=np.stack(I),a=F[0],b=F[1],c=F[2])
        Z=np.load(c); I=Z['I']; O=run(pt,[Z['a'],Z['b'],Z['c']]); s=np.sort(O.reshape(*O.shape[:2],-1),2)[:,:,-2]
        print(name,len(fs),*[f"{cl}: "+' '.join(f'>{t}:{np.mean(s[:,k]>t):.3f}' for t in(.4,.5,.6,.7,.8))+' |' for k,cl in enumerate(CL)],sep='\n  ')
        np.savez_compressed(f'/root/ground/fpo_{name}.npz',O=O.astype(np.float16))
        step=13 if name=='out' else 15; sheet(I,O,range(0,len(fs),step),f'/root/look/fp_{name}.jpg')
