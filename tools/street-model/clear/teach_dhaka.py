import json,sys,os,cv2,numpy as np,onnxruntime as ort
cv2.setNumThreads(1); part,n=int(sys.argv[1]),int(sys.argv[2]); so=ort.SessionOptions(); so.intra_op_num_threads=int(sys.argv[3])
s=ort.InferenceSession('/root/depth/dl/da2s.onnx',so); M=np.array([.485,.456,.406],np.float32);S=np.array([.229,.224,.225],np.float32)
I=json.load(open('/root/train/items.json'))['items']; order=sorted(range(len(I)),key=lambda i:({'nav':0,'obs':1,'man':2,'k7/u':3}[I[i]['d']],(i*7919)%10007)); os.makedirs('/root/depth/dh',exist_ok=True)
for q,i in enumerate(order[part::n]):
    o=f'/root/depth/dh/{i}.npz'
    if os.path.exists(o): continue
    im=cv2.imread(I[i]['f']); H,W=im.shape[:2]; k=392/max(H,W); h,w=max(14,round(H*k/14)*14),max(14,round(W*k/14)*14)
    x=((cv2.resize(im,(w,h),interpolation=cv2.INTER_AREA)[...,::-1]/255.-M)/S).transpose(2,0,1)[None].astype(np.float32)
    d=s.run(None,{s.get_inputs()[0].name:x})[0].squeeze(); np.savez(o,d=cv2.resize(d,None,fx=.5,fy=.5,interpolation=cv2.INTER_AREA).astype(np.float16),wh=(W,H))
    if q%100==0: print(q,flush=True)
print('done')
