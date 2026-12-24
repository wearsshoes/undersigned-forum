import json,re,random,numpy as np
z=np.load("data/calib.npz"); Q=z["Q"]; T=json.load(open("data/calib.json"))["posts"]; P={p["text"]:p for p in json.load(open("data/passages.json"))}
V=Q-Q.mean(0); V/=np.linalg.norm(V,axis=1,keepdims=True); G=V@V.T
W=[P[t]["work"] for t in T]
out=[dict(text=t,work=W[i],part=P[t]["part"],near=[int(j) for j in np.argsort(-G[i]) if W[j]!=W[i]][:40]) for i,t in enumerate(T)]
r=random.Random(5); ss=[s for t in T for s in re.split(r"(?<=[.?!])\s+",t) if 6<=len(s.split())<=40]
junk=[" ".join(r.sample(ss,r.randint(3,7))) for _ in range(80)]
json.dump(dict(posts=out,junk=junk),open("data/sim.json","w")); print(len(out),len(junk))
