"""Ułożenie planu dyżurów od nowa: reguły twarde + sprawiedliwość + równomierność (wyżarzanie).
Zasady: ZASADY_DYZUROW.md w katalogu głównym repozytorium."""
import sys, collections as C, json, math, random
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from model import *

EXCLUDED = {'FL', 'MK', 'MN', 'Mr'}       # kadra kierownicza
FAIR_MINUTES = True                       # sprawiedliwość liczona w minutach dyżuru na lekcję (decyzja 09.12.2026)
# Mężczyźni — reguła boiska i bramki. Lista NIE jest w repozytorium (repozytorium publiczne):
# plik ze skrótami nauczycieli (po jednym w wierszu) wskazuje zmienna DYZURY_MEZCZYZNI.
import os
MEN = set(open(os.environ['DYZURY_MEZCZYZNI'], encoding='utf-8').read().split()) if os.environ.get('DYZURY_MEZCZYZNI') else set()
# Osoby bez dyżurów na zewnątrz (boisko, wsparcie, bramka) — lista poza repozytorium: DYZURY_BEZ_ZEWN
import os as _os
NO_OUT = set(open(_os.environ['DYZURY_BEZ_ZEWN'], encoding='utf-8').read().split()) if _os.environ.get('DYZURY_BEZ_ZEWN') else set()
GENDER = {'boisko_long': 500, 'boisko_short': 60, 'bramka': 8}   # kara, gdy na stanowisku nie ma mężczyzny
W = dict(uncovered_A=1000, uncovered_B=25, dist=4, window=8, fair=6, day=6, consec=3, keep=-0.5)

def build(lessons, duties):
    need = needs(lessons); wfin = wf_inner_breaks(lessons)
    orig = {(d, k, p): t for d, k, p, t in duties}
    in_school = {(t, d) for t, d, _ in lessons}
    posts = []      # (d,k,post,required)
    for d in range(5):
        for k in range(1, 15):
            for p in POST_ORDER:
                if p in POSTS_FLOOR:
                    if (d, k, p) in need: posts.append((d, k, p, need[(d, k, p)] == 'A'))
                elif (d, k, p) in orig:
                    # stanowisko zewnętrzne wymagane, gdy w szkole trwają lekcje po przerwie
                    after = any(need.get((d, k, q)) == 'A' for q in POSTS_FLOOR)
                    posts.append((d, k, p, after))
    teachers = sorted({t for t, _, _ in lessons} - EXCLUDED)
    hours = C.Counter(t for t, d, p in lessons)
    cand = {}
    for i, (d, k, p, req) in enumerate(posts):
        lst = []
        for t in teachers:
            if (t, d) not in in_school or (t, d, k) in wfin: continue
            if t in NO_OUT and p in POSTS_OUT: continue
            zb, za = positions(lessons, t, d, k)
            window = not (zb or za)
            zs = [z for z in (zb, za) if z] or ['1']    # okienko: pokój nauczycielski, I piętro
            c = min(dist(z, p) for z in zs)
            if p in POSTS_OUT and k in LONG_BREAKS: c = 0        # R2
            elif c >= 2: continue                                 # R3
            if window:
                # okienko tylko wtedy, gdy nauczyciel ma lekcje wcześniej i później tego dnia
                ps = [pp for tt, dd, pp in lessons if tt == t and dd == d]
                if not (min(ps) < k - 1 and max(ps) > k): continue
            sc = W['dist'] * c + (W['window'] if window else 0) + (W['keep'] if orig.get((d, k, p)) == t else 0)
            if MEN and t not in MEN:
                if p == 'boisko szkolne': sc += GENDER['boisko_long'] if k in LONG_BREAKS else GENDER['boisko_short']
                elif p == 'bramka wejściowa': sc += GENDER['bramka']
            lst.append((t, sc))
        cand[i] = lst
    return posts, teachers, hours, cand, in_school

