# দেয়ালের ছবি: শিক্ষকের গভীরতায় সমান খাড়া তল পুরো ফ্রেম জুড়ে কি না। wteach.py <part> <n>
import json,sys,os,cv2,numpy as np,onnxruntime as ort,hashlib
cv2.setNumThreads(1); part,n=int(sys.argv[1]),int(sys.argv[2]); so=ort.SessionOptions(); so.intra_op_num_threads=1; h=lambda k:int(hashlib.md5(k.encode()).hexdigest(),16)
s=ort.InferenceSession('/root/depth/dl/da2s.onnx',so); M=np.array([.485,.456,.406],np.float32);S=np.array([.229,.224,.225],np.float32); O=json.load(open('/root/v10/wl/items.json')); os.makedirs('/root/v10/wl/d',exist_ok=True)
K=sorted(O,key=lambda k:(O[k]['s']=='train',h(k)))[part::n]; c=0
for k in K:
    o=f'/root/v10/wl/d/{k}.npz'
    if os.path.exists(o): continue
    im=cv2.imread(f'/root/v10/wl/img/{k}.jpg'); H,W=im.shape[:2]; q=266/max(H,W); hh,w=max(14,round(H*q/14)*14),max(14,round(W*q/14)*14)
    z=((cv2.resize(im,(w,hh),interpolation=cv2.INTER_AREA)[...,::-1]/255.-M)/S).transpose(2,0,1)[None].astype(np.float32)
    np.savez(o,d=cv2.resize(s.run(None,{s.get_inputs()[0].name:z})[0].squeeze(),(w//4,hh//4),interpolation=cv2.INTER_AREA).astype(np.float16)); c+=1
    if c%200==0: print(c,flush=True)
print('done')
