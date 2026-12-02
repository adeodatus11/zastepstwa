const kiosk = document.getElementById('kiosk-screen');
const tv = document.getElementById('tv-screen');
const notice = document.getElementById('notice');
const orientation = document.getElementById('orientation');
const fields = { idle: document.getElementById('idle'), frame: document.getElementById('tv-frame'), autostart: document.getElementById('autostart'), keepAwake: document.getElementById('keep-awake') };
let displays = [];
function checkOrientation() {
  const display = displays.find(d => String(d.id) === tv.value);
  orientation.hidden = !display || display.bounds.height >= display.bounds.width;
  orientation.textContent = 'Ten ekran jest poziomy, a widok zastępstw jest pionowy (1080×1920) — zajmie tylko środek ekranu. Obróć telewizor i w Windows ustaw: Ustawienia → System → Ekran → Orientacja ekranu → Pionowa.';
}
async function refresh() {
  const state = await window.screens.get();
  const { config, primaryId } = state; displays = state.displays;
  const option = (value, text) => { const element = document.createElement('option'); element.value = value; element.textContent = text; return element; };
  kiosk.replaceChildren(); tv.replaceChildren(option('', 'Nie uruchamiaj widoku TV'));
  for (const [index, display] of displays.entries()) {
    const text = `Ekran ${index + 1} · ${display.label || (display.internal ? 'Ekran laptopa' : 'Monitor')} · ${display.bounds.width} × ${display.bounds.height}${display.id === primaryId ? ' · główny' : ''}`;
    kiosk.append(option(display.id, text)); tv.append(option(display.id, text));
  }
  for (const [select, id] of [[kiosk, config.kioskDisplayId], [tv, config.tvDisplayId]]) {
    if (id !== null && !displays.some(d => d.id === id)) select.append(option(id, 'Zapamiętany ekran — obecnie odłączony'));
    select.value = id === null ? '' : String(id);
  }
  fields.idle.value = String(config.idleSeconds); fields.frame.value = String(config.tvFrame);
  fields.autostart.checked = config.autostart; fields.keepAwake.checked = config.keepAwake;
  notice.textContent = displays.length < 2 ? 'Wykryto jeden ekran. Podłącz telewizor i w Windows wybierz „Rozszerz”.' : '';
  checkOrientation();
}
tv.onchange = checkOrientation;
document.getElementById('identify').onclick = () => window.screens.identify();
document.getElementById('screens-form').onsubmit = async event => {
  event.preventDefault();
  const submit = document.querySelector('button[type=submit]');
  submit.disabled = true;
  const result = await window.screens.save({
    kioskDisplayId: Number(kiosk.value), tvDisplayId: tv.value === '' ? null : Number(tv.value),
    idleSeconds: Number(fields.idle.value), tvFrame: Number(fields.frame.value),
    autostart: fields.autostart.checked, keepAwake: fields.keepAwake.checked
  });
  submit.disabled = false;
  notice.textContent = result.error || 'Zapisano ustawienia.';
};
window.screens.onChange(refresh);
void refresh();
