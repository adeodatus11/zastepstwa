"""Eksport wyniku: arkusz XLSX (plan, nauczyciele, zmiany) i XML aSc z nowymi dyżurami.
Użycie: eksport.py EKSPORT.xml WYNIK.json PLAN.xlsx PLAN.xml"""
import sys, json, re, collections as C
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from model import *
import xml.etree.ElementTree as ET
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

src, resf, out_xlsx, out_xml = sys.argv[1:5]
names, les, duties = load(src)
res = json.load(open(resf)); target = res['target']
new = {(d, k, p): t for d, k, p, r, t in res['res'] if t}
orig = {(d, k, p): t for d, k, p, t in duties}
x = ET.parse(src).getroot()
per = {int(p.get('period')): (p.get('starttime'), p.get('endtime')) for p in x.iter('period')}
def btime(k):
    if k == 1: return '7:50–8:00'
    if k not in per: return f'po {per[k-1][1]}'
    return f'{per[k-1][1]}–{per[k][0]}'
def short_name(t):
    n = names[t].split(); return f'{n[0][0]}. {" ".join(n[1:])}' if len(n) > 1 else names[t]
wfin = wf_inner_breaks(les)
hours = C.Counter(t for t, d, p in les)

wb = Workbook()
thin = Side(style='thin', color='BBBBBB'); B = Border(left=thin, right=thin, top=thin, bottom=thin)
H = PatternFill('solid', fgColor='DDE7F0'); CH = PatternFill('solid', fgColor='FFF2CC'); NEWF = PatternFill('solid', fgColor='E2F0D9'); LONG = PatternFill('solid', fgColor='F4E1F5')
bold = Font(bold=True)
# --- Plan dyżurów
ws = wb.active; ws.title = 'Plan dyżurów'
ws['A1'] = 'Plan dyżurów od 14.12.2026 — propozycja (żółte: zmiana względem eksportu 09.12, zielone: nowy dyżur, fiolet: długa przerwa)'; ws['A1'].font = Font(bold=True, size=12)
row = 3
breaks = sorted({k for d, k, p in new} | {k for d, k, p in orig})
for d in range(5):
    ws.cell(row, 1, ['Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek'][d]).font = Font(bold=True, size=12); row += 1
    ws.cell(row, 1, 'Stanowisko').font = bold; ws.cell(row, 1).fill = H; ws.cell(row, 1).border = B
    for j, k in enumerate(breaks):
        c = ws.cell(row, 2 + j, f'przed {k}.\n{btime(k)}' if k in per else f'po 13.\n{btime(k)}')
        c.font = bold; c.fill = LONG if k in LONG_BREAKS else H; c.alignment = Alignment(wrap_text=True, horizontal='center'); c.border = B
    ws.row_dimensions[row].height = 30; row += 1
    for p in POST_ORDER:
        if not any((d, k, p) in new or (d, k, p) in orig for k in breaks): continue
        ws.cell(row, 1, p).border = B
        for j, k in enumerate(breaks):
            t = new.get((d, k, p)); o = orig.get((d, k, p))
            c = ws.cell(row, 2 + j, short_name(t) if t else ('— (usunięty)' if o else ''))
            c.border = B; c.alignment = Alignment(wrap_text=True, vertical='center')
            if t and o and t != o: c.fill = CH
            elif t and not o: c.fill = NEWF
            elif o and not t: c.font = Font(italic=True, color='999999')
        ws.row_dimensions[row].height = 28; row += 1
    row += 1
