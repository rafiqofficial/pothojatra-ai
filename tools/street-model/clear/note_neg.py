# নোট নেই এমন ছবিতে "কত টাকা?" জিজ্ঞেস করলে ভুল করে নোট বলে কি না
import sys; sys.argv=['x','/root/depth/bn3.onnx','20']; exec(open('/root/depth/note_sim.py').read().split("if __name__")[0]); sys.path.insert(0,'/root/depth')
def neg(i):
    rng=random.Random(i); im=cv2.resize(NI[i],(FW,FH)); out=[]
    for _ in range(12):
        M=cv2.getRotationMatrix2D((FW/2,FH/2),rng.uniform(-6,6),rng.uniform(1,1.2)); f=cv2.warpAffine(im,M,(FW,FH),borderMode=cv2.BORDER_REFLECT); m,b=run(f,480,352); r=[m.round(3).tolist()]
        if b: r.append(run(zoom(f,b[0]),352,352)[0].round(3).tolist())
        out.append(r)
    return out
if __name__=='__main__':
    with Pool(3) as p: D=p.map(neg,NEG[::4][:120],4)
    X=D; src=open('/root/depth/note_rule.py').read(); sys.argv=['x','/root/depth/ns0.json']; exec(src.split("show('এখন:")[0]); print(len(X),{T:sum(ev(fr,T,1.5,True) is not None for fr in X) for T in (5,8,10,12)})
    import json; 
