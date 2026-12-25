"""স্ক্যান করা নোট (3cv2sypkkh): ছোট করা, ট্রেনিং/পরীক্ষা ভাগ, আর পরীক্ষার নোটের মতো প্রায় একই ছবি ট্রেনিং থেকে বাদ"""
import re,json; from common import *; from concurrent.futures import ThreadPoolExecutor
CL='2 5 10 20 50 100 200 500 1000'.split(); L=[]
for c in CL:
    fs=sorted(glob.glob(D+f'3cv2sypkkh/u/*/{c}/*'),key=lambda f:int(re.findall(r'(\d+)\.\w+$',f)[0])); n=len(fs)
    for j,f in enumerate(fs):
        if .80*n<=j<.84*n: continue
        L.append([CL.index(c),'train' if j<.8*n else 'test',f])
def go(a):
    im=cv2.imread(a[2],cv2.IMREAD_REDUCED_COLOR_2)
    if im is None: return None
    if im.shape[0]>im.shape[1]: im=np.ascontiguousarray(np.rot90(im))
    return cv2.resize(im,(448,192),interpolation=cv2.INTER_AREA)
with ThreadPoolExecutor(2) as ex: X=list(ex.map(go,L))
k=[i for i,x in enumerate(X) if x is not None]; X=np.stack([X[i] for i in k]); L=[L[i] for i in k]
def vec(x):  # উল্টো ধরা একই নোটও মেলাতে দুই দিকের ছবি
    g=cv2.resize(cv2.cvtColor(x,cv2.COLOR_BGR2GRAY),(112,48),interpolation=cv2.INTER_AREA).astype(np.float32); g-=cv2.GaussianBlur(g,(0,0),6); g/=g.std()+1e-6; return g
V=np.stack([vec(x) for x in X]); f=lambda v:(v.reshape(len(v),-1)/np.sqrt(112*48)).astype(np.float32); c=np.array([l[0] for l in L]); te=np.array([l[1]=='test' for l in L]); PAIR=[]; drop=np.zeros(len(L),bool)
for q in range(9):
    a=np.where((c==q)&~te)[0]; b=np.where((c==q)&te)[0]; s=np.maximum((f(V[a])@f(V[b]).T).max(1),(f(V[a])@f(V[b][:,::-1,::-1]).T).max(1)); T=.88 if CL[q]=='500' else .78; drop[a[s>T]]=True; j=np.argsort(-s)[[0,3,10,25]]; S=np.maximum(f(V[a[j]])@f(V[b]).T,f(V[a[j]])@f(V[b][:,::-1,::-1]).T); PAIR.append(np.vstack([np.hstack([X[a[u]],X[b[S[t].argmax()]]]) for t,u in enumerate(j)])); print(s[j].round(3)); print(CL[q],len(a),len(b),'কাছাকাছি',np.percentile(s,[50,90,99]).round(2),(s>T).sum())
cv2.imwrite('/tmp/pair.jpg',cv2.resize(np.hstack(PAIR[:4]),None,fx=.45,fy=.45)); k=np.where(~drop)[0]; np.save('scan.npy',X[k]); json.dump([L[i] for i in k],open('scan.json','w')); print(len(k))
