const HOME = 'https://nauczyciel.szkolamistrzow.info/';
// Domyślny czas bezczynności; można go zmienić w ustawieniach (Ctrl+Shift+S).
const IDLE_MS = 60_000;
// Ostatnie sekundy przed powrotem na stronę główną pasek pokazuje odliczanie.
const WARN_MS = 10_000;
function allowed(url) {
  try {
    const parsed = new URL(url);
    return parsed.origin === new URL(HOME).origin && !parsed.username && !parsed.password;
  } catch { return false; }
}
function createIdle(onIdle, now = Date.now, timeout = IDLE_MS) {
  let last = now();
  let armed = false;
  return {
    activity() { last = now(); armed = true; },
    disarm() { armed = false; },
    isArmed() { return armed; },
    setTimeout(ms) { timeout = ms; },
    // Pozostały czas w ms, gdy trwa sesja; null, gdy pulpit nie jest używany.
    remaining() { return armed ? Math.max(0, timeout - (now() - last)) : null; },
    check() {
      if (armed && now() - last >= timeout) {
        armed = false;
        onIdle();
      }
    }
  };
}
module.exports = { HOME, IDLE_MS, WARN_MS, allowed, createIdle };
