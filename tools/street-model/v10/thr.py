import json,sys,collections
D=json.load(open(sys.argv[1]))
def iou(a,b):
    x=max(0,min(a[2],b[2])-max(a[0],b[0]))*max(0,min(a[3],b[3])-max(a[1],b[1])); return x/((a[2]-a[0])*(a[3]-a[1])+(b[2]-b[0])*(b[3]-b[1])-x+1e-9)
half=lambda r:sum(map(ord,r['n']))%2
for c in sys.argv[2].split(','):
    for h in(0,1):
        print(c,'অর্ধেক',h)
        for th in(.15,.2,.25,.3,.35,.4,.45,.5):
            n=ok=0; wr=collections.Counter(); 
            for r in D:
                if half(r)!=h or r['d']=='tx': continue
                P=[p for p in r['s'] if p[0]==c and p[1]>=th]
                for g in r['G']:
                    if g[0]==c and g[5]: n+=1; ok+=any(iou(p[2:],g[1:5])>.4 for p in P)
                for p in P:
                    if (p[4]-p[2])*(p[5]-p[3])<.02: continue
                    m=max(((iou(p[2:],g[1:5]),g[0]) for g in r['G']),default=(0,'')); 
                    if m[0]<.3: wr['-']+=1
                    elif m[1]!=c: wr[m[1]]+=1
            print(f'  {th} ধরা {100*ok/max(1,n):.0f}% ({n}) ভুল',dict(wr.most_common(5)))
