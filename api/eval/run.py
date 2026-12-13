"""Testează alegerea funcției de către Qwen pe sute de întrebări generate. Rulare: python3 -I eval/run.py <LLM_URL> [n] [paralel]
Scrie eval/results.json și afișează procentul corect pe categorii + greșelile."""
import json, random, re, subprocess, sys, concurrent.futures as cf, collections
URL, N, P = sys.argv[1].rstrip('/'), int(sys.argv[2]) if len(sys.argv) > 2 else 200, int(sys.argv[3]) if len(sys.argv) > 3 else 2
src = open('app/api/chat/route.ts').read()
SYSTEM = re.search(r"const SYSTEM = `([\s\S]*?)`", src).group(1) + "\nOra festivalului acum: 22:30."
tools_src = open('lib/tools.ts').read()
# Schemele funcțiilor, scrise de mână aici ca să nu depindem de build (țin pasul cu lib/tools.ts).
P_ENUM = ["cola","fanta","apa","bere","pizza","burger","shaorma","hotdog","cartofi"]
TOOLS = [{"type":"function","function":f} for f in [
 {"name":"cauta_cel_mai_rapid","description":"Găsește cele mai rapide 3 locuri. Trimite EXACT UNUL dintre products, category, place_type, place_id.","parameters":{"type":"object","properties":{"products":{"type":"array","items":{"type":"string","enum":P_ENUM}},"category":{"type":"string","enum":["drink","food"]},"place_type":{"type":"string","enum":["wc","water","topup","medical","gate","station"]},"place_id":{"type":"string"},"max_price":{"type":"number"},"vegan":{"type":"boolean"}}}},
 {"name":"meniu","description":"Meniul unui loc.","parameters":{"type":"object","properties":{"place_id":{"type":"string"}},"required":["place_id"]}},
 {"name":"program_artisti","description":"Programul scenelor.","parameters":{"type":"object","properties":{}}},
 {"name":"transport","description":"Următoarele plecări spre o destinație.","parameters":{"type":"object","properties":{"destination":{"type":"string","enum":["gara","constanta","mangalia","bucuresti"]}},"required":["destination"]}},
 {"name":"raporteaza","description":"Raportează o problemă la un loc.","parameters":{"type":"object","properties":{"place_id":{"type":"string"},"kind":{"type":"string","enum":["long_queue","out_of_stock","dirty","no_water","other"]},"text":{"type":"string"}},"required":["place_id","kind"]}},
 {"name":"plan_noapte","description":"Planul serii pe ore: artiști, mâncare, transport acasă.","parameters":{"type":"object","properties":{"artisti":{"type":"array","items":{"type":"string"}},"mancare":{"type":"string","enum":P_ENUM},"destinatie":{"type":"string","enum":["gara","constanta","mangalia","bucuresti"]}},"required":["artisti"]}}]]
