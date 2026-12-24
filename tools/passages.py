"""Cut the downloaded books into post-sized passages: real political argument for calibration and testing."""
import re,json,pathlib
B={"leviathan":"leviathan","locke-second-treatise":"second-treatise","on-liberty":"on-liberty","federalist":"federalist","social-contract":"social-contract","rights-of-man":"rights-of-man","burke-reflections":"reflections","common-sense":"common-sense","civil-disobedience":"civil-disobedience","manifesto":"manifesto","rights-of-woman":"rights-of-woman","aristotle-politics":"politics","prince":"prince","republic":"republic"}
R=dict(I=1,V=5,X=10,L=50,C=100)
def roman(s):
    n=0
    for a,b in zip(s,s[1:]+" "): n+= -R[a] if R[a]<R.get(b,0) else R[a]
    return n
out=[]
for f,slug in B.items():
    t=pathlib.Path("data/books/%s.txt"%f).read_text("utf8","ignore").replace("\r","")
    a=re.search(r"\*\*\* ?START OF.*?\*\*\*",t); z=re.search(r"\*\*\* ?END OF",t); t=t[a.end() if a else 0:z.start() if z else None]
    part=None; buf=[]
    for p in re.split(r"\n\s*\n",t):
        m=re.match(r"\s*(?:CHAPTER|CHAP\.?|FEDERALIST\.? No\.?|BOOK|SECTION)\s+([IVXLC]+|\d+)\b",p,re.I)
        if m: x=m.group(1).upper(); part=int(x) if x.isdigit() else roman(x)
        p=re.sub(r"\s+"," ",p).strip().replace("_",""); p=re.sub(r"\[\d+\]|\{[^}]*\}","",p)
        w=len(p.split())
        if w<25 or p.isupper() or re.search(r"Gutenberg|CONTENTS|Footnote|\.\.\.\.",p) or sum(c.isdigit() for c in p)>len(p)*.04: continue
        if w>380: # split long paragraphs at sentence ends
            s=re.split(r"(?<=[.?!])\s+(?=[A-Z])",p); cur=""
            for y in s:
                if len((cur+" "+y).split())>300 and cur: buf.append((part,cur.strip())); cur=y
                else: cur+=" "+y
            if cur: buf.append((part,cur.strip()))
        else: buf.append((part,p))
    for part,p in buf:
        if 45<=len(p.split())<=400 and len(p)<=2900: out.append(dict(work=slug,part=part,text=p))
    print(slug,sum(o["work"]==slug for o in out))
json.dump(out,open("data/passages.json","w")); print(len(out))
