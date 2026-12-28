# gnight.py <ground.pt> [day|night]: মাটির মাথা রাতের মতো ছবিতে কেমন
import sys; ARG=sys.argv[:]; sys.argv=['x']; sys.path[:0]=['/root/ground','/root/v10/scripts']; import train as t,torch,numpy as np,cv2; from net import *; from synth import night
torch.set_num_threads(1); h=GroundHead(); h.load_state_dict(torch.load(ARG[1],map_location='cpu')); h.eval(); I=[x for x in t.IT if x['p']=='test' and x['src'] not in('oi','stair7','sanpo')]; r=np.random.default_rng(0); I=[I[i] for i in r.permutation(len(I))[:1100]]; O,Ts,Gs=[],[],[]
for n,x in enumerate(I):
    c,T,G=t.view(x,False); im=np.asarray(c).transpose(1,2,0).astype(np.uint8)
    if len(ARG)>2 and ARG[2]=='night': im=night(im,np.random.default_rng(n))
    with torch.inference_mode(): O.append(h(*[torch.from_numpy(a) for a in t.feat(im.transpose(2,0,1).astype(np.float32))]).sigmoid()[0].numpy())
    Ts.append(T); Gs.append(G)
O=np.stack(O); T=np.stack(Ts); G=np.stack(Gs); TH=dict(hole=(.35,.5),broken=(.5,.7),heap=(.55,.7),pole=(.4,.6),stairs=(.4,.75),zebra=(.6,.9))
for k,c in enumerate(CL):
    s=np.sort(O[:,k].reshape(len(O),-1),1)[:,-2]; pos=(T[:,k]==1).any((1,2))|(G[:,k]==1); neg=np.array([x['y'].get(c)==0 or (isinstance(x['y'].get(c),(list,tuple)) and x['y'].get(c)[0]=='box' and not x['y'].get(c)[1]) for x in I])
    print(c.ljust(7),'আছে',pos.sum(),'নেই',neg.sum(),'AUC %.3f'%(s[pos][:,None]>s[neg][None]).mean(),*['>%.2f ধরে %.0f%% মিথ্যা %.1f%%'%(a,100*(s[pos]>a).mean(),100*(s[neg]>a).mean()) for a in TH[c]])
