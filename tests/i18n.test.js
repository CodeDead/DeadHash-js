import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_LOCALE,
  LANGUAGES,
  getLoadedMessages,
  getMessages,
  isValidLocale,
  loadMessages,
} from '../src/i18n/index.js';

test('locale validation, fallback, and lazy loading work', async () => {
  assert.equal(isValidLocale('en'), true);
  assert.equal(isValidLocale('xx'), false);
  assert.equal(isValidLocale('constructor'), false);
  assert.equal(getLoadedMessages('en'), getMessages(DEFAULT_LOCALE));
  assert.equal(getLoadedMessages('de'), null);
  assert.equal(getLoadedMessages('xx'), null);
  assert.equal(getLoadedMessages('constructor'), null);
  assert.equal(getLoadedMessages('toString'), null);
  assert.equal(getMessages('xx'), getMessages(DEFAULT_LOCALE));
  assert.equal(getMessages('constructor'), getMessages(DEFAULT_LOCALE));
  assert.equal(getMessages('toString'), getMessages(DEFAULT_LOCALE));
  assert.equal(await loadMessages('xx'), getMessages(DEFAULT_LOCALE));
  assert.equal(await loadMessages('constructor'), getMessages(DEFAULT_LOCALE));

  const de = await loadMessages('de');
  assert.equal(getLoadedMessages('de'), de);
});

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
