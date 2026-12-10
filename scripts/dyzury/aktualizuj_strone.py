"""Podmienia na gotowej stronie planu tylko dyżury: tabele miejsc (table.duty-location-plan)
i dane duty-schedule-data. Reszta strony (komunikat, nawigacja, plany) zostaje bez zmian.
Użycie: aktualizuj_strone.py STRONA.html DYZURY.xml [DATA_WYGENEROWANIA]"""
import sys, os, json, re, html, collections as C
from urllib.parse import quote
import xml.etree.ElementTree as ET
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from model import load

page, xmlf = sys.argv[1:3]
generated = sys.argv[3] if len(sys.argv) > 3 else None
s = open(page, encoding='utf-8').read()
names, _, duties = load(xmlf)
per = {int(p.get('period')): (p.get('starttime'), p.get('endtime')) for p in ET.parse(xmlf).getroot().iter('period')}


def mins(t): h, m = map(int, t.split(':')); return h * 60 + m


def btime(k):
    if k == 1: a, b = '7:50', per[1][0]
    elif k in per: a, b = per[k - 1][1], per[k][0]
    else: a = per[k - 1][1]; b = f'{(mins(a) + 5) // 60}:{(mins(a) + 5) % 60:02d}'
    return f'{a} – {b}'


tid = lambda t: quote(t)
slug = lambda p: 'dyzur-' + re.sub(r'[^a-z0-9]+', '-', p.lower().translate(str.maketrans('ąćęłńóśźż', 'acelnoszz'))).strip('-')

# --- dane JSON (zachowuje generatedAt i status, jeśli nie podano daty)
m = re.search(r'(<script id="duty-schedule-data" type="application/json">)(.*?)(</script>)', s, re.S)
old = json.loads(m.group(2))
by = C.defaultdict(list)
for d, k, p, t in sorted(duties): by[t].append((d, k, p))
teachers = [dict(short=t, id=tid(t), name=names[t],
                 duties=[dict(day=d + 1, breakNumber=k, time=btime(k), place=p, placeShort=p) for d, k, p in by[t]])
            for t in sorted(by, key=lambda t: names[t])]
payload = dict(generatedAt=generated or old.get('generatedAt'), status=old.get('status', 'projekt'), teachers=teachers)
s = s[:m.start(2)] + json.dumps(payload, ensure_ascii=False).replace('</', '<\\/') + s[m.end(2):]

# --- tabele miejsc: jeden ciągły blok tabel, w tej samej kolejności co dotąd
blocks = list(re.finditer(r'<table class="plan duty-location-plan" id="([^"]+)">.*?</table>\n', s, re.S))
assert blocks and all(blocks[i].end() == blocks[i + 1].start() for i in range(len(blocks) - 1)), 'tabele dyżurów nie są jednym blokiem'
order = [b.group(1) for b in blocks]
places = {slug(p): p for p in ['bramka wejściowa', 'boisko szkolne', 'boisko szkolne wsparcie', 'parter', '1 piętro', '2 piętro', '3 piętro']}
assert set(order) == {slug(p) for _, _, p, _ in duties}, (order, {slug(p) for _, _, p, _ in duties})
DAYN = ['Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek']
grid = C.defaultdict(list)
for d, k, p, t in sorted(duties): grid[(p, k, d)].append(t)
tables = ''
for sl in order:
    p = places[sl]
    rows = ''
    for n, k in enumerate(sorted({k for d, k, pp, t in duties if pp == p})):
        cells = ' '.join(
            ('<td class="l t duty-location-cell has-duty">' + ''.join(f'<div class="duty-person"><a href="#{tid(t)}">{html.escape(names[t])} <span>({html.escape(t)})</span></a></div>' for t in grid[(p, k, d)]) + '</td>')
            if grid[(p, k, d)] else '<td class="l t duty-location-cell"><span class="duty-empty">—</span></td>' for d in range(5))
        label = str(k) if k in per else f'{k} (po 13. lekcji)'
        rows += f'''    <tr{' class="d"' if n % 2 else ''}>
        <td class="l t r duty-break-number">{label}</td>
        <td class="t duty-break-time">{btime(k)}</td>
        {cells}
    </tr>
'''
    tables += f'''<table class="plan duty-location-plan" id="{sl}">
    <caption>Dyżury: {p}</caption>
    <thead>
    <tr>
        <td class="n duty-break-heading">Przerwa</td>
        <td class="n duty-time-heading">Godziny</td>
''' + ''.join(f'        <td class="l t">{x}</td>\n' for x in DAYN) + f'''    </tr>
    </thead>
    <tbody>
{rows}    </tbody>
</table>
'''
s = s[:blocks[0].start()] + tables + s[blocks[-1].end():]
open(page, 'w', encoding='utf-8').write(s)
print(f'{page}: dyżurów {len(duties)}, nauczycieli {len(teachers)}')
