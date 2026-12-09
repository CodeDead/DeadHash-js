import assert from 'node:assert/strict';
import test from 'node:test';
import {
  beginCalculation,
  createCalcTracker,
  finishCalculation,
  invalidateCalculation,
  loadInitialAlgorithms,
  mergeFilePaths,
  parseFileOutcome,
  parseFilesOutcome,
  parseTextOutcome,
  removeFilePath,
} from '../src/state/hashState.js';
import {
  DEFAULT_SETTINGS,
  loadInitialSettings,
  shouldEnableDragDrop,
} from '../src/state/settingsState.js';

const createMemoryStorage = (initial = {}) => {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    has: (key) => map.has(key),
  };
};

test('loadInitialSettings persists migrated legacy languageIndex and removes legacy key', () => {
  const storage = createMemoryStorage({ languageIndex: '0', exportFormat: 'invalid' });
  const settings = loadInitialSettings(storage);

  assert.equal(settings.locale, 'de');
  assert.equal(settings.exportFormat, DEFAULT_SETTINGS.exportFormat);
  assert.equal(storage.getItem('locale'), 'de');
  assert.equal(storage.has('languageIndex'), false);
});

test('loadInitialSettings respects valid stored settings and falls back cleanly on defaults', () => {
  const storage = createMemoryStorage({
    locale: 'ja',
    uppercaseHashes: 'true',
    exportFormat: 'json',
    autoUpdate: 'false',
  });
  const settings = loadInitialSettings(storage);

  assert.equal(settings.locale, 'ja');
  assert.equal(settings.uppercaseHashes, true);
  assert.equal(settings.exportFormat, 'json');
  assert.equal(settings.autoUpdate, false);
  assert.equal(settings.canDragDrop, true);
});

test('hash calculation tracker enforces monotonic IDs and cancellation semantics', () => {
  const tracker = createCalcTracker();

  const first = beginCalculation(tracker);
  assert.equal(first, 1);
  assert.equal(beginCalculation(tracker), null);

  // Invalidating returns active ID and ignores stale completions
  const cancelledId = invalidateCalculation(tracker);
  assert.equal(cancelledId, 1);
  assert.equal(finishCalculation(tracker, 1), false);

  const second = beginCalculation(tracker);
  assert.equal(second, 3);
  assert.equal(finishCalculation(tracker, 3), true);
  assert.equal(tracker.loading, false);
  assert.equal(invalidateCalculation(tracker), null);
});

test('hash outcome parsers and initial algorithm loader handle completed and cancelled payloads', () => {
  assert.deepEqual(parseFileOutcome({ status: 'cancelled' }), {
    cancelled: true,
    hashes: null,
    stats: null,
  });
  assert.deepEqual(
    parseFileOutcome({
      status: 'completed',
      hashes: [{ type: 'MD5', hash: 'abc' }],
      totalBytes: 100,
      elapsedMs: 12.5,
    }),
    {
      cancelled: false,
      hashes: [{ type: 'MD5', hash: 'abc' }],
      stats: { totalBytes: 100, elapsedMs: 12.5 },
    },
  );

  assert.deepEqual(parseTextOutcome({ status: 'cancelled' }), {
    cancelled: true,
    hashes: null,
  });
  assert.deepEqual(
    parseTextOutcome({ status: 'completed', hashes: [{ type: 'SHA-256', hash: 'def' }] }),
    {
      cancelled: false,
      hashes: [{ type: 'SHA-256', hash: 'def' }],
    },
  );

  const storage = createMemoryStorage({ sha256: 'false', xxh364: 'true' });
  const algorithms = loadInitialAlgorithms(storage);
  assert.equal(algorithms.sha256, false);
  assert.equal(algorithms.xxh32, false);
  assert.equal(algorithms.xxh364, true);
  assert.equal(algorithms.xxh3128, false);
  assert.equal(algorithms.md5, true);

  const storageWithXxh = createMemoryStorage({ xxh32: 'true', xxh3128: 'true' });
  const loadedXxh = loadInitialAlgorithms(storageWithXxh);
  assert.equal(loadedXxh.xxh32, true);
  assert.equal(loadedXxh.xxh3128, true);
});

test('shouldEnableDragDrop suppresses drag-and-drop until Flatpak detection resolves and inside Flatpak', () => {
  assert.equal(
    shouldEnableDragDrop({ canDragDrop: true, isFlatpak: false, isFlatpakResolved: false }),
    false,
  );
  assert.equal(
    shouldEnableDragDrop({ canDragDrop: true, isFlatpak: true, isFlatpakResolved: true }),
    false,
  );
  assert.equal(
    shouldEnableDragDrop({ canDragDrop: false, isFlatpak: false, isFlatpakResolved: true }),
    false,
  );
  assert.equal(
    shouldEnableDragDrop({ canDragDrop: true, isFlatpak: false, isFlatpakResolved: true }),
    true,
  );
});

test('mergeFilePaths and removeFilePath maintain order, deduplicate, and handle invalid inputs', () => {
  assert.deepEqual(mergeFilePaths(['/a.txt', '/b.txt'], ['/b.txt', '/c.txt', '', null, '/a.txt']), [
    '/a.txt',
    '/b.txt',
    '/c.txt',
  ]);
  assert.deepEqual(mergeFilePaths(null, ['/only.txt']), ['/only.txt']);
  assert.deepEqual(removeFilePath(['/a.txt', '/b.txt', '/c.txt'], '/b.txt'), ['/a.txt', '/c.txt']);
  assert.deepEqual(removeFilePath(null, '/a.txt'), []);
});

test('parseFilesOutcome handles cancelled, completed, and mixed error batch payloads', () => {
  assert.deepEqual(parseFilesOutcome({ status: 'cancelled' }), {
    cancelled: true,
    results: null,
    stats: null,
  });

  assert.deepEqual(
    parseFilesOutcome({
      status: 'completed',
      results: [
        {
          status: 'completed',
          path: '/tmp/a.bin',
          hashes: [{ type: 'MD5', hash: 'abc' }],
          totalBytes: 42,
          elapsedMs: 1.5,
        },
        {
          status: 'error',
          path: '/tmp/missing.bin',
          error: 'Failed to open file',
        },
      ],
      totalBytes: 42,
      elapsedMs: 2.0,
    }),
    {
      cancelled: false,
      results: [
        {
          status: 'completed',
          path: '/tmp/a.bin',
          hashes: [{ type: 'MD5', hash: 'abc' }],
          stats: { totalBytes: 42, elapsedMs: 1.5 },
        },
        {
          status: 'error',
          path: '/tmp/missing.bin',
          error: 'Failed to open file',
        },
      ],
      stats: {
        totalBytes: 42,
        elapsedMs: 2.0,
        completedCount: 1,
        errorCount: 1,
      },
    },
  );
});
