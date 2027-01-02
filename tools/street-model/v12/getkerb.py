# SANPO (CC BY 4.0): হাঁটার ক্যামেরায় সামনের ধাপ (curb) আড়াআড়ি আছে এমন ছবি, আর নেই এমন ছবি। আগে ছোট মাস্ক, পরে শুধু বাছা ছবি
import json,urllib.request,urllib.parse,gzip,os,sys,random,numpy as np,cv2; from concurrent.futures import ThreadPoolExecutor; cv2.setNumThreads(1)
B='https://storage.googleapis.com/gresearch/'; L='https://storage.googleapis.com/storage/v1/b/gresearch/o'; O='/root/v12/kb/'
def get(u,n=3):
    for k in range(n):
        try: return urllib.request.urlopen(u,timeout=60).read()
        except Exception: pass
def names(p):
    out=[];t=None
    while True:
        q=dict(prefix=p,maxResults=1000,fields='items/name,nextPageToken'); q.update(pageToken=t) if t else 0
        r=get(L+'?'+urllib.parse.urlencode(q))
        if r is None: return out
        d=json.loads(r); out+=[i['name'] for i in d.get('items',[])]; t=d.get('nextPageToken')
        if not t: return out
def look(s):   # s: মাস্ক (যেকোনো মাপ) → মাঝের ৪০% জুড়ে ধাপ কত নিচে আছে, উপরে না নিচে
    s=cv2.resize(s,(320,180),interpolation=cv2.INTER_NEAREST); c=s[:,96:224]; k=(c==2); cov=k.any(0).mean(); 
    if cov<.55: return ('side' if (s[90:]==2).any() else 'none'),0
    y=np.array([np.where(k[:,i])[0].max() if k[:,i].any() else -1 for i in range(128)]); y=y[y>=0]; m=np.median(y); 
    if np.percentile(y,90)-np.percentile(y,10)>45: return 'side',0
    below=c[min(179,int(m)+3):min(180,int(m)+30)]; top=np.array([np.where(k[:,i])[0].min() for i in range(128) if k[:,i].any()]); t=int(np.median(top)); above=c[max(0,t-22):max(1,t-2)]
    f=lambda a,v:np.isin(a,v).mean() if a.size else 0
    rb,sb,ra,sa=f(below,[1,5]),f(below,[3,6,17]),f(above,[1,5]),f(above,[3,6,17]); kind='up' if rb>.5 and sa>.4 else 'down' if sb>.5 and ra>.4 else 'any'
    return kind,m/180
def one(S):
    sid=S.split('/')[-2]; n=0
    try:
        for cam in('camera_head','camera_chest'):
            P=S+cam+'/left/'; M=sorted(x for x in names(P+'segmentation_masks/') if x.endswith('.png'))
            if not M: continue
            M=M[::max(1,len(M)//70)]; got=[]
            for f in M:
                r=get(B+f); s=cv2.imdecode(np.frombuffer(r,np.uint8),-1) if r else None
                if s is None: continue
                s=s[...,2] if s.ndim==3 else s
                k,y=look(s); got.append((k,y,f,s))
            K=[g for g in got if g[0] in('up','down','any') and g[1]>.5]; N=[g for g in got if g[0] in('side','none')]; random.Random(sid).shuffle(K); random.Random(sid).shuffle(N)
            for k,y,f,s in K[:14]+N[:max(4,min(8,len(K)))]:
                b=os.path.basename(f)[:-4]; tag=f'{O}{sid}_{cam[7]}_{b}'; im=get(B+P+'video_frames/'+b+'.png')
                if im is None: continue
                I=cv2.imdecode(np.frombuffer(im,np.uint8),1); H,W=I.shape[:2]; w=round(448*W/H); cv2.imwrite(tag+'.jpg',cv2.resize(I,(w,448),interpolation=cv2.INTER_AREA),[1,92]); cv2.imwrite(tag+'.png',cv2.resize(s,(w,448),interpolation=cv2.INTER_NEAREST)); n+=1
    except Exception as e: print('ERR',sid,repr(e)[:120],flush=True)
    return n
S=json.load(open('/root/depth/sessions.json')); a,b=int(sys.argv[1]),int(sys.argv[2]); tot=0
with ThreadPoolExecutor(12) as ex:
    for i,n in enumerate(ex.map(one,S[a:b])):
        tot+=n
        if i%10==9: print(i+1,tot,flush=True)
print('done',tot)
