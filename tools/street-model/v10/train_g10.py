"""মাটির বিপদের মাথা, সংস্করণ ১০: রাতের বদল, দলের রাতের ১০টা ছবি (হাতে চিহ্ন দেওয়া), খোলা লাইসেন্সের স্তূপের ছবি। train_g10.py <iters> <out> <from>"""
import sys; ARG=sys.argv[:]; sys.argv=['x']; sys.path[:0]=['/root/ground','/root/v10/scripts']; import train as t; from train import *; from synth import night
NIGHT=float(os.environ.get('NIGHT','.35'))
N10={0:dict(hole=['box',[[.8,.5,1,.7]]],heap=['box',[[.47,.10,.80,.27]]]),1:dict(heap=['box',[[.28,.42,.88,.77]]],hole=0),2:dict(hole=['box',[[.58,.68,.85,.82],[.70,.80,1,1]]],heap=['box',[[.22,.39,.34,.46],[.25,.34,.36,.38],[.34,.40,.56,.48]]]),3:dict(hole=['box',[[.38,.50,.65,.66],[.5,.62,.85,.84]]],heap=['box',[[0,.17,.33,.30]]]),4:dict(hole=0,heap=0,broken=0),5:dict(hole=0,heap=0,broken=0),6:dict(heap=['box',[[.70,.40,.95,.92]]],hole=0),7:dict(pole=['box',[[.38,0,.47,.77],[.60,.36,.73,.77]]],heap=0),8:dict(hole=0,heap=0),9:dict(hole=0,heap=0)}
for k,y in N10.items(): t.IT.append(dict(f=f'/root/new10/n{k}.jpg',src='team10',p='train',y={**dict(zebra=0,stairs=0),**y}))
O=json.load(open('/root/v10/oi/items.json')); n=0
for k,v in O.items():
    if v['s']=='train' and any(c in v['l'] for c in('rubble','waste')) and int(k[:6],16)%5: t.IT.append(dict(f=f'/root/v10/oi/img/{k}.jpg',src='oi_heap',p='train',y=dict(heap=1))); n+=1
m=0
for x in json.load(open('/root/v10/pick2.json')):
    if x['p']=='train' and x['src']=='dsc_clean': t.IT.append(dict(f=x['f'],src='dsc_clean',p='train',y=dict(heap=0))); m+=1
SH.update(team10=.04,oi_heap=.05,dsc_clean=.04)
class DSN(DS):
    def __getitem__(s,k):
        x=t.IT[s.idx[k]]; c,T,I=view(x,True)
        if random.random()<NIGHT and x['src']!='team10': c=np.ascontiguousarray(night(c.transpose(1,2,0).astype(np.uint8),np.random.default_rng(random.getrandbits(32))).transpose(2,0,1),np.float32)
        return (*[torch.from_numpy(f[0]) for f in feat(c)],torch.from_numpy(T),torch.from_numpy(I),float(x.get('w',1)))
if __name__=='__main__':
    N,out=int(ARG[1]),ARG[2]; BS=16; torch.manual_seed(0); torch.set_num_threads(1); h=GroundHead(); h.load_state_dict(torch.load(ARG[3],map_location='cpu')); LR=float(os.environ.get('LR','1.2e-3')); print('স্তূপ',n,'পরিষ্কার',m,flush=True)
    tr=[i for i,x in enumerate(t.IT) if x['p']=='train']; sr=np.array([t.IT[i]['src'] for i in tr]); w=np.array([t.IT[i].get('w',1) for i in tr],float)
    for s in set(sr): w[sr==s]*=SH.get(s,.02)/w[sr==s].sum()
    idx=[tr[j] for j in np.random.default_rng(1).choice(len(tr),N*BS,p=w/w.sum())]
    opt=torch.optim.AdamW(h.parameters(),lr=LR,weight_decay=.05); ema=copy.deepcopy(h.state_dict()); t0=time.time(); A=np.zeros(3)
    dl=tud.DataLoader(DSN(idx),BS,num_workers=int(os.environ.get('W','3')),prefetch_factor=3,worker_init_fn=lambda q:random.seed(q+7)); h.train()
    for it,(a,b,c,T,I,_) in enumerate(dl):
        lr=LR*min(1,(it+1)/150)*(.02+.98*.5*(1+math.cos(math.pi*it/N))); opt.param_groups[0]['lr']=lr
        lp,ln,li=loss(h(a,b,c),T,I); L=(lp.sum()+ln.sum()+li.sum())/BS; opt.zero_grad(); L.backward(); torch.nn.utils.clip_grad_norm_(h.parameters(),5.); opt.step(); A+=[float(lp.detach().sum())/BS,float(ln.detach().sum())/BS,float(li.detach().sum())/BS]; d=min(.998,(1+it)/(20+it))
        with torch.no_grad():
            for k,v in h.state_dict().items(): ema[k].mul_(d).add_(v,alpha=1-d) if v.dtype.is_floating_point else ema[k].copy_(v)
        if (it+1)%200==0: print(it+1,f'{(time.time()-t0)/(it+1):.2f}s/it',(A/200).round(3),flush=True); A[:]=0; torch.save(ema,out)
    torch.save(ema,out); print('done',flush=True)
