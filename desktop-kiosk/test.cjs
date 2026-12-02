const { test } = require('node:test');
const assert = require('node:assert/strict');
const { allowed, createIdle } = require('./policy.cjs');
test('tylko HTTPS i właściwa domena', () => {
  for (const url of ['https://nauczyciel.szkolamistrzow.info/', 'https://nauczyciel.szkolamistrzow.info/plan.html?teacher=12#plan']) assert.equal(allowed(url), true);
  for (const url of ['http://nauczyciel.szkolamistrzow.info/', 'https://nauczyciel.szkolamistrzow.info.evil.com', 'https://evil.com', 'javascript:alert(1)', 'file:///tmp/test', 'https://user@nauczyciel.szkolamistrzow.info', 'mailto:test@test.pl', 'invalid']) assert.equal(allowed(url), false);
});
test('reset po ustawionym czasie od ostatniej aktywności; bez odświeżania nieużywanego pulpitu', () => {
  let now = 0, resets = 0;
  const idle = createIdle(() => resets++, () => now, 15000);
  now = 20000; idle.check(); assert.equal(resets, 0);
  idle.activity(); now += 14999; idle.check(); assert.equal(resets, 0);
  idle.activity(); now += 14999; idle.check(); assert.equal(resets, 0);
  now++; idle.check(); assert.equal(resets, 1);
  now += 30000; idle.check(); assert.equal(resets, 1);
  idle.activity(); now += 15000; idle.check(); assert.equal(resets, 2);
  idle.activity(); idle.disarm(); now += 15000; idle.check(); assert.equal(resets, 2);
});
test('domyślnie minuta; odliczanie pozostałego czasu tylko w trakcie sesji', () => {
  let now = 0, resets = 0;
  const idle = createIdle(() => resets++, () => now);
  assert.equal(idle.remaining(), null);
  idle.activity(); now += 50000; assert.equal(idle.remaining(), 10000);
  idle.check(); assert.equal(resets, 0);
  now += 10000; idle.check(); assert.equal(resets, 1); assert.equal(idle.remaining(), null);
  idle.setTimeout(30000); idle.activity(); now += 30000; idle.check(); assert.equal(resets, 2);
});
test('kopia schematu danych jest taka sama jak w serwisie', () => {
  const fs = require('node:fs'), path = require('node:path');
  assert.equal(fs.readFileSync(path.join(__dirname, 'schema.mjs'), 'utf8'), fs.readFileSync(path.join(__dirname, '../src/lib/schema.mjs'), 'utf8'));
});
