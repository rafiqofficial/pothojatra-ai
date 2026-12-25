import re,random,json,sys; from common import *; from concurrent.futures import ThreadPoolExecutor
CL='2 5 10 20 50 100 200 500 1000'.split(); lab={}
def put(v,ns): lab.update({n:v for n in ns})
put('100',[9,17,21,25,29,33,69,89,93,101,109,113,117,121,125,129,133,145,253,277,353,357,361,429,433,437]); put('200',[5,13,37,61,73,77,81,85,97,157,165,169,*range(173,250,4),257,281,349,441])
put('500',[1,57,65,153,161,269,273,285,289,313,317,*range(321,346,4),*range(401,426,4),449]); put('1000',[41,45,49,53,105,137,141,149,261,265,*range(293,310,4),*range(365,398,4),445])
A=[]; 
for f in glob.glob(D+'pw22dn2mmy/*/*.jpg'):
    n=int(re.search(r'\((\d+)\)',f).group(1))
    if n in lab: A.append(('phone',lab[n],f))
random.seed(4)
for c in CL:
    fs=sorted(glob.glob(D+f'3cv2sypkkh/u/*/{c}/*')); A+=[('scan',c,f) for f in random.sample(fs,45)]
def go(a):
    im=cv2.imread(a[2],cv2.IMREAD_REDUCED_COLOR_2); h,w=im.shape[:2]; k=448/max(h,w); im=cv2.resize(im,(round(w*k),round(h*k)),interpolation=cv2.INTER_AREA); o=np.full((448,448,3),114,np.uint8); y,x=(448-im.shape[0])//2,(448-im.shape[1])//2; o[y:y+im.shape[0],x:x+im.shape[1]]=im; return o
with ThreadPoolExecutor(2) as ex: X=list(ex.map(go,A))
np.save('bnext.npy',np.stack(X)); json.dump([[a[0],a[1]] for a in A],open('bnext.json','w')); print(len(A),len(lab))
