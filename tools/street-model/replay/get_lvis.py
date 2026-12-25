import json,os,urllib.request,numpy as np,cv2; from concurrent.futures import ThreadPoolExecutor
O='/root/data/extra/'; os.makedirs(O,exist_ok=True); I=json.load(open('/root/data/lvis/pick.json')); cv2.setNumThreads(1)
def go(x):
    f=O+x['d']+'_'+x['id']+'.jpg'
    if os.path.exists(f): return 1
    for _ in range(3):
        try:
            im=cv2.imdecode(np.frombuffer(urllib.request.urlopen(x['u'],timeout=30).read(),np.uint8),1); h,w=im.shape[:2]; k=512/max(h,w); im=cv2.resize(im,(round(w*k),round(h*k)),interpolation=cv2.INTER_AREA) if k<1 else im; cv2.imwrite(f,im,[1,90]); return 1
        except Exception as e: pass
    return 0
with ThreadPoolExecutor(16) as ex: print('ok',sum(ex.map(go,I)),'/',len(I),flush=True)
