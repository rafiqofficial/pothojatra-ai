"""টাকার নোটের মডেল মাপা, অ্যাপে যেভাবে চলে: খাড়া ছবি ৪৮০×৩৫২। evalbn.py <ckpt> [bn|ext|neg]
এক ছবিতে সবচেয়ে নিশ্চিত নোট নেওয়া হয়; সীমার নিচে হলে "বুঝতে পারছি না"।"""
import json,collections; from common import *; from evalm import decode
Z=json.load(open('bnitems.json')); CL=Z['cl']; IT=Z['items']; H,W=480,352; torch.set_num_threads(int(os.environ.get('T','2')))
m=build(len(CL)); m.load_state_dict(torch.load(sys.argv[1],map_location='cpu')['ema']); m.eval(); what=sys.argv[2:] or ['bn','ext','neg']
def frame(im,w,h):  # আসল আকারে, ধূসর পটভূমির খাড়া ফ্রেমে
    k=min(W/w,H/h); a,b=max(1,round(w*k)),max(1,round(h*k)); o=np.full((H,W,3),114,np.uint8); y,x=(H-b)//2,(W-a)//2; o[y:y+b,x:x+a]=cv2.resize(im,(a,b),interpolation=cv2.INTER_AREA); return o
def top(X):
    R=[]
    with torch.inference_mode():
        for s in range(0,len(X),16):
            for o in m(torch.from_numpy(np.stack(X[s:s+16]).transpose(0,3,1,2)).float()).numpy():
                b,sc,c=decode(o,H,W,.2); R.append((CL[c[0]],float(sc[0]),{CL[k] for k,v in zip(c,sc) if v>=.6}) if len(sc) else ('',0,set()))
    return R
def show(nm,R,Y):
    for t in (.5,.6,.7):
        ok=sum(r[0]==y and r[1]>=t for r,y in zip(R,Y)); no=sum(r[1]<t for r in R); print(f'{nm} n={len(Y)} সীমা {t}: ঠিক {ok/len(Y):.3f}, ভুল {(len(Y)-ok-no)/len(Y):.3f} ({len(Y)-ok-no}টি), চুপ {no/len(Y):.3f}')
    e=collections.Counter((y,r[0]) for r,y in zip(R,Y) if r[1]>=.6 and r[0]!=y); pc={c:f"{sum(r[0]==y and r[1]>=.6 for r,y in zip(R,Y) if y==c)}/{sum(y==c for y in Y)}" for c in CL}; print('   ভুলগুলো',e.most_common(8),'\n   নোটভেদে',pc)
if 'bn' in what:
    X=np.load('bn448.npy',mmap_mode='r')
    for s in sorted({x['s'] for x in IT}):
        ix=[i for i,x in enumerate(IT) if x['p']=='test' and x['s']==s and len({b[0] for b in x['b']})==1]; show('BD-BANKNOTES '+s,top([frame(X[i],*IT[i]['wh']) for i in ix]),[CL[IT[i]['b'][0][0]] for i in ix])
if 'ext' in what:
    X=np.load('bnext.npy',mmap_mode='r'); E=json.load(open('bnext.json'))
    for s in ('phone',): ix=[i for i,e in enumerate(E) if e[0]==s]; show('অন্য ডেটাসেট '+s,top([frame(X[i],448,448) for i in ix]),[E[i][1] for i in ix])
if 'ext' in what:
    X=np.load('scan.npy',mmap_mode='r'); E=json.load(open('scan.json')); ix=[i for i,e in enumerate(E) if e[1]=='test']; show('স্ক্যান করা নোট (আলাদা রাখা)',top([frame(X[i],448,192) for i in ix]),[CL[E[i][0]] for i in ix])
if 'neg' in what:
    N=json.load(open('items.json'))['items']; X=np.load('img448.npy',mmap_mode='r'); ix=[i for i,x in enumerate(N) if x['p']=='test' and x['d']=='nav'][::4]; R=top([frame(X[i],448,448) for i in ix]); print('নোট নেই এমন',len(ix),'ছবিতে ভুল নোট',{t:sum(r[1]>=t for r in R) for t in (.5,.6,.7)})
