// Ustawienia stanowiska: przypisanie ekranów i opcje zapisane w screens.json.
const IDLE_CHOICES = [15, 30, 60, 120, 300];
const FRAME_CHOICES = [0, 20, 40, 60];
const OPTIONS = { idleSeconds: 60, tvFrame: 0, autostart: true, keepAwake: true };
function defaults(displays, primaryId) {
  return { kioskDisplayId: primaryId, tvDisplayId: displays.find(d => d.id !== primaryId)?.id ?? null, ...OPTIONS };
}
// Plik z wersji 1.2.0 ma tylko numery ekranów — brakujące opcje dostają wartości domyślne.
function normalize(saved) {
  if (!saved || !Number.isInteger(saved.kioskDisplayId) || !(saved.tvDisplayId === null || Number.isInteger(saved.tvDisplayId)) || saved.kioskDisplayId === saved.tvDisplayId) throw Error('Nieprawidłowe przypisanie');
  return {
    kioskDisplayId: saved.kioskDisplayId, tvDisplayId: saved.tvDisplayId,
    idleSeconds: IDLE_CHOICES.includes(saved.idleSeconds) ? saved.idleSeconds : OPTIONS.idleSeconds,
    tvFrame: FRAME_CHOICES.includes(saved.tvFrame) ? saved.tvFrame : OPTIONS.tvFrame,
    autostart: typeof saved.autostart === 'boolean' ? saved.autostart : OPTIONS.autostart,
    keepAwake: typeof saved.keepAwake === 'boolean' ? saved.keepAwake : OPTIONS.keepAwake
  };
}
function resolve(config, displays, primaryId) {
  const kiosk = displays.find(d => d.id === config.kioskDisplayId) || displays.find(d => d.id === primaryId) || displays[0];
  const tv = displays.find(d => d.id === config.tvDisplayId && d.id !== kiosk?.id) || null;
  return { kiosk, tv };
}
function validate(config, displays) {
  if (!config || !Number.isInteger(config.kioskDisplayId) || !displays.some(d => d.id === config.kioskDisplayId)) throw Error('Wybierz dostępny ekran kiosku.');
  if (config.tvDisplayId !== null && (!Number.isInteger(config.tvDisplayId) || !displays.some(d => d.id === config.tvDisplayId))) throw Error('Wybierz dostępny ekran telewizora.');
  if (config.tvDisplayId === config.kioskDisplayId) throw Error('Kiosk i telewizor muszą korzystać z różnych ekranów.');
  if (!IDLE_CHOICES.includes(config.idleSeconds)) throw Error('Wybierz czas powrotu na stronę główną.');
  if (!FRAME_CHOICES.includes(config.tvFrame)) throw Error('Wybierz margines telewizora.');
  for (const key of ['autostart', 'keepAwake']) if (typeof config[key] !== 'boolean') throw Error('Nieprawidłowe ustawienie.');
  return normalize(config);
}
// Widok TV jest pionowy (1080×1920). Ramkę przekazujemy parametrami, które
// rozumie tv.html; bez parametrów strona użyłaby ramki telewizora z korytarza.
function tvAddress(home, frame) {
  const url = new URL('tv.html', home);
  for (const side of ['top', 'bottom', 'left', 'right']) url.searchParams.set(side, String(frame));
  return url.href;
}
module.exports = { IDLE_CHOICES, FRAME_CHOICES, defaults, normalize, resolve, validate, tvAddress };
