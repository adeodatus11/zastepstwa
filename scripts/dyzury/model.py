"""Model danych dyżurów z eksportu aSc XML + reguły."""
import xml.etree.ElementTree as ET, collections as C, re

DAYS = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt']
# Strefy sal (mapa: nawigacja.szkolamistrzow.info, map-data.js)
FLOOR = {}
for r in ['2', '3', '4', '5', '6', '05', '09', 'kin']: FLOOR[r] = 'P'
for r in ['17', '18', '19', '22', '23']: FLOOR[r] = '1'
for r in [str(i) for i in range(26, 35)]: FLOOR[r] = '2'
for r in ['37', '38', '40', '41', '42', '43', '44']: FLOOR[r] = '3'
POSTS_FLOOR = {'parter': 'P', '1 piętro': '1', '2 piętro': '2', '3 piętro': '3'}
POSTS_OUT = ['bramka wejściowa', 'boisko szkolne', 'boisko szkolne wsparcie']
POST_ORDER = ['parter', '1 piętro', '2 piętro', '3 piętro', 'boisko szkolne', 'boisko szkolne wsparcie', 'bramka wejściowa']
LONG_BREAKS = {4, 6}          # 10:25–10:35 i 12:10–12:25
LEVEL = {'P': 0, '1': 1, '2': 2, '3': 3}

def zone(room):
    if room in FLOOR: return FLOOR[room]
    if room and room.startswith('sg'): return 'G'      # sale WF
    if room in ('prF2', 'prF3', 'prS'): return 'W'     # budynek pracowni
    return '?'

def dist(z, post):
    """Odległość nauczyciela w strefie z od stanowiska (0 = to samo miejsce, 1 = strefa bliska)."""
    if post in POSTS_FLOOR:
        p = LEVEL[POSTS_FLOOR[post]]
        if z in LEVEL: return abs(LEVEL[z] - p)
        if z in ('G', 'W'): return 1 + p
        return 9
    # stanowiska na zewnątrz
    if z in ('P', 'G', 'W'): return 0
    if z in LEVEL: return LEVEL[z]
    return 9

def load(path):
    x = ET.parse(path).getroot()
    T = {t.get('id'): dict(short=t.get('short'), name=(t.get('firstname', '') + ' ' + t.get('lastname', '')).strip() or t.get('name')) for t in x.iter('teacher')}
    R = {c.get('id'): c.get('name') if c.get('name') in POST_ORDER else c.get('short') for c in x.iter('classroom')}
    S = {s.get('id'): s.get('name') for s in x.iter('subject')}
    Cl = {c.get('id'): c.get('short') for c in x.iter('class')}
    L = {l.get('id'): l for l in x.iter('lesson')}
    lessons = C.defaultdict(list)   # (tshort, day, period) -> [(subject, room, classes)]
    for c in x.iter('card'):
        l = L[c.get('lessonid')]
        d = c.get('days').index('1'); p = int(c.get('period'))
        rooms = [R[r] for r in (c.get('classroomids') or '').split(',') if r]
        for tid in (l.get('teacherids') or '').split(','):
            if tid:
                lessons[(T[tid]['short'], d, p)].append((S[l.get('subjectid')], rooms[0] if rooms else None,
                                                          ','.join(Cl[i] for i in (l.get('classids') or '').split(',') if i)))
    duties = [(int(s.get('day')), int(s.get('break')), R[s.get('classroomid')], T[s.get('teacherid')]['short'])
              for s in x.iter('classroomsupervision')]
    names = {v['short']: v['name'] for v in T.values()}
    return names, lessons, duties

def is_wf(entries): return any('fizyczne' in s.lower() for s, _, _ in entries)

def wf_inner_breaks(lessons):
    """R1: przerwy wewnątrz bloku >=3 kolejnych lekcji WF nauczyciela -> {(t,d,k)}"""
    out = set()
    by = C.defaultdict(set)
    for (t, d, p), e in lessons.items():
        if is_wf(e): by[(t, d)].add(p)
    for (t, d), ps in by.items():
        ps = sorted(ps); run = [ps[0]]
        for p in ps[1:] + [None]:
            if p is not None and p == run[-1] + 1: run.append(p); continue
            if len(run) >= 3:
                for k in run[1:]: out.add((t, d, k))   # przerwa przed lekcją k, k-1 też w bloku
            if p is not None: run = [p]
    return out

def positions(lessons, t, d, k):
    """Strefy nauczyciela na przerwie przed lekcją k: (przed, po)."""
    b = lessons.get((t, d, k - 1)); a = lessons.get((t, d, k))
    zb = zone(b[0][1]) if b else None; za = zone(a[0][1]) if a else None
    return zb, za

def cost(lessons, t, d, k, post):
    zs = [z for z in positions(lessons, t, d, k) if z]
    if not zs: return None
    return min(dist(z, post) for z in zs)

def needs(lessons):
    """Zapotrzebowanie na dyżury piętrowe: (d,k,post) -> 'A' (lekcje po przerwie) / 'B' (tylko przed: ostatnia lekcja na piętrze)."""
    occ = C.defaultdict(set)
    for (t, d, p), e in lessons.items():
        for s, r, c in e:
            z = zone(r)
            if z in LEVEL: occ[(d, z)].add(p)
    need = {}
    for d in range(5):
        for post, z in POSTS_FLOOR.items():
            ps = occ[(d, z)]
            for k in range(1, 15):
                if k in ps: need[(d, k, post)] = 'A'
                elif k - 1 in ps: need[(d, k, post)] = 'B'
    return need
