# evc.py <head.pt> <out.json> [night]: আলাদা রাখা সব ছবিতে (ঢাকা ফোন, নতুন, পুরনো ঢাকা, SANPO) দূরত্ব + মাটির ছক + সত্যি দূরত্ব
import sys,json,glob,pickle,os,copy,time,math; ARG=sys.argv[:]; sys.argv=['x']; sys.path[:0]=['/root/depth','/root/v10/scripts']
from train_c10 import *; torch.set_num_threads(1); K=torch.load(ARG[1],map_location='cpu'); FL='f.weight' in K; h=Clear2(NT) if FL else ClearHead(NT); h.load_state_dict(K); h.eval(); NG=len(ARG)>3
C='/root/v10/test_all.pkl'
if not os.path.exists(C):
    M=pickle.load(open('/root/v10/fl.pkl','rb')); X=[]
    for src,pat in(('dsc','/root/v10/nwd*.pkl'),('new','/root/v10/nw[0-9].pkl'),('dhaka','/root/depth/dh*.pkl'),('sanpo','/root/depth/sp*.pkl')):
        q=[x for x in load(pat) if x[4]]; X+=[(src if src!='new' else x[5],x[0],*sample2(x,M.get(x[0]),np.random.default_rng(0),False)) for x in q]
    pickle.dump(X,open(C,'wb'),4)
X=pickle.load(open(C,'rb')); R=[]
for i in range(0,len(X),16):
    B=[x[2] for x in X[i:i+16]]; B=[night(b,np.random.default_rng(i+j)) for j,b in enumerate(B)] if NG else B; f=[torch.from_numpy(a) for a in feat(np.ascontiguousarray(np.stack(B)))]
    with torch.inference_mode(): y=h(*f); y,z=(y[0].sigmoid().numpy(),y[1].sigmoid().numpy()) if FL else (y.sigmoid().numpy(),None)
    for j,x in enumerate(X[i:i+16]): R.append(dict(src=x[0],f=x[1],O=[round(float(min(v,20)),2) for v in x[3]],T=[int(v) for v in x[4].ravel()],P=[round(float(v),3) for v in y[j].ravel()],Z=[round(float(v),2) for v in z[j].ravel()] if FL else None))
json.dump(R,open(ARG[2],'w')); print(len(R))