def optimize(lessons, duties, iters=1_500_000, seed=1):
    rnd = random.Random(seed)
    posts, teachers, hours, cand, in_school = build(lessons, duties)
    MIN = lambda k: {1: 10, 4: 10, 6: 15}.get(k, 5)
    pm = [MIN(p[1]) for p in posts]
    ncov = sum(pm[i] for i, p in enumerate(posts) if p[3] or True) if FAIR_MINUTES else sum(1 for p in posts if p[3])
    H = sum(hours[t] for t in teachers)
    target = {t: ncov * hours[t] / H for t in teachers}
    days = {t: sum(1 for d in range(5) if (t, d) in in_school) for t in teachers}
    asg = [None] * len(posts)
    busy = set(); cnt = C.Counter(); dcnt = C.Counter(); mcnt = C.Counter()
    slots = C.defaultdict(set)   # (t,d) -> breaks
    candsc = {i: dict(c) for i, c in cand.items()}

    def t_cost(t):
        n = cnt[t]
        m = mcnt[t] if FAIR_MINUTES else n
        f = (W['fair'] / 25 if FAIR_MINUTES else W['fair']) * (m - target[t]) ** 2
        ideal = n / max(1, days[t])
        dd = sum(W['day'] * (dcnt[(t, d)] - ideal) ** 2 for d in range(5) if (t, d) in in_school)
        cs = sum(W['consec'] for d in range(5) for k in slots[(t, d)] if k + 1 in slots[(t, d)])
        return f + dd + cs

    def post_cost(i, t):
        if t is None: return W['uncovered_A'] if posts[i][3] else W['uncovered_B']
        return candsc[i][t]

    def place(i, t, on):
        d, k = posts[i][0], posts[i][1]
        if on:
            asg[i] = t; busy.add((t, d, k)); cnt[t] += 1; mcnt[t] += pm[i]; dcnt[(t, d)] += 1; slots[(t, d)].add(k)
        else:
            asg[i] = None; busy.discard((t, d, k)); cnt[t] -= 1; mcnt[t] -= pm[i]; dcnt[(t, d)] -= 1; slots[(t, d)].discard(k)

    # start: zachłannie
    order = sorted(range(len(posts)), key=lambda i: len(cand[i]))
    for i in order:
        d, k = posts[i][:2]
        best = min(((s + 2 * ((mcnt[t] / 5 if FAIR_MINUTES else cnt[t]) - (target[t] / 5 if FAIR_MINUTES else target[t])), t) for t, s in cand[i] if (t, d, k) not in busy), default=None)
        if best: place(i, best[1], True)
    total = sum(post_cost(i, asg[i]) for i in range(len(posts))) + sum(t_cost(t) for t in teachers)
    best_total, best_asg = total, asg[:]
    T0, T1 = 30.0, 0.05
    by_break = C.defaultdict(list)
    for i, p in enumerate(posts): by_break[p[:2]].append(i)
    for it in range(iters):
        temp = T0 * (T1 / T0) ** (it / iters)
        i = rnd.randrange(len(posts)); d, k = posts[i][:2]
        old = asg[i]
        if rnd.random() < 0.3:
            # zamiana z innym stanowiskiem na tej samej przerwie
            j = rnd.choice(by_break[(d, k)])
            if j == i: continue
            a, b = asg[i], asg[j]
            if a == b: continue
            if (a is not None and a not in candsc[j]) or (b is not None and b not in candsc[i]): continue
            delta = post_cost(i, b) + post_cost(j, a) - post_cost(i, a) - post_cost(j, b)
            if delta <= 0 or rnd.random() < math.exp(-delta / temp):
                if a: place(i, a, False)
                if b: place(j, b, False)
                if b: place(i, b, True)
                if a: place(j, a, True)
                total += delta
        else:
            opts = cand[i]
            if not opts: continue
            new = rnd.choice(opts)[0] if rnd.random() > 0.05 else None
            if new == old or (new is not None and (new, d, k) in busy): continue
            aff = {x for x in (old, new) if x}
            before = sum(t_cost(x) for x in aff) + post_cost(i, old)
            if old: place(i, old, False)
            if new: place(i, new, True)
            after = sum(t_cost(x) for x in aff) + post_cost(i, new)
            delta = after - before
            if delta <= 0 or rnd.random() < math.exp(-delta / temp):
                total += delta
            else:
                if new: place(i, new, False)
                if old: place(i, old, True)
        if total < best_total - 1e-9:
            best_total, best_asg = total, asg[:]
    return posts, best_asg, target, best_total

if __name__ == '__main__':
    # użycie: optymalizuj.py EKSPORT.xml WYNIK.json [iteracje] [ziarno]
    names, lessons, duties = load(sys.argv[1])
    out = sys.argv[2]
    iters = int(sys.argv[3]) if len(sys.argv) > 3 else 4_000_000
    seed = int(sys.argv[4]) if len(sys.argv) > 4 else 1
    posts, asg, target, tot = optimize(lessons, duties, iters, seed)
    res = [[d, k, p, req, t] for (d, k, p, req), t in zip(posts, asg)]
    json.dump({'res': res, 'target': target, 'total': tot}, open(out, 'w'), ensure_ascii=False)
    unA = [(DAYS[d], k, p) for d, k, p, r, t in res if r and t is None]
    unB = [(DAYS[d], k, p) for d, k, p, r, t in res if not r and t is None]
    n = C.Counter(t for *_, t in res if t)
    print('koszt', round(tot, 1), 'stanowisk', len(res), 'obsadzone', sum(1 for r in res if r[4]), 'braki wymagane', unA, 'pominięte opcjonalne', len(unB))
    dev = sorted(((n[t] - target[t]), t) for t in target)
    print('odchylenie od celu min/max', [(round(a, 1), t) for a, t in dev[:3]], [(round(a, 1), t) for a, t in dev[-3:]])
