import zipfile,re,json,collections,sys,time
"""LVIS থেকে সেগমেন্টেশন বাদ দিয়ে শুধু বাক্স, শ্রেণি আর "নেই" তালিকা"""
def load(p):
    z=zipfile.ZipFile(p); f=z.open(z.namelist()[0]); out=[]; buf=b''; rx=re.compile(rb'"segmentation": ?\[\[[^\]]*\](?:, ?\[[^\]]*\])*\]')
    while True:
        c=f.read(32<<20); buf+=c; buf=rx.sub(b'"g":0',buf)
        k=buf.rfind(b'}') if c else len(buf)
        # অসম্পূর্ণ "segmentation" কেটে না যায়
        j=buf.rfind(b'"segmentation"'); cut=j if (j>=0 and c) else k
        out.append(buf[:cut]); buf=buf[cut:]
        if not c: break
    return json.loads(b''.join(out)+buf)
if __name__=='__main__':
    t=time.time(); D=load(f'/root/data/lvis/lvis_v1_{sys.argv[1]}.json.zip'); print(sys.argv[1],{k:len(v) for k,v in D.items()},round(time.time()-t),flush=True)
    names={c['id']:c['name'] for c in D['categories']}; W=set('trash_can barrel bucket crate cone streetlight telephone_pole pole street_sign ladder stepladder flowerpot awning goat sheep cow cart barrow bench chair motorcycle signboard fireplug parking_meter dog tarp basket wheelchair tricycle cooking_utensil deck_chair stool box gate fence cardboard clothes_hamper cylinder gravestone mailbox_(at_home) postbox_(public) railcar_(part_of_a_train) manhole pipe tank_(storage_vessel) water_jug vending_machine umbrella parasol handcart garbage garbage_truck'.split())
    ids={i for i,n in names.items() if n in W}; print('আছে',sorted(names[i] for i in ids)); n=collections.Counter(); im=collections.defaultdict(set); neg=collections.Counter()
    B=collections.defaultdict(list)
    for a in D['annotations']:
        if a['category_id'] in ids: n[names[a['category_id']]]+=1; im[names[a['category_id']]].add(a['image_id']); B[a['image_id']].append([names[a['category_id']],*[round(v,1) for v in a['bbox']]])
    out=[]
    for x in D['images']:
        ng=[names[i] for i in x['neg_category_ids'] if i in ids]; ne=[names[i] for i in x['not_exhaustive_category_ids'] if i in ids]; [neg.update([k]) for k in ng]
        if B.get(x['id']) or ng: out.append(dict(id=x['id'],u=x['coco_url'],wh=[x['width'],x['height']],b=B.get(x['id'],[]),neg=ng,ne=ne))
    json.dump(out,open(f'/root/data/lvis/{sys.argv[1]}.json','w')); print({k:(v,len(im[k]),neg[k]) for k,v in n.most_common()}); print(len(out))
