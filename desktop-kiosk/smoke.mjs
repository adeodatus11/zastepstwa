// Test integracyjny na zbudowanej stronie Astro (npm run build w katalogu głównym).
import { _electron as electron, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const directory = path.dirname(fileURLToPath(import.meta.url));
const executablePath = process.env.KIOSK_ELECTRON_PATH || require('electron');
const shots = process.env.KIOSK_SCREENSHOTS || os.tmpdir();
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'kiosk-smoke-'));
const HOME = 'https://nauczyciel.szkolamistrzow.info/';
const bar = page => page.locator('#kiosk-connection-status div');
let app;
async function launch(offline = false) {
  app = await electron.launch({ executablePath, args: [path.join(directory, 'smoke-fixture.cjs')], env: {
    ...process.env, KIOSK_TEST_PROFILE: profile, KIOSK_TEST_SITE: path.resolve(directory, '../dist'), KIOSK_TEST_OFFLINE: offline ? '1' : '0'
  }});
  for (let i = 0; i < 30; i++) {
    const page = app.windows().filter(p => !p.isClosed()).at(-1) || await app.firstWindow();
    try { await page.locator('#data-status[data-loaded="true"]').waitFor({ timeout:1000 }); return page; } catch {}
  }
  throw Error('Nie wczytano danych strony');
}
async function sync(offline) {
  await app.evaluate(({ ipcMain, BrowserWindow }, offline) => {
    globalThis.kioskTestOffline = offline;
    // Ten sam kanał, którego używa preload po zmianie stanu połączenia.
    ipcMain.emit('kiosk:connection', {sender:BrowserWindow.getAllWindows()[0].webContents}, !offline);
  }, offline);
}
try {
  // Krótszy czas bezczynności, żeby test nie trwał minuty.
  await fs.writeFile(path.join(profile, 'screens.json'), JSON.stringify({ kioskDisplayId:101, tvDisplayId:null, idleSeconds:15 }));
  let page = await launch();
  await expect(bar(page)).toContainText('Dane opublikowane');
  await expect(bar(page)).toContainText('Sprawdzono aktualizacje');
  const saved = JSON.parse(await fs.readFile(path.join(profile,'offline/site.json')));
  await page.goto(HOME+'plan.html');
  await page.locator('#data-status[data-loaded="true"]').waitFor();
  assert.equal(await page.locator('#print').isHidden(), true, 'drukowanie ukryte');
  const teacher = await page.locator('#entity option').evaluateAll(options => options.find(o => o.value)?.value);
  assert.ok(teacher, 'dostępna lista nauczycieli');
  await page.locator('.selector-details').evaluate(element => { element.open = true; });
  await page.locator('#entity').selectOption(teacher);
  await page.evaluate(teacher => { localStorage.setItem('my-teacher',teacher); sessionStorage.setItem('plan-context','teacher='+teacher); },teacher);
  await page.screenshot({path:path.join(shots,'kiosk-plan.png')});
  await sync(true);
  await expect(bar(page)).toContainText('Brak Internetu');
  await expect(bar(page)).toContainText(new Date(saved.downloadedAt).toLocaleString('pl-PL',{timeZone:'Europe/Warsaw',dateStyle:'short',timeStyle:'short'}));
  await page.goto(HOME+'calendar-2026-2027.html');
  await page.locator('#data-status[data-loaded="true"]').waitFor();
  await expect(bar(page)).toContainText('Brak Internetu');
  await page.goto(HOME+'plan.html');
  await page.locator('#data-status[data-loaded="true"]').waitFor();
  await page.mouse.move(150,150);
  await new Promise(resolve=>setTimeout(resolve,10000));
  await page.mouse.move(250,250);
  await new Promise(resolve=>setTimeout(resolve,7000));
  assert.ok(page.url().startsWith(HOME+'plan.html'), 'aktywność przedłuża sesję');
  await expect(bar(page)).toContainText('powrót na stronę główną');
  await page.screenshot({path:path.join(shots,'kiosk-odliczanie.png')});
  // Powrót w tym samym oknie (bez zamykania i mrugania), z czystą sesją.
  await page.waitForURL(HOME, {timeout:12000});
  await page.locator('#data-status[data-loaded="true"]').waitFor();
  await expect(bar(page)).toContainText('Brak Internetu');
  assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('my-teacher'),sessionStorage.getItem('plan-context'),history.length]),[null,null,1]);
  assert.equal(JSON.parse(await fs.readFile(path.join(profile,'offline/site.json'))).downloadedAt,saved.downloadedAt);
  console.log('PASS: prawdziwa strona Astro offline, nawigacja, odliczanie, powrót w tym samym oknie i czyszczenie wyboru bez usuwania danych.');
  await app.close(); app=null;
  page=await launch(true);
  await expect(bar(page)).toContainText('Brak Internetu');
  await page.goto(HOME+'plan.html');
  await page.locator('#data-status[data-loaded="true"]').waitFor();
  console.log('PASS: ponowne uruchomienie bez Internetu zachowuje plan i zastępstwa.');
  await page.goto(HOME);
  await page.locator('#data-status[data-loaded="true"]').waitFor();
  await app.evaluate(()=>{globalThis.kioskTestNewPublication=true;});
  await page.evaluate(()=>{window.__samaStrona=true;});
  await sync(false);
  await expect.poll(async()=>JSON.parse(await fs.readFile(path.join(profile,'offline/site.json'))).publishedAt).toBe('2026-09-08T09:00:00Z');
  await expect(bar(page)).not.toContainText('Brak Internetu');
  await expect(bar(page)).toContainText(new Date('2026-09-08T09:00:00Z').toLocaleString('pl-PL',{timeZone:'Europe/Warsaw',dateStyle:'short',timeStyle:'short'}));
  assert.equal(await page.evaluate(()=>window.__samaStrona), true, 'nowa kopia bez przeładowania strony');
  console.log('PASS: odzyskanie połączenia pobiera nową publikację i podmienia ją bez przeładowania.');
  await app.close(); app=null;
  await fs.rm(profile,{recursive:true,force:true}); await fs.mkdir(profile);
  app=await electron.launch({executablePath,args:[path.join(directory,'smoke-fixture.cjs')],env:{...process.env,KIOSK_TEST_PROFILE:profile,KIOSK_TEST_SITE:path.resolve(directory,'../dist'),KIOSK_TEST_OFFLINE:'1'}});
  const empty=await app.firstWindow();
  await expect(empty.locator('h1')).toContainText('Nie ma jeszcze zapisanej kopii');
  await expect(bar(empty)).toContainText('Brak zapisanych danych');
  console.log('PASS: pierwsze uruchomienie offline jasno informuje o braku kopii.');
} finally {
  if(app) await app.close();
  await fs.rm(profile,{recursive:true,force:true});
}
