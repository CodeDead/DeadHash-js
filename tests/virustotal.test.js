import assert from 'node:assert/strict';
import test from 'node:test';
import { getVirusTotalFileUrl, getVirusTotalHash } from '../src/utils/virustotal.js';

test('getVirusTotalHash prioritizes SHA-256 > SHA-1 > MD5', () => {
  const hashes = [
    { type: 'MD5', hash: 'md5hash' },
    { type: 'SHA-1', hash: 'sha1hash' },
    { type: 'SHA-256', hash: 'sha256hash' },
  ];
  assert.equal(getVirusTotalHash(hashes)?.type, 'SHA-256');
  assert.equal(getVirusTotalFileUrl(hashes), 'https://www.virustotal.com/gui/file/sha256hash');
  assert.equal(getVirusTotalFileUrl([{ type: 'CRC32', hash: '3610a686' }]), null);
});
