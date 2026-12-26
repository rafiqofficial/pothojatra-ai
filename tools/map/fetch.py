"""Overture GeoParquet → ছোট এলাকার parquet, HTTPS range request দিয়ে (S3-এ কোনো credential লাগে না)।"""
import os; HERE=os.path.dirname(os.path.abspath(__file__))+'/'; WORK=os.environ.get('MAPWORK','/tmp/mapwork')+'/'
import sys, io, re, json, time, pickle, threading
from concurrent.futures import ThreadPoolExecutor
import requests, pyarrow as pa, pyarrow.parquet as pq, pyarrow.compute as pc
HOST='https://overturemaps-us-west-2.s3.amazonaws.com/'
W=WORK; os.makedirs(W,exist_ok=True)
REL='release/2026-12-16.0/'
AREAS=json.load(open(HERE+'areas.json'))
loc=threading.local(); nbytes=[0]
def sess():
    if not hasattr(loc,'s'): loc.s=requests.Session()
    return loc.s
def rng(key,a,b):
    for k in range(6):
        try:
            r=sess().get(HOST+key,headers={'Range':f'bytes={a}-{b-1}'},timeout=120)
            if r.status_code==206 and len(r.content)==b-a:
                nbytes[0]+=b-a; return r.content
        except requests.RequestException: pass
        time.sleep(1+k*2)
    raise IOError(f'range failed {key} {a}-{b}')
class RF(io.RawIOBase):
    def __init__(s,key,size,cache=None): s.k,s.n,s.p,s.c=key,size,0,cache or []
    def readable(s): return True
    def seekable(s): return True
    def tell(s): return s.p
    def seek(s,o,w=0): s.p={0:o,1:s.p+o,2:s.n+o}[w]; return s.p
    def read(s,n=-1):
        if n<0: n=s.n-s.p
        n=min(n,s.n-s.p)
        if n<=0: return b''
        a=s.p; s.p+=n
        for (st,buf) in s.c:
            if st<=a and a+n<=st+len(buf): return buf[a-st:a-st+n]
        return rng(s.k,a,a+n)
def footer(k,size):
    t=rng(k,max(0,size-65536*8),size); n=int.from_bytes(t[-8:-4],'little')+8
    if n>len(t): t=rng(k,size-n,size)
    f=RF(k,size,[(size-len(t),t)])
    return pq.ParquetFile(f),(size-len(t),t)
def overlap(rg,areas):
    s={}
    for i in range(rg.num_columns):
        c=rg.column(i)
        if c.path_in_schema.startswith('bbox.'):
            if c.statistics is None or not c.statistics.has_min_max: return areas
            s[c.path_in_schema[5:]]=(c.statistics.min,c.statistics.max)
    return [a for a,(w,so,e,n) in areas.items() if s['xmin'][0]<=e and s['xmax'][1]>=w and s['ymin'][0]<=n and s['ymax'][1]>=so]
def run(ls,out,cols):
    typ={'ls_segment.xml':'theme=transportation/type=segment/','ls_connector.xml':'theme=transportation/type=connector/','ls_infra.xml':'theme=base/type=infrastructure/'}[ls]
    x=requests.get(HOST,params={'list-type':2,'prefix':REL+typ},timeout=60).text
    files=list(zip(re.findall('<Key>([^<]*)',x),map(int,re.findall('<Size>([^<]*)',x))))
    files=[f for f in files if f[0].endswith('.parquet')]
    def foot(f):
        pf,c=footer(*f); m=pf.metadata; r=[]
        for i in range(m.num_row_groups):
            h=overlap(m.row_group(i),AREAS)
            if h: r.append(i)
        return f,pf.metadata,c,r
    with ThreadPoolExecutor(12) as ex: fs=list(ex.map(foot,files))
    jobs=[(f,m,c,i) for f,m,c,r in fs for i in r]
    print(ls,len(files),'files',sum(m.num_row_groups for _,m,_,_ in fs),'row groups →',len(jobs),'hit; footers MB',nbytes[0]/1e6,flush=True)
    def grab(j):
        f,m,c,i=j; rg=m.row_group(i); cache=[c]
        want=[]
        for q in range(rg.num_columns):
            col=rg.column(q); 
            if col.path_in_schema.split('.')[0] in cols:
                st=col.dictionary_page_offset or col.data_page_offset
                want.append((st,st+col.total_compressed_size))
        want.sort(); mer=[]
        for a,b in want:
            if mer and a-mer[-1][1]<200000: mer[-1][1]=max(b,mer[-1][1])
            else: mer.append([a,b])
        for a,b in mer: cache.append((a,rng(f[0],a,b)))
        pf=pq.ParquetFile(RF(*f,cache),metadata=m)
        t=pf.read_row_group(i,columns=[x for x in cols])
        bb=t.column('bbox').combine_chunks(); g=lambda n: pc.struct_field(bb,n)
        mask=None
        for a,(w,s,e,n) in AREAS.items():
            k=pc.and_(pc.and_(pc.less_equal(g('xmin'),e),pc.greater_equal(g('xmax'),w)),pc.and_(pc.less_equal(g('ymin'),n),pc.greater_equal(g('ymax'),s)))
            mask=k if mask is None else pc.or_(mask,k)
        return t.filter(mask)
    with ThreadPoolExecutor(4) as ex: ts=[t for t in ex.map(grab,jobs) if t.num_rows]
    t=pa.concat_tables(ts,promote_options='default'); pq.write_table(t,W+out,compression='zstd')
    print(out,t.num_rows,'rows; total MB',nbytes[0]/1e6,flush=True)
if __name__=='__main__':
    if len(sys.argv)>1 and sys.argv[1]=='schema':
        for ls in ['ls_segment.xml','ls_connector.xml','ls_infra.xml']:
            x=requests.get(HOST,params={'list-type':2,'prefix':REL+dict(segment='theme=transportation/type=segment/',connector='theme=transportation/type=connector/',infra='theme=base/type=infrastructure/')[ls[3:-4]]},timeout=60).text; k=re.findall('<Key>([^<]*)',x)[0]; n=int(re.findall('<Size>([^<]*)',x)[0])
            pf,_=footer(k,n); print(ls,pf.metadata.num_row_groups,pf.metadata.num_rows); print(pf.schema_arrow.remove_metadata()); 
            md=pf.schema_arrow.metadata or {}; print({a:b[:300] for a,b in md.items()})
    else:
        run('ls_segment.xml','segment.parquet',['id','bbox','geometry','sources','subtype','class','subclass','names','connectors','road_flags','subclass_rules','level_rules','access_restrictions','speed_limits'])
        run('ls_infra.xml','infra.parquet',['id','bbox','geometry','sources','subtype','class','names','source_tags','level'])
        run('ls_connector.xml','connector.parquet',['id','bbox','geometry','sources'])
