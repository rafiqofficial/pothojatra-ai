"""ফোন খাড়া ধরলে যা দেখা যায় (ছবির মাঝের ৯:১৬ অংশ), তাতে ফল মাপা। evalp.py <ckpt> H W"""
import evalm; from evalm import *
def crop(k=9/16):
    a,b=.5-k/2,.5+k/2; X0,X1=round(a*448),round(b*448)
    for i,x in enumerate(IT):
        L=[]
        for c,x0,y0,x1,y1 in x['b']:
            u0,u1=max(x0,a),min(x1,b)
            if u1-u0>.35*(x1-x0): L.append([c,(u0-a)/k,y0,(u1-a)/k,y1])
        x['b']=L
    return X0,X1
if __name__=='__main__':
    H,W=map(int,sys.argv[2:4]); torch.set_num_threads(int(os.environ.get('T','2'))); m=loadm(sys.argv[1]); X0,X1=crop(); full=IMG
    class V:
        def __getitem__(s,i): return full[i][:,X0:X1]
    evalm.IMG=V(); ix=[i for i,x in enumerate(IT) if x['p']=='test' and x['d'] in ('nav','k7/u','obs')][::int(os.environ.get('STEP','2'))]; P=predict(m,ix,H,W)
    R=report(ix,P,['nav'],.12); report(ix,P,['obs']); report(ix,P,['k7/u'],.12); print('mean',np.mean([v[1] for k,v in R.items() if v[0]>=20]).round(3))
