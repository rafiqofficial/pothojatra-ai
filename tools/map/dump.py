import os; HERE=os.path.dirname(os.path.abspath(__file__))+'/'; WORK=os.environ.get('MAPWORK','/tmp/mapwork')+'/'
import pickle,json
R=pickle.load(open(WORK+'graph.pkl','rb'))
for a in ('dhaka','chattogram'):
    json.dump([[ [round(c*1e7) for c in j['c']], [[round(b[0],1),b[1]] for b in j['arms']], [[ai,d,[round(c*1e7) for p in P for c in p]] for ai,d,P in j['tr']] ] for j in R[a][0]],open(f'{WORK}truth_{a}.json','w'),separators=(',',':'))
