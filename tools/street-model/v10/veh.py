# নতুন গাড়ির ছবির তালিকা: items_v.json — {f,d,p,b:[[শ্রেণি,x1,y1,x2,y2]],kn:[…]}
import json,os,re,hashlib,collections,glob,xml.etree.ElementTree as ET
D='/root/v10/dl/'; h=lambda s:int(hashlib.md5(s.encode()).hexdigest(),16); L=[]
ix=lambda d: json.load(open(f'{D}{d}/_index.json'))
def yolo(f,names):
    B=[]
    for l in open(f):
        v=l.split()
        if len(v)<5: continue
        c=names[int(v[0])]; q=list(map(float,v[1:]))
        b=[q[0]-q[2]/2,q[1]-q[3]/2,q[0]+q[2]/2,q[1]+q[3]/2] if len(q)==4 else [min(q[::2]),min(q[1::2]),max(q[::2]),max(q[1::2])]
        if c: B.append([c]+[round(min(1,max(0,x)),4) for x in b])
    return B
# ১) tx: রাস্তা আর ফুটওভার থেকে, দিন-রাত
N=['Bicycle','Bike','Bus','CNGRickshaw','Car','CycleRickshaw','Leguna','Microbus','Pickup','Truck','VanRickshaw']; M=dict(Bicycle='bicycle',Bike='motorcycle',Bus='bus',CNGRickshaw='cng',Car='car',CycleRickshaw='rickshaw',Leguna='leguna',Microbus='car',Pickup='truck',Truck='truck',VanRickshaw='van')
T={}; 
for k,n in ix('tx6699m24b'):
    a=n.rsplit('/',4); s=a[-1].rsplit('.',1)
    if len(a)<5 or s[1] not in('jpg','txt'): continue
    if s[0] in T and T[s[0]].get(s[1]): continue
    T.setdefault(s[0],{})[s[1]]=k
KN=sorted(set(M.values()))
for s,v in T.items():
    if 'jpg' in v and 'txt' in v: L.append(dict(f=D+'tx6699m24b/'+v['jpg'],d='tx',n=s,b=yolo(D+'tx6699m24b/'+v['txt'],[M[x] for x in N]),kn=KN))
# ২) bg6
T={}
for k,n in ix('bg6wvvhsjh'): s=n.split('/')[-1].rsplit('.',1); T.setdefault(s[0],{})['txt' if s[1]=='txt' else 'jpg']=k
for s,v in T.items():
    if len(v)==2: L.append(dict(f=D+'bg6wvvhsjh/'+v['jpg'],d='bg6',n=s,b=yolo(D+'bg6wvvhsjh/'+v['txt'],['A','B','C']),kn=[]))
# ৩) Poribohon
T={}; bad=collections.Counter(); names=collections.Counter()
for k,n in ix('pwyyg8zmk5'):
    a=n.split('/'); s=a[-1].rsplit('.',1); T.setdefault((a[-3],s[0]),{})['xml' if s[1]=='xml' else 'jpg']=k
for (c,s),v in T.items():
    if len(v)<2: bad[c]+=1; continue
    try: r=ET.fromstring(open(D+'pwyyg8zmk5/'+v['xml'],errors='ignore').read())
    except Exception: bad['xml']+=1; continue
    W,H=[float(r.find('size/'+t).text) for t in('width','height')]; B=[]
    if W<2 or H<2: bad['size']+=1; continue
    for o in r.findall('object'):
        q=o.find('name').text.strip().lower(); names[q]+=1; b=[float(o.find('bndbox/'+t).text) for t in('xmin','ymin','xmax','ymax')]; B.append([q,round(b[0]/W,4),round(b[1]/H,4),round(b[2]/W,4),round(b[3]/H,4)])
    L.append(dict(f=D+'pwyyg8zmk5/'+v['jpg'],d='por',c=c,n=c+'/'+s,b=B,kn=[]))
print(collections.Counter(x['d'] for x in L),bad); print(names); print(collections.Counter(b[0] for x in L if x['d']!='por' for b in x['b']))
json.dump(L,open('/root/v10/raw_v.json','w'))
