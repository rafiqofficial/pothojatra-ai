"""মাটির বিপদের ছবি (+ pole খুঁটি, stairs সিঁড়ি): hole (খোলা ম্যানহোল, ড্রেন), broken (ভাঙা রাস্তা/ফুটপাত), heap (ময়লা, ইট-বালুর স্তূপ, বস্তা), zebra (জেব্রা ক্রসিং)।
প্রতি ছবিতে শ্রেণি ধরে লেবেল: ('box', [...]) | ('mask', file) | 1 (কোথাও আছে) | 0 (নেই) | None (জানা নেই, শেখানোয় গোনা হয় না)"""
import glob,re,os,json,hashlib,random
from collections import Counter
CL=['hole','broken','heap','zebra','pole','stairs']; X='/root/data/x/'; L=[]
hh=lambda s: int(hashlib.md5(s.encode()).hexdigest(),16)
def add(f,src,test,**k): L.append(dict(f=f,src=src,p='test' if test else 'train',rot=k.pop('rot',0),y={c:k.get(c) for c in CL},w=k.get('w',1)))
def yolo(l,ids):
    B=[]
    for r in open(l):
        v=r.split()
        if v and int(v[0]) in ids:
            q=list(map(float,v[1:]))
            if len(q)==4: B.append([q[0]-q[2]/2,q[1]-q[3]/2,q[0]+q[2]/2,q[1]+q[3]/2])
            else: B.append([min(q[::2]),min(q[1::2]),max(q[::2]),max(q[1::2])])
    return B
lab=lambda f: re.sub(r'\.[A-Za-z]+$','.txt',f.replace('/images/','/labels/'))
# ঢাকার খোলা ড্রেন (VisText-Mosquito, Drain-Inlet)
D={}
for f in glob.glob(X+'rtsfh7jh7p/*/Br*/Br*/*/images/*'):
    b=yolo(lab(f),{2})
    if b: D.setdefault(os.path.basename(f).split('.rf.')[0],[]).append((f,b))
ks=sorted(D); ep=[k for k in ks if k[:3]=='172']; tests=set(ep[int(len(ep)*.8):])|{k for k in ks if '20240701' in k}
for k in ks:
    for f,b in D[k][:1 if k in tests else 3]: add(f,'drain',k in tests,hole=('box',b),zebra=0,w=1/ (1 if k in tests else min(3,len(D[k]))))
# বাংলাদেশের ভাঙা রাস্তা
for f in glob.glob(X+'ktnx66vtmc/*/*/*/*/images/*'):
    n=os.path.basename(f); g=n.split('.rf.')[0]; b=yolo(lab(f),{0}); add(f,'bdroad','/test/' in f or '/valid/' in f and hh(g)%2==0,hole=0,broken=('box',b),heap=0,zebra=0)
# BDRS2025। ভালো রাস্তার ছবিতেও broken=0 দেওয়া জরুরি: না দিলে মডেল "বাংলাদেশের রাস্তা" মানেই "ভাঙা" শিখে ফেলে (g3-তে হয়েছিল)
for f in glob.glob(X+'bdrs/*'):
    s,k,n=os.path.basename(f).split('__'); t=s=='val'; q=dict(zebra_crossing=dict(zebra=1,hole=0,heap=0,broken=0),pothole=dict(broken=1,zebra=0,heap=0),manhole_cover=dict(hole=0,zebra=0,heap=0,broken=0),speed_breaker=dict(hole=0,heap=0,broken=0),crack=dict(hole=0,zebra=0,heap=0,broken=0))[k]
    add(f,'bdrs_'+k,t,rot=1,**q)
# ভারতের শহর: ময়লা, গর্ত
for f in glob.glob(X+'civic/*'):
    k=os.path.basename(f).split('__')[0]; t=hh(re.sub(r'\D','',os.path.basename(f))+k)%6==0
    add(f,'civic_'+k,t,**dict(garbage_yes=dict(heap=1,zebra=0),garbage_no=dict(heap=0),pothole_yes=dict(broken=1),pothole_no=dict(broken=0,hole=0))[k])
# ক্রসিং (পথচারীর চোখে, মাস্কসহ)
for f in glob.glob(X+'mcr2jwk5bp/*/Real*/*/images/*'):
    m=f.replace('/images/','/masks/'); m=re.sub(r'(\.[a-z]+)$',r'_mask\1',m); assert os.path.exists(m),m; n=os.path.basename(f); add(f,'fpv',hh(n.split('.')[0])%4==0,hole=0,heap=0,broken=0,zebra=('mask',m))
