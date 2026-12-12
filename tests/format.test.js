import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDisambiguatedParents,
  clampProgressPercentage,
  formatBytes,
  formatDuration,
  formatHash,
  formatHashesCase,
  formatHashesForClipboard,
  formatMultiFileHashesForClipboard,
  formatThroughput,
  getFileNameFromPath,
} from '../src/utils/format.js';

test('formatBytes handles zero, negative, non-finite, sub-byte, and multi-unit values', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(-5), '0 B');
  assert.equal(formatBytes(Number.NaN), '0 B');
  assert.equal(formatBytes(Number.POSITIVE_INFINITY), '0 B');
  assert.equal(formatBytes(0.5), '0.50 B');
  assert.equal(formatBytes(0.996), '1 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1023.6), '1.00 KB');
  assert.equal(formatBytes(1024), '1.00 KB');
  assert.equal(formatBytes(9.996 * 1024), '10.0 KB');
  assert.equal(formatBytes(99.96 * 1024), '100 KB');
  assert.equal(formatBytes(1023.6 * 1024), '1.00 MB');
  assert.equal(formatBytes(15 * 1024 * 1024), '15.0 MB');
  assert.equal(formatBytes(250 * 1024 * 1024), '250 MB');
});

test('formatThroughput handles sub-byte/sec and normal speeds without undefined units', () => {
  assert.equal(formatThroughput(0, 1000), null);
  assert.equal(formatThroughput(100, 0), null);
  assert.equal(formatThroughput(10, 15_000), '0.67 B/s');
  assert.equal(formatThroughput(1024 * 1024, 1000), '1.00 MB/s');
});

test('formatDuration handles boundary rounding cleanly', () => {
  assert.equal(formatDuration(-1), '0 ms');
  assert.equal(formatDuration(0.4), '< 1 ms');
  assert.equal(formatDuration(500), '500 ms');
  assert.equal(formatDuration(999.6), '1.00 s');
  assert.equal(formatDuration(1250), '1.25 s');
  assert.equal(formatDuration(9996), '10.0 s');
  assert.equal(formatDuration(12_340), '12.3 s');
  assert.equal(formatDuration(59_990), '1m 0s');
  assert.equal(formatDuration(90_000), '1m 30s');
});

test('clampProgressPercentage clamps invalid, intermediate, and complete values safely', () => {
  assert.equal(clampProgressPercentage(Number.NaN), 0);
  assert.equal(clampProgressPercentage(Number.POSITIVE_INFINITY), 0);
  assert.equal(clampProgressPercentage(-10), 0);
  assert.equal(clampProgressPercentage(0), 0);
  assert.equal(clampProgressPercentage(42.9), 42);
  assert.equal(clampProgressPercentage(99.9), 99);
  assert.equal(clampProgressPercentage(100), 100);
  assert.equal(clampProgressPercentage(105), 100);
});

test('hash case and clipboard formatting helpers work', () => {
  assert.equal(formatHash('aBc123', false), 'abc123');
  assert.equal(formatHash('aBc123', true), 'ABC123');
  assert.equal(formatHash(null, true), '');

  const sample = [
    { type: 'MD5', hash: 'ab12' },
    { type: 'SHA-256', hash: 'cd34' },
  ];
  assert.deepEqual(formatHashesCase(sample, true), [
    { type: 'MD5', hash: 'AB12' },
    { type: 'SHA-256', hash: 'CD34' },
  ]);
  assert.equal(formatHashesForClipboard(sample, true), 'MD5: AB12\nSHA-256: CD34');
});

test('getFileNameFromPath and formatMultiFileHashesForClipboard handle POSIX and Windows paths', () => {
  assert.equal(getFileNameFromPath('/home/user/docs/report.pdf'), 'report.pdf');
  assert.equal(getFileNameFromPath('C:\\Users\\demo\\archive.zip'), 'archive.zip');
  assert.equal(getFileNameFromPath('/tmp/trailing/'), 'trailing');
  assert.equal(getFileNameFromPath('plain.txt'), 'plain.txt');
  assert.equal(getFileNameFromPath(null), '');

  const entries = [
    {
      path: '/tmp/a.txt',
      hashes: [
        { type: 'MD5', hash: 'ab12' },
        { type: 'SHA-256', hash: 'cd34' },
      ],
    },
    {
      path: '/tmp/b.txt',
      hashes: [{ type: 'MD5', hash: 'ef56' }],
    },
  ];
  assert.equal(
    formatMultiFileHashesForClipboard(entries, true),
    'a.txt (/tmp/a.txt)\nMD5: AB12\nSHA-256: CD34\n\nb.txt (/tmp/b.txt)\nMD5: EF56',
  );
  assert.equal(formatMultiFileHashesForClipboard([], false), '');
});

test('buildDisambiguatedParents disambiguates colliding basenames with minimal parent segments', () => {
  const parents = buildDisambiguatedParents([
    '/projects/app1/src/index.js',
    '/projects/app2/src/index.js',
    '/projects/unique.txt',
    'C:\\Users\\Alice\\notes.md',
    'C:\\Users\\Bob\\notes.md',
  ]);

  assert.equal(parents.get('/projects/app1/src/index.js'), 'app1/src');
  assert.equal(parents.get('/projects/app2/src/index.js'), 'app2/src');
  assert.equal(parents.has('/projects/unique.txt'), false);
  assert.equal(parents.get('C:\\Users\\Alice\\notes.md'), 'Alice');
  assert.equal(parents.get('C:\\Users\\Bob\\notes.md'), 'Bob');

  const manyPaths = Array.from({ length: 1000 }, (_, i) => `/batch/dir_${i}/index.js`);
  const largeParents = buildDisambiguatedParents(manyPaths);
  assert.equal(largeParents.size, 1000);
  assert.equal(largeParents.get('/batch/dir_0/index.js'), 'dir_0');
  assert.equal(largeParents.get('/batch/dir_999/index.js'), 'dir_999');

  const rootCollision = buildDisambiguatedParents(['/index.js', '/src/index.js']);
  assert.equal(rootCollision.get('/index.js'), '/');
  assert.equal(rootCollision.get('/src/index.js'), 'src');
});
