import numpy as np
TH=[1.0,1.4,1.8,2.3,3.0,4.0,5.0,7.0]; CFG=dict(center=dict(near=[(5,10,1.8),(4,11,1.0)],mid=[(5,10,3.0)]),left=dict(near=[(0,4,1.4)],mid=[(0,4,2.3)]),right=dict(near=[(11,15,1.4)],mid=[(11,15,2.3)]))
def lanes(P,sure,cfg):
    hit=lambda a,b,l:(P[:,a:b+1,TH.index(l)]>sure).sum(1)>=2; r={}
    for d,c in cfg.items():
        n=np.any([hit(*x) for x in c['near']],0); m=np.any([hit(*x) for x in c['mid']],0); r[d]=np.where(n,2,np.where(m,1,0))
    return r
for n in ('dh','sp'):
    z=np.load(f'/root/depth/ev_{n}.npz'); P,O=z['P'],z['O']; T=(O[:,:,None]<np.array(TH)[None,None]).astype(float); t=lanes(T,.5,CFG); N=len(P)
    print('==',n,N,'সত্যি: বন্ধ ভাগ',{d:[round(float((t[d]>=k).mean()),2) for k in(1,2)] for d in t},'তিনটাই বন্ধ',round(float(np.min([t[d] for d in t],0).__ge__(1).mean()),3))
    for sure in (.4,.5,.6):
        p=lanes(P,sure,CFG); out=[]
        for d in p: out.append((d,'near ধরা',round(float((p[d][t[d]==2]>=1).mean()),2),'near→near',round(float((p[d][t[d]==2]==2).mean()),2),'খোলায় ভুল',round(float((p[d][t[d]==0]>=1).mean()),3),'mid ধরা',round(float((p[d][t[d]==1]>=1).mean()),2)))
        # দিক: সামনে বন্ধ হলে যে পাশ খোলা
        c=p['center']>=1; lo=p['left']==0; ro=p['right']==0; allb=c&~lo&~ro
        sentL=c&lo; bad=(t['left'][sentL]==2).mean() if sentL.any() else 0; sentR=c&ro; badR=(t['right'][sentR]==2).mean() if sentR.any() else 0
        print(' sure',sure,*out,'\n    সামনে বন্ধ',c.mean().round(3),'তিনটাই বন্ধ',allb.mean().round(3),'খোলা বলা বাম আসলে কাছে বাধা',round(float(bad),3),'ডান',round(float(badR),3),'center open সোজা কিন্তু near',round(float((t['center'][~c]==2).mean()),3))
        print('    তিনটাই বন্ধ হলে মাঝে শুধু mid:',round(float((p['center'][allb]==1).mean()),2),'কোনো এক পাশ mid:',round(float(((p['left'][allb]==1)|(p['right'][allb]==1)).mean()),2))
