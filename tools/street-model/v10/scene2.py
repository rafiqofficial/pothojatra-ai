import numpy as np,glob,torch,sys; torch.manual_seed(0); torch.set_num_threads(1)
Q=[np.load(f,allow_pickle=True) for f in sorted(glob.glob('/root/v10/sc[0-9].npz'))]; X=np.concatenate([q['X'] for q in Q]); Y=np.concatenate([q['Y'] for q in Q]); y=Y[:,0].astype(int); te=Y[:,1].astype(int)==1; ng=Y[:,2].astype(int); d=Y[:,3]
m,s=X[~te].mean(0),X[~te].std(0)+1e-6; T=torch.tensor((X-m)/s); yt=torch.tensor(y,dtype=torch.float32); tr=torch.where(torch.tensor(~te))[0]; pos=float((y[~te]==0).sum()/(y[~te]==1).sum())*.8
P=0
for seed in range(1):
    torch.manual_seed(seed); H=24; net=torch.nn.Sequential(torch.nn.Dropout(.15),torch.nn.Linear(X.shape[1],H),torch.nn.ReLU(),torch.nn.Dropout(.2),torch.nn.Linear(H,1)); o=torch.optim.AdamW(net.parameters(),lr=2e-3,weight_decay=.05); E=40
    for e in range(E):
        net.train(); p=tr[torch.randperm(len(tr))]
        for g in o.param_groups: g['lr']=2e-3*(1-e/E)+1e-5
        for i in range(0,len(p),256):
            b=p[i:i+256]; l=torch.nn.functional.binary_cross_entropy_with_logits(net(T[b])[:,0],yt[b]*.96+.02,pos_weight=torch.tensor(pos)); o.zero_grad(); l.backward(); o.step()
    net.eval(); P=P+torch.sigmoid(net(T)[:,0]).detach().numpy()
for t in(.3,.35,.4,.45,.5): print(t,'ঘরকে ঘর: দিন %.1f রাত %.1f'%tuple(100*(P[te&(y==1)&(ng==v)]>t).mean() for v in(0,1)),'| বাইরেকে ঘর: দিন %.1f রাত %.1f'%tuple(100*(P[te&(y==0)&(ng==v)]>t).mean() for v in(0,1)))
print({k:'%.1f/%.1f'%tuple(100*(P[te&(y==0)&(d==k)&(ng==v)]>.55).mean() for v in(0,1)) for k in sorted(set(d[te&(y==0)])) if (te&(d==k)).sum()>40}); q=d=='rafiq'; print(P[q&(ng==0)].round(2))
L=[net[1],net[4]]; np.savez('/root/v10/scene_mlp.npz',m=m,s=s,w1=L[0].weight.detach().numpy(),b1=L[0].bias.detach().numpy(),w2=L[1].weight.detach().numpy(),b2=L[1].bias.detach().numpy())
