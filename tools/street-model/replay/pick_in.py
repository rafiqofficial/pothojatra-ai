import json,random,collections,zipfile,glob
random.seed(11); S=json.load(open('/root/data/scenes.json')); used={x['id'].lstrip('0') for x in json.load(open('/root/data/extra.json')) if x['d']=='coco'}|{x['id'].lstrip('0') for x in json.load(open('/root/data/lvis/pick.json'))}
import sys; sys.path.insert(0,'/root/chk'); from lvis import load
out=[]; U={}
for p in ('val','train'):
    D=load(f'/root/data/lvis/lvis_v1_{p}.json.zip')
    for x in D['images']: U[str(x['id'])]=(p,x['coco_url'],x['width'],x['height'])
ids=[i for i in S if S[i]=='in' and i in U and i not in used]; random.shuffle(ids); va=[i for i in ids if U[i][0]=='val'][:600]; tr=[i for i in ids if U[i][0]=='train'][:2600]
oo=[i for i in S if S[i]=='out' and i in U and i not in used]; random.shuffle(oo); vo=[i for i in oo if U[i][0]=='val'][:300]; to=[i for i in oo if U[i][0]=='train'][:700]
for L,p,s in((va,'test','in'),(tr,'train','in'),(vo,'test','out'),(to,'train','out')):
    for i in L: q,u,w,h=U[i]; out.append(dict(id=f'{int(i):012d}',d='room',p=p,s=s,u='https://s3.amazonaws.com/images.cocodataset.org/'+'/'.join(u.rsplit('/',2)[1:]),wh=[w,h]))
json.dump(out,open('/root/data/lvis/room.json','w')); print(collections.Counter((x['p'],x['s']) for x in out))
