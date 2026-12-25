#!/usr/bin/env python3
"""Make the list of usernames nobody can simply take: api/src/data/reserved.json, and the same with reasons as a CSV.
   python3 tools/reserve.py [reasons.csv]
Most of it comes from a rule, not from anyone's taste: people on Wikidata with articles in enough Wikipedia languages.
The rest is in presets/reserved-by-hand.txt. Anyone may still sign a post with any of these as a pen name.
Groups:  never (words of the forum itself)   pen (nobody can have it: the dead, and AI names)   held (its owner can, once proven)
         models (AI names again: these with a version number after them are out too)
Run again, it follows Wikidata: the names of people who have died since move from held to pen. Names already taken stay taken."""
import csv,json,re,sys,time,unicodedata,urllib.parse,urllib.request
PEOPLE={ # occupation: articles needed
 "dead":{"Q4964182":30,"Q1238570":30,"Q82955":50,"Q372436":70,"Q116":70,"Q3242115":70}, # philosopher, political scientist, politician, statesperson, monarch, revolutionary
 "living":{"Q4964182":30,"Q1238570":30,"Q82955":50,"Q372436":70,"Q116":70,"Q131524":70,"Q43845":70,"Q15253558":70}} # and entrepreneur, businessperson, activist
# Surnames alone are held back for the best-known thinkers (philosophers in 100 languages, political scientists in 70) and people alive now in 200. Not these, which many others have:
COMMON=set("bai bingen elder francis hippo ii xvi james johnson lee llosa maimon pen pope qian said samosata scott simon sinope smith tzu wilson xi yatsen zedong zhou alhaytham avila arrow wiesel wahl berlin paz ali khaldun shikibu alighieri galilei buddha alkhwarizmi khayyam hammarskjold".split())
FIRST={"Victoria","Julian","Horace","Ambrose","Alexander","Maurice","Livia","Alain"} # single names that are ordinary first names
ROMAN=re.compile(r"^[IVX]+$")
def ask(q):
    for i in range(5):
        try: return json.load(urllib.request.urlopen(urllib.request.Request("https://query.wikidata.org/sparql",data=urllib.parse.urlencode({"query":q}).encode(),headers={"User-Agent":"undersigned-forum-names/1.0 (https://undersigned.forum)","Accept":"application/sparql-results+json"}),timeout=70))["results"]["bindings"]
        except Exception as e: print("again:",e,file=sys.stderr); time.sleep(6)
    sys.exit("Wikidata isn't answering")
def people(kind):
    alive="?p wdt:P570 ?d." if kind=="dead" else "FILTER NOT EXISTS{?p p:P570 ?dd.} ?p wdt:P569 ?b. FILTER(YEAR(?b)>1920)"; out={}
    for job,least in PEOPLE[kind].items():
        for r in ask(f'SELECT DISTINCT ?p ?n ?l WHERE {{ ?p wdt:P106 wd:{job}; wdt:P31 wd:Q5; wikibase:sitelinks ?n. FILTER(?n>={least}) {alive} ?p rdfs:label ?l. FILTER(LANG(?l)="en"||LANG(?l)="mul") }}'):
            x=out.setdefault(r["p"]["value"].split("/")[-1],{"n":int(r["n"]["value"]),"label":"","jobs":set()}); x["jobs"].add(job)
            if r["l"]["xml:lang"]=="en" or not x["label"]: x["label"]=r["l"]["value"]
        time.sleep(1)
    return sorted(out.values(),key=lambda x:(-x["n"],x["label"]))
def fold(s):
    s=unicodedata.normalize("NFKD",s.translate(str.maketrans({"ł":"l","Ł":"L","ø":"o","Ø":"O","đ":"d","Đ":"D","ß":"ss","æ":"ae","Æ":"AE","œ":"oe","ı":"i","ð":"d","þ":"th"})))
    return re.sub(r"[\s.\-_'’‘ʿʾʻ`,\"“”()]+","","".join(c for c in s if not unicodedata.combining(c)).lower())
def forms(x,dead):
    L=x["label"].split(",")[0]; L=L if " " in L else x["label"]; t=L.split(); fs=[] if L in FIRST else [L]
    known=x["n"]>=200 if not dead else ("Q4964182" in x["jobs"] and x["n"]>=100) or ("Q1238570" in x["jobs"] and x["n"]>=70)
    if len(t)>1 and known and not ROMAN.match(t[-1]) and not re.search(r"\b(of|the)\b",L) and fold(t[-1]) not in COMMON: fs.append(t[-1])
    return L,fs
rows=[]; seen={}
def add(group,name,why,fs,n=""):
    got=[g for g in map(fold,fs) if re.fullmatch(r"[a-z0-9]{3,30}",g) and g not in seen]
    for g in got: seen[g]=group
    if got: rows.append([group,name,why," ".join(got),n])
models=[]
for line in open("presets/reserved-by-hand.txt",encoding="utf-8"):
    if ":" not in line or line.startswith("#"): continue
    head,names=line.split(":",1); group,why=head.split("|")
    for n in names.split(","): add(group,n.strip(),why,[n.strip()]); models+=[fold(n)] if why=="AI name" else []
for kind,group in(("living","held"),("dead","pen")):
    for x in people(kind): L,fs=forms(x,kind=="dead"); add(group,L,"well known, living" if kind=="living" else "well known, dead",fs,x["n"])
out={g:sorted(k for k,v in seen.items() if v==g) for g in("never","pen","held")}; out["models"]=sorted(models)
json.dump(out,open("api/src/data/reserved.json","w"),separators=(",",":")); print({k:len(v) for k,v in out.items()})
if len(sys.argv)>1: csv.writer(open(sys.argv[1],"w",encoding="utf-8-sig",newline="")).writerows([["group","name","why","usernames","wikipedia languages"]]+rows)
