"""Optymalizacja na planie lekcji z eksportu DobryPlan HTML:
    optymalizuj_html.py PLAN.html DYZURY.xml WYNIK.json ITERACJE ZIARNO [lokalnie KARA_ZA_ZMIANĘ]
`lokalnie` startuje od grafiku z DYZURY.xml i dolicza karę za każde przestawienie dyżuru —
do poprawek opublikowanego projektu, żeby nie przetasować wszystkich."""
import sys, json, collections as C
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import plan, model, optymalizuj
from urllib.parse import unquote
T, R, Cl, o = plan.load(sys.argv[1])
les = {(unquote(t), d, p): [(s, r, ','.join(c)) for s, r, c in e] for (t, d, p), e in o.items()}
names, _, duties = model.load(sys.argv[2])
local = len(sys.argv) > 6 and sys.argv[6] == 'lokalnie'
if local:
    optymalizuj.W['keep'] = 0
    optymalizuj.W['change'] = float(sys.argv[7]) if len(sys.argv) > 7 else 4
posts, asg, target, tot = optymalizuj.optimize(les, duties, int(sys.argv[4]), int(sys.argv[5]),
                                               start_from_current=local, T0=3.0 if local else 30.0)
json.dump({'res': [[d, k, p, r, t] for (d, k, p, r), t in zip(posts, asg)], 'target': target, 'total': tot}, open(sys.argv[3], 'w'), ensure_ascii=False)
print('seed', sys.argv[5], 'koszt', round(tot, 1), 'nieobsadzone', [(d, k, p, r) for (d, k, p, r), t in zip(posts, asg) if not t])
