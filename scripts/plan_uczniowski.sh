#!/usr/bin/env bash
# Nakładka zmian planu uczniowskiego (plan.szkolamistrzow.info) z tych samych,
# już oczyszczonych eksportów, z których powstał serwis nauczyciela.
# Uruchamia ją site.yml po wdrożeniu; lokalnie: PLAN_DIR=../plan-4-maja-2026.
# Kontrole są te same co w skillu `zastepstwa` repozytorium planu (sekcja 4).
set -euo pipefail
PLAN_DIR=${PLAN_DIR:-plan}
src() { node -p "require('./publication.json').sources.$1"; }

# Zmiany sprzed początku aktualnego planu (publication.json → validFrom) pomijamy:
# plan uczniowski pokazuje tylko aktualny plan bazowy.
python3 "$PLAN_DIR/scripts/build_student_changes.py" \
  "$(src substitutions)" "$(src transfers)" \
  --plan-xml "$(src xml)" --plan-from "$(node -p "require('./publication.json').validFrom")" \
  --output "$PLAN_DIR/student-changes.json"

python3 - "$PLAN_DIR/student-changes.json" <<'PY'
import json, re, sys
from datetime import datetime
from zoneinfo import ZoneInfo
d = json.load(open(sys.argv[1]))
print('Okres', d['validFrom'], '–', d['validTo'], '|', len(d['substitutions']), 'zastępstw,', len(d['transfers']), 'przeniesień')
# Eksport bywa szerszy (np. od 01.09), a plan bazowy od tamtej pory się zmieniał:
# minione dni tylko zgłaszamy, publikację blokują dni od dziś. IND — zawsze.
today = datetime.now(ZoneInfo('Europe/Warsaw')).date().isoformat()
problems, past = [], []
for x in d['substitutions'] + d['transfers']:
    found = []
    if not x['sourceTeacher']:
        found.append(f"bez skrótu nauczyciela: {x['date']} lekcja {x['period']} {x['className']}")
    g = x['groupName']
    if g and not x.get('freeSlot') and not any(s.lower() in (g.lower(), 'cała klasa') for s in x['sourceGroups']):
        found.append(f"grupa nie pokryta planem: {x['date']} lekcja {x['period']} {x['className']} {g}")
    last = max(x['date'], x.get('toDate') or x['date'])
    (problems if last >= today else past).extend(found)
    if re.match(r'^\s*IND?\b', x['className'], re.I) or re.match(r'^\s*IND?\b', x['groupName'], re.I):
        problems.append(f"IND w publikacji: {x['date']} {x['className']} {x['groupName']}")
for p in past:
    print('::notice::(miniony dzień) ' + p)
for p in problems:
    print('::error::' + p)
sys.exit(1 if problems else 0)
PY

(cd "$PLAN_DIR" && node scripts/test_student_changes.cjs)