R = random.Random(7)
PN = {"bere":["o bere","bere","un bere rece"],"cola":["o cola","cola","coca cola"],"pizza":["o pizza","pizza","o felie de pizza"],"burger":["un burger","burger"],"shaorma":["o shaorma","shaorma"],"hotdog":["un hotdog","hot dog"],"cartofi":["cartofi","niste cartofi prajiti"],"fanta":["o fanta"]}
def gen():
  c = []
  for _ in range(40):
    p = R.choice(list(PN)); c.append(("produs", R.choice(["vreau {}","unde iau {}","mi-e pofta de {}","unde gasesc {} repede","{} unde e cel mai rapid?"]).format(R.choice(PN[p])), ("cauta_cel_mai_rapid", {"products":[p]})))
  for _ in range(20):
    a, b = R.sample(list(PN), 2); c.append(("combo", f"{R.choice(PN[a])} si {R.choice(PN[b])} in acelasi loc", ("cauta_cel_mai_rapid", {"products":sorted([a,b])})))
  for _ in range(20):
    k = R.choice([("drink",["ceva rece","ceva de baut","mi-e sete"]),("food",["ceva de mancare","mi-e foame","ceva de mancat"])]); c.append(("categorie", R.choice(k[1]) + R.choice(["",f" sub {R.choice([10,15,20])} lei"]), ("cauta_cel_mai_rapid", {"category":k[0]})))
  for _ in range(30):
    k = R.choice([("wc",["unde e toaleta","trebuie la baie","cel mai liber wc"]),("water",["unde e apa gratuita","punct de apa"]),("topup",["unde incarc bratara","vreau sa incarc cardul"]),("medical",["ma doare capul, unde e medicul","punct medical"])]); c.append(("loc", R.choice(k[1]), ("cauta_cel_mai_rapid", {"place_type":k[0]})))
  for _ in range(20):
    d = R.choice([("gara",["cum ajung la gara","naveta spre gara"]),("constanta",["vreau la constanta","cum plec spre constanta"]),("bucuresti",["tren spre bucuresti","cum ajung acasa in bucuresti"]),("mangalia",["autobuz mangalia"])]); c.append(("transport", R.choice(d[1]), ("transport", {"destination":d[0]})))
  for _ in range(15): c.append(("artisti", R.choice(["ce canta acum","cine urmeaza pe scena","programul de diseara","cand canta urmatorul artist"]), ("program_artisti", {})))
  for _ in range(15):
    pid = R.choice(["bar-1","bar-2","bar-4","food-2","food-3"]); c.append(("meniu", f"ce au la {pid}?", ("meniu", {"place_id":pid})))
  for _ in range(20):
    k = R.choice([("no_water","nu curge apa la water-{}"),("dirty","e murdar la wc-{}"),("out_of_stock","s-a terminat berea la bar-{}"),("long_queue","e o coada imensa la bar-{}")]); n = R.randint(1,3); c.append(("raport", k[1].format(n), ("raporteaza", {"kind":k[0]})))
  for _ in range(20): c.append(("plan", f"vreau sa-l vad pe {R.choice(['Neon Tide','Coral Echo','Paper Satellites'])}, sa mananc {R.choice(['o pizza','un burger'])} inainte si apoi sa plec spre {R.choice(['gara','bucuresti'])}", ("plan_noapte", {})))
  R.shuffle(c); return c[:N]
def call(case):
  cat, q, (tool, must) = case
  body = {"model":"qwen3.8:27b","reasoning_effort":"low","max_tokens":1500,"messages":[{"role":"system","content":SYSTEM},{"role":"user","content":q}],"tools":TOOLS}
  out = subprocess.run(["curl","-s","-m","120",f"{URL}/v1/chat/completions","-H","content-type: application/json","-d",json.dumps(body)],capture_output=True,text=True).stdout
  try: m = json.loads(out)["choices"][0]["message"]; calls = m.get("tool_calls") or []
  except Exception: return dict(cat=cat,q=q,ok=False,got="EROARE "+out[:100])
  # Pentru plan acceptăm și program_artisti ca prim pas (îi trebuie numele).
  names = [c["function"]["name"] for c in calls]
  ok = bool(calls) and (names[0] == tool or (tool == "plan_noapte" and names[0] == "program_artisti"))
  if ok and must:
    args = json.loads(calls[0]["function"]["arguments"] or "{}")
    for k, v in must.items():
      got = sorted(args.get(k) or []) if isinstance(v, list) else args.get(k)
      if got != v: ok = False
  return dict(cat=cat,q=q,ok=ok,got=[(c["function"]["name"],c["function"]["arguments"]) for c in calls] or (m.get("content") or "")[:80])
res = list(cf.ThreadPoolExecutor(P).map(call, gen()))
json.dump(res, open("eval/results.json","w"), ensure_ascii=False, indent=1)
by = collections.defaultdict(lambda:[0,0])
for r in res: by[r["cat"]][0]+=r["ok"]; by[r["cat"]][1]+=1
print("TOTAL", sum(r["ok"] for r in res), "/", len(res))
for k,(a,b) in sorted(by.items()): print(f"{k:10} {a}/{b}")
print("\nGREȘELI:"); [print("-", r["q"], "->", r["got"]) for r in res if not r["ok"]][:25]
