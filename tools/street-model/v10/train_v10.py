"""রাস্তার মাথা, সংস্করণ ১০: বাংলাদেশি গাড়ির ১৬ হাজার নতুন ছবি আর নতুন শ্রেণি auto (ইজিবাইক)।
train_v10.py <epochs> <per epoch> <out>   (শরীর জমানো: mix7)"""
import sys,faulthandler,signal; faulthandler.register(signal.SIGUSR1); B_=sys.argv[:]; sys.argv=['x']
import train_street_head as T; from train_street_head import *
XC2=XC+['auto']; CL.append('auto'); ID['auto']=len(CL)-1; T.XI=XI; XI[ID['auto']]=len(XC); XC.append('auto'); T.KV.clear() if hasattr(T,'KV') else KV.clear()
for x in json.load(open('/root/v10/items_v.json')): IT.append({**x,'b':[[ID[b[0]],*b[1:]] for b in x['b']]})
def head(old):
    h=build(len(XC)).head; own=h.state_dict(); w=torch.load(old,map_location='cpu')['ema']; r,c=T_.index('rickshaw'),T_.index('cng')
    for k,v in w.items():
        if own[k].shape==v.shape: own[k]=v; continue
        n=own[k].clone(); n[:v.shape[0]]=v; n[v.shape[0]]=(v[r]+v[c])/2; own[k]=n      # auto শুরু হয় রিকশা আর সিএনজির মাঝামাঝি থেকে
    h.load_state_dict(own); return h
T_=XC[:-1]
def samp(ep,n):
    rng=np.random.default_rng(9000+ep); dn={'nav':.24,'k7/u':.04,'obs':.05,'man':.05,'room_in':.13,'room_out':.07,'sp':.02,'oi':.04,'por':.22,'bg6':.05,'tx':.04,'w68':.05}
    tr=[i for i,x in enumerate(IT) if x['p']=='train' and x['d'] in dn]
    bo={ID[c]:f for c,f in dict(stairs=2,pillar=2,obstacle=2,stall=2,bicycle=1.6,pole=1.8,hole=1.6,van=2.5,cng=1.3,auto=2.2,truck=1.5,bus=1.3).items()}
    w=np.array([max([bo.get(b[0],1) for b in IT[i]['b']]+[1]) for i in tr],float); d=np.array([IT[i]['d'] for i in tr])
    for k,f in dn.items(): w[d==k]*=f/w[d==k].sum()
    return [tr[j] for j in rng.choice(len(tr),n,p=w/w.sum())]
if __name__=='__main__':
    LR=float(os.environ.get('LR','8e-4')); EP,PER,BS=int(B_[1]),int(B_[2]),16; out=B_[3]; torch.manual_seed(0); torch.set_num_threads(int(os.environ.get("NT","1"))); torch.set_flush_denormal(True)
    h=head(os.environ.get('FROM','runs/sb7.pt')); h.use_l1=False; bce=MaskBCE(); h.bcewithlog_loss=bce; gl=h.get_losses
    def hook(imgs,xs,ys,es,labels,outputs,*a,**k): bce.cls=outputs[:,:,5:]; bce.A=outputs.shape[1]; return gl(imgs,xs,ys,es,labels,outputs,*a,**k)
    h.get_losses=hook; opt=torch.optim.AdamW([dict(params=[p for p in h.parameters() if p.dim()>1],weight_decay=.03),dict(params=[p for p in h.parameters() if p.dim()<=1],weight_decay=0)],lr=LR); ema=copy.deepcopy(h.state_dict()); it=0; TT=EP*(PER//BS); img=torch.zeros(BS,3,416,416); e0=0
    if os.path.exists(out+'.ck'): c=torch.load(out+'.ck'); h.load_state_dict(c['h']); opt.load_state_dict(c['o']); ema=c['ema']; it=c['it']; e0=c['ep']; print('আবার শুরু',it,flush=True)
    for ep in range(e0,EP):
        dl=tud.DataLoader(XD(samp(ep,PER)),BS,num_workers=int(os.environ.get('W','4')),drop_last=True,worker_init_fn=lambda w:random.seed(ep*100+w),prefetch_factor=2); t0=time.time(); A=np.zeros(4); h.train()
        for *f,t,K in dl:
            lr=LR*min(1,(it+1)/200)*(.03+.97*.5*(1+math.cos(math.pi*it/TT))); [g.__setitem__('lr',lr) for g in opt.param_groups]; bce.K=K
            o=h(f,t,img); opt.zero_grad(set_to_none=True); o[0].backward(); torch.nn.utils.clip_grad_norm_(h.parameters(),20.); opt.step(); it+=1; A+=[float(o[j]) for j in(0,1,2,3)]; dd=min(.999,(1+it)/(20+it))
            with torch.no_grad():
                for k,v in h.state_dict().items(): ema[k].mul_(dd).add_(v,alpha=1-dd) if v.dtype.is_floating_point else ema[k].copy_(v)
            if it%100==0: print(f'ep{ep} it{it} {(time.time()-t0)/(it-ep*(PER//BS)):.2f}s/it',(A/(it-ep*(PER//BS))).round(2),flush=True)
        torch.save(dict(h=h.state_dict(),o=opt.state_dict(),ema=ema,it=it,ep=ep+1),out+'.ck'); torch.save(dict(ema=ema,cl=XC,ep=ep+1),out); print(f'== ep{ep} {time.time()-t0:.0f}s',(A/(PER//BS)).round(2),flush=True)
