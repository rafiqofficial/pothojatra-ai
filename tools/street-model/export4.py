"""রাস্তার মডেল + "পথ খোলা?" মাথা + মাটির বিপদের মাথা এক ফাইলে। export4.py <street.pt বা শুধু মাথা> <clear.pt> <out> <items.json> <ground.pt>
আউটপুট দুটো: boxes (যেকোনো মাপে) আর clear (শুধু খাড়া ৩৫২×২৫৬): ১৬ কলাম × ৮ দূরত্ব-সীমার সম্ভাবনা"""
import sys; sys.path.insert(0,'/root/depth'); sys.path.insert(0,'/root/train'); import export_tfjs as E, json, numpy as np, os; from head import ClearHead,torch,nn,build
class X2(E.X):
    def gconv(s,x,m,bn=None):   # যেকোনো মাপের কার্নেল
        W=m.weight.detach().numpy().astype(np.float64); b=m.bias.detach().numpy().astype(np.float64) if m.bias is not None else np.zeros(W.shape[0])
        if bn is not None: g=(bn.weight/torch.sqrt(bn.running_var+bn.eps)).detach().numpy().astype(np.float64); W=W*g[:,None,None,None]; b=b*g+(bn.bias-bn.running_mean*(bn.weight/torch.sqrt(bn.running_var+bn.eps))).detach().numpy()
        dw=m.groups>1; pad=m.padding if isinstance(m.padding,tuple) else (m.padding,)*2; k=W.shape[2:]
        same=all(p==(q-1)//2 for p,q in zip(pad,k)); assert same or pad==(0,0),(pad,k)
        at=dict(strides=s.il([1,1,1,1]),dilations=s.il([1,1,1,1]),data_format=dict(s='TkhXQw=='),padding=dict(s='U0FNRQ==' if same else 'VkFMSUQ='),num_args=dict(i='1'),fused_ops=dict(list=dict(s=['Qmlhc0FkZA=='])),epsilon=dict(f=0))
        w=W.transpose(2,3,0,1) if dw else W.transpose(2,3,1,0)
        return s.add('FusedDepthwiseConv2dNative' if dw else '_FusedConv2D',[x,s.const(w.astype(np.float32)),s.const(b.astype(np.float32),'b')],at,'c')
    def seq(s,x,q):
        q=list(q); i=0
        while i<len(q):
            l=q[i]
            if isinstance(l,nn.Sequential): x=s.seq(x,l)
            elif isinstance(l,nn.Conv2d):
                bn=q[i+1] if i+1<len(q) and isinstance(q[i+1],nn.BatchNorm2d) else None; x=s.gconv(x,l,bn); i+=bn is not None
            elif isinstance(l,nn.SiLU): x=s.silu(x)
            else: raise TypeError(type(l))
            i+=1
        return x
    def clear(s,h,p2,p1,p0,up):
        # মাটির বিপদ (ground/net.py): ২২×১৬ ঘরে প্রতি শ্রেণির সম্ভাবনা
        g=GH; q=s.add('AvgPool',[s.seq(p2,g.a)],dict(ksize=s.il([1,2,2,1]),strides=s.il([1,2,2,1]),padding=dict(s='VkFMSUQ='),data_format=dict(s='TkhXQw==')))
        y=s.seq(s.cat([q,s.seq(p1,g.b),up(s.seq(p0,g.c),p1)]),g.m)
        for r in g.r: y=s.add('AddV2',[y,s.seq(y,r)],{})
        y=s.gconv(y,g.t); s.nodes.append(dict(name='ground',op='Sigmoid',input=[y],attr=dict(T=dict(type='DT_FLOAT'))))
        a=s.add('AvgPool',[s.seq(p2,h.a)],dict(ksize=s.il([1,2,2,1]),strides=s.il([1,2,2,1]),padding=dict(s='VkFMSUQ='),data_format=dict(s='TkhXQw==')))
        x=s.seq(s.cat([a,s.seq(p1,h.b),up(s.seq(p0,h.c),p1)]),h.m)
        for r in h.r: x=s.add('AddV2',[x,s.seq(x,r)],{})
        x=s.seq(s.seq(s.seq(x,h.q),h.h),h.t); x=s.add('Reshape',[x,s.const(np.array([-1,h.n]),'rs')],{})
        s.nodes.append(dict(name='clear',op='Sigmoid',input=[x],attr=dict(T=dict(type='DT_FLOAT'))))
        # ঘর নাকি বাইরে: p0-র গড়ের ওপর একটা সরল হিসাব (chk/scene.py fit)
        z=np.load('/root/chk/scene_w.npz'); g=s.add('Mean',[p0,s.const(np.array([1,2]),'ax')],dict(keep_dims=dict(b=False),Tidx=dict(type='DT_INT32')))
        g=s.add('MatMul',[g,s.const(z['w'].reshape(-1,1).astype(np.float32),'sw')],dict(transpose_a=dict(b=False),transpose_b=dict(b=False)))
        g=s.add('AddV2',[g,s.const(np.array([float(z['b'])],np.float32),'sb')],{}); s.nodes.append(dict(name='scene',op='Sigmoid',input=[g],attr=dict(T=dict(type='DT_FLOAT'))))
import data; assert hasattr(data,'TH'); st,cl,out,items,gp=sys.argv[1:6]; sys.path.append('/root/ground'); from net import GroundHead,CL as GCL; GH=GroundHead(); GH.load_state_dict(torch.load(gp,map_location='cpu')); GH.eval(); C=json.load(open(items))['cl']; m=build(len(C)); m.load_state_dict(torch.load('/root/train/runs/mix7.pt',map_location='cpu')['ema']); (lambda e: m.load_state_dict(e) if any(k.startswith('backbone') for k in e) else m.head.load_state_dict(e))(torch.load(st,map_location='cpu')['ema']); m.eval(); sd=torch.load(cl,map_location='cpu'); h=ClearHead(); h.load_state_dict(sd); h.eval(); h.n=8
# export()-এর ভেতরে p2,p1,p0 ধরার জন্য: 'boxes' যোগ হওয়ার ঠিক আগে clear শাখা জোড়া
src=open('/root/train/export_tfjs.py').read(); src=src[src.index('def export('):src.index("if __name__=='__main__'")]
src=src.replace("; hd=m.head; outs=[]","; s.clear(HC,p2,p1,p0,up); hd=m.head; outs=[]").replace("s=X()","s=X2()").replace("outputs=dict(boxes=dict(name='boxes:0',dtype='DT_FLOAT'))","outputs=dict(boxes=dict(name='boxes:0',dtype='DT_FLOAT'),clear=dict(name='clear:0',dtype='DT_FLOAT'),scene=dict(name='scene:0',dtype='DT_FLOAT'),ground=dict(name='ground:0',dtype='DT_FLOAT'))").replace("userDefinedMetadata=dict(classes=classes,input=[H,W])","userDefinedMetadata=dict(classes=classes,input=[H,W],clear=CM,scene=True,ground=GCL)")
assert 's.clear(HC' in src and "clear=CM" in src
G=dict(vars(E)); G.update(X2=X2,HC=h,GCL=GCL,CM=[round(float(t),2) for t in data.TH]); exec(src,G); G['export'](m,out,352,256,C)
if os.environ.get('REF'):
    import cv2; im=cv2.resize(cv2.imread(os.environ['REF']),(256,352)); cv2.imwrite('/root/work/ref6.png',im)
    with torch.inference_mode(): f=m.backbone(torch.from_numpy(im.transpose(2,0,1)[None].copy()).float()); z=np.load('/root/chk/scene_w.npz'); print('GROUND',GH(*f).sigmoid()[0].amax((1,2)).numpy().round(3).tolist(),GH(*f).sigmoid()[0,:,15,4:7].numpy().round(3).tolist()); print('REF',h(*f).sigmoid()[0,:,[2,4]].T.numpy().round(3).tolist(),'scene',float(torch.sigmoid(f[2].mean((2,3))[0]@torch.tensor(z['w'],dtype=torch.float32).flatten()+float(z['b']))))
