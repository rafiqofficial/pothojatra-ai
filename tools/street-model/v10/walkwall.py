# দেয়ালের দিকে হেঁটে যাওয়ার অনুকরণ: আলাদা রাখা দেয়ালের ছবি, ৬ মি. থেকে ০.৬ মি. (০.৭ মি./সে., ৫ ফ্রেম/সে.)। বানানো দৃশ্য, আসল ভিডিও নয়।
import sys,os,json,shutil; sys.path.insert(0,'/root/v10/scripts'); import synth as S; from synth import *
R=[r for r in json.load(open('/root/v10/wl/crops.json')) if r['s']!='train']; P=json.load(open('/root/v10/wl/pick_test.json')); B={r['k']:r for r in R}; O=json.load(open('/root/v10/oi/items.json')); FL=sorted(k for k,v in O.items() if v['s']=='test' and any(l in v['l'] for l in('walkway','lane','street')))
shutil.rmtree('/root/v10/walk',ignore_errors=True); r0=np.random.default_rng(3); n=int(sys.argv[1])
for i,k in enumerate(r0.choice(P,n,False)):
    r=B[k]; im=cv2.imread(f'/root/v10/wl/img/{k}.jpg'); x,y,w,h=r['box']; W=cv2.resize(im[y:y+h,x:x+w],(192,192),interpolation=cv2.INTER_AREA); f=cv2.imread(f'/root/v10/oi/img/{FL[int(r0.integers(len(FL)))]}.jpg'); G=cv2.resize(f[int(f.shape[0]*.72):],(192,192),interpolation=cv2.INTER_AREA)
    S.tex=lambda kind,rng: W if kind=='wall' else G; a=float(r0.uniform(-.35,.35)); H=float(r0.uniform(2.2,5)); sd=int(r0.integers(1e6)); d=f'/root/v10/walk/{i:02d}_{k}'; os.makedirs(d)
    for j in range(39):
        z=6-j*.14; S.world=lambda rng: (np.array([[-9,z-9*a,9,z+9*a,H]],np.float32),[W]); J,o=S.synth(np.random.default_rng(sd)); cv2.imwrite(f'{d}/{j:03d}.jpg',J,[1,95])
