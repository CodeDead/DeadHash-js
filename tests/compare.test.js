import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_ALGORITHM_OPTIONS } from '../src/constants/algorithms.js';
import en from '../src/i18n/locales/en.js';
import {
  analyzeCompareHash,
  buildCompareMismatchDetails,
  detectDuplicateFiles,
  evaluateComparison,
  evaluateMultiFileComparison,
} from '../src/utils/compare.js';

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
    ['crc32', 'xxh32'],
  );
  assert.deepEqual(
    analyzeCompareHash('2d06800538d394c2', DEFAULT_ALGORITHM_OPTIONS).candidates.map((a) => a.key),
    ['xxh364'],
  );
  assert.deepEqual(
    analyzeCompareHash(
      '99aa06d3014798d86001c324468d497f',
      DEFAULT_ALGORITHM_OPTIONS,
    ).candidates.map((a) => a.key),
    ['md4', 'md5', 'xxh3128'],
  );
  assert.equal(analyzeCompareHash('zzzz', DEFAULT_ALGORITHM_OPTIONS).isValidHex, false);

  const allDisabled = analyzeCompareHash('34d2', DEFAULT_ALGORITHM_OPTIONS);
  assert.equal(allDisabled.allCandidatesDisabled, true);
  assert.equal(Object.hasOwn(allDisabled, 'disabledCandidates'), false);

  const partiallyEnabled = analyzeCompareHash('00000000', DEFAULT_ALGORITHM_OPTIONS);
  assert.equal(partiallyEnabled.allCandidatesDisabled, false);

  const allEnabled = analyzeCompareHash('34d2', { ...DEFAULT_ALGORITHM_OPTIONS, crc16: true });
  assert.equal(allEnabled.allCandidatesDisabled, false);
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

  const xxh32Mismatch = evaluateComparison(hashes, 'fb0077f9', DEFAULT_ALGORITHM_OPTIONS);
  assert.equal(xxh32Mismatch.matched, false);
  assert.deepEqual(
    xxh32Mismatch.missingDisabledCandidates.map((a) => a.key),
    ['xxh32'],
  );

  const xxh3128Mismatch = evaluateComparison(
    [
      { type: 'MD4', hash: '866437cb7a794bce2b727acc0362ee27' },
      { type: 'MD5', hash: '5d41402abc4b2a76b9719d911017c592' },
    ],
    'b5e9c1ad071b3e7fc779cfaa5e523818',
    DEFAULT_ALGORITHM_OPTIONS,
  );
  assert.equal(xxh3128Mismatch.matched, false);
  assert.deepEqual(
    xxh3128Mismatch.missingDisabledCandidates.map((a) => a.key),
    ['xxh3128'],
  );
});

test('analyzeCompareHash and evaluateComparison normalize 0x prefixes and whitespace/colon separators', () => {
  const hashes = [{ type: 'CRC32', hash: 'cbf43926' }];

  const prefixed = evaluateComparison(hashes, '0xCBF43926', DEFAULT_ALGORITHM_OPTIONS);
  assert.equal(prefixed.matched, true);
  assert.deepEqual(prefixed.matchedTypes, ['CRC32']);

  const colonSeparated = evaluateComparison(hashes, 'cb:f4:39:26', DEFAULT_ALGORITHM_OPTIONS);
  assert.equal(colonSeparated.matched, true);

  const spaced = evaluateComparison(hashes, 'cb f4 39 26', DEFAULT_ALGORITHM_OPTIONS);
  assert.equal(spaced.matched, true);

  // Hyphenated UUIDs should not be collapsed into valid MD5 hashes
  assert.equal(
    analyzeCompareHash('550e8400-e29b-41d4-a716-446655440000', DEFAULT_ALGORITHM_OPTIONS)
      .isValidHex,
    false,
  );
});

test('evaluateMultiFileComparison highlights matched files, skips errors, and reports mismatch hints', () => {
  const results = [
    {
      status: 'completed',
      path: '/tmp/one.bin',
      hashes: [{ type: 'CRC32', hash: '05a1b2c3' }],
    },
    {
      status: 'error',
      path: '/tmp/broken.bin',
      error: 'Permission denied',
    },
    {
      status: 'completed',
      path: '/tmp/two.bin',
      hashes: [{ type: 'CRC32', hash: '05a1b2c3' }],
    },
  ];

  const matched = evaluateMultiFileComparison(results, '05A1B2C3', DEFAULT_ALGORITHM_OPTIONS);
  assert.equal(matched.matched, true);
  assert.equal(matched.matchedCount, 2);
  assert.equal(matched.totalCompleted, 2);
  assert.deepEqual(matched.matchedTypes, ['CRC32']);
  assert.equal(matched.matchesByPath.get('/tmp/one.bin')?.has('CRC32'), true);
  assert.equal(matched.matchesByPath.get('/tmp/two.bin')?.has('CRC32'), true);
  assert.equal(matched.matchesByPath.has('/tmp/broken.bin'), false);

  const mismatch = evaluateMultiFileComparison(results, 'bb3d', DEFAULT_ALGORITHM_OPTIONS);
  assert.equal(mismatch.matched, false);
  assert.equal(mismatch.matchedCount, 0);
  assert.deepEqual(
    mismatch.missingDisabledCandidates.map((a) => a.key),
    ['crc16'],
  );

  assert.equal(evaluateMultiFileComparison([], '05a1b2c3', DEFAULT_ALGORITHM_OPTIONS), null);
});

