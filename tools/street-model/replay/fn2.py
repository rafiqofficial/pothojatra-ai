"""রাস্তা নয় এমন ছবিতে ভুল নাম আর ঢাকার ছবিতে ধরা। fn2.py <head.pt|onnx> [স্কোরের গুণ]"""
import sys,os,json,subprocess; os.chdir('/root/train'); sys.path.insert(0,'/root/train'); ck=sys.argv[1]; out='/tmp/fn_%d.onnx'%os.getpid()
src="""
import sys,json; from common import *
m=build(18); m.load_state_dict(torch.load('runs/mix7.pt',map_location='cpu')['ema'])
if sys.argv[1]!='mix7': h=torch.load(sys.argv[1],map_location='cpu'); m.head.load_state_dict(h['ema'])
m.eval(); m.head.decode_in_inference=False; torch.onnx.export(m,torch.zeros(1,3,352,256),sys.argv[2],input_names=['x'],output_names=['o'],opset_version=14,dynamo=False)
"""
subprocess.run([sys.executable,'-c',src,ck,out],check=True,stderr=subprocess.DEVNULL); os.environ['T']='2'; sys.argv=['x',out,'items.json','1']
import eval3 as E, cv2, numpy as np, collections
class Lz:
    def __getitem__(s,f): return cv2.resize(cv2.imread(f),(448,448),interpolation=cv2.INTER_AREA)
E.AR['L']=Lz(); base=len(E.IT)
for x in json.load(open('room_items.json')):
    if x['p']=='test' and os.path.exists(x['f']): E.IT.append({**x,'b':[[E.ID[b[0]],*b[1:]] for b in x['b']]})
ST={'rickshaw','cng','van','hole','pole','pillar','stairs','stall','barrier'}; TH=dict(rickshaw=.45,cng=.4,van=.45,pole=.45,pillar=.45,hole=.3,stairs=.3,footpath=.4)
rin=[i for i in range(base,len(E.IT)) if E.IT[i]['d']=='room_in']; rout=[i for i in range(base,len(E.IT)) if E.IT[i]['d']=='room_out'][::3]; nav=[i for i in range(base) if E.IT[i]['p']=='test' and E.IT[i]['d']=='nav'][::4]; man=[i for i in range(base) if E.IT[i]['p']=='test' and E.IT[i]['d'] in('man','obs','k7/u')][::2]; oi=[i for i in range(base) if E.IT[i]['p']=='test' and E.IT[i]['d']=='oi'][::3]
for nm,ix in(('ঘর',rin),('বাইরে, ঢাকা নয়',rout)):
    R=[E.run(i) for i in ix]; o=[]
    for k in(1,1.2,1.4):
        n=collections.Counter()
        for r in R: g={E.CL[c] for s,c in zip(r[2],r[3]) if E.CL[c] in TH and s>=TH[E.CL[c]]*k and E.CL[c]!='footpath'}; n.update(g); n['কোনো একটা']+=bool(g)
        o.append((k,{c:f'{v/len(ix)*100:.1f}%' for c,v in n.most_common(8)}))
    print(nm,len(ix),*o,sep='\n   ')
E.table(nav+man+oi,[E.run(i) for i in nav+man+oi],ths=(.3,.4,.45,.5,.6))
if len(sys.argv)>9: pass
