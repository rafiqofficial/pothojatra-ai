# ধাপের মডেলের কাঁচা উত্তর: st2_eval.py <st2.pt> <out.json> <sanpo|hard|nav|dir:পথ|vid:নাম>
import sys,json,glob,os; B=sys.argv[:]; sys.argv=['x','1','y']; sys.path[:0]=['/root/v12']; import train_st2 as T; from step_data import *; import torch; torch.set_num_threads(1)
m=T.StepNet(pre=False); m.load_state_dict(torch.load(B[1],map_location='cpu')); m.eval()
def run(c):
    with torch.inference_mode(): z=m(torch.from_numpy(np.ascontiguousarray(T.norm(c),np.float32))[None])[0,:3].sigmoid().permute(1,2,0).numpy()
    return [round(float(v),2) for v in z.ravel()]
def fit(im):
    a,b=im.shape[:2]; w=min(b,int(a*W/H)); a2=min(a,int(w*H/W)); y=(a-a2) if b>a else (a-a2)//2; x=(b-w)//2; im=im[y:y+a2,x:x+w]; im=cv2.resize(cv2.resize(im,(2*W,2*H)),(W,H),interpolation=cv2.INTER_AREA); return im.transpose(2,0,1).astype(np.float32)
R=[]; k=B[3]; nm=lambda x:x['f'].split('/')[-1]
if k=='sanpo':
    for x in T.POS+T.NEG:
        if x['p']=='test': c,Z,kd=T.view2(x,False); R.append(dict(f=nm(x),src=x['src'],k=kd,z=run(c)))
elif k=='hard':
    L=[x for x in T.HARD if x['p']=='test']; random.Random(0).shuffle(L)
    for x in L[:700]: c,Z,kd=T.view2(x,False); R.append(dict(f=nm(x),src=x['src'],k='none',z=run(c)))
elif k=='nav':
    os.chdir('/root/ground'); sys.path.insert(0,'/root/ground'); [sys.modules.pop(q,None) for q in('data','train','net')]; import train as gt
    L=[x for x in gt.IT if x['p']=='test' and x['src'] in('nav','nav_pole')]
    for x in L[::2]: c=np.asarray(gt.view(x,False)[0]); R.append(dict(f=x['f'],src='nav',k='?',z=run(np.ascontiguousarray(c,np.float32))))
else:
    d=k.split(':')[1]; fs=sorted(glob.glob(d+'/*.jpg')) if k[:3]=='dir' else sorted(glob.glob(f'/root/sim/{d}/*/*.jpg'))
    for f in fs: R.append(dict(f='/'.join(f.split('/')[-2:]),src=k,k='?',z=run(fit(cv2.imread(f)))))
json.dump(R,open(B[2],'w')); print(k,len(R))