# আগের ডেটা: ম্যানহোল, গর্ত, রাস্তার দৃশ্য, ঘর
Z=json.load(open('/root/train/items.json')); C=Z['cl']; ix=lambda *n:[C.index(q) for q in n]
bx=lambda x,*n: [q[1:] for q in x['b'] if q[0] in ix(*n)]
for x in Z['items']:
    b=bx(x,'hole'); t=x['p']=='test'; po=bx(x,'pole','pillar'); st=bx(x,'stairs')
    if x['d']=='man': add(x['f'],'man',t,hole=('box',b),zebra=0,heap=0,stairs=0,broken=None if b else 0)
    elif x['d'] in('obs','k7/u'):
        if b: add(x['f'],x['d'],t,broken=('box',b),zebra=0,**({'pole':('box',po)} if x['d']=='obs' else {}))
        elif po: add(x['f'],'obs_pole',t,zebra=0,pole=('box',po))
    elif x['d']=='nav' and (po or st or hh(x['f'])%(2 if t else 3)==0): add(x['f'],'nav_pole' if po else 'nav',t,hole=0 if not b else None,pole=('box',po),stairs=('box',st) if st else 0,w=.6)
for x in json.load(open('/root/train/room_items.json')):
    if hh(x['f'])%(3 if x['p']=='test' else 4)==0: add(x['f'],x['d'],x['p']=='test',hole=0,broken=0,heap=0,zebra=0,pole=0 if x['d']=='room_in' else None,stairs=0 if x['d']=='room_in' else None,w=.6)
Q=json.load(open('/root/train/items3.json')); SI=Q['cl'].index('stairs')
for x in Q['items']:
    st=[q[1:] for q in x['b'] if q[0]==SI]
    if x['d']=='oi' and (st or hh(str(x['i']))%3==0): add(f"npy:/root/data/oi/oi448.npy:{x['i']}:{x['ar']}",'oi',x['p']=='test',stairs=('box',st),hole=0,heap=0)
    if x['d']=='sp': add(f"npy:/root/train/sanpo448.npy:{x['i']}:{x['ar']}",'sanpo',x['p']=='test',stairs=('box',st),hole=0,heap=0,broken=0)
for f in glob.glob(X+'7m97gp4yz9/*/*.jpg'):
    l=f[:-4]+'.xml'
    if not os.path.exists(l): continue
    q=open(l,errors='ignore').read(); g=lambda t: [float(v) for v in re.findall(f'<{t}>([0-9.]+)<',q)]; W,H=g('width')[0] or 227,g('height')[0] or 227
    add(f,'stair7',hh(os.path.basename(f))%6==0,stairs=('box',[[a/W,b/H,c/W,d/H] for a,b,c,d in zip(g('xmin'),g('ymin'),g('xmax'),g('ymax'))]),hole=0,heap=0,zebra=0)
for f in glob.glob(X+'3psr2g4s7r/*/Sta*/*.jpg'):
    l=f[:-4]+'.txt'; b=[]
    for r in open(l):
        v=[float(q) for q in r.split()[1:]]
        if len(v)==4: b.append([v[0]-v[2]/2,v[1]-v[3]/2,v[0]+v[2]/2,v[1]+v[3]/2])
    add(f,'bollard',False,pole=('box',b),zebra=0,heap=0,stairs=0,broken=0)
for f in glob.glob(X+'3psr2g4s7r/*/Unc*/*.jpeg'): add(f,'gutter',False,hole=1,zebra=0,stairs=0)
# rkh7nz2rcp: লাইসেন্স CC BY-NC, তাই শেখানোয় নয়, শুধু পরীক্ষায়
for f in glob.glob(X+'dump/*'):
    k=os.path.basename(f).split('__')[0]; add(f,'dump_'+k.lower(),True,heap=1 if k=='Positive' else 0,zebra=0)
if __name__=='__main__':
    json.dump(L,open('/root/ground/items.json','w')); print(len(L)); print(Counter((x['src'],x['p']) for x in L)); print([ (c,sum(1 for x in L if x['p']=='train' and x['y'][c] not in(0,None) and not(isinstance(x['y'][c],tuple) and x['y'][c][0]=='box' and not x['y'][c][1]))) for c in CL])
