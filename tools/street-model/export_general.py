"""সাধারণ মডেল (আসল YOLOX-nano, COCO-র ৮০ শ্রেণি, না বদলে) + নতুন জিনিসের মাথা → TF.js। export_general.py <x.pt> <out>  (REF=ছবি দিলে মিলিয়ে দেখার সংখ্যা)"""
import sys,os; sys.path.insert(0,'/root/train'); import export_tfjs as E, numpy as np; from common import *
N='person,bicycle,car,motorcycle,airplane,bus,train,truck,boat,traffic light,fire hydrant,stop sign,parking meter,bench,bird,cat,dog,horse,sheep,cow,elephant,bear,zebra,giraffe,backpack,umbrella,handbag,tie,suitcase,frisbee,skis,snowboard,sports ball,kite,baseball bat,baseball glove,skateboard,surfboard,tennis racket,bottle,wine glass,cup,fork,knife,spoon,bowl,banana,apple,sandwich,orange,broccoli,carrot,hot dog,pizza,donut,cake,chair,couch,potted plant,bed,dining table,toilet,tv,laptop,mouse,remote,keyboard,cell phone,microwave,oven,toaster,sink,refrigerator,book,clock,vase,scissors,teddy bear,hair drier,toothbrush'.split(','); assert len(N)==80
def more(s,hd,p2,p1,p0):
    pr=lambda l,x: s.conv(x,l.weight.detach().numpy(),l.bias.detach().numpy(),1,0,False); outs=[]
    for k,f in enumerate((p2,p1,p0)):
        f=s.run(hd.stems[k],f); c=s.run(hd.cls_convs[k],f); r=s.run(hd.reg_convs[k],f)
        o=s.cat([pr(hd.reg_preds[k],r),s.add('Sigmoid',[pr(hd.obj_preds[k],r)],{}),s.add('Sigmoid',[pr(hd.cls_preds[k],c)],{})]); outs.append(s.add('Reshape',[o,s.const(np.array([-1,5+hd.num_classes]),'rs')],{}))
    s.nodes.append(dict(name='more',op='ConcatV2',input=outs+[s.const(np.array(0,np.int64),'ax')],attr=dict(T=dict(type='DT_FLOAT'),N=dict(i='3'),Tidx=dict(type='DT_INT32'))))
Z=torch.load(sys.argv[1],map_location='cpu'); XC=Z['cl']; m=build(80); m.load_state_dict(torch.load('/root/train/w/yolox_nano.pth',map_location='cpu')['model']); m.eval(); hx=build(len(XC)).head; hx.load_state_dict(Z['ema']); hx.eval()
src=open('/root/train/export_tfjs.py').read(); src=src[src.index('def export('):src.index("if __name__=='__main__'")]
src=src.replace("; hd=m.head; outs=[]","; MORE(s,HX,p2,p1,p0); hd=m.head; outs=[]").replace("outputs=dict(boxes=dict(name='boxes:0',dtype='DT_FLOAT'))","outputs=dict(boxes=dict(name='boxes:0',dtype='DT_FLOAT'),more=dict(name='more:0',dtype='DT_FLOAT'))").replace("userDefinedMetadata=dict(classes=classes,input=[H,W])","userDefinedMetadata=dict(classes=classes,input=[H,W],more=XC)")
assert 'MORE(s' in src and 'more=XC' in src; G=dict(vars(E)); G.update(MORE=more,HX=hx,XC=XC); exec(src,G); G['export'](m,sys.argv[2],352,256,N)
if os.environ.get('REF'):
    im=cv2.resize(cv2.imread(os.environ['REF']),(256,352)); cv2.imwrite('/root/work/ref7.png',im); m.head.decode_in_inference=hx.decode_in_inference=False
    with torch.inference_mode(): f=m.backbone(torch.from_numpy(im.transpose(2,0,1)[None].copy()).float()); a=m.head(f)[0].numpy(); b=hx(f)[0].numpy()
    for t,o in(('boxes',a),('more',b)): j=(o[:,4]*o[:,5:].max(1)).argsort()[::-1][:3]; print(t,o.shape,j.tolist(),[round(float(v),3) for v in (o[:,4]*o[:,5:].max(1))[j]],[int(v) for v in o[j,5:].argmax(1)])
