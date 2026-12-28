import json,sys,os,cv2,numpy as np,onnxruntime as ort
cv2.setNumThreads(1); part,n=int(sys.argv[1]),int(sys.argv[2]); so=ort.SessionOptions(); so.intra_op_num_threads=1
s=ort.InferenceSession('/root/depth/dl/da2s.onnx',so); M=np.array([.485,.456,.406],np.float32);S=np.array([.229,.224,.225],np.float32); import hashlib
I=json.load(open(os.environ.get('PICK','/root/v10/pick.json'))); I=sorted(I,key=lambda x:(x['src']!='oi_alley',hashlib.md5(x['f'].encode()).hexdigest())); os.makedirs('/root/v10/d',exist_ok=True); c=0
for x in I[part::n]:
    o='/root/v10/d/'+os.path.basename(x['f'])[:-4]+'.npz'
    if os.path.exists(o): continue
    im=cv2.imread(x['f']); H,W=im.shape[:2]; k=392/max(H,W); h,w=max(14,round(H*k/14)*14),max(14,round(W*k/14)*14)
    z=((cv2.resize(im,(w,h),interpolation=cv2.INTER_AREA)[...,::-1]/255.-M)/S).transpose(2,0,1)[None].astype(np.float32)
    d=s.run(None,{s.get_inputs()[0].name:z})[0].squeeze(); np.savez(o,d=cv2.resize(d,None,fx=.5,fy=.5,interpolation=cv2.INTER_AREA).astype(np.float16),wh=(W,H)); c+=1
    if c%100==0: print(c,flush=True)
print('done')
