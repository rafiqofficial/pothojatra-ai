"""YOLOX-nano (PyTorch) → TF.js graph model (float16)। ব্যবহার: [ITEMS=bnitems.json] export_tfjs.py <ckpt> <out_dir> [H W]  (H W: ভালো চলে এমন মাপ)"""
import sys,json,math,os; from common import *
from yolox.models.network_blocks import BaseConv,DWConv,Bottleneck,CSPLayer,SPPBottleneck,Focus
class X:
    def __init__(s): s.nodes=[]; s.w=[]; s.n=0
    def name(s,p): s.n+=1; return f'{p}{s.n}'
    def add(s,op,inp,attr,p=None): n=s.name(p or op.lower()); s.nodes.append(dict(name=n,op=op,input=inp,attr={'T':{'type':'DT_FLOAT'},**attr})); return n
    def const(s,a,p='w'):
        a=np.asarray(a); n=s.name(p); I=a.dtype.kind=='i'; s.w.append((n,a.astype(np.int32 if I else np.float32)))
        s.nodes.append(dict(name=n,op='Const',input=[],attr=dict(dtype=dict(type='DT_INT32' if I else 'DT_FLOAT'),value=dict(tensor=dict(dtype='DT_INT32' if I else 'DT_FLOAT',tensorShape=dict(dim=[dict(size=str(d)) for d in a.shape]))))))
        return n
    def il(s,v): return dict(list=dict(i=[str(i) for i in v]))
    def conv(s,x,W,b,stride,pad,dw):  # W: torch (o,i/g,k,k)
        k=W.shape[2]; at=dict(strides=s.il([1,stride,stride,1]),dilations=s.il([1,1,1,1]),data_format=dict(s='TkhXQw=='))
        if stride==1 and pad==(k-1)//2: at['padding']=dict(s='U0FNRQ==')            # SAME
        elif pad==0: at['padding']=dict(s='VkFMSUQ=')                                 # VALID
        else: at['padding']=dict(s='RVhQTElDSVQ='); at['explicit_paddings']=s.il([0,0,pad,pad,pad,pad,0,0])  # EXPLICIT
        w=W.transpose(2,3,0,1) if dw else W.transpose(2,3,1,0)
        at.update(num_args=dict(i='1'),fused_ops=dict(list=dict(s=['Qmlhc0FkZA=='])),epsilon=dict(f=0))   # BiasAdd
        return s.add('FusedDepthwiseConv2dNative' if dw else '_FusedConv2D',[x,s.const(w),s.const(b,'b')],at,'c')
    def silu(s,x): return s.add('Mul',[x,s.add('Sigmoid',[x],{})],{})
    def cat(s,xs,axis=3): return s.add('ConcatV2',xs+[s.const(np.array(axis,np.int64),'ax')],dict(N=dict(i=str(len(xs))),Tidx=dict(type='DT_INT32')))
    def base(s,m,x,focus=False,flip=False):
        c,bn=m.conv,m.bn; g=(bn.weight/torch.sqrt(bn.running_var+bn.eps)).detach(); W=(c.weight.detach()*g[:,None,None,None]).numpy(); b=(bn.bias-bn.running_mean*g).detach().numpy(); st,pad=c.stride[0],c.padding[0]
        if focus:  # Focus + 3x3 = একটি 6x6 stride-2 কনভোলিউশন; ইনপুট RGB তাই BGR চ্যানেল উল্টানো
            o=W.shape[0]; V=np.zeros((o,3,6,6),W.dtype)
            for q,(dy,dx) in enumerate(((0,0),(1,0),(0,1),(1,1))): V[:,:,dy::2,dx::2]=W[:,q*3:q*3+3]
            W=V[:,::-1]; st,pad=2,2
        return s.silu(s.conv(x,W,b,st,pad,c.groups>1))
    def run(s,m,x):
        if isinstance(m,BaseConv): return s.base(m,x)
        if isinstance(m,DWConv): return s.base(m.pconv,s.base(m.dconv,x))
        if isinstance(m,Focus): return s.base(m.conv,x,True)
        if isinstance(m,Bottleneck): y=s.run(m.conv2,s.run(m.conv1,x)); return s.add('AddV2',[y,x],{}) if m.use_add else y
        if isinstance(m,CSPLayer): a=s.run(m.conv1,x); b=s.run(m.conv2,x); return s.run(m.conv3,s.cat([s.run(m.m,a),b]))
        if isinstance(m,SPPBottleneck):
            x=s.run(m.conv1,x); return s.run(m.conv2,s.cat([x]+[s.add('MaxPool',[x],dict(ksize=s.il([1,p.kernel_size]*1+[p.kernel_size,1]),strides=s.il([1,1,1,1]),padding=dict(s='U0FNRQ=='),data_format=dict(s='TkhXQw=='))) for p in m.m]))
        if isinstance(m,nn.Sequential):
            for l in m: x=s.run(l,x)
            return x
        raise TypeError(type(m))
