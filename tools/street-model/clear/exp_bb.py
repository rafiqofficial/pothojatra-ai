import sys; sys.path.insert(0,'/root/depth'); from head import *
class W(nn.Module):
    def __init__(s,b): super().__init__(); s.b=b
    def forward(s,x): return s.b(x)
m=load_street(sys.argv[1] if len(sys.argv)>1 else '/root/train/runs/mix7.pt'); torch.onnx.export(W(m.backbone).eval(),torch.zeros(1,3,352,256),'/root/depth/bb.onnx',input_names=['x'],output_names=['p2','p1','p0'],dynamic_axes={k:{0:'n'} for k in('x','p2','p1','p0')},opset_version=14,**({'dynamo':False} if 'dynamo' in torch.onnx.export.__code__.co_varnames else {}))
