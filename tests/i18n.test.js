import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_LOCALE,
  LANGUAGES,
  getMessages,
  isValidLocale,
  loadMessages,
  migrateLegacyLocaleIndex,
} from '../src/i18n/index.js';

test('all locales share identical keys and placeholder tokens with English', async () => {
  const en = await loadMessages('en');
  const enKeys = Object.keys(en).sort();

  for (const { code } of LANGUAGES) {
    const messages = await loadMessages(code);
    assert.deepEqual(Object.keys(messages).sort(), enKeys, `Key mismatch in locale ${code}`);
    assert.equal(getMessages(code), messages);
    for (const key of enKeys) {
      const expectedPlaceholders = (en[key].match(/\{[^}]+\}/g) ?? []).sort();
      const actualPlaceholders = (messages[key].match(/\{[^}]+\}/g) ?? []).sort();
      assert.deepEqual(
        actualPlaceholders,
        expectedPlaceholders,
        `Placeholder mismatch in ${code}.${key}`,
      );
    }
  }
});

test('locale validation, fallback, lazy loading, and legacy migration work', async () => {
  assert.equal(isValidLocale('en'), true);
  assert.equal(isValidLocale('xx'), false);
  assert.equal(getMessages('xx'), getMessages(DEFAULT_LOCALE));
  assert.equal(await loadMessages('xx'), getMessages(DEFAULT_LOCALE));
  assert.equal(migrateLegacyLocaleIndex('1'), 'en');
  assert.equal(migrateLegacyLocaleIndex('999'), DEFAULT_LOCALE);
});
