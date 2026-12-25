import csv,re,random,json,collections; from common import *; from concurrent.futures import ThreadPoolExecutor
R=D+'bn/u/'; rows=list(csv.DictReader(open(R+'file_mapping.csv',encoding='utf-8-sig'))); S=448; g=collections.defaultdict(list)
for r in rows:
    m=re.search(r'(\d{8})[_-]?(\d{6})',r['old_json_image_name']) or re.search(r'(\d{8})[_-]?(\d{6})',r['source_image_path']); r['t']=(m.group(1)+m.group(2)) if m else ''; g[(r['series'],int(r['denomination']))].append(r)
items=[]
for k in sorted(g):
    v=sorted(g[k],key=lambda r:(r['t'],int(r['index']))); n=len(v); a,b=int(n*.80),int(n*.84); tm=sum(1 for r in v if r['t'])
    days=collections.Counter(r['t'][:8] for r in v); print(k,n,'timed',tm,dict(days) if len(days)<6 else len(days))
    for j,r in enumerate(v):
        if a<=j<b: continue   # মাঝে ফাঁক: ঠিক পরপর তোলা ছবি দুই দিকে যেন না পড়ে
        items.append(dict(f=R+'images/'+r['new_image_name'],p='train' if j<a else 'test',d='bn',s=k[0],b=[[b[0],*b[1:]] for b in boxes(R+'labels/'+r['new_label_name'])]))
print(len(items),collections.Counter((i['p'],i['s']) for i in items),collections.Counter(len(i['b']) for i in items))
mm=np.lib.format.open_memmap('bn448.npy','w+',np.uint8,(len(items),S,S,3)); dims=[None]*len(items)
def go(i): im=cv2.imread(items[i]['f'],cv2.IMREAD_REDUCED_COLOR_2); dims[i]=im.shape[:2]; mm[i]=cv2.resize(im,(S,S),interpolation=cv2.INTER_AREA)
with ThreadPoolExecutor(2) as ex: list(ex.map(go,range(len(items))))
for i,d in zip(items,dims): i['wh']=[d[1],d[0]]
print(collections.Counter(dims).most_common(4)); mm.flush(); json.dump(dict(cl='2 5 10 20 50 100 200 500 1000'.split(),kn={'bn':[*range(9)]},items=items),open('bnitems.json','w'))
random.seed(2); o=[]
for i in random.sample(range(len(items)),20):
    im=mm[i].copy()
    for b in items[i]['b']: cv2.rectangle(im,(int(b[1]*S),int(b[2]*S)),(int(b[3]*S),int(b[4]*S)),(0,255,255),3); cv2.putText(im,items[i]['s']+' '+['2','5','10','20','50','100','200','500','1000'][b[0]],(int(b[1]*S)+4,int(b[2]*S)+30),0,1,(0,0,255),2)
    o.append(cv2.resize(im,(360,360)))
cv2.imwrite('/tmp/bn.jpg',np.vstack([np.hstack(o[k:k+5]) for k in range(0,20,5)]))
