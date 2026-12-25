#!/usr/bin/env python3
"""Check the forum from outside. Shares no code with it: written from SPEC.md, needs only `pip install cryptography`.
   python3 tools/audit.py https://api.example.org [state.json]
Keep state.json: next time, the audit also proves that nothing you saw before has been rewritten.
   WITNESS=https://witness.example also checks that the forum shows a witness the same record it shows you."""
import sys,json,hashlib,base64,urllib.request,urllib.error,os
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
base=sys.argv[1] if len(sys.argv)>1 else "http://localhost:8800"; keep=sys.argv[2] if len(sys.argv)>2 else None
get=lambda p:json.load(urllib.request.urlopen(urllib.request.Request(base+p,headers={"user-agent":"undersigned-audit","accept":"application/json"}))); # Cloudflare turns away Python's own name
H=lambda b:hashlib.sha256(b).digest(); un=lambda s:base64.urlsafe_b64decode(s+"="*(-len(s)%4))
canon=lambda x:json.dumps(x,sort_keys=True,separators=(",",":"),ensure_ascii=False)
bad=[]
def ok(cond,why):
    if not cond: bad.append(why)
    return cond
def signed(key,kind,x,sig):
    try: Ed25519PublicKey.from_public_bytes(un(key)).verify(un(sig),f"forum-{kind}-v1\n{canon(x)}".encode()); return True
    except Exception: return False
def root(h):
    if not h: return H(b"")
    while len(h)>1: h=[H(b"\1"+h[i]+h[i+1]) if i+1<len(h) else h[i] for i in range(0,len(h),2)]
    return h[0]
L=get("/log"); cp=L["checkpoint"]; n=cp["size"]; operator=None # the operator key in charge at each entry, as the record gives it
ok(signed(L["log_key"],"checkpoint",{k:cp[k] for k in("size","root","rsize","rroot","t")},cp["sig"]),"the checkpoint isn't signed by the log key")
raw=[]
while len(raw)<n:
    e=get(f"/log/entries?from={len(raw)}&n=2000")["entries"]
    if not e: break
    raw+=e
tail=[json.loads(e) for e in raw[n:]+get(f"/log/entries?from={len(raw)}&n=2000")["entries"]]; raw=raw[:n]; leaf=[H(b"\0"+e.encode()) for e in raw]; E=[json.loads(e) for e in raw]
ok(root(leaf).hex()==cp["root"],"the entries don't produce the signed fingerprint"); ok([e["id"] for e in E]==list(range(n)),"ids have a gap"); ok(all(a["t"]<=b["t"] for a,b in zip(E,E[1:])),"time runs backwards")
gone={}; unnamed={}; namehash={}; holds={}; linked=set(); posts={}; seen=set(); judges={}; last={}; said={}; stale=set(); bodies=set(); headed=False
for e in E:
    k=e["kind"]
    if k=="post": posts[e["id"]]=e["post"]; ok(signed(e["post"]["key"],"post",e["post"],e["sig"]),f"post {e['id']} isn't signed by its author")
    if k=="post":
        h=e["post"].get("head"); headed=headed or bool(h); ok(not headed or(h and h["id"]<e["id"] and leaf[h["id"]].hex()==h["fp"]),f"post {e['id']} doesn't say it was signed for this forum")
        ok(e["post"]["body"] not in bodies,f"post {e['id']} is another one sent again"); bodies.add(e["post"]["body"])
    if k in("redact","restore","concept","work","rules","matching","reserved","unname"): ok(signed(operator,"op",e["op"],e["sig"]),f"entry {e['id']} isn't signed by the operator")
    for i,h in (e["post"].get("at") or {}).items() if k=="post" else [(e["act"]["post"],e["act"]["at"])] if k=="react" else []:
        ok(int(i)<e["id"] and leaf[int(i)].hex()==h,f"entry {e['id']} was signed about a different post {i}")
    if k=="react": ok(signed(e["key"],"react",e["act"],e["sig"]),f"react {e['id']} isn't signed by its author"); ok((e["act"]["post"],e["key"]) not in seen,f"react {e['id']} is a second one from the same key"); seen.add((e["act"]["post"],e["key"]))
    if k=="genesis": ok(e["id"]==0,"the record begins twice"); ok(e["log_key"]==L["log_key"],"the log key isn't the one this record began with")
    if k in("genesis","founders") and "founders" in e: # who runs it. Older records say so in their first entry
        ok(operator is None,f"entry {e['id']} changes who runs the forum, and there are no rules for that yet"); operator=e["operator_key"]; judges={f["key"]:True for f in e["founders"]}; last={x:e["id"] for x in judges}
    if k=="act":
        a=e["act"]; me=e["key"]; h=a["head"]
        ok(me in judges and signed(me,"act",a,e["sig"]),f"act {e['id']} isn't signed by a curator"); ok(last.get(me,0)<=h["id"]<e["id"] and leaf[h["id"]].hex()==h["fp"],f"act {e['id']} was replayed or made for another forum"); last[me]=e["id"]
        ok(all(leaf[int(i)].hex()==x for i,x in a.get("at",{}).items()),f"act {e['id']} lists a different post")
        if a["do"]=="add": ok(judges.get(me),f"act {e['id']}: only founders add curators"); judges[a["key"]]=False; last[a["key"]]=e["id"]
        if a["do"]=="about":
            stale.add(said.pop(me,None))
            if a.get("text"): namehash[e["id"]]=a["text"]; said[me]=e["id"]
        if a["do"]=="remove": stale.add(said.pop(a["key"],None))
        if a["do"]=="release": ok(judges.get(me),f"act {e['id']}: only founders release reserved names")
        if a["do"]=="remove": ok(judges.get(me) and judges.get(a["key"]) is False,f"act {e['id']}: only founders remove curators, and never founders"); judges.pop(a["key"],None)
    if k=="post" and e["post"].get("pen"): namehash[e["id"]]=e["post"]["pen"]
    if k=="username":
        u=e["username"]; me=u["key"]; h=u["head"]; namehash[e["id"]]=u["name"]; ok(signed(me,"username",u,e["sig"]),f"username {e['id']} isn't signed by its key")
        ok(holds.get(me,0)<=h["id"]<e["id"] and leaf[h["id"]].hex()==h["fp"],f"username {e['id']} was replayed or made for another forum"); holds[me]=e["id"]
    if k=="link":
        l=e["link"]; h=l["head"]; pair=frozenset((l["main"],l["alias"])); ok(all(signed(l[w],"link",l,e["sigs"][w]) for w in("main","alias")),f"link {e['id']} isn't signed by both keys"); ok(h["id"]<e["id"] and leaf[h["id"]].hex()==h["fp"] and len(pair)==2 and pair not in linked,f"link {e['id']} was replayed or made for another forum"); linked.add(pair)
    if k=="unname": ok(e["op"]["target"] in namehash,f"entry {e['id']} takes a name off an entry that had none"); unnamed[e["op"]["target"]]=e["id"]
    if k=="claim": c=e["claim"]; ok(signed(c["key"],"claim",c,e["sig"]) and hashlib.sha256(f"forum-seal-v1\n{c['key']}\n{c['nonce']}".encode()).hexdigest()==posts[c["post"]].get("seal"),f"claim {e['id']} is false")
    if k=="redact": gone[e["op"]["target"]]=e["id"]
    if k=="restore": gone.pop(e["op"]["target"],None)
