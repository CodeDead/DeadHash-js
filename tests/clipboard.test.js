import assert from 'node:assert/strict';
import test from 'node:test';
import {
  copyFromInputOrValue,
  mergePastedText,
  readClipboardText,
} from '../src/utils/clipboard.js';

test('copyFromInputOrValue copies selected range when present, otherwise full value', async () => {
  const writes = [];
  const fakeClipboard = {
    writeText: async (text) => {
      writes.push(text);
    },
  };

  const input = { value: 'hello world', selectionStart: 6, selectionEnd: 11 };
  assert.equal(await copyFromInputOrValue(input, 'hello world', fakeClipboard), 'world');
  assert.deepEqual(writes, ['world']);

  const collapsed = { value: 'hello world', selectionStart: 3, selectionEnd: 3 };
  assert.equal(await copyFromInputOrValue(collapsed, 'hello world', fakeClipboard), 'hello world');
  assert.deepEqual(writes, ['world', 'hello world']);

  await assert.rejects(() => copyFromInputOrValue(null, 'abc', null), /Clipboard write/);
});

test('readClipboardText reads text or throws when clipboard API is unavailable', async () => {
  const fakeClipboard = {
    readText: async () => 'pasted',
  };
  assert.equal(await readClipboardText(fakeClipboard), 'pasted');
  await assert.rejects(() => readClipboardText(null), /Clipboard read/);
});

test('mergePastedText inserts at selection when focused and replaces when unfocused', () => {
  const input = { selectionStart: 6, selectionEnd: 11 };
  assert.equal(mergePastedText(input, 'hello world', 'DeadHash', true), 'hello DeadHash');
  assert.equal(mergePastedText(input, 'hello world', 'DeadHash', false), 'DeadHash');

  const caret = { selectionStart: 5, selectionEnd: 5 };
  assert.equal(mergePastedText(caret, 'helloworld', ' ', true), 'hello world');
  assert.equal(mergePastedText(null, 'hello', 'replacement', true), 'replacement');
});
