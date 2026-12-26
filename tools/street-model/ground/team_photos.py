import cv2,json,glob,numpy as np,os
U='/mnt/user-data/uploads/'; O='/root/ground/team/'; os.makedirs(O,exist_ok=True); L=[]; n0=dict(hole=0,broken=0,heap=0,zebra=0)
def add(im,name,y,w=1): f=O+name+'.jpg'; h,x=im.shape[:2]; k=min(1,520/max(h,x)); cv2.imwrite(f,cv2.resize(im,(int(x*k),int(h*k)),interpolation=cv2.INTER_AREA),[1,92]); L.append(dict(f=f,src='team',p='train',rot=0,y={**n0,**y},w=w))
h1,b1,p1,z1=dict(hole=1,broken=None),dict(broken=1,hole=None),dict(heap=1),dict(zebra=1); ig=dict(hole=None,broken=None,heap=None); no={}
G={'726ff6d2':(5,5,[h1,h1,h1,h1,b1, h1,h1,h1,h1,h1, h1,h1,h1,b1,ig, b1,h1,h1,h1,b1, h1,h1,h1,h1,h1]),
 '7b374139':(4,4,[p1,p1,p1,p1, p1,b1,b1,b1, b1,ig,h1,no, ig,b1,p1,no]),
 '9fc1511a':(4,3,[p1,p1,p1, ig,b1,b1, b1,b1,b1, ig,no,b1]),
 'e33950bf':(4,4,[p1,p1,p1,p1, p1,b1,b1,ig, ig,p1,no,no, no,no,no,b1]),
 'dfce8b7d':(4,4,[no,no,no,no, ig,p1,p1,p1, no,no,no,no, no,no,no,no]),
 'a8c5430d':(4,4,[no]*16), 'c06b0f39':(2,3,[z1,z1,no,no,no,no]), 'eee4c389':(2,3,[no]*6)}
for k,(r,c,ys) in G.items():
    im=cv2.imread(glob.glob(U+k+'*')[0]); H,W=im.shape[:2]
    for i,y in enumerate(ys):
        a,b=i//c,i%c; e=6; add(im[int(a*H/r)+e:int((a+1)*H/r)-e,int(b*W/c)+e:int((b+1)*W/c)-e],f'{k}_{i}',y)
for k,y in {'35dd4234':no,'7af06279':h1,'aadd6121':h1,'1cf59297':no,'83d51b15':no,'9176bf9f':no,'ba5edc6e':no,'9f8d3424':no,'aeadd84e':no}.items(): add(cv2.imread(glob.glob(U+k+'*')[0]),k,y,2)
for k,D in {'20635fd8':{0:h1,2:b1,3:b1,4:b1,6:p1,7:p1,30:b1,34:h1,35:h1,36:p1,10:no,13:no,14:no,16:no,20:no,21:no,31:no,44:no,45:no},'52d7a493':{0:h1,9:p1,10:p1,21:b1,22:b1,28:p1,34:h1,35:h1,36:p1,4:no,5:no,6:no,11:no,26:no,37:no,43:no,44:no}}.items():
    im=cv2.imread(glob.glob(U+k+'*')[0]); H,W=im.shape[:2]
    for i,y in D.items(): a,b=i//10,i%10; add(im[int(a*H/5)+4:int((a+1)*H/5)-42,int(b*W/10)+4:int((b+1)*W/10)-4],f'{k}_{i}',y,.5)
json.dump(L,open('/root/ground/team.json','w')); print(len(L))
