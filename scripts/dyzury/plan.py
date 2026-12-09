"""Parser eksportu DobryPlan: plany nauczycieli -> {(nauczyciel, dzień 0-4, lekcja): [(przedmiot, sala, oddział)]}"""
import re, html
from html.parser import HTMLParser

class P(HTMLParser):
    def __init__(s):
        super().__init__(); s.tables={}; s.cur=None; s.row=None; s.cell=None
    def handle_starttag(s,tag,a):
        a=dict(a)
        if tag=='table' and a.get('class')=='plan': s.cur=a['id']; s.tables[s.cur]={'head':[], 'rows':[]}; s.sect=None
        if s.cur is None: return
        if tag in('thead','tbody'): s.sect=tag
        if tag=='tr': s.row=[]
        if tag=='td': s.cell={'rs':int(a.get('rowspan',1)),'cs':int(a.get('colspan',1)),'text':'','links':[]}
        if tag=='a' and s.cell is not None: s.cell['links'].append(a['href'][1:])
        if tag=='br' and s.cell is not None: s.cell['text']+=' '
    def handle_endtag(s,tag):
        if s.cur is None: return
        if tag=='td': s.cell['text']=re.sub(r'\s+',' ',s.cell['text']).strip(); s.row.append(s.cell); s.cell=None
        if tag=='tr': s.tables[s.cur]['head' if s.sect=='thead' else 'rows'].append(s.row); s.row=None
        if tag=='table': s.cur=None
    def handle_data(s,d):
        if s.cell is not None: s.cell['text']+=d

def grid(rows):
    g={}; 
    for r,row in enumerate(rows):
        c=0
        for cell in row:
            while (r,c) in g: c+=1
            for dr in range(cell['rs']):
                for dc in range(cell['cs']): g[(r+dr,c+dc)]=(cell, dr==0 and dc==0, r, c)
            c+=cell['cs']
    return g

def load(path):
    t=open(path,encoding='utf-8').read()
    p=P(); p.feed(t)
    nav=t[t.index('<nav>'):t.index('</nav>')]
    sec={}
    for name,body in re.findall(r'<div class="h">(\w+)(.*?)(?=<div class="h">|$)',nav,re.S):
        sec[name]=[(html.unescape(i),html.unescape(n)) for i,n in re.findall(r'href="#([^"]+)"[^>]*>([^<]*)',body)]
    from urllib.parse import unquote
    teachers={i:n for i,n in sec['Nauczyciele']}
    rooms={i for i,n in sec['Sale']}
    classes={i for i,n in sec['Oddziały']}
    out={}
    for tid in teachers:
        tb=p.tables[tid]
        width=sum(c['cs'] for c in tb['head'][0])  # 2 + 5*k
        k=(width-2)//5
        g=grid(tb['rows'])
        nrows=max(r for r,_ in g)+1
        for r in range(nrows):
            per=g[(r,0)][0]['text']
            if not per.isdigit(): continue
            per=int(per)
            for d in range(5):
                c0=2+d*k
                seen=[]
                for c in range(c0,c0+k):
                    if (r,c) not in g: continue
                    cl=g[(r,c)][0]
                    if all(cl is not x for x in seen): seen.append(cl)
                L=[l for cl in seen for l in cl['links']]
                if not seen or (not L and not seen[0]['text']): continue
                room=[x for x in L if x in rooms]; cls=[x for x in L if x in classes]
                subj=re.split(r'\s{2,}| [0-9][A-Z]',seen[0]['text'])[0].strip()
                out.setdefault((tid,d,per),[]).append((subj,room[0] if room else None,cls))
    # dedupe
    for key in out: out[key]=sorted(set((s,r,tuple(c)) for s,r,c in out[key]))
    return teachers,rooms,classes,out
if __name__=='__main__':
    import sys
    T,R,C,o=load(sys.argv[1])
    print(len(T),len(R),len(C),len(o))
    for k in sorted(o):
        if k[0] in ('KW',) and k[1]<2: print(k,o[k])
