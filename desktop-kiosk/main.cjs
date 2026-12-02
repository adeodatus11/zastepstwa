const { app, BrowserWindow, Menu, ipcMain, session, powerMonitor, powerSaveBlocker, net, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { SnapshotStore, keyOf } = require('./snapshot.cjs');
const { HOME, WARN_MS, allowed, createIdle } = require('./policy.cjs');
const { defaults, normalize, resolve, validate, tvAddress } = require('./displays.cjs');
const AUTOSTART_FLAG = '--autostart';
let store, idle, config, settingsWindow, quitting = false, configured = false, awake = null, idleNotice = null;
let layoutQueue = Promise.resolve();
const views = {
  kiosk: { window: null, displayed: null, session: null, display: null, busy: false, again: null, hung: null },
  tv: { window: null, displayed: null, session: null, display: null, busy: false, again: null, hung: null }
};
const offline = path.join(__dirname, 'offline.html');
const settingsPath = () => path.join(app.getPath('userData'), 'screens.json');
const address = role => role === 'tv' ? tvAddress(HOME, config.tvFrame) : HOME;
const alive = view => view.window && !view.window.isDestroyed();
function owner(sender) { return Object.values(views).find(view => alive(view) && view.window.webContents === sender); }
function status(view) {
  return { tv: view === views.tv, online: store.online, checkedAt: store.checkedAt,
    downloadedAt: view.displayed?.downloadedAt || null, publishedAt: view.displayed?.publishedAt || null,
    pending: Boolean(view.displayed && store.latest && view.displayed.revision !== store.latest.revision) };
}
// Nowa kopia: strona sama odświeża dane (data.ts) i kod (appVersion w manifeście),
// gdy dostanie sygnał — bez przeładowania i mrugania ekranu.
function refresh(role) {
  const view = views[role];
  view.displayed = store.latest;
  if (!view.displayed.publishedAt) view.window.webContents.reload();
  else view.window.webContents.send('kiosk:refresh');
}
function announce() {
  for (const [role, view] of Object.entries(views)) {
    if (!alive(view)) continue;
    const latest = store.latest;
    if (latest && view.displayed?.revision !== latest.revision) {
      // Pierwsza kopia: zamiast komunikatu o braku danych wczytaj stronę.
      if (!view.displayed) { void reset(role); continue; }
      // Nauczyciel w trakcie sesji dostaje nową kopię dopiero po jej zakończeniu.
      if (role === 'tv' || !idle.isArmed()) refresh(role);
    }
    view.window.webContents.send('kiosk:status', status(view));
  }
}
async function respond(view, request) {
  const key = keyOf(request.url);
  if (!key || request.method !== 'GET') return new Response('Niedozwolone', { status: 403 });
  const entry = view.displayed?.entries[key];
  if (entry) return new Response(Buffer.from(entry.body, 'base64'), {
    headers: { 'content-type': entry.type, 'cache-control': 'no-store', 'access-control-allow-origin': new URL(HOME).origin }
  });
  if (allowed(request.url) && (new URL(request.url).pathname === '/' || /\.html?$/.test(new URL(request.url).pathname))) {
    return new Response(await fs.readFile(offline), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
  return new Response('Brak pliku w zapisanej kopii', { status: 404 });
}
function createWindow(role) {
  const view = views[role];
  const target = new BrowserWindow({
    ...view.display.bounds, title: role === 'tv' ? 'Pulpit nauczyciela — TV' : 'Pulpit nauczyciela',
    kiosk: true, fullscreen: true, show: false, autoHideMenuBar: true, backgroundColor: role === 'tv' ? '#000000' : '#f5f7f4',
    webPreferences: { session: view.session, preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true,
      devTools: false, navigateOnDragDrop: false, backgroundThrottling: false, disableDialogs: true }
  });
  target.setMenu(null);
  const wc = target.webContents;
  const navigationAllowed = url => allowed(url) && (role !== 'tv' || new URL(url).pathname === '/tv.html');
  wc.on('will-navigate', (event, url) => { if (!navigationAllowed(url)) event.preventDefault(); });
  wc.on('will-redirect', (event, url) => { if (!navigationAllowed(url)) event.preventDefault(); });
  wc.on('will-frame-navigate', event => { if (!navigationAllowed(event.url)) event.preventDefault(); });
  wc.setWindowOpenHandler(({ url }) => {
    if (role === 'kiosk' && allowed(url)) void wc.loadURL(url).catch(() => {});
    return { action: 'deny' };
  });
  wc.on('will-attach-webview', event => event.preventDefault());
  wc.on('context-menu', event => event.preventDefault());
  wc.on('will-prevent-unload', event => event.preventDefault());
  wc.on('before-input-event', (event, input) => {
    const key = input.key.toLowerCase();
    if (input.control && input.shift && key === 'q') { quitting = true; app.quit(); return; }
    if (input.control && input.shift && key === 's') { event.preventDefault(); openSettings(); return; }
    if (role === 'kiosk') idle.activity();
    if (input.control || input.alt || input.meta || /^f\d+$/.test(key) || key === 'escape') event.preventDefault();
  });
  // Kursor przesunięty na telewizor nie zasłania uczniom zastępstw.
  if (role === 'tv') wc.on('dom-ready', () => void wc.insertCSS('*{cursor:none!important}').catch(() => {}));
  wc.on('render-process-gone', () => { if (!quitting) void reset(role, true); });
  // Zawieszona strona (np. po długim uśpieniu) — po 30 s tworzymy okno od nowa.
  wc.on('unresponsive', () => { clearTimeout(view.hung); view.hung = setTimeout(() => void reset(role, true), 30000); });
  wc.on('responsive', () => clearTimeout(view.hung));
  target.on('close', event => { if (!quitting) event.preventDefault(); });
  // Aktualizacja TV nie odbiera nauczycielowi klawiatury ani aktywnego okna.
  target.showInactive();
  return target;
}
// Czysta sesja dla następnego użytkownika. Okno zostaje (bez mrugania ekranu);
// nowe powstaje tylko po zmianie ekranu albo awarii strony.
async function reset(role, recreate = false) {
  const view = views[role];
  if (quitting) return;
  if (view.busy) { view.again = view.again === true || recreate; return; }
  view.busy = true;
  clearTimeout(view.hung);
  if (role === 'kiosk') idle.disarm();
  try {
    if (recreate || !view.display) {
      const previous = view.window; view.window = null;
      if (previous && !previous.isDestroyed()) previous.destroy();
    }
    if (alive(view)) await view.window.webContents.loadURL('about:blank').catch(() => {});
    await view.session.clearStorageData();
    await view.session.clearCache();
    view.displayed = store.latest;
    if (view.display && !quitting) {
      if (!alive(view)) view.window = createWindow(role);
      const wc = view.window.webContents;
      await wc.loadURL(address(role)).catch(() => {});
      if (wc.navigationHistory?.clear) wc.navigationHistory.clear(); else wc.clearHistory?.();
    }
  } catch (error) {
    console.error('Nie udało się odtworzyć widoku:', role, error);
    setTimeout(() => void reset(role, true), 5000);
  } finally {
    view.busy = false;
    if (view.again !== null) { const again = view.again; view.again = null; void reset(role, again); }
  }
}
function applyOptions() {
  idle.setTimeout(config.idleSeconds * 1000);
  if (config.keepAwake && awake === null) awake = powerSaveBlocker.start('prevent-display-sleep');
  if (!config.keepAwake && awake !== null) { powerSaveBlocker.stop(awake); awake = null; }
  // Autostart tylko w zainstalowanej aplikacji Windows (nie w testach i `npm start`).
  if (app.isPackaged && process.platform === 'win32') {
    app.setLoginItemSettings({ openAtLogin: config.autostart, path: process.execPath, args: [AUTOSTART_FLAG] });
  }
}
function applyLayout(force = false) {
  layoutQueue = layoutQueue.then(async () => {
    if (quitting) return;
    const selection = resolve(config, screen.getAllDisplays(), screen.getPrimaryDisplay().id);
    for (const role of ['tv', 'kiosk']) {
      const next = selection[role], view = views[role];
      const changed = view.display?.id !== next?.id || JSON.stringify(view.display?.bounds) !== JSON.stringify(next?.bounds);
      view.display = next;
      if (changed || (!alive(view) && next)) await reset(role, true);
      else if (force && role === 'tv' && next) await reset(role);
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send('screens:changed');
      settingsWindow.show(); settingsWindow.focus();
    }
  }).catch(error => console.error('Błąd układu ekranów:', error));
  return layoutQueue;
}
function screenState() { return { displays: screen.getAllDisplays().map(d => ({ id:d.id, label:d.label, internal:d.internal, bounds:d.bounds })), primaryId:screen.getPrimaryDisplay().id, config }; }
function openSettings() {
  if (settingsWindow && !settingsWindow.isDestroyed()) { settingsWindow.show(); settingsWindow.focus(); return; }
  const area = screen.getPrimaryDisplay().workArea;
  const width = Math.min(760, area.width), height = Math.min(820, area.height);
  settingsWindow = new BrowserWindow({ title:'Ustawienia pulpitu', width, height,
    x:area.x+Math.max(0,Math.round((area.width-width)/2)), y:area.y+Math.max(0,Math.round((area.height-height)/2)),
    alwaysOnTop:true, autoHideMenuBar:true, backgroundColor:'#f5f7f4',
    webPreferences:{preload:path.join(__dirname,'settings-preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,devTools:false}
  });
  settingsWindow.setMenu(null);
  settingsWindow.webContents.on('will-navigate',event=>event.preventDefault());
  settingsWindow.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  settingsWindow.on('closed',()=>{settingsWindow=null;});
  void settingsWindow.loadFile(path.join(__dirname,'settings.html'));
}
function identify() {
  screen.getAllDisplays().forEach((display,index)=>{
    const badge = new BrowserWindow({x:display.bounds.x+40,y:display.bounds.y+40,width:320,height:180,frame:false,alwaysOnTop:true,skipTaskbar:true,focusable:false,
      webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true,devTools:false}});
    const html=`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><body style="margin:0;display:grid;place-content:center;height:100vh;background:#17332b;color:white;font:600 42px 'Segoe UI',sans-serif">Ekran ${index+1}</body>`;
    void badge.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html));
    setTimeout(()=>{if(!badge.isDestroyed())badge.destroy();},4000);
  });
}
function tick() {
  // Odliczanie w pasku przed powrotem na stronę główną.
  const left = idle.remaining();
  const notice = left !== null && left <= WARN_MS ? Math.ceil(left / 1000) : null;
  if (notice !== idleNotice) {
    idleNotice = notice;
    if (alive(views.kiosk)) views.kiosk.window.webContents.send('kiosk:idle', notice);
  }
  idle.check();
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  // Drugie uruchomienie skrótem otwiera ustawienia; autostart przy logowaniu — nie.
  app.on('second-instance', (_event, argv) => { if (!argv.includes(AUTOSTART_FLAG)) openSettings(); });
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => {});
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    idle = createIdle(() => void reset('kiosk'));
    store = new SnapshotStore(path.join(app.getPath('userData'), 'offline'), (url, options) => net.fetch(url, options), announce);
    await store.init();
    try {
      config = normalize(JSON.parse(await fs.readFile(settingsPath(),'utf8')));
      configured = true;
    } catch { config = defaults(screen.getAllDisplays(),screen.getPrimaryDisplay().id); }
    applyOptions();
    for (const [role,view] of Object.entries(views)) {
      view.session = session.fromPartition('kiosk-'+role);
      view.session.protocol.handle('https', request => respond(view,request));
      view.session.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
      view.session.setPermissionCheckHandler(()=>false);
      view.session.on('will-download',event=>event.preventDefault());
    }
    ipcMain.handle('kiosk:get-status',event=>{const view=owner(event.sender);return view?status(view):null;});
    ipcMain.on('kiosk:connection',(event,online)=>{
      if(!owner(event.sender))return;
      if(!online){store.online=false;announce();}else void store.sync();
    });
    ipcMain.on('kiosk:activity',event=>{if(owner(event.sender)===views.kiosk)idle.activity();});
    ipcMain.handle('screens:get',event=>event.sender===settingsWindow?.webContents?screenState():null);
    ipcMain.handle('screens:identify',event=>{if(event.sender===settingsWindow?.webContents)identify();});
    ipcMain.handle('screens:save',async(event,value)=>{
      if(event.sender!==settingsWindow?.webContents)return {error:'Brak dostępu'};
      try {
        const next=validate(value,screen.getAllDisplays());
        await fs.mkdir(app.getPath('userData'),{recursive:true});
        await fs.writeFile(settingsPath()+'.tmp',JSON.stringify(next));
        await fs.rename(settingsPath()+'.tmp',settingsPath());
        const frameChanged=next.tvFrame!==config.tvFrame;
        config=next; configured=true; applyOptions(); await applyLayout(frameChanged);
        const savedWindow=settingsWindow;
        setTimeout(()=>{if(savedWindow && !savedWindow.isDestroyed())savedWindow.close();},150);
        return {ok:true};
      }catch(error){return {error:error.message};}
    });
    setInterval(tick,100);
    powerMonitor.on('resume',()=>{void reset('kiosk');void reset('tv');void store.sync();});
    for(const event of ['display-added','display-removed','display-metrics-changed'])screen.on(event,()=>{if(!configured){const d=defaults(screen.getAllDisplays(),screen.getPrimaryDisplay().id);config={...config,kioskDisplayId:d.kioskDisplayId,tvDisplayId:d.tvDisplayId};}void applyLayout();});
    await applyLayout();
    if(!configured && screen.getAllDisplays().length>1)openSettings();
    void store.sync();
    setInterval(()=>void store.sync(),30000);
  });
}
