import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
test('Privacy sanitizer preserves scheduling cells and rejects diary identifiers', () => {
 execFileSync(process.env.PYTHON || 'python3', ['-c', `
import sys,io,openpyxl
sys.path.insert(0,'scripts')
from privacy_xlsx import sanitize,sensitive_values,INDIVIDUAL_MARKER
from pathlib import Path
# The published file changes every week (it may lack the diary sheet), so the
# regression checks run on a fixed, already sanitised package.
assert not sensitive_values(Path('InformacjeOZastepstwach.xlsx').read_bytes())
data=Path('tests/fixtures/InformacjeOZastepstwach.xlsx').read_bytes()
assert not sensitive_values(data)
import zipfile,xml.etree.ElementTree as E
n='{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'

def with_diary(source, text):
 # Synthetic identifier inserted into a copy for the regression check.
 out=io.BytesIO()
 with zipfile.ZipFile(io.BytesIO(source)) as z,zipfile.ZipFile(out,'w') as t:
  for i in z.infolist():
   b=z.read(i.filename)
   if i.filename=='xl/worksheets/sheet3.xml':
    r=E.fromstring(b)
    for c in r.iter(n+'c'):
     if c.get('r')=='D2':
      c.clear();c.set('r','D2');c.set('t','inlineStr');E.SubElement(E.SubElement(c,n+'is'),n+'t').text=text
    b=E.tostring(r)
   t.writestr(i,b)
 return out.getvalue()

def cells(blob):
 book=openpyxl.load_workbook(io.BytesIO(blob))
 return {s.title:[list(r) for r in s.values] for s in book}

def diary_column(blob):
 rows=cells(blob)['Dzienniki zajeć innych']
 i=[j for j,h in enumerate(rows[0]) if str(h).strip()=='Dziennik zajęć innych'][0]
 return [r[i] for r in rows[1:]]

# A plain diary title is an identifier: it is detected and removed outright.
tainted=with_diary(data,'TEST STUDENT DIARY')
assert sensitive_values(tainted)=={'TEST STUDENT DIARY'}
clean=sanitize(tainted)
assert not sensitive_values(clean)
assert diary_column(clean)[0] is None or diary_column(clean)[0]==''
before,after=cells(tainted),cells(clean)
assert set(before)==set(after)
for title,rows in before.items():
 assert len(rows)==len(after[title]), title
 for y,(ra,rb) in enumerate(zip(rows,after[title])):
  for x,(va,vb) in enumerate(zip(ra,rb)):
   # Only the diary cell may change; every scheduling cell stays put.
   assert va==vb or (title=='Dzienniki zajeć innych' and y==1 and x==3), (title,y,x,va,vb)

# Individual tuition keeps the category marker but loses the pupil.
marked=sanitize(with_diary(data,'IND - Nazwisko Imie [1A]'))
assert not sensitive_values(marked)
assert diary_column(marked)[0]==INDIVIDUAL_MARKER
assert 'Nazwisko' not in b''.join(zipfile.ZipFile(io.BytesIO(marked)).read(x) for x in zipfile.ZipFile(io.BytesIO(marked)).namelist()).decode('utf8','ignore')
`]);
});

// --- Raporty /raport: tylko zaszyfrowane pliki z generatora ---------------
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkEncryptedReport, checkGenerator, validateReports, validateRegistry, validateGeneratorRegistry, GENERATOR_CSP } from '../src/lib/raporty.mjs';

// Syntetyczny szyfrogram w formacie generatora (losowe, jednorazowe hasło).
function encryptedReport(extra = '') {
 const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
 const key = crypto.pbkdf2Sync(crypto.randomBytes(12).toString('hex'), salt, 600000, 32, 'sha256');
 const c = crypto.createCipheriv('aes-256-gcm', key, iv);
 const data = Buffer.concat([c.update('syntetyczna zawartość'), c.final(), c.getAuthTag()]);
 const blob = JSON.stringify({ v: 1, kdf: 'PBKDF2-SHA256', iter: 600000, salt: salt.toString('base64'), iv: iv.toString('base64'), data: data.toString('base64') });
 return `<!DOCTYPE html><html lang="pl" data-szyfr="v1"><head><meta charset="utf-8"><title>Raport</title></head><body><form><input type="password"></form><script type="application/json" id="szyfr">${blob}</script>${extra}</body></html>`;
}
const entry = (o = {}) => ({ plik: 'rytmika-oceniania-2026-11-29.html', tytul: 'Rytmika oceniania i frekwencja', stan: '2026-11-29', opis: 'Opis.', ...o });

