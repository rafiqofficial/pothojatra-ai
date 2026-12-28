import sys; sys.path.insert(0,'/root/train'); import os; os.chdir('/root/train'); from common import *; import torch.nn.functional as F
class ClearHead(nn.Module):
    def __init__(s,n=8,c=96,H=22):
        super().__init__(); cb=lambda i,o,k=1,g=1,p=None: nn.Sequential(nn.Conv2d(i,o,k,1,(k//2 if p is None else p),groups=g,bias=False),nn.BatchNorm2d(o),nn.SiLU())
        s.a=cb(64,32); s.b=cb(128,64); s.c=cb(256,64); s.m=cb(160,c)
        s.r=nn.ModuleList([nn.Sequential(cb(c,c,5,c),cb(c,c)) for _ in range(3)]); s.q=cb(c,48); s.h=nn.Sequential(nn.Conv2d(48,128,(H,1),bias=False),nn.BatchNorm2d(128),nn.SiLU()); s.t=nn.Sequential(nn.Conv2d(128,96,(1,3),1,(0,1)),nn.SiLU(),nn.Conv2d(96,n,1))
    def forward(s,p2,p1,p0):
        x=s.m(torch.cat([F.avg_pool2d(s.a(p2),2),s.b(p1),F.interpolate(s.c(p0),scale_factor=2,mode='nearest')],1))
        for r in s.r: x=x+r(x)
        return s.t(s.h(s.q(x)))[:,:,0].transpose(1,2)   # B×16×n
class Clear2(ClearHead):      # সংস্করণ ১০: সাথে ২২×১৬ ছকে কোথায় হাঁটার খোলা মাটি দেখা যাচ্ছে (দেয়ালের সামনে "এগোন" না বলতে)
    def __init__(s,n=8): super().__init__(n); s.f=nn.Conv2d(96,1,1); nn.init.constant_(s.f.bias,-1.)
    def forward(s,p2,p1,p0):
        x=s.m(torch.cat([F.avg_pool2d(s.a(p2),2),s.b(p1),F.interpolate(s.c(p0),scale_factor=2,mode='nearest')],1))
        for r in s.r: x=x+r(x)
        return s.t(s.h(s.q(x)))[:,:,0].transpose(1,2),s.f(x)[:,0]
def load_street(p='/root/train/runs/mix7.pt'):
    import json; Z=json.load(open('/root/train/items.json')); m=build(len(Z['cl'])); m.load_state_dict(torch.load(p,map_location='cpu')['ema']); m.eval(); return m
