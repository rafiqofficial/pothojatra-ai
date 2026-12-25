"""নতুন মাথার ফল আলাদা রাখা ছবিতে। evx.py <x.pt> [STEP] [উৎস,…]"""
import sys,os,json; os.chdir('/root/train'); sys.path.insert(0,'/root/train'); ck=sys.argv[1]; ST=int(sys.argv[2]) if len(sys.argv)>2 else 2; DM=(sys.argv[3] if len(sys.argv)>3 else 'lvis,oi2,oi,nav,sp,bn,obs').split(',')
import subprocess,cv2,numpy as np; out='/tmp/evx_%d.onnx'%os.getpid()
src="""
import sys,json; from common import *
Z=torch.load(sys.argv[1],map_location='cpu'); m=build(80); m.load_state_dict(torch.load('w/yolox_nano.pth',map_location='cpu')['model']); h=build(len(Z['cl'])).head; h.load_state_dict(Z['ema']); m.head=h; m.eval(); m.head.decode_in_inference=False
torch.onnx.export(m,torch.zeros(1,3,352,256),sys.argv[2],input_names=['x'],output_names=['o'],opset_version=14,dynamo=False); json.dump(dict(cl=Z['cl'],ep=Z['ep']),open(sys.argv[2][:-4]+'json','w'))
"""
subprocess.run([sys.executable,'-c',src,ck,out],check=True,stderr=subprocess.DEVNULL); XC=json.load(open(out[:-4]+'json'))
Z=json.load(open('items3.json')); CL=Z['cl']; CL+=[c for c in XC['cl'] if c not in CL]; ID={c:i for i,c in enumerate(CL)}
for x in json.load(open('/root/data/lvis/pick.json')):
    f=f"/root/data/extra/lvis_{x['id']}.jpg"
    if x['p']=='test' and os.path.exists(f): Z['items'].append(dict(a='L',i=f,f=f,p='test',d='lvis',ar=x['wh'][0]/x['wh'][1],kn=[k for k in x['kn'] if k!='pole']+['note'],b=[[ID[b[0]],*b[1:]] for b in x['b'] if b[0]!='pole']))
Z['items']=[x for x in Z['items'] if x['p']=='test' and x['d'] in DM]; Z['cl']=CL; json.dump(Z,open('/tmp/evx_items.json','w')); os.environ['ITEMS3']='/tmp/evx_items.json'
sys.argv=['x',out,out[:-4]+'json','1']; import eval3 as E
class Lz:
    def __getitem__(s,f): return cv2.resize(cv2.imread(f),(448,448),interpolation=cv2.INTER_AREA)
E.AR['L']=Lz()
if __name__=='__main__':
    print('ep',XC['ep']); ix=list(range(len(E.IT)))[::ST]; R=[E.run(i) for i in ix]; E.table(ix,R,ths=(.25,.3,.35,.4,.5))
    for d in DM:
        s=[r for i,r in zip(ix,R) if E.IT[i]['d']==d]; print(d,len(s),'কোন ছবিতে কী বলেছে @.35:',{c:sum(E.has(r,c,.35) for r in s) for c in XC['cl']})