ok(operator==L["operator_key"],"the operator key isn't the one on the record")
at=0; have=set()
while True:
    t=get(f"/text?from={at}&n=1000")["texts"]
    if not t: break
    for x in t:
        if x["id"]>=n: continue
        have.add(x["id"]); ok(hashlib.sha256(un(x["salt"])+x["body"].encode()).hexdigest()==posts[x["id"]]["body"],f"the text of post {x['id']} was altered")
    at=t[-1]["id"]+1
dropped=[i for i in posts if i not in have and i not in gone]; ok(not dropped,f"text missing with no removal on record: {dropped[:10]}")
at=0; named={}
kept=True
while namehash:
    try: t=get(f"/names?from={at}&n=2000")["names"]
    except urllib.error.HTTPError as x:
        if x.code!=404: raise
        kept=False; print("this copy doesn't keep names, so they weren't checked"); break
    if not t: break
    for x in t:
        if x["id"]>=n: continue
        named[x["id"]]=x["name"]; ok(namehash.get(x["id"])==hashlib.sha256(un(x["salt"])+f"forum-name-v1\n{x['name']}".encode()).hexdigest(),f"the name on entry {x['id']} was altered")
    at=t[-1]["id"]+1
for e in tail: # what a curator said about themselves goes when they say something else, which may be newer than the signed fingerprint
    if e["kind"]=="act" and e["act"]["do"] in("about","remove"): late=said.pop(e["key"] if e["act"]["do"]=="about" else e["act"]["key"],None); late in named or stale.add(late)
dropped=[i for i in namehash if i not in named and i not in unnamed and i not in gone and i not in stale]; ok(not dropped or not kept,f"names missing with no removal on record: {dropped[:10]}"); ok(not [i for i in (*unnamed,*stale) if i in named],"a name that was removed is still being given out")
owner={}
for i,x in named.items():
    if E[i]["kind"]=="username": f="".join(c for c in x if c.isalnum()); ok(owner.setdefault(f,E[i]["username"]["key"])==E[i]["username"]["key"],f"the username {x} was given to two keys")
v=[]
while len(v)<cp["rsize"]:
    x=get(f"/log/views?from={len(v)}&n=20000")["leaves"]
    if not x: break
    v+=x
v=v[:cp["rsize"]]; ok(not cp["rsize"] or root([H(b"\0"+bytes.fromhex(x)) for x in v]).hex()==cp["rroot"],"the views don't produce the signed fingerprint")
if keep and os.path.exists(keep):
    o=json.load(open(keep)); ok(o["size"]<=n and root(leaf[:o["size"]]).hex()==o["root"],"HISTORY WAS REWRITTEN since your last audit"); ok(o["log_key"]==L["log_key"],"the log key changed since your last audit")
if os.environ.get("WITNESS"):
    w=json.load(urllib.request.urlopen(urllib.request.Request(os.environ["WITNESS"],headers={"user-agent":"audit"}))); c=w.get("checkpoint")
    if ok(c and w["ok"] and not w["alarms"],f"the witness has a complaint: {w.get('alarms') or w.get('last_failure') or 'it has seen nothing yet'}") and c["size"]<=n: ok(root(leaf[:c["size"]]).hex()==c["root"],"THE WITNESS WAS SHOWN A DIFFERENT RECORD"); print(f"the witness agrees up to entry {c['size']-1}, seen {w['seen']}") if not bad else None
if keep and not bad: json.dump(dict(size=n,root=cp["root"],log_key=L["log_key"],sig=cp["sig"],t=cp["t"]),open(keep,"w"))
print(f"{n} entries, {len(posts)} posts, {len(have)} texts, {len(named)} names, {len(gone)+len(unnamed)} removals on record, {len(v)} views"); print("Everything checks." if not bad else "PROBLEMS:\n  "+"\n  ".join(bad[:20])); sys.exit(bool(bad))
