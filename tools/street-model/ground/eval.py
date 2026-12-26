"""আলাদা রাখা ছবিতে মাপ: ছবি-প্রতি সর্বোচ্চ (দুটো ঘর মিললে) সম্ভাবনা; ঠিক ধরা আর মিথ্যা ধরা। eval.py <pt>"""
import sys; A_=sys.argv[:]; sys.argv=['x']; sys.path.insert(0,'/root/ground'); import train as t,torch,numpy as np,json
from net import *; from concurrent.futures import ThreadPoolExecutor
from collections import defaultdict
def run(p,cache='/root/ground/ev.npz'):
    import os
    I=[x for x in t.IT if x['p']=='test']
    if not os.path.exists(cache):
        import onnxruntime as ort
        q=ort.SessionOptions(); q.intra_op_num_threads=4; S=ort.InferenceSession('/root/train/w/bb_dyn.onnx',q,providers=['CPUExecutionProvider']); P=[[],[],[]]
        with ThreadPoolExecutor(4) as ex:
            V=list(ex.map(lambda x:t.view(x,False),I))
        for i in range(0,len(I),32):
            for a,b in zip(P,S.run(None,{'x':np.stack([v[0] for v in V[i:i+32]])})): a.append(b.astype(np.float16))
        np.savez(cache,p2=np.concatenate(P[0]),p1=np.concatenate(P[1]),p0=np.concatenate(P[2]),T=np.stack([v[1] for v in V]),I=np.stack([v[2] for v in V]))
    Z=np.load(cache); h=GroundHead(); h.load_state_dict(torch.load(p,map_location='cpu')); h.eval(); O=[]
    p2,p1,p0=Z['p2'],Z['p1'],Z['p0']
    with torch.inference_mode():
        for i in range(0,len(I),64): O.append(h(*[torch.from_numpy(a[i:i+64].astype(np.float32)) for a in(p2,p1,p0)]).sigmoid().numpy())
    return I,np.concatenate(O),Z['T'],Z['I']
def score(o): return np.sort(o.reshape(len(o),-1),1)[:,-2]  # দ্বিতীয় সর্বোচ্চ ঘর
if __name__=='__main__':
    I,O,T,G=run(A_[1]); src=np.array([x['src'] for x in I]); sc=np.stack([score(O[:,k]) for k in range(len(CL))],1)
    for k,c in enumerate(CL):
        pos=((T[:,k]==1).any((1,2)))|(G[:,k]==1); neg=np.array([x['y'].get(c)==0 or (isinstance(x['y'].get(c),(list,tuple)) and x['y'].get(c)[0]=='box' and not x['y'].get(c)[1]) for x in I])
        s=sc[:,k]; ps,ns=s[pos],np.sort(s[neg])[::-1]; auc=(ps[:,None]>ns[None]).mean()
        print(f'\n{c}: pos {pos.sum()} neg {neg.sum()} AUC {auc:.3f}')
        for th in (.4,.5,.6,.7,.8): print(f'  >{th}: ধরে {np.mean(ps>th):.2f}  মিথ্যা {np.mean(ns>th):.3f} |', ' '.join(f'{q}:{np.mean(s[pos&(src==q)]>th):.2f}' for q in sorted(set(src[pos]))),'| মিথ্যা:',' '.join(f'{q}:{np.mean(s[neg&(src==q)]>th):.2f}' for q in sorted(set(src[neg])) if np.mean(s[neg&(src==q)]>th)>.004))