function sandbox(registry, files = {}, generators = []) {
 const root = fs.mkdtempSync(path.join(os.tmpdir(), 'raport-test-'));
 fs.mkdirSync(path.join(root, 'src/content'), { recursive: true });
 fs.mkdirSync(path.join(root, 'public/raport'), { recursive: true });
 fs.writeFileSync(path.join(root, 'src/content/raporty.json'), JSON.stringify(registry));
 fs.writeFileSync(path.join(root, 'src/content/generatory.json'), JSON.stringify(generators));
 for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(root, 'public/raport', name), body);
 return root;
}

test('Report registry and public/raport of this repository pass the privacy check', () => {
 validateReports('.');
});

test('Encrypted report is accepted, with a registry sorted newest first', () => {
 const root = sandbox([entry({ plik: 'a.html', stan: '2026-10-01' }), entry({ plik: 'b.html' })], { 'a.html': encryptedReport(), 'b.html': encryptedReport() });
 assert.deepEqual(validateReports(root).reports.map((r) => r.plik), ['b.html', 'a.html']);
});

test('Plaintext report data is rejected', () => {
 for (const marker of ['<script type="application/json" id="dane">{}</script>', '<i>"rows"</i>', '<i>"oc":[1]</i>', '<i>{"u":"x"}</i>']) {
  assert.throws(() => checkEncryptedReport(encryptedReport(marker), 'x.html'), /jawne dane raportu/, marker);
 }
 // Jawny raport bez szyfrogramu (bez znacznika data-szyfr).
 assert.throws(() => checkEncryptedReport('<!DOCTYPE html><html lang="pl"><body><script type="application/json" id="dane">{"rows":[]}</script></body></html>'), /data-szyfr/);
});