ws.column_dimensions['A'].width = 22
for j in range(len(breaks)): ws.column_dimensions[get_column_letter(2 + j)].width = 13
ws.freeze_panes = 'B3'
# --- Nauczyciele
ws = wb.create_sheet('Nauczyciele')
hdr = ['Skrót', 'Nauczyciel', 'Lekcji/tydz.', 'Sprawiedliwy udział', 'Dyżurów było', 'Dyżurów jest', 'Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'Dyżury (dzień, przerwa, miejsce)']
ws.append(hdr)
nn = C.Counter(new.values()); on = C.Counter(orig.values())
for t in sorted(names, key=lambda t: names[t].split()[-1]):
    if hours[t] == 0 and not on[t]: continue
    dl = C.Counter(d for (d, k, p), tt in new.items() if tt == t)
    lst = '; '.join(f'{DAYS[d]} {btime(k)} {p}' for (d, k, p), tt in sorted(new.items()) if tt == t)
    ws.append([t, names[t], hours[t], round(target.get(t, 0), 1) if t in target else 'bez dyżurów', on[t], nn[t]] + [dl[d] or '' for d in range(5)] + [lst])
for c in ws[1]: c.font = bold; c.fill = H
for col, w in zip('ABCDEFGHIJKL', [6, 30, 11, 12, 11, 11, 4, 4, 4, 4, 4, 120]): ws.column_dimensions[col].width = w
ws.freeze_panes = 'C2'
# --- Zmiany
ws = wb.create_sheet('Zmiany')
ws.append(['Dzień', 'Przerwa', 'Godzina', 'Stanowisko', 'Było', 'Jest', 'Powód zmiany (dla dotychczasowej osoby)'])
def reason(t, d, k, p):
    if t is None: return ''
    zb, za = positions(les, t, d, k)
    if (t, d, k) in wfin: return 'R1: w środku 3-godzinnego bloku WF'
    if not (zb or za): return 'okienko — brak lekcji przed i po przerwie'
    c = cost(les, t, d, k, p)
    if c >= 2 and not (p in POSTS_OUT and k in LONG_BREAKS): return f'R3: lekcje na innym piętrze ({zb or "-"} → {za or "-"})'
    if p in POSTS_FLOOR and not any(new.get((d, k, q)) for q in [p]) : return 'brak lekcji na piętrze przed i po przerwie — dyżur zbędny'
    return 'optymalizacja (piętro, równomierność, sprawiedliwy podział)'
for key in sorted(set(new) | set(orig)):
    d, k, p = key; t = new.get(key); o = orig.get(key)
    if t == o: continue
    r = reason(o, d, k, p) if o else 'nowy dyżur — lekcje na piętrze bez obsady'
    if o and not t: r = 'stanowisko zbędne (piętro bez lekcji)' if p in POSTS_FLOOR else 'brak osoby z lekcją w pobliżu — po ostatniej lekcji'
    ws.append([DAYS[d], k, btime(k), p, f'{names[o]} ({o})' if o else '', f'{names[t]} ({t})' if t else '— usunięty', r])
for c in ws[1]: c.font = bold; c.fill = H
for col, w in zip('ABCDEFG', [6, 8, 13, 22, 32, 32, 70]): ws.column_dimensions[col].width = w
ws.freeze_panes = 'A2'
wb.save(out_xlsx)

# --- XML dla aSc: te same dane, nowe dyżury
raw = open(src, 'rb').read().decode('cp1250')
tid = {t.get('short'): t.get('id') for t in x.iter('teacher')}
cid = {(c.get('name') if c.get('name') in POST_ORDER else c.get('short')): c.get('id') for c in x.iter('classroom')}
lines = ''.join(f'        <classroomsupervision break="{k}" classroomid="{cid[p]}" day="{d}" period="" teacherid="{tid[t]}" term="" week=""/>\n'
                for (d, k, p), t in sorted(new.items()))
m = re.search(r'(<classroomsupervisions[^>]*>\n)(.*?)(\s*</classroomsupervisions>)', raw, re.S)
raw2 = raw[:m.start(2)] + lines.rstrip('\n') + raw[m.end(2):]
open(out_xml, 'wb').write(raw2.encode('cp1250'))
chk = ET.parse(out_xml).getroot()
print('XML: dyżurów', sum(1 for _ in chk.iter('classroomsupervision')), 'lekcji', sum(1 for _ in chk.iter('card')))
