import sys,os,json; sys.argv=['x']; sys.path.insert(0,'/root/ground'); import train as t
K={'bdrs_zebra_crossing':'zebra','fpv':'zebra','bdrs_crack':'road','bdroad':'road','bdrs_manhole_cover':'road','bdrs_pothole':'road','civic_pothole_no':'road','room_in':'room','room_out':'room'}; R=[]
for x in t.IT:
    if x['src'] in K and not x.get('rot')=='zz': R.append([x['f'],x['p'],K[x['src']],0,None])
for x in json.load(open('/root/v10/items_v.json')):
    B=[b for b in x['b'] if b[0]!='person' and (b[4]-b[2])>.18]
    if B: b=max(B,key=lambda b:(b[3]-b[1])*(b[4]-b[2])); R.append([x['f'],x['p'],'vehicle',x['ar'],b[1:]])
import glob
for f in sorted(glob.glob('/root/v10/w*/*.jpg'))[:0]: pass
import collections; print(collections.Counter((r[1],r[2]) for r in R)); json.dump(R,open('/root/v12/hard.json','w'))