test('Malformed cipher block is rejected', () => {
 const ok = encryptedReport();
 const swap = (from, to) => ok.replace(from, to);
 assert.throws(() => checkEncryptedReport(swap('data-szyfr="v1"', 'data-szyfr="v2"')), /data-szyfr/);
 assert.throws(() => checkEncryptedReport(swap('"iter":600000', '"iter":1000')), /iter/);
 assert.throws(() => checkEncryptedReport(swap('"v":1', '"v":2')), /pole v/);
 assert.throws(() => checkEncryptedReport(swap(/"iv":"[^"]*"/.exec(ok)[0], '"iv":""')), /iv/);
 assert.throws(() => checkEncryptedReport(swap('id="szyfr"', 'id="inne"')), /id="szyfr"/);
 assert.throws(() => checkEncryptedReport(swap('{"v"', '{v')), /JSON/);
 assert.throws(() => checkEncryptedReport(''), /pusty/);
});

test('Files outside the registries and missing files are errors', () => {
 const files = { 'a.html': encryptedReport() };
 assert.throws(() => validateReports(sandbox([entry({ plik: 'a.html' })], { ...files, 'b.html': encryptedReport() })), /spoza rejestrów/);
 assert.throws(() => validateReports(sandbox([entry({ plik: 'a.html' })], { ...files, 'notatki.txt': 'x' })), /spoza rejestrów/);
 assert.throws(() => validateReports(sandbox([entry({ plik: 'a.html' }), entry({ plik: 'b.html' })], files)), /brakujący plik/);
 assert.throws(() => validateReports(sandbox([], files)), /spoza rejestrów/);
});

test('Registry entries need a file name, a title and a valid date', () => {
 assert.doesNotThrow(() => validateRegistry([]));
 assert.throws(() => validateRegistry({}), /listą/);
 assert.throws(() => validateRegistry([entry({ plik: '../x.html' })]), /plik/);
 assert.throws(() => validateRegistry([entry({ plik: 'raport.pdf' })]), /plik/);
 assert.throws(() => validateRegistry([entry({ tytul: '  ' })]), /tytul/);
 assert.throws(() => validateRegistry([entry({ stan: '2026-13-40' })]), /stan/);
 assert.throws(() => validateRegistry([entry({ stan: '29.11.2026' })]), /stan/);
 assert.throws(() => validateRegistry([entry(), entry()]), /powtórzony/);
});

// Generator: program bez danych, z CSP blokującym sieć.
const generatorHtml = (extra = '', csp = GENERATOR_CSP) => `<!DOCTYPE html><html lang="pl"><head><meta http-equiv="Content-Security-Policy" content="${csp}"><title>Generator</title></head><body><script type="application/json" id="szablon">"x"</script><script>1</script>${extra}</body></html>`;
const gEntry = (o = {}) => ({ plik: 'g.html', tytul: 'Generator', bloki: ['szablon'], ...o });

test('Generator without data and with a network-blocking CSP is accepted', () => {
 assert.equal(checkGenerator(generatorHtml(), 'g.html', ['szablon']), true);
 const root = sandbox([entry({ plik: 'a.html' })], { 'a.html': encryptedReport(), 'g.html': generatorHtml() }, [gEntry()]);
 const { reports, generators } = validateReports(root);
 assert.deepEqual([reports.length, generators.map((g) => g.plik)], [1, ['g.html']]);
});

test('Generator is rejected when it carries data or can reach the network', () => {
 for (const marker of ['<script type="application/json" id="dane">{}</script>', '<i>"rows"</i>', '<i>"oc":[1]</i>', '<i>{"u":"x"}</i>'])
  assert.throws(() => checkGenerator(generatorHtml(marker), 'g.html', ['szablon']), /jawne dane|niedozwolony blok/, marker);
 // Nieznany blok JSON (np. dane wstrzyknięte jako osobny blok).
 assert.throws(() => checkGenerator(generatorHtml('<script type="application/json" id="uczniowie">[]</script>'), 'g.html', ['szablon']), /niedozwolony blok JSON #uczniowie/);
 assert.throws(() => checkGenerator(generatorHtml('<script type="application/json">[]</script>'), 'g.html', ['szablon']), /bez id/);
 // CSP pozwalający na sieć albo brak CSP.
 assert.throws(() => checkGenerator(generatorHtml('', "default-src *"), 'g.html', ['szablon']), /CSP/);
 assert.throws(() => checkGenerator(generatorHtml('', GENERATOR_CSP + '; connect-src https:'), 'g.html', ['szablon']), /CSP/);
 assert.throws(() => checkGenerator('<!DOCTYPE html><html><body></body></html>', 'g.html'), /CSP/);
 // Gotowy raport pod nazwą generatora nie przejdzie.
 assert.throws(() => checkGenerator(encryptedReport(), 'g.html'), /CSP/);
 // Limit rozmiaru.
 assert.throws(() => checkGenerator(generatorHtml('x'.repeat(2 * 1024 * 1024)), 'g.html', ['szablon']), /większy niż/);
});

test('Generator registry needs unique html names, titles and a list of blocks', () => {
 assert.doesNotThrow(() => validateGeneratorRegistry([]));
 assert.throws(() => validateGeneratorRegistry([gEntry({ plik: '../g.html' })]), /plik/);
 assert.throws(() => validateGeneratorRegistry([gEntry({ tytul: '' })]), /tytul/);
 assert.throws(() => validateGeneratorRegistry([gEntry({ bloki: 'szablon' })]), /bloki/);
 assert.throws(() => validateGeneratorRegistry([gEntry(), gEntry()]), /powtórzony/);
 const dup = sandbox([entry({ plik: 'g.html' })], { 'g.html': generatorHtml() }, [gEntry()]);
 assert.throws(() => validateReports(dup), /jednocześnie raportem i generatorem/);
});

test('A generator file missing from the registry is an error', () => {
 assert.throws(() => validateReports(sandbox([], { 'g.html': generatorHtml() })), /spoza rejestrów/);
 assert.throws(() => validateReports(sandbox([], {}, [gEntry()])), /brakujący plik/);
});
