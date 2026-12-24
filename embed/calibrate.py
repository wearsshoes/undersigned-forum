"""Run once. Fixes the averages and the background that cutoffs are set against. Publish means.json with the model name:
change it and every stored bit changes meaning."""
import json,re,random,numpy as np,time
from model import raw,HERE,NAME
P=json.load(open(HERE.parent/"data/passages.json")); random.Random(1).shuffle(P)
by={}
for p in P: by.setdefault(p["work"],[]).append(p["text"])
posts=[t for w in by.values() for t in w[:26]]                       # equal weight per author
sents=[]
for w in by.values():
    s=[x for t in w[26:200] for x in re.split(r"(?<=[.?!;])\s+",t) if 6<=len(x.split())<=60]; random.Random(2).shuffle(s); sents+=s[:150]
C=[l.strip().split("|") for l in open(HERE/"concepts.txt") if "|" in l]
t=time.time(); S=raw(sents); print(len(sents),"sentences %.0f ms each"%((time.time()-t)/len(sents)*1e3),flush=True)
t=time.time(); Q=raw(posts); print(len(posts),"posts %.0f ms each"%((time.time()-t)/len(posts)*1e3),flush=True)
K=raw([f"{n[0].upper()+n[1:]}: {d}" for n,d in C])
import base64; pack=lambda b:base64.b64encode(np.packbits(b,axis=1).tobytes()).decode()
json.dump(dict(version="egemma2-m1",model=NAME,sentence=S.mean(0).round(6).tolist(),post=Q.mean(0).round(6).tolist(),concept=K.mean(0).round(6).tolist(),background=dict(sents=pack(S>S.mean(0)),posts=pack(Q>Q.mean(0)))),open(HERE/"calibration.json","w"))
np.savez_compressed(HERE.parent/"data/calib.npz",S=S,Q=Q,K=K); json.dump(dict(sents=sents,posts=posts),open(HERE.parent/"data/calib.json","w"))
