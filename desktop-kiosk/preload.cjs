const { ipcRenderer } = require('electron');
for (const name of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'touchstart', 'touchmove']) {
  window.addEventListener(name, event => {
    if (!event.isTrusted) return;
    if (name === 'pointermove' && event.pointerType !== 'touch' && event.movementX === 0 && event.movementY === 0) return;
    ipcRenderer.send('kiosk:activity');
  }, { capture: true, passive: true });
}
// Drukowanie otwiera systemowe okno poza kioskiem.
window.addEventListener('DOMContentLoaded', () => {
  for (const button of document.querySelectorAll('#print')) button.hidden = true;
});
// Nowa kopia serwisu: strona odświeża dane i sprawdza wersję przy powrocie na
// kartę (visibilitychange), więc ten sam sygnał podmienia dane bez przeładowania.
ipcRenderer.on('kiosk:refresh', () => document.dispatchEvent(new Event('visibilitychange')));

// Pasek stanu jest niezależny od strony: element w <html>, poza <body>, bo
// tv.html skaluje <body> transformacją (position: fixed liczyłby się od body).
let latestStatus, idleSeconds = null, label, host;
const date = value => new Date(value).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', dateStyle: 'short', timeStyle: 'short' });
function render() {
  const state = latestStatus;
  if (!label || !state) return;
  const tv = state.tv;
  let text, tone;
  if (idleSeconds !== null) {
    tone = 'idle';
    text = `Za ${idleSeconds} s powrót na stronę główną. Porusz myszą lub dotknij ekranu, aby zostać.`;
  } else if (!state.downloadedAt) {
    tone = 'warn'; text = 'Brak zapisanych danych. Trwa próba pobrania kopii serwisu.';
  } else if (state.online === false) {
    tone = 'warn';
    text = tv ? `Brak Internetu — dane z ${date(state.downloadedAt)} mogą być nieaktualne.`
      : `Brak Internetu — wyświetlamy kopię pobraną ${date(state.downloadedAt)}. Dane mogą być nieaktualne.`;
  } else {
    tone = 'ok';
    text = (state.publishedAt ? `Dane opublikowane ${date(state.publishedAt)}.` : `Kopia pobrana ${date(state.downloadedAt)}.`)
      + (state.checkedAt ? ` Sprawdzono aktualizacje: ${new Date(state.checkedAt).toLocaleTimeString('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' })}.` : ' Sprawdzam aktualizacje…')
      + (state.pending ? ' Nowa wersja pojawi się po zakończeniu sesji.' : '');
  }
  // Na telewizorze pasek pojawia się tylko przy problemie — uczniowie widzą same zastępstwa.
  host.hidden = tv && tone === 'ok';
  const colors = { ok: ['#edf5ee', '#aac4b1', '#302714'], warn: ['#fff1c2', '#b9810a', '#302714'], idle: ['#245f86', '#173f5a', '#ffffff'] }[tone];
  label.style.background = colors[0]; label.style.borderColor = colors[1]; label.style.color = colors[2];
  label.style.fontSize = tv ? '26px' : (tone === 'idle' ? '20px' : '17px');
  label.textContent = text;
}
ipcRenderer.on('kiosk:status', (_event, state) => { latestStatus = state; render(); });
ipcRenderer.on('kiosk:idle', (_event, seconds) => { idleSeconds = seconds; render(); });
window.addEventListener('DOMContentLoaded', async () => {
  host = document.createElement('aside');
  host.id = 'kiosk-connection-status';
  host.style.cssText = 'position:fixed;bottom:0;left:0;right:0;z-index:2147483647;display:block;margin:0';
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = ':host([hidden]){display:none!important}';
  label = document.createElement('div');
  label.setAttribute('role', 'status'); label.setAttribute('aria-live', 'polite');
  label.style.cssText = 'padding:12px 20px;border-top:2px solid;font:600 17px/1.4 "Segoe UI",sans-serif;box-sizing:border-box;text-align:center';
  shadow.append(style, label); document.documentElement.append(host);
  latestStatus = latestStatus || await ipcRenderer.invoke('kiosk:get-status');
  // W kiosku pasek nie zasłania dołu strony; TV ma własny, stały układ 1080×1920.
  if (!latestStatus?.tv) {
    const padding = parseFloat(getComputedStyle(document.body).paddingBottom) || 0;
    new ResizeObserver(() => { document.body.style.paddingBottom = `${padding + host.offsetHeight}px`; }).observe(host);
  }
  render();
});
for (const event of ['online', 'offline']) window.addEventListener(event, () => ipcRenderer.send('kiosk:connection', navigator.onLine));
