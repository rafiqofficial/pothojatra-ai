# গাড়ির নাম চেনার দ্বিতীয় ধাপ: বাক্স ধরে কাটা ছবি (চারপাশে একটু বেশি জায়গাসহ চৌকো), ১৭৬ পিক্সেল
import sys,json,os,random,collections,hashlib,cv2; sys.path.insert(0,'/root/v10/scripts'); cv2.setNumThreads(1)
from concurrent.futures import ProcessPoolExecutor
CL='rickshaw auto cng van bus truck car motorcycle bicycle person other'.split(); CAP=dict(rickshaw=5000,cng=5000,van=5000,car=5000,motorcycle=5000,person=4000,other=6000); random.seed(1); O='/root/v12/crops/'
def jobs():
    from vitems import L; J=[]
    for x in L:
        for q,b in enumerate(x['b']):
            if b[0] in CL: J.append((b[0],x['p'],x['d'],x['f'],b[1:],q))
    E=json.load(open('/root/data/extra.json'))
    for x in E:
        f=f"/root/data/extra/{'' if x['d']!='coco' else ''}{x['id']}.jpg"
        if not os.path.exists(f): f='/root/data/extra/%s_%s.jpg'%(x['d'],x['id'])
        if not os.path.exists(f): continue
        for q,b in enumerate(x['b']):
            c=b[0] if b[0] in CL else 'other'
            if b[0] in('car','bus','truck','motorcycle','bicycle') or c in('person','other'): J.append((c,'test' if int(hashlib.md5(x['id'].encode()).hexdigest(),16)%7==0 else 'train',x['d'],f,b[1:],q))
    S=json.load(open('/root/v10/oi/items.json')); bad={'street','lane','rickshaw','hood','night','slum','alley'}
    for k,v in S.items():
        if not bad&set(v['l']):
            for q in range(2):
                w=random.uniform(.25,.8); h=random.uniform(.25,.8); a,b=random.uniform(0,1-w),random.uniform(0,1-h); J.append(('other',v['s'],'oi',f'/root/v10/oi/img/{k}.jpg',[a,b,a+w,b+h],q))
    return J
def go(a):
    f,V=a; im=cv2.imread(f); R=[]
    if im is None: return R
    H,W=im.shape[:2]
    for c,p,d,_,b,q in V:
        x1,y1,x2,y2=b[0]*W,b[1]*H,b[2]*W,b[3]*H; w,h=x2-x1,y2-y1
        if max(w,h)<44 or min(w,h)<16: continue
        s=max(w,h)*1.36; cx,cy=(x1+x2)/2,(y1+y2)/2; a1,b1=int(round(cx-s/2)),int(round(cy-s/2)); n=int(round(s)); P=max(0,-a1,-b1,a1+n-W,b1+n-H)
        c0=im[max(0,b1):min(H,b1+n),max(0,a1):min(W,a1+n)]
        if n<20 or not c0.size: continue
        c0=cv2.copyMakeBorder(c0,max(0,-b1),max(0,b1+n-H),max(0,-a1),max(0,a1+n-W),cv2.BORDER_CONSTANT,value=(114,114,114))
        o=hashlib.md5(f'{f}{q}{c}'.encode()).hexdigest()[:14]+'.jpg'; cv2.imwrite(O+o,cv2.resize(c0,(176,176),interpolation=cv2.INTER_AREA if n>176 else cv2.INTER_LINEAR),[1,88]); R.append([o,CL.index(c),p,d,round(max(w,h)),round(w/max(1,h),2)])
    return R
if __name__=='__main__':
    J=jobs(); G=collections.defaultdict(list)
    for j in J: G[(j[0],j[1])].append(j)
    K=[]
    for (c,p),v in G.items():
        random.shuffle(v); cap=CAP.get(c,10**9); cap=cap if p=='train' else max(400,cap//6); v.sort(key=lambda j:-max(j[4][2]-j[4][0],j[4][3]-j[4][1])); K+=v[:cap]
    F=collections.defaultdict(list)
    for j in K: F[j[3]].append(j)
    with ProcessPoolExecutor(4) as P: R=sum(P.map(go,F.items(),chunksize=16),[])
    json.dump(dict(cl=CL,items=R),open('/root/v12/crops.json','w')); print(len(R),sorted(collections.Counter((CL[r[1]],r[2]) for r in R).items()))
