import sys, collections as C, statistics as st
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import plan, model
from model import *
from urllib.parse import unquote
T, R, Cl, o = plan.load(sys.argv[1])
les = {(unquote(t), d, p) for (t, d, p) in o}
names, _, duties = model.load(sys.argv[2])
M = {1: 10, 4: 10, 6: 15}
mins = C.Counter(); 
for d, k, p, t in duties: mins[t] += M.get(k, 5)
lessons = C.Counter(t for t, d, p in les)
excl = {'FL', 'MK', 'MN', 'Mr'}
ts = [t for t in lessons if t not in excl]
norm = sum(mins[t] for t in ts) / sum(lessons[t] for t in ts)
print(f'norma: {norm:.2f} min dyżuru na 1 lekcję tygodniowo  (razem {sum(mins[t] for t in ts)} min / {sum(lessons[t] for t in ts)} lekcji)')
rows = sorted(((mins[t] - norm * lessons[t]), t) for t in ts)
for dev, t in rows:
    flag = '  <<' if abs(dev) >= 10 else ''
    print(f'{t:3} {names[t]:32} lekcji {lessons[t]:2}  min {mins[t]:3}  norma {norm*lessons[t]:5.1f}  różnica {dev:+6.1f}  ({mins[t]/lessons[t]:.2f} min/lekcję){flag}')
