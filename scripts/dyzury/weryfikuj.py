"""Kontrola reguł: weryfikuj.py EKSPORT.xml WYNIK.json — porównuje dyżury z eksportu z wynikiem."""
import sys, json, collections as C, statistics as st
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from model import *
names, les, duties = load(sys.argv[1])
res = json.load(open(sys.argv[2]))
new = [(d, k, p, t) for d, k, p, r, t in res['res'] if t]
target = res['target']
wfin = wf_inner_breaks(les); need = needs(les)
inschool = {(t, d) for t, d, _ in les}
def stats(plan, label):
    v = C.Counter()
    for d, k, p, t in plan:
        zb, za = positions(les, t, d, k)
        if (t, d, k) in wfin: v['R1 w środku bloku WF'] += 1
        if (t, d) not in inschool: v['dzień bez lekcji'] += 1
        elif not (zb or za): v['okienko'] += 1
        c = cost(les, t, d, k, p) if (zb or za) else 1
        if p in POSTS_OUT and k in LONG_BREAKS: v['zewn. długa przerwa (cała szkoła)'] += 1
        elif c >= 2: v['R3 >1 piętro'] += 1
        elif c == 1: v['sąsiednie piętro'] += 1
        else: v['własne piętro/strefa'] += 1
    sl = C.Counter((d, k, t) for d, k, p, t in plan); v['2 stanowiska naraz'] = sum(1 for x in sl.values() if x > 1)
    sw = 0
    for d in range(5):
        for k in range(1, 15):
            h = [(p, t) for dd, kk, p, t in plan if dd == d and kk == k]
            f = lambda t, p: cost(les, t, d, k, p) if any(positions(les, t, d, k)) else 1
            for i in range(len(h)):
                for j in range(i + 1, len(h)):
                    (p1, t1), (p2, t2) = h[i], h[j]
                    if (p1 in POSTS_OUT and k in LONG_BREAKS) or (p2 in POSTS_OUT and k in LONG_BREAKS): continue
                    if f(t1, p2) + f(t2, p1) < f(t1, p1) + f(t2, p2): sw += 1
    v['R3 zbędne zamiany'] = sw
    n = C.Counter(t for *_, t in plan)
    dl = C.Counter((d, t) for d, k, p, t in plan)
    cons = sum(1 for d, k, p, t in plan if (d, k + 1, t) in sl)
    days_t = {t: [dl[(d, t)] for d in range(5) if (t, d) in inschool] for t in n}
    spread = st.mean(max(x) - min(x) for x in days_t.values())
    dev = [abs(n[t] - target[t]) for t in target]
    gaps = sum(1 for key, l in need.items() if l == 'A' and not any((d, k, p) == key for d, k, p, _ in plan))
    print(f'\n== {label}: {len(plan)} dyżurów, braki przy lekcjach po przerwie: {gaps}')
    for kk, vv in v.items(): print(f'   {kk}: {vv}')
    print(f'   maks. dyżurów jednego dnia: {max(dl.values())}; dni z ≥3 dyżurami: {sum(1 for x in dl.values() if x >= 3)}; dni z ≥4: {sum(1 for x in dl.values() if x >= 4)}')
    print(f'   średnia różnica max–min dziennie u nauczyciela: {spread:.2f}; dyżury pod rząd: {cons}')
    print(f'   odchylenie od sprawiedliwego udziału: średnio {st.mean(dev):.2f}, maks {max(dev):.2f}')
stats(duties, 'PLAN 09.12 (oryginał)')
stats(new, 'PROPOZYCJA')
