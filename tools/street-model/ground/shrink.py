import json,cv2,os,hashlib,numpy as np
from concurrent.futures import ProcessPoolExecutor
cv2.setNumThreads(1); O='/root/ground/img/'; os.makedirs(O,exist_ok=True)
def one(x):
    try:
        if x['f'].startswith('npy:'):
            _,p,i,ar=x['f'].split(':'); ar=float(ar); im=np.asarray(np.load(p,mmap_mode='r')[int(i)]); im=cv2.resize(im,(480,round(480/ar)) if ar>1 else (round(480*ar),480),interpolation=cv2.INTER_AREA)
        else: im=cv2.imread(x['f'],cv2.IMREAD_COLOR)
        if im is None: return None
        if x['rot'] and im.shape[1]>im.shape[0]: im=cv2.rotate(im,cv2.ROTATE_90_CLOCKWISE)
        h,w=im.shape[:2]; k=min(1,520/max(h,w)); n=hashlib.md5(x['f'].encode()).hexdigest()[:16]; os.path.exists(O+n+'.jpg') or cv2.imwrite(O+n+'.jpg',cv2.resize(im,(round(w*k),round(h*k)),interpolation=cv2.INTER_AREA),[1,92]); y=x['y']
        if isinstance(y['zebra'],list): m=cv2.imread(y['zebra'][1],0); m=cv2.resize(m,(160,220),interpolation=cv2.INTER_AREA); cv2.imwrite(O+n+'_m.png',m); y['zebra']=['mask',O+n+'_m.png']
        return dict(x,f=O+n+'.jpg',o=x['f'])
    except Exception as e: return None
if __name__=='__main__':
    L=json.load(open('/root/ground/items.json'))
    with ProcessPoolExecutor(4) as p: R=[r for r in p.map(one,L,chunksize=32) if r]
    json.dump(R,open('/root/ground/items_s.json','w')); print(len(L),len(R))
