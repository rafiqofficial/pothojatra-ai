import json,urllib.request,urllib.parse,gzip,io,os,sys,random,numpy as np,cv2
from concurrent.futures import ThreadPoolExecutor
cv2.setNumThreads(1)
B='https://storage.googleapis.com/gresearch/'; L='https://storage.googleapis.com/storage/v1/b/gresearch/o'; O='/root/depth/sanpo/'
def get(u,n=3):
    for k in range(n):
        try: return urllib.request.urlopen(u,timeout=60).read()
        except Exception as e:
            if k==n-1: return None
def names(p):
    out=[];t=None
    while True:
        q=dict(prefix=p,maxResults=1000,fields='items/name,nextPageToken')
        if t:q['pageToken']=t
        r=get(L+'?'+urllib.parse.urlencode(q))
        if r is None: return out
        d=json.loads(r); out+=[i['name'] for i in d.get('items',[])]; t=d.get('nextPageToken')
        if not t: return out
def one(S):
    sid=S.split('/')[-2]; n=0
    try:
        dj=get(B+S+'description.json')
        if not dj: return 0
        desc=json.loads(dj.replace(b'NaN',b'null')); open(O+sid+'.json','wb').write(dj)
        cams=dict(zip(desc['session_camera_location'],desc['session_camera_details']))
        for cam,cnt in (('camera_head',3),('camera_chest',1)):
            if cam not in cams: continue
            P=S+cam+'/left/'; D=sorted(x for x in names(P+'depth_maps/') if x.endswith('.gz'))
            if not D: continue
            M=set(names(P+'segmentation_masks/')); rnd=random.Random(sid+cam)
            for k in range(cnt):
                f=D[int((k+rnd.random())*len(D)/cnt)]; b=os.path.basename(f).split('.')[0]; tag=f'{O}{sid}_{cam[7]}_{b}'
                if os.path.exists(tag+'.npz'): n+=1; continue
                im=get(B+P+'video_frames/'+b+'.png'); dz=get(B+f)
                if im is None or dz is None: continue
                I=cv2.imdecode(np.frombuffer(im,np.uint8),1); H,W=I.shape[:2]
                z=np.frombuffer(gzip.decompress(dz),np.float16); 
                z=z[-1280*720:].reshape(720,1280) if z.size>=1280*720 else None
                if z is None: print('size',f); continue
                c=cams[cam]['left_camera_params']; w=round(448*W/H)
                seg=None; m=P+'segmentation_masks/'+b+'.png'
                if m in M:
                    r=get(B+m); s=cv2.imdecode(np.frombuffer(r,np.uint8),-1) if r else None
                    if s is not None: s=s if s.ndim==2 else s; seg=cv2.resize(s,(w,448),interpolation=cv2.INTER_NEAREST)
                cv2.imwrite(tag+'.jpg',cv2.resize(I,(w,448),interpolation=cv2.INTER_AREA),[1,92])
                np.savez_compressed(tag+'.npz',z=cv2.resize(z.astype(np.float32),(320,180),interpolation=cv2.INTER_NEAREST).astype(np.float16),k=np.array([c['fx']/W,c['fy']/H,c['cx']/W,c['cy']/H]),seg=seg if seg is not None else np.zeros(0,np.uint8)); n+=1
    except Exception as e: print('ERR',sid,repr(e)[:120])
    return n
S=json.load(open('/root/depth/sessions.json')); lo,hi=int(sys.argv[1]),int(sys.argv[2]); tot=0
with ThreadPoolExecutor(int(sys.argv[3])) as ex:
    for i,n in enumerate(ex.map(one,S[lo:hi])):
        tot+=n
        if i%20==19: print(i+1,tot,flush=True)
print('done',tot)