def export(m,out,H,W,classes,shard=4<<20):
    # ইনপুটের মাপ খোলা রাখা হয়েছে (৩২-এর গুণিতক যেকোনো H×W), যাতে খাড়া-আড়াআড়ি দুই ছবিতেই বস্তুর আকার ঠিক থাকে
    m.eval(); s=X(); s.nodes.append(dict(name='image',op='Placeholder',input=[],attr=dict(dtype=dict(type='DT_FLOAT'),shape=dict(shape=dict(dim=[dict(size=str(d)) for d in (1,-1,-1,3)])))))
    B=m.backbone; K=B.backbone; I32={'type':'DT_INT32'}; size=lambda r: s.add('Slice',[s.add('Shape',[r],dict(out_type=I32)),s.const(np.array([1]),'at'),s.const(np.array([2]),'n')],dict(T=I32,Index=I32)); up=lambda x,r: s.add('ResizeNearestNeighbor',[x,size(r)],dict(align_corners=dict(b=False),half_pixel_centers=dict(b=False)))
    x=s.run(K.stem,'image'); x=s.run(K.dark2,x); x2=s.run(K.dark3,x); x1=s.run(K.dark4,x2); x0=s.run(K.dark5,x1)
    f0=s.run(B.lateral_conv0,x0); y=s.run(B.C3_p4,s.cat([up(f0,x1),x1])); f1=s.run(B.reduce_conv1,y); p2=s.run(B.C3_p3,s.cat([up(f1,x2),x2]))
    p1=s.run(B.C3_n3,s.cat([s.run(B.bu_conv2,p2),f1])); p0=s.run(B.C3_n4,s.cat([s.run(B.bu_conv1,p1),f0])); hd=m.head; outs=[]
    pr=lambda l,x: s.conv(x,l.weight.detach().numpy(),l.bias.detach().numpy(),1,0,False)
    for k,(f,st) in enumerate(zip((p2,p1,p0),(8,16,32))):
        f=s.run(hd.stems[k],f); c=s.run(hd.cls_convs[k],f); r=s.run(hd.reg_convs[k],f)
        o=s.cat([pr(hd.reg_preds[k],r),s.add('Sigmoid',[pr(hd.obj_preds[k],r)],{}),s.add('Sigmoid',[pr(hd.cls_preds[k],c)],{})])
        outs.append(s.add('Reshape',[o,s.const(np.array([-1,5+len(classes)]),'rs')],{}))
    s.nodes.append(dict(name='boxes',op='ConcatV2',input=outs+[s.const(np.array(0,np.int64),'ax')],attr=dict(T=dict(type='DT_FLOAT'),N=dict(i='3'),Tidx=dict(type='DT_INT32'))))
    os.makedirs(out,exist_ok=True); spec=[]; buf=b''; mx=0
    for n,a in s.w:
        if a.dtype==np.int32: spec.append(dict(name=n,shape=list(a.shape),dtype='int32')); buf+=a.astype('<i4').tobytes()
        else: mx=max(mx,np.abs(a).max()); spec.append(dict(name=n,shape=list(a.shape),dtype='float32',quantization=dict(dtype='float16',original_dtype='float32'))); buf+=a.astype('<f2').tobytes()
    paths=[]
    for i in range(0,len(buf),shard): p=f'weights-{i//shard+1}.bin'; open(f'{out}/{p}','wb').write(buf[i:i+shard]); paths.append(p)
    json.dump(dict(format='graph-model',generatedBy='pothojatra export_tfjs.py',convertedBy=None,modelTopology=dict(node=s.nodes,library={},versions=dict(producer=1)),
        signature=dict(inputs=dict(image=dict(name='image:0',dtype='DT_FLOAT',tensorShape=dict(dim=[dict(size=str(d)) for d in (1,-1,-1,3)]))),outputs=dict(boxes=dict(name='boxes:0',dtype='DT_FLOAT'))),
        weightsManifest=[dict(paths=paths,weights=spec)],userDefinedMetadata=dict(classes=classes,input=[H,W])),open(f'{out}/model.json','w'),separators=(',',':'))
    print('nodes',len(s.nodes),'bytes',len(buf),'max|w|',mx)
if __name__=='__main__':
    src,out=sys.argv[1:3]; H,W=map(int,sys.argv[3:5]) if len(sys.argv)>4 else (416,416)
    cl=json.load(open(os.environ.get('ITEMS','items.json')))['cl']; m=build(len(cl)); m.load_state_dict(torch.load(src,map_location='cpu')['ema'])
    export(m,out,H,W,cl)
    # মিলিয়ে দেখার জন্য: একটি ছবির উত্তর
    if os.environ.get('REF'):
        im=cv2.resize(cv2.imread(os.environ['REF']),(W,H)); cv2.imwrite(out+'/ref.png',im); m.eval(); m.head.decode_in_inference=False
        with torch.inference_mode(): o=m(torch.from_numpy(im.transpose(2,0,1)[None].copy()).float())[0].numpy()
        o.astype('<f4').tofile(out+'/ref.f32'); print('ref',o.shape,o[:,4].max())
