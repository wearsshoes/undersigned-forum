"""Local stand-in for Cloudflare: POST {texts} -> {vectors}. Set EMBED_URL=http://127.0.0.1:8801"""
import json,os,threading
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from model import raw
lock=threading.Lock()
class H(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_POST(self):
        q=json.loads(self.rfile.read(int(self.headers["content-length"])))
        with lock: b=json.dumps(dict(vectors=raw(q["texts"]).tolist())).encode()
        self.send_response(200); self.send_header("content-length",str(len(b))); self.end_headers(); self.wfile.write(b)
print("embedding server on 8801",flush=True); ThreadingHTTPServer(("127.0.0.1",int(os.environ.get("EMBED_PORT",8801))),H).serve_forever()