test('detectDuplicateFiles groups files with matching hash sets and ignores unique or errored files', () => {
  const results = [
    {
      status: 'completed',
      path: '/a.bin',
      hashes: [
        { type: 'MD5', hash: 'aaa' },
        { type: 'SHA-256', hash: 'bbb' },
      ],
    },
    {
      status: 'completed',
      path: '/unique.bin',
      hashes: [
        { type: 'MD5', hash: 'ccc' },
        { type: 'SHA-256', hash: 'ddd' },
      ],
    },
    {
      status: 'completed',
      path: '/a-copy.bin',
      hashes: [
        { type: 'SHA-256', hash: 'BBB' },
        { type: 'MD5', hash: 'AAA' },
      ],
    },
    {
      status: 'error',
      path: '/broken.bin',
      error: 'Read error',
    },
  ];

  const dupes = detectDuplicateFiles(results);
  assert.equal(dupes.groupCount, 1);
  assert.equal(dupes.duplicateFileCount, 2);
  assert.deepEqual(dupes.groupsByPath.get('/a.bin'), { groupId: 1, count: 2 });
  assert.deepEqual(dupes.groupsByPath.get('/a-copy.bin'), { groupId: 1, count: 2 });
  assert.equal(dupes.groupsByPath.has('/unique.bin'), false);
  assert.equal(dupes.groupsByPath.has('/broken.bin'), false);
});

test('evaluateMultiFileComparison and detectDuplicateFiles handle large batches accurately', () => {
  const results = Array.from({ length: 2000 }, (_, i) => {
    const isDup = i === 10 || i === 1500;
    const hexSuffix = (isDup ? 10 : i).toString(16).padStart(8, '0');
    return {
      status: 'completed',
      path: `/batch/file_${i}.bin`,
      hashes: [
        { type: 'CRC32', hash: hexSuffix },
        { type: 'MD5', hash: hexSuffix.repeat(4) },
      ],
    };
  });

  const match = evaluateMultiFileComparison(results, '0000000a', DEFAULT_ALGORITHM_OPTIONS);
  assert.equal(match.matched, true);
  assert.equal(match.matchedCount, 2);
  assert.equal(match.totalCompleted, 2000);
  assert.equal(match.matchesByPath.get('/batch/file_10.bin')?.has('CRC32'), true);
  assert.equal(match.matchesByPath.get('/batch/file_1500.bin')?.has('CRC32'), true);

  const dupes = detectDuplicateFiles(results);
  assert.equal(dupes.groupCount, 1);
  assert.equal(dupes.duplicateFileCount, 2);
  assert.deepEqual(dupes.groupsByPath.get('/batch/file_10.bin'), { groupId: 1, count: 2 });
  assert.deepEqual(dupes.groupsByPath.get('/batch/file_1500.bin'), { groupId: 1, count: 2 });
});

test('detectDuplicateFiles separates colliding short hashes when file sizes differ', () => {
  const results = [
    {
      status: 'completed',
      path: '/small.bin',
      hashes: [{ type: 'CRC8', hash: '05' }],
      stats: { totalBytes: 12, elapsedMs: 0.1 },
    },
    {
      status: 'completed',
      path: '/large.bin',
      hashes: [{ type: 'CRC8', hash: '05' }],
      stats: { totalBytes: 4096, elapsedMs: 0.5 },
    },
    {
      status: 'completed',
      path: '/small-copy.bin',
      hashes: [{ type: 'CRC8', hash: '05' }],
      stats: { totalBytes: 12, elapsedMs: 0.1 },
    },
  ];

  const dupes = detectDuplicateFiles(results);
  assert.equal(dupes.groupCount, 1);
  assert.equal(dupes.duplicateFileCount, 2);
  assert.deepEqual(dupes.groupsByPath.get('/small.bin'), { groupId: 1, count: 2 });
  assert.deepEqual(dupes.groupsByPath.get('/small-copy.bin'), { groupId: 1, count: 2 });
  assert.equal(dupes.groupsByPath.has('/large.bin'), false);
});

test('buildCompareMismatchDetails formats invalid hex, uncalculated, and disabled candidate hints', () => {
  const hashes = [{ type: 'SHA-256', hash: 'b'.repeat(64) }];

  const matched = evaluateComparison(hashes, 'b'.repeat(64), DEFAULT_ALGORITHM_OPTIONS);
  assert.deepEqual(buildCompareMismatchDetails(matched, en), []);
  assert.deepEqual(buildCompareMismatchDetails(null, en), []);

  const invalid = evaluateComparison(hashes, 'not-hex', DEFAULT_ALGORITHM_OPTIONS);
  assert.deepEqual(buildCompareMismatchDetails(invalid, en), [en.compareInvalidHex]);

  const mixedMismatch = evaluateComparison(hashes, 'a'.repeat(64), DEFAULT_ALGORITHM_OPTIONS);
  assert.deepEqual(buildCompareMismatchDetails(mixedMismatch, en), [
    en.compareRecalculateHint.replace('{x}', 'BLAKE2s-256, BLAKE3'),
    en.compareDisabledHint.replace('{x}', 'SHA3-256'),
  ]);
});
