// Dwa ekrany: laptop (kiosk) i telewizor w pionie (tv.html), symulowane w Electronie.
import { _electron as electron, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url), dir=path.dirname(fileURLToPath(import.meta.url));
const shots=process.env.KIOSK_SCREENSHOTS||os.tmpdir();
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'kiosk-screens-'));
const HOME='https://nauczyciel.szkolamistrzow.info/';
const TV=frame=>`${HOME}tv.html?top=${frame}&bottom=${frame}&left=${frame}&right=${frame}`;
const bar=page=>page.locator('#kiosk-connection-status div');
let app;
const launch=()=>electron.launch({executablePath:process.env.KIOSK_ELECTRON_PATH||require('electron'),args:[path.join(dir,'smoke-fixture.cjs')],env:{...process.env,KIOSK_TEST_PROFILE:profile,KIOSK_TEST_SITE:path.resolve(dir,'../dist'),KIOSK_TEST_SCREENS:'2'}});
async function pageAt(test) {
  let page;
  await expect.poll(()=>{page=app.windows().find(p=>!p.isClosed()&&test(p.url()));return !!page;},{timeout:15000}).toBe(true);
  return page;
}
async function ready(test) {const page=await pageAt(test);await page.locator('#data-status[data-loaded="true"]').waitFor({state:'attached'});return page;}
const isKiosk=url=>url===HOME, isTV=url=>url.startsWith(HOME+'tv.html');
async function trigger(channel,...args) {
  await app.evaluate(({ipcMain,BrowserWindow},{channel,args})=>{
    const window=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().startsWith('https:')&&!w.webContents.getURL().includes('tv.html'));
    ipcMain.emit(channel,{sender:window.webContents},...args);
  },{channel,args});
}
// Cały widok TV (nagłówek i zastępstwa) mieści się w oknie, bez przewijania.
async function fitsScreen(tv) {
  return tv.evaluate(()=>{
    const head=document.querySelector('.site-header').getBoundingClientRect(), main=document.querySelector('main').getBoundingClientRect();
    return {inside: head.top>=-1 && head.left>=-1 && main.bottom<=innerHeight+1 && main.right<=innerWidth+1, top:Math.round(head.top), bottom:Math.round(main.bottom), size:[innerWidth,innerHeight], stage:!!document.getElementById('kiosk-tv-stage')};
  });
}
try {
  app=await launch();
  let settings;
  await expect.poll(()=>{settings=app.windows().find(p=>p.url().endsWith('/settings.html'));return !!settings;}).toBe(true);
  await expect(settings.locator('#kiosk-screen')).toHaveValue('101');
  await expect(settings.locator('#tv-screen')).toHaveValue('202');
  await expect(settings.locator('#idle')).toHaveValue('60');
  await expect(settings.locator('#orientation')).toBeHidden();
  await settings.screenshot({path:path.join(shots,'kiosk-ustawienia.png')});
  await settings.locator('button[type=submit]').click();
  let kiosk=await ready(isKiosk),tv=await ready(isTV);
  assert.equal(tv.url(),TV(0));
  await expect(tv.locator('#tv-clock')).not.toBeEmpty();
  const fit=await fitsScreen(tv);
  assert.deepEqual(fit.size,[1080,1920]);
  assert.equal(fit.stage,false,'bez dodatkowego skalowania z wersji 1.2.0');
  assert.ok(fit.inside,'cały widok TV na ekranie: '+JSON.stringify(fit));
  assert.ok(fit.top<=2 && fit.bottom>=1918,'bez marginesu obraz sięga krawędzi: '+JSON.stringify(fit));
  await expect(tv.locator('#kiosk-connection-status')).toBeHidden();
  await tv.screenshot({path:path.join(shots,'kiosk-tv.png')});
  await kiosk.goto(HOME+'plan.html');await kiosk.locator('#data-status[data-loaded="true"]').waitFor();
  await kiosk.evaluate(()=>localStorage.setItem('my-teacher','test'));
  assert.equal(await tv.evaluate(()=>localStorage.getItem('my-teacher')),null);
  await app.evaluate(()=>{globalThis.kioskTestOffline=true;});
  await trigger('kiosk:connection',false);
  await expect(tv.locator('#kiosk-connection-status')).toBeVisible();
  await expect(bar(tv)).toContainText('Brak Internetu');
  await expect(bar(kiosk)).toContainText('Brak Internetu');
  await tv.screenshot({path:path.join(shots,'kiosk-tv-offline.png')});
  console.log('PASS: dwa widoki jednocześnie; TV bez podwójnego skalowania, na całym ekranie; pasek na TV tylko przy problemie.');
  await app.evaluate(()=>{globalThis.kioskTestOffline=false;globalThis.kioskTestNewPublication=true;});
  await tv.evaluate(()=>{window.__samaStrona=true;});
  await trigger('kiosk:activity');
  await trigger('kiosk:connection',true);
  await expect(bar(kiosk)).toContainText('Nowa wersja pojawi się po zakończeniu sesji');
  await expect(tv.locator('#kiosk-connection-status')).toBeHidden();
  await expect(tv.locator('#data-status')).toContainText(new Date('2026-09-08T09:00:00Z').toLocaleString('pl-PL',{timeZone:'Europe/Warsaw'}));
  assert.equal(await tv.evaluate(()=>window.__samaStrona),true,'TV bez przeładowania');
  assert.ok(kiosk.url().startsWith(HOME+'plan.html'),'aktualizacja TV nie przerywa sesji kiosku');
  console.log('PASS: TV podmienia dane nowej publikacji bez przeładowania; kiosk czeka do końca sesji.');
  await app.evaluate(({screen})=>{globalThis.savedTV=globalThis.kioskTestDisplays.pop();screen.emit('display-removed',{},globalThis.savedTV);});
  await expect.poll(()=>tv.isClosed()).toBe(true);
  assert.equal(kiosk.isClosed(),false);
  await app.evaluate(({screen})=>{globalThis.kioskTestDisplays.push(globalThis.savedTV);screen.emit('display-added',{},globalThis.savedTV);});
  tv=await ready(isTV);
  console.log('PASS: odłączenie i ponowne podłączenie HDMI nie nakłada TV na kiosk.');
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({type:'keyDown',keyCode:'S',modifiers:['control','shift']}));
  await expect.poll(()=>{settings=app.windows().find(p=>!p.isClosed()&&p.url().endsWith('/settings.html'));return !!settings;}).toBe(true);
  await settings.locator('#tv-frame').selectOption('40');
  await settings.locator('#idle').selectOption('120');
  await settings.locator('button[type=submit]').click();
  await expect.poll(()=>app.windows().some(p=>!p.isClosed()&&p.url()===TV(40)),{timeout:15000}).toBe(true);
  tv=await ready(url=>url===TV(40));
  const framed=await fitsScreen(tv);
  assert.ok(framed.top>=38 && framed.bottom<=1882,'margines 40 px: '+JSON.stringify(framed));
  console.log('PASS: margines telewizora z ustawień.');
  await app.close();app=await launch();
  await ready(isKiosk);await ready(url=>url===TV(40));
  assert.equal(app.windows().some(p=>p.url().endsWith('/settings.html')),false,'zapisane ustawienia nie wymagają ponownego wyboru');
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(profile,'screens.json'))),{kioskDisplayId:101,tvDisplayId:202,idleSeconds:120,tvFrame:40,autostart:true,keepAwake:true});
  console.log('PASS: ustawienia pozostają po restarcie.');
}finally{if(app)await app.close();await fs.rm(profile,{recursive:true,force:true});}
