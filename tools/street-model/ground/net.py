import torch,torch.nn as nn,torch.nn.functional as F
CL=['hole','broken','heap','zebra','pole','stairs']
cb=lambda i,o,k=1,g=1: nn.Sequential(nn.Conv2d(i,o,k,1,k//2,groups=g,bias=False),nn.BatchNorm2d(o),nn.SiLU())
class GroundHead(nn.Module):
    def __init__(s,n=6,c=88):
        super().__init__(); s.a=cb(64,40); s.b=cb(128,56); s.c=cb(256,64); s.m=cb(160,c)
        s.r=nn.ModuleList([nn.Sequential(cb(c,c,5,c),cb(c,c)) for _ in range(4)]); s.t=nn.Conv2d(c,n,1); nn.init.constant_(s.t.bias,-3.)
    def forward(s,p2,p1,p0):
        x=s.m(torch.cat([F.avg_pool2d(s.a(p2),2),s.b(p1),F.interpolate(s.c(p0),scale_factor=2,mode='nearest')],1))
        for r in s.r: x=x+r(x)
        return s.t(x)
