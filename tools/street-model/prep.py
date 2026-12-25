import json,re,random; from common import *; from holes import BOX,TEST; from concurrent.futures import ThreadPoolExecutor
CL='person rickshaw cng van bus car truck motorcycle bicycle pole pillar stairs footpath stall obstacle hole barrier bump'.split(); ID={c:i for i,c in enumerate(CL)}
MAP={'nav':{'Bin':'obstacle','Building Pillar':'pillar','Bus':'bus','CNG':'cng','Car':'car','Cycle':'bicycle','Electric Pole':'pole','Food Van':'stall','Food cart':'stall','Footpath':'footpath','Leguna':'car','Motorcycle':'motorcycle','Obstacle':'obstacle','Parking Cone':'obstacle','Person':'person','Pickup':'truck','Rickshaw':'rickshaw','Stairs':'stairs','Truck':'truck','Van':'car','Van gari':'van'},
'k7/u':{'CNG':'cng','Motor van':'van','Nosimon':'truck','bus':'bus','car':'car','pedestrian':'person','pickup':'truck','pothole':'hole','rickshaw':'rickshaw','truck':'truck','two wheeler':'2w','van':'van'},
'obs':{'bump':'bump','fence':'barrier','hole':'hole','pole':'pole'}}
KN={'nav':[*range(0,15),15],'k7/u':[*range(0,9),15],'obs':[9,15,16,17],'man':[15]}
S=448; random.seed(5); sp=json.load(open('split.json')); N={r:names(r) for r in MAP}
items=[]
for part in ('train','test'):
    for f in sp[part]:
        r=next(r for r in MAP if f.startswith(D+r+'/')); L=[]
        for b in boxes(f.replace('/images/','/labels/').rsplit('.',1)[0]+'.txt'):
            c=MAP[r].get(N[r][b[0]])
            if c: L.append([18 if c=='2w' else ID[c],*b[1:]])
        items.append(dict(f=f,p=part,d=r,b=L))
M=D+'man/'
for t,fd in (('U','Uncovered_Manhole'),('B','Broken_Manhole')):
    for f in sorted(glob.glob(M+fd+'/*')):
        n=int(re.search(r'\((\d+)\)',f).group(1))
        if n in BOX[t]: items.append(dict(f=f,p='test' if n in TEST[t] else 'train',d='man',b=[[15,*BOX[t][n]]]))
for fd,k in (('Good_Manhole',360),('Square_Manhole',145),('Speed_Breaker',160)):
    fs=sorted(glob.glob(M+fd+'/*'),key=lambda f:int((re.search(r'\((\d+)\)',f) or re.match('(0)','0')).group(1))); n=len(fs)
    for i in range(0,n,max(1,n//k)): items.append(dict(f=fs[i],p='test' if i>=n*.8 else 'train',d='man',b=[]))
import collections; print(len(items),collections.Counter((i['p'],i['d']) for i in items))
mm=np.lib.format.open_memmap('img448.npy','w+',np.uint8,(len(items),S,S,3))
def go(i): mm[i]=cv2.resize(cv2.imread(items[i]['f']),(S,S),interpolation=cv2.INTER_AREA)
with ThreadPoolExecutor(4) as ex: list(ex.map(go,range(len(items))))
mm.flush()
# "two wheeler": সাইকেল না মোটরসাইকেল, বড় মডেল (YOLOX-s, COCO) দিয়ে ঠিক করা
t=build(80,.33,.50,False); t.load_state_dict(torch.load('w/yolox_s.pth',map_location='cpu')['model']); t.eval()
ix=[i for i,x in enumerate(items) if any(b[0]==18 for b in x['b'])]; c2=collections.Counter()
with torch.inference_mode():
    for s in range(0,len(ix),16):
        q=ix[s:s+16]; out=t(torch.from_numpy(np.stack([mm[i] for i in q])).permute(0,3,1,2).float())
        for o,i in zip(out,q):
            xy=torch.cat([o[:,:2]-o[:,2:4]/2,o[:,:2]+o[:,2:4]/2],1)
            for b in items[i]['b']:
                if b[0]!=18: continue
                g=torch.tensor(b[1:])*S; lt=torch.max(xy[:,:2],g[:2]); rb=torch.min(xy[:,2:],g[2:]); I=(rb-lt).clamp(0).prod(1); u=(xy[:,2:]-xy[:,:2]).prod(1)+(g[2:]-g[:2]).prod()-I
                m=(I/u>.35); w=o[:,4]*m
                b[0]=8 if (w*o[:,5+1]).max()>(w*o[:,5+3]).max() else 7; c2[(b[0],items[i]['p'])]+=1
print(c2); json.dump(dict(cl=CL,kn=KN,items=items),open('items.json','w'))
for p in ('train','test'):
    c=collections.Counter(CL[b[0]] for x in items if x['p']==p for b in x['b']); print(p,dict(c))
