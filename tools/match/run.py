import sys,re,json,numpy as np; sys.path.insert(0,str(__import__("pathlib").Path(__file__).parents[2]/"match")); 
from model import raw; from pairs import T
c=json.load(open(__import__("pathlib").Path(__file__).parents[2]/"api/src/data/calibration.json")); ms,mp=np.array(c["sentence"]),np.array(c["post"])
cut=lambda t:[x for x in re.split(r"(?<=[.?!])\s+",t) if x]
P=[cut(a) for a,_,_ in T];R=[cut(b) for _,b,_ in T];X=[x for *_,x in T]
def bits(l,m): return raw(l)>m
Pb=[bits(p,ms) for p in P];Rb=[bits(r,ms) for r in R];Xb=bits(X,ms); PP=bits([a for a,_,_ in T],mp);RP=bits([b for _,b,_ in T],mp)

D=lambda a,b:(a[:,None]!=b[None]).sum(2)
n=len(T); M=np.array([[D(Rb[i],Pb[j]).min() for j in range(n)] for i in range(n)]); W=D(RP,PP)
# two near-identical parents (0,1) are on one topic: leave those crossings out
real=[(i,i) for i in range(n)]; fake=[(i,j) for i in range(n) for j in range(n) if i!=j and not(i<2 and j<2)]
g=lambda A,s:np.array([A[x] for x in s])
print("closest sentence pair: real",sorted(g(M,real)),"\n fake pct",np.percentile(g(M,fake),[1,5,10,25,50]))
print("whole post: real",sorted(g(W,real)),"\n fake pct",np.percentile(g(W,fake),[1,5,10,25,50]))
for name,A in(("sent",M),("post",W),("sum",M+W)):
  print(name,[(q,round(float((g(A,real)<=t).mean()),2)) for q in(1,2,5,10) for t in[np.percentile(g(A,fake),q)]],"cut@5%",np.percentile(g(A,fake),5))
print("at 320: real pass",(g(M,real)<320).mean(),"fake pass",(g(M,fake)<320).mean())
rs=np.array([D(Xb[i:i+1],Pb[i]).min() for i in range(n)]); oth=np.concatenate([D(Rb[i],Pb[i]).min(1) for i in range(n)]); un=np.concatenate([D(Rb[i],Pb[j]).min(1) for i,j in fake])
print("restatement nearest:",sorted(rs),"\nreal reply sentences nearest pct 5..95",np.percentile(oth,[5,10,25,50,75,95]),"\nunrelated",np.percentile(un,[1,5,10,25,50]))
for t in(200,220,240,260,280,300,320): print(t,"restatements caught %.2f"%(rs<t).mean(),"reply sentences called old %.2f"%(oth<t).mean(),"unrelated called old %.3f"%(un<t).mean())
