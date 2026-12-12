import assert from 'node:assert/strict';
import test from 'node:test';
import {
  INITIAL_FILES_STATE,
  applyFilesPathRemoval,
  applyFilesPathsAddition,
  beginCalculation,
  beginResolving,
  computeFilesBatchStats,
  createCalcTracker,
  createResolvingTracker,
  endResolving,
  finishCalculation,
  hasAlgorithmDivergence,
  invalidateCalculation,
  isResolvingActive,
  loadInitialAlgorithms,
  mergeFilePaths,
  parseFilesOutcome,
  parseSingleHashOutcome,
  removeFilePath,
  resolveRetryAlgorithms,
} from '../src/state/hashState.js';
import {
  DEFAULT_SETTINGS,
  loadInitialSettings,
  shouldEnableDragDrop,
} from '../src/state/settingsState.js';
import { readStoredBoolean, readStoredString, writeStoredValue } from '../src/state/storage.js';

const createMemoryStorage = (initial = {}) => {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    has: (key) => map.has(key),
  };
};

test('loadInitialSettings falls back to defaults on invalid stored locale and export format', () => {
  const storage = createMemoryStorage({ locale: 'invalid', exportFormat: 'invalid' });
  const settings = loadInitialSettings(storage);

  assert.equal(settings.locale, DEFAULT_SETTINGS.locale);
  assert.equal(settings.exportFormat, DEFAULT_SETTINGS.exportFormat);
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
  assert.deepEqual(parseSingleHashOutcome({ status: 'cancelled' }), {
    cancelled: true,
    hashes: null,
    stats: null,
  });
  assert.deepEqual(
    parseSingleHashOutcome({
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
  assert.deepEqual(
    parseSingleHashOutcome({ status: 'completed', hashes: [{ type: 'SHA-256', hash: 'def' }] }),
    {
      cancelled: false,
      hashes: [{ type: 'SHA-256', hash: 'def' }],
      stats: null,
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
      },
    },
  );

  assert.deepEqual(
    parseFilesOutcome({
      status: 'completed',
      results: [{ status: 'error', path: '/tmp/missing.bin', error: 'Failed to open file' }],
      totalBytes: 0,
      elapsedMs: 1.0,
    }),
    {
      cancelled: false,
      results: [{ status: 'error', path: '/tmp/missing.bin', error: 'Failed to open file' }],
      stats: null,
    },
  );
});

test('applyFilesPathsAddition preserves results on duplicate-only drops and resets on new paths', () => {
  const prevState = {
    paths: ['/a.bin', '/b.bin'],
    results: [
      {
        status: 'completed',
        path: '/a.bin',
        hashes: [{ type: 'MD5', hash: '111' }],
        stats: { totalBytes: 10, elapsedMs: 1.0 },
      },
    ],
    stats: { totalBytes: 10, elapsedMs: 1.0 },
    comparing: false,
    compareHash: '',
    loading: false,
    cancelling: false,
    retryingPath: null,
    error: null,
  };

  const noop = applyFilesPathsAddition(prevState, ['/a.bin', '/b.bin']);
  assert.equal(noop.changed, false);
  assert.equal(noop.state, prevState);

  const added = applyFilesPathsAddition(prevState, ['/b.bin', '/c.bin']);
  assert.equal(added.changed, true);
  assert.deepEqual(added.state.paths, ['/a.bin', '/b.bin', '/c.bin']);
  assert.equal(added.state.results, null);
  assert.equal(added.state.stats, null);
});

test('applyFilesPathRemoval recalculates batch stats from remaining results', () => {
  const prevState = {
    paths: ['/a.bin', '/b.bin', '/err.bin'],
    results: [
      {
        status: 'completed',
        path: '/a.bin',
        hashes: [{ type: 'MD5', hash: '111' }],
        stats: { totalBytes: 100, elapsedMs: 2.5 },
      },
      {
        status: 'completed',
        path: '/b.bin',
        hashes: [{ type: 'MD5', hash: '222' }],
        stats: { totalBytes: 250, elapsedMs: 5.0 },
      },
      {
        status: 'error',
        path: '/err.bin',
        error: 'Permission denied',
      },
    ],
    stats: { totalBytes: 350, elapsedMs: 7.5 },
    comparing: false,
    compareHash: '',
    loading: false,
    cancelling: false,
    retryingPath: null,
    error: null,
  };

  const afterRemoveA = applyFilesPathRemoval(prevState, '/a.bin');
  assert.deepEqual(afterRemoveA.paths, ['/b.bin', '/err.bin']);
  assert.equal(afterRemoveA.results.length, 2);
  assert.deepEqual(afterRemoveA.stats, {
    totalBytes: 250,
    elapsedMs: 5.0,
  });

  const afterRemoveAll = applyFilesPathRemoval(
    applyFilesPathRemoval(afterRemoveA, '/b.bin'),
    '/err.bin',
  );
  assert.equal(afterRemoveAll.results, null);
  assert.equal(afterRemoveAll.stats, null);
  assert.equal(computeFilesBatchStats([]), null);
  assert.equal(
    computeFilesBatchStats([{ status: 'error', path: '/err.bin', error: 'Permission denied' }]),
    null,
  );
});

test('hasAlgorithmDivergence detects when enabled algorithms differ from calculated output', () => {
  const onlyMd5AndSha256 = Object.fromEntries(
    Object.keys(loadInitialAlgorithms(createMemoryStorage())).map((k) => [
      k,
      k === 'md5' || k === 'sha256',
    ]),
  );

  assert.equal(hasAlgorithmDivergence(['MD5', 'SHA-256'], onlyMd5AndSha256), false);
  assert.equal(hasAlgorithmDivergence(['MD5'], onlyMd5AndSha256), true);
  assert.equal(hasAlgorithmDivergence(['MD5', 'SHA-256', 'CRC32'], onlyMd5AndSha256), true);
  assert.equal(hasAlgorithmDivergence([], onlyMd5AndSha256), false);
});

test('calculatedAlgorithms lifecycle and resolveRetryAlgorithms maintain batch consistency', () => {
  const batchAlgos = { md5: true, sha256: false };
  const currentAlgos = { md5: false, sha256: true };

  assert.equal(INITIAL_FILES_STATE.calculatedAlgorithms, null);
  assert.equal(INITIAL_FILES_STATE.resolving, false);

  const mixedResults = [
    { status: 'completed', path: '/a.bin', hashes: [{ type: 'MD5', hash: '111' }] },
    { status: 'error', path: '/b.bin', error: 'Permission denied' },
  ];
  assert.equal(resolveRetryAlgorithms(mixedResults, batchAlgos, currentAlgos), batchAlgos);

  const allFailedResults = [{ status: 'error', path: '/b.bin', error: 'Permission denied' }];
  assert.equal(resolveRetryAlgorithms(allFailedResults, batchAlgos, currentAlgos), currentAlgos);

  const stateWithResults = {
    ...INITIAL_FILES_STATE,
    paths: ['/a.bin', '/b.bin'],
    results: mixedResults,
    calculatedAlgorithms: batchAlgos,
  };
  const added = applyFilesPathsAddition(stateWithResults, ['/c.bin']);
  assert.equal(added.state.calculatedAlgorithms, null);

  const afterRemoveOne = applyFilesPathRemoval(stateWithResults, '/b.bin');
  assert.equal(afterRemoveOne.calculatedAlgorithms, batchAlgos);

  const afterRemoveCompletedOnly = applyFilesPathRemoval(stateWithResults, '/a.bin');
  assert.equal(afterRemoveCompletedOnly.results.length, 1);
  assert.equal(afterRemoveCompletedOnly.stats, null);
  assert.equal(afterRemoveCompletedOnly.calculatedAlgorithms, null);

  const afterRemoveLast = applyFilesPathRemoval(afterRemoveOne, '/a.bin');
  assert.equal(afterRemoveLast.calculatedAlgorithms, null);
});

test('resolving tracker reference-counts overlapping operations and clamps at zero', () => {
  const tracker = createResolvingTracker();
  assert.equal(isResolvingActive(tracker), false);
  assert.equal(endResolving(tracker), false);
  assert.equal(tracker.count, 0);

  assert.equal(beginResolving(tracker), true);
  assert.equal(isResolvingActive(tracker), true);
  assert.equal(beginResolving(tracker), false);
  assert.equal(tracker.count, 2);

  assert.equal(endResolving(tracker), false);
  assert.equal(isResolvingActive(tracker), true);
  assert.equal(endResolving(tracker), true);
  assert.equal(isResolvingActive(tracker), false);
  assert.equal(endResolving(tracker), false);
  assert.equal(tracker.count, 0);
});

test('storage helpers fall back cleanly when localStorage getter or methods throw', () => {
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new DOMException('Storage access denied', 'SecurityError');
    },
  });

  try {
    assert.equal(readStoredBoolean('autoUpdate', true), true);
    assert.equal(readStoredString('locale', 'en'), 'en');
    assert.doesNotThrow(() => writeStoredValue('locale', 'de'));
  } finally {
    if (originalDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', originalDescriptor);
    } else {
      delete globalThis.localStorage;
    }
  }

  const throwingStorage = {
    getItem() {
      throw new Error('read failed');
    },
    setItem() {
      throw new Error('quota exceeded');
    },
  };
  assert.equal(readStoredBoolean('autoUpdate', false, throwingStorage), false);
  assert.equal(readStoredString('locale', 'fr', throwingStorage), 'fr');
  assert.doesNotThrow(() => writeStoredValue('locale', 'de', throwingStorage));
});
