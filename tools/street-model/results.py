"""অ্যাপে যেভাবে চলে ঠিক সেভাবে মাপা: ফোনের খাড়া ছবি (৩:৪), ইনপুট ৩৫২×২৫৬, অ্যাপের নিশ্চয়তার সীমা।
results.py <ckpt> [street|holes]   n = পরীক্ষার ছবিতে কতটি ছিল; ধরেছে = কত ভাগ পেয়েছে; ঠিক = যতবার বলেছে তার কত ভাগ ঠিক"""
import evalm; from evalm import *; from evalp import crop
TH=dict(person=.5,car=.45,bus=.45,truck=.45,motorcycle=.45,bicycle=.45,rickshaw=.45,cng=.4,van=.45,pole=.45,pillar=.45,hole=.3,footpath=.4,stairs=.3,stall=.4,obstacle=.4,barrier=.4,bump=.4)
def main():
    torch.set_num_threads(int(os.environ.get('T','2'))); m=loadm(sys.argv[1]); X0,X1=crop(.75); full=evalm.IMG
    class V:
        def __getitem__(s,i): return full[i][:,X0:X1]
    evalm.IMG=V(); H,W=352,256
    if len(sys.argv)<3 or sys.argv[2]=='street':
        ix=[i for i,x in enumerate(IT) if x['p']=='test' and x['d'] in ('nav','obs')]; P=predict(m,ix,H,W)
        for d in ('nav','obs'):
            for mh,nm in ((.12,'সব'),(.3,'কাছের বড়')):
                print(f'[{d}] {nm} (ছবির উচ্চতার {mh}+)')
                for c in range(NC):
                    if c not in KN[d]: continue
                    r=report([i for i in ix if IT[i]['d']==d],[p for i,p in zip(ix,P) if IT[i]['d']==d],[d],mh,(TH[CL[c]],)) if 0 else one(ix,P,d,c,mh)
                    if r: print('  ',CL[c],*r)
    if len(sys.argv)<3 or sys.argv[2]=='holes':
        h=CL.index('hole'); ix=[i for i,x in enumerate(IT) if x['p']=='test' and x['d']=='man']; full2=full
        for z in (1.,.8,.6):  # আরও কাছ থেকে দেখলে (ছবির মাঝের z অংশ)
            class Z2:
                def __getitem__(s,i):
                    b=IT[i]['b'][0] if IT[i]['b'] else [0,.5,.5,.5,.5]; cx=X0+(b[1]+b[3])/2*(X1-X0); cy=(b[2]+b[4])/2*448; w=(X1-X0)*z; hh=448*z; x0=int(min(max(cx-w/2,0),448-w)); y0=int(min(max(cy-hh/2,0),448-hh)); return full2[i][y0:int(y0+hh),x0:int(x0+w)]
            evalm.IMG=Z2(); P=predict(m,ix,H,W); g=[(bool(IT[i]['b']),max([s for s,k in zip(p[1],p[2]) if k==h],default=0)) for i,p in zip(ix,P)]
            print('ম্যানহোল, মাঝের',z,{t:f"খোলা {sum(s>=t for q,s in g if q)}/{sum(q for q,_ in g)}, ঢাকনা/স্পিডব্রেকারে ভুল {sum(s>=t for q,s in g if not q)}/{sum(not q for q,_ in g)}" for t in (.25,.3,.35,.4,.45)})
def stairs():  # Open Images-এর আলাদা রাখা সিঁড়ির ছবি (খাড়া কাটা), আর সিঁড়ি নেই এমন ঢাকার রাস্তার ছবি
    torch.set_num_threads(int(os.environ.get('T','2'))); m=loadm(sys.argv[1]); X=np.load('/root/data/oi/oi448.npy',mmap_mode='r'); O=json.load(open('/root/data/oi/oi.json')); n0=len(IT); q=[i for i,x in enumerate(O) if x['p']=='test' and not x['grp']]
    IT.extend(O); full=evalm.IMG; X0,X1=crop(.75)
    class V:
        def __getitem__(s,i): return (full[i] if i<n0 else X[i-n0])[:,X0:X1]
    evalm.IMG=V(); KN['oi']=[11]; ix=[n0+i for i in q]; P=predict(m,ix,352,256); neg=[i for i in range(n0) if IT[i]['p']=='test' and IT[i]['d']=='nav' and not any(b[0]==11 for b in IT[i]['b'])][::3]; N=predict(m,neg,352,256)
    pos=[i for i in range(n0) if IT[i]['p']=='test' and IT[i]['d']=='nav' and any(b[0]==11 and b[4]-b[2]>.12 for b in IT[i]['b'])]; Q=predict(m,pos,352,256)
    for t in (.25,.3,.35,.4,.5):
        TH['stairs']=t; hit=lambda P: sum(any((k==11)&(s>=t)) for b,s,k in P); big=[p for i,p in zip(ix,P) if any(b[4]-b[2]>.2 for b in IT[i]['b'])]
        print('সিঁড়ি সীমা',t,'OI বাক্স',one(ix,P,'oi',11,.12),'OI ছবি (বড় সিঁড়ি)',f'{hit(big)}/{len(big)}','ঢাকার সিঁড়ির ছবি',f'{hit(Q)}/{len(Q)}','সিঁড়ি নেই এমন ঢাকার ছবিতে ভুল',f'{hit(N)}/{len(N)}')
def one(ix,P,d,c,mh):
    ng=tp=fp=0; t=TH[CL[c]]
    for i,(b,s,k) in zip(ix,P):
        if IT[i]['d']!=d: continue
        g=np.array([x[1:] for x in IT[i]['b'] if x[0]==c],float).reshape(-1,4); big=(g[:,3]-g[:,1])>=mh; ng+=big.sum(); m=(k==c)&(s>=t); b=b[m]; used=np.zeros(len(g),bool)
        for q in b:
            v=np.where(~used,iou(q[None],g)[0],-1) if len(g) else np.array([-1.]); j=int(v.argmax())
            if v[j]>=.5: used[j]=True; tp+=big[j]
            elif q[3]-q[1]>=mh: fp+=1
    return (f'n={ng} ধরেছে={tp/ng:.2f} ঠিক={tp/max(1,tp+fp):.2f}',) if ng>=8 else None
stairs() if sys.argv[2:]==['stairs'] else main()
