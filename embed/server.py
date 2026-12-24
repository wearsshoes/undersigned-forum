"""POST /embed {sents, post} -> sign bits. POST /concept {name, def, examples} -> bits and cutoffs. One request at a time."""
import json,os,threading,numpy as np
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from model import raw,bits,HERE,NAME
M=json.load(open(HERE/"means.json")); ms,mp,mc=(np.array(M[k],np.float32) for k in("sentence","post","concept"))
B=np.load(HERE/"background.npz"); lock=threading.Lock()
QS=float(os.environ.get("CONCEPT_Q_SENT",.004)); QP=float(os.environ.get("CONCEPT_Q_POST",.02))
def concept(q):
    v=raw([f"{q['name'][0].upper()+q['name'][1:]}: {q['def']}"]); b=(v-mc)
    ex=q.get("examples") or []
    if ex: e=raw(ex)-ms; b=b/np.linalg.norm(b)+ (e/np.linalg.norm(e,axis=1,keepdims=True)).mean(0)
    x=b[0]>0; d=lambda bg,z:int(np.quantile((bg!=x).sum(1),z))
    return dict(bits=bits([x])[0],cut_s=d(B["sents"],QS),cut_p=d(B["posts"],QP))
class H(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def out(self,x,code=200):
        b=json.dumps(x).encode(); self.send_response(code); self.send_header("content-type","application/json"); self.send_header("content-length",str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self): self.out(dict(model=NAME,version=M["version"]))
    def do_POST(self):
        try:
            q=json.loads(self.rfile.read(int(self.headers["content-length"])))
            with lock:
                if self.path=="/embed":
                    s=raw(q.get("sents") or []); p=raw([q["post"]]) if q.get("post") else None
                    self.out(dict(sents=bits(s>ms),post=bits(p>mp)[0] if p is not None else None))
                elif self.path=="/concept": self.out(concept(q))
                else: self.out({},404)
        except Exception as e: self.out(dict(error=str(e)[:200]),500)
if __name__=="__main__":
    print("embedding server on 8801",flush=True); ThreadingHTTPServer(("127.0.0.1",int(os.environ.get("EMBED_PORT",8801))),H).serve_forever()
