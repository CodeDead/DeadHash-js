import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_ALGORITHM_OPTIONS } from '../src/constants/algorithms.js';
import { analyzeCompareHash, evaluateComparison } from '../src/utils/compare.js';

test('analyzeCompareHash recognizes all CRC and cryptographic hex lengths', () => {
  assert.deepEqual(
    analyzeCompareHash('05', DEFAULT_ALGORITHM_OPTIONS).candidates.map((a) => a.key),
    ['crc1', 'crc8'],
  );
  assert.deepEqual(
    analyzeCompareHash('34d2', DEFAULT_ALGORITHM_OPTIONS).candidates.map((a) => a.key),
    ['crc16'],
  );
  assert.deepEqual(
    analyzeCompareHash('47f58a', DEFAULT_ALGORITHM_OPTIONS).candidates.map((a) => a.key),
    ['crc24'],
  );
  assert.deepEqual(
    analyzeCompareHash('00000000', DEFAULT_ALGORITHM_OPTIONS).candidates.map((a) => a.key),
    ['crc32'],
  );
  assert.equal(analyzeCompareHash('zzzz', DEFAULT_ALGORITHM_OPTIONS).isValidHex, false);
});

test('evaluateComparison matches case-insensitively and flags disabled vs uncalculated candidates', () => {
  const hashes = [{ type: 'CRC32', hash: '05a1b2c3' }];
  const matched = evaluateComparison(hashes, '05A1B2C3', DEFAULT_ALGORITHM_OPTIONS);
  assert.equal(matched.matched, true);
  assert.deepEqual(matched.matchedTypes, ['CRC32']);

  const sha256Hex = 'a'.repeat(64);
  const enabledWithSha3 = { ...DEFAULT_ALGORITHM_OPTIONS, sha3256: true };
  const mismatch = evaluateComparison(
    [{ type: 'SHA-256', hash: 'b'.repeat(64) }],
    sha256Hex,
    enabledWithSha3,
  );
  assert.equal(mismatch.matched, false);
  assert.deepEqual(
    mismatch.missingUncalculatedCandidates.map((a) => a.key),
    ['sha3256', 'blake2s256', 'blake3'],
  );
  assert.deepEqual(mismatch.missingDisabledCandidates, []);

  const crc16Mismatch = evaluateComparison(hashes, 'bb3d', DEFAULT_ALGORITHM_OPTIONS);
  assert.equal(crc16Mismatch.matched, false);
  assert.deepEqual(
    crc16Mismatch.missingDisabledCandidates.map((a) => a.key),
    ['crc16'],
  );
});
