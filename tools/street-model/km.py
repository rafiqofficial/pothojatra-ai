import numpy as np,cv2,collections
from scipy.cluster.vq import kmeans2
E=np.load('emb.npy').astype(np.float32); F=np.array(open('emb.txt').read().split('\n'))
m=np.array(['/nav/' in f for f in F]); X=E[m]; X/=np.linalg.norm(X,axis=1,keepdims=True); f=F[m]
np.random.seed(0); C,l=kmeans2(X,48,minit='++',seed=0,iter=25); np.save('nav_km.npy',l); open('nav_files.txt','w').write('\n'.join(f))
W=6; T=130; o=np.zeros((12*(T+4),4*(W*T+10),3),np.uint8)
for k in range(48):
    i=np.where(l==k)[0]; d=((X[i]-C[k])**2).sum(1); s=i[np.argsort(d)][np.linspace(0,len(i)-1,W).astype(int)]
    y=(k%12)*(T+4); x=(k//12)*(W*T+10)
    for j,q in enumerate(s): o[y:y+T,x+j*T:x+j*T+T]=cv2.resize(cv2.imread(f[q]),(T,T))
    cv2.putText(o,f'{k}:{len(i)}',(x+3,y+20),0,.6,(0,0,255),2)
cv2.imwrite('/tmp/km.jpg',o)
