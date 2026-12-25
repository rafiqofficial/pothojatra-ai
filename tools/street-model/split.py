import json; from common import *
E=np.load('emb.npy').astype(np.float32); E/=np.linalg.norm(E,axis=1,keepdims=True); F=open('emb.txt').read().split('\n')
nav=[i for i,f in enumerate(F) if '/nav/' in f]; km=np.load('nav_km.npy'); T=[1,13,10,19,20,26,30,32,45]
te=np.array([i for i,k in zip(nav,km) if k in T]); tr=np.array([i for i,k in zip(nav,km) if k not in T])
N=names('nav')
def cnt(ix,N):
    import collections; c=collections.Counter()
    for i in ix:
        for b in boxes(F[i].replace('/images/','/labels/').rsplit('.',1)[0]+'.txt'): c[N[b[0]]]+=1
    return dict(sorted(c.items()))
s=(E[tr]@E[te].T).max(1)
for t in (.90,.92,.94): print('nav purge',t,(s>t).sum(),'of',len(tr),'test',len(te))
th=.92; tr2=tr[s<=th]; print('train',cnt(tr2,N)); print('test',cnt(te,N))
k=[i for i,f in enumerate(F) if '/k7/' in f]; kt=np.array([i for i in k if '/train/' in F[i]]); ke=np.array([i for i in k if '/train/' not in F[i]])
s=(E[kt]@E[ke].T).max(1); print('k7 train',len(kt),'near',(s>th).sum(),(s>.94).sum(),'test',len(ke)); kt2=kt[s<=th]
o=[i for i,f in enumerate(F) if '/obs/' in f]; ot=np.array([i for i in o if '/train/' in F[i]]); oe=np.array([i for i in o if '/train/' not in F[i]])
s=(E[ot]@E[oe].T).max(1); print('obs train',len(ot),'near',(s>th).sum(),'test',len(oe)); ot2=ot[s<=th]
print(cnt(kt2,names('k7/u'))); print(cnt(ot2,names('obs')),cnt(oe,names('obs')))
json.dump({'train':[F[i] for i in [*tr2,*kt2,*ot2]],'test':[F[i] for i in [*te,*ke,*oe]]},open('split.json','w'))
