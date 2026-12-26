"""সব টাইল এক ফাইলে (map/bd.bin), যাতে একবার নামলেই অফলাইনে চলে। বিন্যাস: u32 (little endian) মাথার মাপ, JSON মাথা, তারপর টাইলগুলো।
ব্যবহার: python tools/map/pack.py <data ফোল্ডার> map/bd.bin"""
import json, os, struct, sys
src, out = sys.argv[1:]
idx = json.load(open(os.path.join(src, 'index.json'), encoding='utf8'))
t, body = {}, b''
for f in sorted(os.listdir(os.path.join(src, 't'))):
    b = open(os.path.join(src, 't', f), 'rb').read(); t[f[:-4]] = [len(body), len(b)]; body += b
head = json.dumps(dict(v=1, release=idx['release'], attribution=idx['attribution'], license=idx['license'], areas=[a['name'] for a in idx['areas']], t=t), ensure_ascii=False, separators=(',', ':')).encode()
open(out, 'wb').write(struct.pack('<I', len(head)) + head + body); print(len(t), 'tiles', os.path.getsize(out), 'bytes')
