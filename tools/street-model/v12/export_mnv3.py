# ছোট MobileNetV3 → TF.js graph model (float16)। export_mnv3.py <ckpt> <out_dir>
import sys,json,os; sys.path.insert(0,'/root/train'); O=sys.argv[:]; sys.argv=sys.argv[:1]
from export_tfjs import X; import numpy as np,torch,torch.nn as nn,timm
class Net(nn.Module):
    def __init__(s,b,n): super().__init__(); s.b=b; s.h=nn.Linear(1024,n)
    def forward(s,x): f=s.b.forward_features(x); f=s.b.forward_head(f,pre_logits=True); return s.h(f)
def load(p):
    D=torch.load(p,map_location='cpu'); m=Net(timm.create_model('mobilenetv3_small_100',pretrained=False),len(D['cl'])); m.load_state_dict({k:v for k,v in D['ema'].items()}); return m.eval(),D
def num(a): return a.detach().numpy()
def main(p,out):
    m,D=load(p); S=D['S']; b=m.b; s=X(); s.nodes.append(dict(name='image',op='Placeholder',input=[],attr=dict(dtype=dict(type='DT_FLOAT'),shape=dict(shape=dict(dim=[dict(size=str(d)) for d in (-1,S,S,3)])))))
    f=lambda v:np.array(v,np.float32)
    hsig=lambda x:s.add('Mul',[s.add('Relu6',[s.add('AddV2',[x,s.const(f(3.))],{})],{}),s.const(f(1/6))],{})
    act=lambda x,a:s.add('Relu',[x],{}) if isinstance(a,nn.ReLU) else s.add('Mul',[x,hsig(x)],{}) if 'wish' in type(a).__name__ else x if isinstance(a,nn.Identity) else 1/0
    def cb(x,c,bn):
        g=bn.weight/torch.sqrt(bn.running_var+bn.eps); W=num(c.weight*g[:,None,None,None]); B=num(bn.bias-bn.running_mean*g); return act(s.conv(x,W,B,c.stride[0],c.padding[0],c.groups>1),bn.act)
    mean=lambda x:s.add('Mean',[x,s.const(np.array([1,2],np.int64),'ax')],dict(Tidx=dict(type='DT_INT32'),keep_dims=dict(b=True)))
    pl=lambda x,c:s.conv(x,num(c.weight),num(c.bias),1,0,False)
    x=s.add('Mul',[s.add('Sub',['image',s.const(f([123.675,116.28,103.53]))],{}),s.const(f([1/58.395,1/57.12,1/57.375]))],{}); x=cb(x,b.conv_stem,b.bn1)
    for st in b.blocks:
        for k in st:
            y=x
            if type(k).__name__=='ConvBnAct': x=cb(x,k.conv,k.bn1); continue
            if hasattr(k,'conv_pw') and type(k).__name__=='InvertedResidual': y=cb(y,k.conv_pw,k.bn1); y=cb(y,k.conv_dw,k.bn2); last=(k.conv_pwl,k.bn3)
            else: y=cb(y,k.conv_dw,k.bn1); last=(k.conv_pw,k.bn2)
            if not isinstance(k.se,nn.Identity): q=mean(y); q=s.add('Relu',[pl(q,k.se.conv_reduce)],{}); y=s.add('Mul',[y,hsig(pl(q,k.se.conv_expand))],{})
            y=cb(y,*last); x=s.add('AddV2',[y,x],{}) if k.has_skip else y
    x=mean(x); x=act(pl(x,b.conv_head),b.act2); W=num(m.h.weight)[:,:,None,None]; x=s.conv(x,W,num(m.h.bias),1,0,False); x=s.add('Reshape',[x,s.const(np.array([-1,len(D['cl'])]),'rs')],{}); s.nodes.append(dict(name='probs',op='Softmax',input=[x],attr=dict(T=dict(type='DT_FLOAT'))))
    os.makedirs(out,exist_ok=True); spec=[]; buf=b''
    for n,a in s.w:
        if a.dtype==np.int32: spec.append(dict(name=n,shape=list(a.shape),dtype='int32')); buf+=a.astype('<i4').tobytes()
        else: spec.append(dict(name=n,shape=list(a.shape),dtype='float32',quantization=dict(dtype='float16',original_dtype='float32'))); buf+=a.astype('<f2').tobytes()
    open(out+'/weights-1.bin','wb').write(buf)
    dim=[dict(size=str(d)) for d in (-1,S,S,3)]
    json.dump(dict(format='graph-model',generatedBy='pothojatra export_mnv3.py',convertedBy=None,modelTopology=dict(node=s.nodes,library={},versions=dict(producer=1)),signature=dict(inputs=dict(image=dict(name='image:0',dtype='DT_FLOAT',tensorShape=dict(dim=dim))),outputs=dict(probs=dict(name='probs:0',dtype='DT_FLOAT'))),weightsManifest=[dict(paths=['weights-1.bin'],weights=spec)],userDefinedMetadata=dict(classes=D['cl'],size=S)),open(out+'/model.json','w'),separators=(',',':'))
    print('nodes',len(s.nodes),'bytes',len(buf))
    rng=np.random.default_rng(0); im=np.uint8(rng.integers(0,256,(1,S,S,3))); im=np.uint8(np.clip(np.cumsum(im.astype(float)-127,1)*.3+127,0,255)); t=(torch.from_numpy(im).float()-torch.tensor([123.675,116.28,103.53]))/torch.tensor([58.395,57.12,57.375])
    with torch.inference_mode(): p=m(t.permute(0,3,1,2)).softmax(1).numpy()
    json.dump(dict(img=im.ravel().tolist(),p=p[0].tolist()),open('/tmp/ref_'+os.path.basename(out)+'.json','w')); print(p.round(3))
main(O[1],O[2])
