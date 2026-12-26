"""Kontrola dyżurów (z XML) względem planu lekcji z eksportu DobryPlan HTML."""
import sys, collections as C
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import plan, model
from model import *
from urllib.parse import unquote
html_path, xml_path = sys.argv[1:3]
import os
MEN = set(open(os.environ['DYZURY_MEZCZYZNI'], encoding='utf-8').read().split()) if os.environ.get('DYZURY_MEZCZYZNI') else set()
OUT_MEN = ('boisko szkolne', 'bramka wejściowa')
NO_OUT = set(open(os.environ['DYZURY_BEZ_ZEWN'], encoding='utf-8').read().split()) if os.environ.get('DYZURY_BEZ_ZEWN') else set()
T, R, Cl, o = plan.load(html_path)
les = {(unquote(t), d, p): [(s, r, ','.join(c)) for s, r, c in e] for (t, d, p), e in o.items()}
names, _, duties = model.load(xml_path)
wfin = wf_inner_breaks(les); need = needs(les)
school = {(t, d) for t, d, _ in les}
iss = C.defaultdict(list)
for d, k, p, t in duties:
    key = f'{DAYS[d]} przerwa {k} ({p}) {t} {names[t]}'
    zb, za = positions(les, t, d, k)
    if (t, d, k) in wfin: iss['w środku bloku WF'].append(key)
    if (t, d) not in school: iss['dzień bez lekcji'].append(key)
    elif not (zb or za): iss['okienko'].append(key)
    elif not (p in POSTS_OUT and k in LONG_BREAKS):
        c = cost(les, t, d, k, p)
        if c >= 2: iss['ponad piętro od lekcji'].append(f'{key} [lekcja przed: {zb}, po: {za}]')
        elif c == 1: iss['_sąsiednie piętro'].append(key)
    if p in POSTS_FLOOR and (d, k, p) not in need: iss['piętro bez lekcji przed i po'].append(key)
sl = C.Counter((d, k, t) for d, k, p, t in duties)
iss['dwa stanowiska naraz'] = [f'{DAYS[d]} {k} {t}' for (d, k, t), n in sl.items() if n > 1]
have = {(d, k, p) for d, k, p, t in duties}
iss['brak dyżuru, a po przerwie są lekcje'] = [f'{DAYS[d]} przerwa {k} {p}' for (d, k, p), l in need.items() if l == 'A' and (d, k, p) not in have]
iss['_brak dyżuru po ostatniej lekcji (opcjonalny)'] = [f'{DAYS[d]} przerwa {k} {p}' for (d, k, p), l in need.items() if l == 'B' and (d, k, p) not in have]
for d in range(5):
    for k in range(1, 15):
        h = [(p, t) for dd, kk, p, t in duties if dd == d and kk == k and not (p in POSTS_OUT and k in LONG_BREAKS)]
        f = lambda t, p: cost(les, t, d, k, p) if any(positions(les, t, d, k)) else 1
        for i in range(len(h)):
            for j in range(i + 1, len(h)):
                (p1, t1), (p2, t2) = h[i], h[j]
                # zamierzone: mężczyzna na boisku/bramce zamiast kobiety bliżej stanowiska
                if MEN and ((p1 in OUT_MEN and t1 in MEN and t2 not in MEN) or (p2 in OUT_MEN and t2 in MEN and t1 not in MEN)): continue
                if f(t1, p2) + f(t2, p1) < f(t1, p1) + f(t2, p2):
                    iss['zamiana pięter'].append(f'{DAYS[d]} przerwa {k}: {t1} {p1} ↔ {t2} {p2}')
if MEN:
    iss['boisko bez mężczyzny'] = [f'{DAYS[d]} przerwa {k}' for d, k, p, t in duties if p == 'boisko szkolne' and t not in MEN]
    iss['_bramka: kobieta (dozwolone)'] = [1 for d, k, p, t in duties if p == 'bramka wejściowa' and t not in MEN]
iss['dyżur na zewnątrz osoby, która nie może'] = [f'{DAYS[d]} przerwa {k} {p} {t}' for d, k, p, t in duties if t in NO_OUT and p in POSTS_OUT]
for k, v in iss.items():
    print(f'{k}: {len(v)}')
    if not k.startswith('_'): [print('   ', x) for x in v]
