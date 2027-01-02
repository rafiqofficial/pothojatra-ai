# গাড়ির পরীক্ষার ছবিতে দ্বিতীয়বার দেখার উত্তর যোগ: vdump12.py <nm.pt> <out> <part> <n>
import sys,json,os; B=sys.argv[:]; sys.argv=['x']; import numpy as np,cv2,torch
src=open('/root/v10/scripts/vdump.py').read(); ns=dict(json=json,cv2=cv2,np=np,W=256,H=352); import random; ns['random']=random; i=src.index('def crop(x)'); exec(src[i:src.index("if __name__")],ns); vc=ns['crop']
s2=open('/root/v12/addv.py').read(); k=s2.index("src=open("); e=s2.index("M=np.array"); z={}; A=[0,0,0,0,B[1]]; exec(s2[k:e].split('J=json')[0].split('\n')[0],dict(globals(),A=A),z); globals().update(z); torch.set_num_threads(1)
M=np.array([123.675,116.28,103.53],np.float32); SD=np.array([58.395,57.12,57.375],np.float32); exec(s2[s2.index('def crop('):s2.index('def go(')]); W_=set('rickshaw auto cng van bus truck car motorcycle bicycle'.split())
I=[x for x in json.load(open('/root/v10/items_v.json')) if x['p']=='test']; J=json.load(open('/tmp/v_t10a.json')); p,n=int(B[3]),int(B[4]); R=[]; seq=[]
for q in range(4): seq+=I[q::4]
j=0; K=[]
for x in seq:
    if j<len(J) and x['n']==J[j]['n'] and x['d']==J[j]['d']: K.append((x,J[j])); j+=1
assert j==len(J),(j,len(J))
for x,r in K[p::n]:
    im,G=vc(x); assert G==r['G']; D=[d[2:] for d in r['s']+r['g'] if d[0] in W_ and d[1]>=.15]
    if D:
        with torch.inference_mode(): P=m(torch.from_numpy(np.stack([crop(im,b) for b in D]))).softmax(1).numpy()
        r['v']=[[b,{c:round(float(q),3) for c,q in zip(CL,pp)}] for b,pp in zip(D,P)]
    R.append(r)
json.dump(R,open(f'{B[2]}.{p}','w')); print(p,len(R))
