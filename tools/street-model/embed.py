from common import *
from concurrent.futures import ThreadPoolExecutor
m=build(80); m.load_state_dict(torch.load('w/yolox_nano.pth',map_location='cpu')['model']); m.eval()
F=[]
for r in ('nav','k7/u','obs'):
    for sp in ('train','valid','test'): F+=sorted(glob.glob(f'{D}{r}/{sp}/images/*'))
def rd(f): return cv2.resize(cv2.imread(f),(256,256),interpolation=cv2.INTER_AREA)
E=[]
with ThreadPoolExecutor(4) as ex, torch.inference_mode():
    for i in range(0,len(F),64):
        x=torch.from_numpy(np.stack(list(ex.map(rd,F[i:i+64])))).permute(0,3,1,2).float()
        f=m.backbone.backbone(x)
        # বিন্যাসসহ বৈশিষ্ট্য: ৪x৪ ঘরে গড়
        a=nn.functional.adaptive_avg_pool2d(f['dark4'],4).flatten(1); b=nn.functional.adaptive_avg_pool2d(f['dark5'],2).flatten(1)
        a=a/a.norm(dim=1,keepdim=True); b=b/b.norm(dim=1,keepdim=True); E.append(torch.cat([a,b],1).half().numpy())
np.save('emb.npy',np.concatenate(E)); open('emb.txt','w').write('\n'.join(F)); print(len(F))
