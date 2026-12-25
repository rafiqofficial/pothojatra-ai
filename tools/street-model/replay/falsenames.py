"""রাস্তা নয় এমন ছবিতে রাস্তার মডেল কত ভুল নাম বলে। falsenames.py <onnx> <items.json> [STEP]"""
import sys,os,json; os.chdir('/root/train'); sys.path.insert(0,'/root/train'); ST=int(sys.argv[3]) if len(sys.argv)>3 else 1; sys.argv=['x',sys.argv[1],sys.argv[2],'1']; os.environ.setdefault('T','3')
import eval3 as E, cv2, numpy as np, collections
class Lz:
    def __getitem__(s,f): return cv2.resize(cv2.imread(f),(448,448),interpolation=cv2.INTER_AREA)
E.AR['L']=Lz(); IN=set('chair couch bed'.split())
TH=dict(person=.5,rickshaw=.45,cng=.4,van=.45,car=.45,bus=.45,truck=.45,motorcycle=.45,bicycle=.45,pole=.45,pillar=.45,hole=.3,stairs=.3,footpath=.4)
L=[x for x in json.load(open('/root/data/lvis/pick.json')) if x['p']=='test']; H={x['id'].lstrip('0'):x for x in L}
import zipfile
C=json.load(open('/root/data/scenes.json')) if os.path.exists('/root/data/scenes.json') else {}
base=len(E.IT)
for x in L:
    f=f"/root/data/extra/lvis_{x['id']}.jpg"; E.IT.append(dict(a='L',i=f,f=f,p='test',d='in' if C.get(x['id'].lstrip('0'))=='in' else 'out',ar=x['wh'][0]/x['wh'][1],kn=[],b=[]))
if __name__=='__main__':
    sel=[i for i in range(base,len(E.IT))][::ST]; n=collections.Counter(); T=collections.Counter()
    for i in sel:
        r=E.run(i); d=E.IT[i]['d']; T[d]+=1; got={E.CL[c] for s,c in zip(r[2],r[3]) if s>=TH.get(E.CL[c],2)}; n.update((d,c) for c in got); n[d,'রাস্তার নাম']+=bool(got&{'rickshaw','cng','van','hole','pole','pillar','stairs'})
    for d in T: print(d,T[d],{c:round(v/T[d],3) for (q,c),v in n.most_common() if q==d})
