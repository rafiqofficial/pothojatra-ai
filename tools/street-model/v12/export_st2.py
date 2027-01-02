# ধাপের মডেল → TF.js graph model (float16)। export_st2.py <st2.pt> <out_dir>
import sys,json,os; O=sys.argv[:]; sys.argv=['x','1','y']; sys.path[:0]=['/root/train','/root/v12']
from export_tfjs import X; import numpy as np,torch,torch.nn as nn; import train_st2 as T
m=T.StepNet(pre=False); m.load_state_dict(torch.load(O[1],map_location='cpu')); m.eval(); s=X(); num=lambda a:a.detach().numpy(); f=lambda v:np.array(v,np.float32)
s.nodes.append(dict(name='image',op='Placeholder',input=[],attr=dict(dtype=dict(type='DT_FLOAT'),shape=dict(shape=dict(dim=[dict(size=str(d)) for d in (-1,352,256,3)])))))
hsig=lambda x:s.add('Mul',[s.add('Relu6',[s.add('AddV2',[x,s.const(f(3.))],{})],{}),s.const(f(1/6))],{})
act=lambda x,a:s.add('Relu',[x],{}) if isinstance(a,nn.ReLU) else s.add('Mul',[x,hsig(x)],{}) if 'wish' in type(a).__name__ else x if isinstance(a,nn.Identity) else 1/0
def cb(x,c,bn,a=None):
    g=bn.weight/torch.sqrt(bn.running_var+bn.eps); W=num(c.weight*g[:,None,None,None]); B=num(bn.bias-bn.running_mean*g); return act(s.conv(x,W,B,c.stride[0],c.padding[0],c.groups>1),a if a is not None else bn.act)
mean=lambda x:s.add('Mean',[x,s.const(np.array([1,2],np.int64),'ax')],dict(Tidx=dict(type='DT_INT32'),keep_dims=dict(b=True))); pl=lambda x,c:s.conv(x,num(c.weight),num(c.bias),1,0,False)
def seq(x,q):
    if isinstance(q[0],nn.Sequential):
        for k in q: x=seq(x,k)
        return x
    return cb(x,q[0],q[1],q[2])
def block(x,k):
    y=x
    if hasattr(k,'conv_pw') and type(k).__name__=='InvertedResidual': y=cb(y,k.conv_pw,k.bn1); y=cb(y,k.conv_dw,k.bn2); last=(k.conv_pwl,k.bn3)
    else: y=cb(y,k.conv_dw,k.bn1); last=(k.conv_pw,k.bn2)
    if not isinstance(k.se,nn.Identity): q=mean(y); q=s.add('Relu',[pl(q,k.se.conv_reduce)],{}); y=s.add('Mul',[y,hsig(pl(q,k.se.conv_expand))],{})
    y=cb(y,*last); return s.add('AddV2',[y,x],{}) if k.has_skip else y
pool=lambda x,n:s.add('AvgPool',[x],dict(ksize=s.il([1,n,n,1]),strides=s.il([1,n,n,1]),padding=dict(s='VkFMSUQ='),data_format=dict(s='TkhXQw==')))
x=s.add('Mul',[s.add('Sub',['image',s.const(f([123.675,116.28,103.53]))],{}),s.const(f([1/58.395,1/57.12,1/57.375]))],{}); x=cb(x,m.stem,m.bn1); F=[]
for i,st in enumerate(m.blocks):
    for k in st: x=block(x,k)
    if i in(0,1,3,4): F.append(x)
up=s.add('ResizeNearestNeighbor',[seq(F[3],m.d),s.const(np.array([22,16],np.int64),'sz')],dict(align_corners=dict(b=False),half_pixel_centers=dict(b=False)))
y=seq(s.cat([pool(seq(F[0],m.a),4),pool(seq(F[1],m.b),2),seq(F[2],m.c),up]),m.m)
for r in m.r: y=s.add('AddV2',[y,seq(y,r)],{})
W=num(m.t.weight)[:3]; y=s.conv(y,W,num(m.t.bias)[:3],1,0,False); s.nodes.append(dict(name='step',op='Sigmoid',input=[y],attr=dict(T=dict(type='DT_FLOAT'))))
os.makedirs(O[2],exist_ok=True); spec=[]; buf=b''
for n,a in s.w:
    if a.dtype==np.int32: spec.append(dict(name=n,shape=list(a.shape),dtype='int32')); buf+=a.astype('<i4').tobytes()
    else: spec.append(dict(name=n,shape=list(a.shape),dtype='float32',quantization=dict(dtype='float16',original_dtype='float32'))); buf+=a.astype('<f2').tobytes()
open(O[2]+'/weights-1.bin','wb').write(buf); dim=[dict(size=str(d)) for d in (-1,352,256,3)]
json.dump(dict(format='graph-model',generatedBy='pothojatra export_st2.py',convertedBy=None,modelTopology=dict(node=s.nodes,library={},versions=dict(producer=1)),signature=dict(inputs=dict(image=dict(name='image:0',dtype='DT_FLOAT',tensorShape=dict(dim=dim))),outputs=dict(step=dict(name='step:0',dtype='DT_FLOAT'))),weightsManifest=[dict(paths=['weights-1.bin'],weights=spec)],userDefinedMetadata=dict(classes=['step','up','down'],input=[352,256])),open(O[2]+'/model.json','w'),separators=(',',':'))
rng=np.random.default_rng(0); im=np.uint8(np.clip(np.cumsum(rng.normal(0,9,(352,256,3)),1)+127,0,255)); im.tofile('/tmp/ref_step.u8')
with torch.inference_mode(): p=m(torch.from_numpy(np.ascontiguousarray(T.norm(im[:,:,::-1].transpose(2,0,1).astype(np.float32)),np.float32))[None])[0,:3].sigmoid().permute(1,2,0).numpy()
p.astype('<f4').tofile('/tmp/ref_step.f32'); print('নোড',len(s.nodes),'বাইট',len(buf),'সবচেয়ে বেশি',p.max((0,1)))
