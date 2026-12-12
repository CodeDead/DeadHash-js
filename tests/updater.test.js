import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkForAppUpdates,
  findMatchingPlatform,
  isNewerVersion,
  normalizeArch,
  sanitizeHttpUrl,
  shouldCheckForUpdates,
} from '../src/services/updater.js';

test('isNewerVersion follows SemVer precedence including prereleases', () => {
  assert.equal(isNewerVersion('3.0.0-beta.3', '3.0.0'), true);
  assert.equal(isNewerVersion('3.0.0', '3.0.0-beta.3'), false);
  assert.equal(isNewerVersion('3.0.0-beta.3', '3.0.0-beta.10'), true);
  assert.equal(isNewerVersion('3.0.0-beta.1.2', '3.0.0-beta.01.3'), true);
  assert.equal(isNewerVersion('3.0.0-beta.01.3', '3.0.0-beta.1.2'), false);
  assert.equal(isNewerVersion('3.0.0-beta.3', '2.2.3'), false);
  assert.equal(isNewerVersion('2.2.3', '3.0.0-beta.3'), true);
  assert.equal(isNewerVersion('3.0.0', '3.0.0'), false);
});

test('normalizeArch and findMatchingPlatform prefer non-portable exact matches and fallback to universal', () => {
  assert.equal(normalizeArch('x86_64'), 'x64');
  assert.equal(normalizeArch('arm64'), 'aarch64');

  const platforms = [
    { name: 'windows', arch: 'x64', portable: true, downloadUrl: 'https://example.com/portable' },
    { name: 'windows', arch: 'x64', portable: false, downloadUrl: 'https://example.com/installer' },
    { name: 'macos', arch: 'universal', portable: false, downloadUrl: 'https://example.com/mac' },
  ];

  assert.equal(
    findMatchingPlatform(platforms, 'windows', 'x86_64')?.downloadUrl,
    'https://example.com/installer',
  );
  assert.equal(
    findMatchingPlatform(platforms, 'macos', 'aarch64')?.downloadUrl,
    'https://example.com/mac',
  );
  assert.equal(findMatchingPlatform(platforms, 'linux', 'aarch64'), null);

  const platformsWithMalformed = [
    { downloadUrl: 'https://example.com/missing-fields' },
    { name: 'macos', arch: 'universal', portable: false, downloadUrl: 'https://example.com/mac' },
  ];
  assert.equal(findMatchingPlatform(platformsWithMalformed, '', ''), null);
  assert.equal(findMatchingPlatform(platformsWithMalformed, '   ', 'x64'), null);
  assert.equal(
    findMatchingPlatform(platformsWithMalformed, 'macos', '')?.downloadUrl,
    'https://example.com/mac',
  );
});

test('checkForAppUpdates reports up-to-date before checking platform availability', async () => {
  const res = await checkForAppUpdates({
    getVersion: async () => '3.0.0-beta.3',
    getPlatform: () => 'linux',
    getArch: () => 'aarch64',
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        semver: '2.2.3',
        platforms: [{ name: 'windows', arch: 'x64', downloadUrl: 'https://example.com/win' }],
      }),
    }),
  });

  assert.equal(res.updateAvailable, false);
  assert.equal(res.platformSupported, true);
});

test('checkForAppUpdates reports unsupported platform when a newer version lacks a matching build', async () => {
  const res = await checkForAppUpdates({
    getVersion: async () => '3.0.0-beta.3',
    getPlatform: () => 'linux',
    getArch: () => 'aarch64',
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        semver: '3.0.0',
        platforms: [{ name: 'windows', arch: 'x64', downloadUrl: 'https://example.com/win' }],
      }),
    }),
  });

  assert.equal(res.updateAvailable, false);
  assert.equal(res.platformSupported, false);
  assert.equal(res.version, '3.0.0');
});

test('checkForAppUpdates handles platform lookup errors gracefully outside Tauri', async () => {
  const res = await checkForAppUpdates({
    getVersion: async () => '2.0.0',
    getPlatform: () => {
      throw new TypeError('No Tauri internals');
    },
    getArch: () => {
      throw new TypeError('No Tauri internals');
    },
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        semver: '3.0.0',
        platforms: [{ name: 'linux', arch: 'x64', downloadUrl: 'https://example.com/linux' }],
      }),
    }),
  });

  assert.equal(res.updateAvailable, false);
  assert.equal(res.platformSupported, false);
});

test('sanitizeHttpUrl accepts http/https URLs and rejects unsafe or invalid schemes', async () => {
  assert.equal(sanitizeHttpUrl('https://codedead.com/download'), 'https://codedead.com/download');
  assert.equal(sanitizeHttpUrl('http://example.com/file'), 'http://example.com/file');
  assert.equal(sanitizeHttpUrl('mailto:admin@codedead.com'), null);
  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeHttpUrl('not a url'), null);
  assert.equal(sanitizeHttpUrl(''), null);

  const res = await checkForAppUpdates({
    getVersion: async () => '2.0.0',
    getPlatform: () => 'linux',
    getArch: () => 'x86_64',
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        semver: '3.0.0',
        platforms: [
          {
            name: 'linux',
            arch: 'x64',
            downloadUrl: 'https://codedead.com/dl',
            infoUrl: 'mailto:evil@example.com',
          },
        ],
      }),
    }),
  });

  assert.equal(res.updateAvailable, true);
  assert.equal(res.downloadUrl, 'https://codedead.com/dl');
  assert.equal(res.infoUrl, null);
});

test('checkForAppUpdates treats entries with no valid URLs as unsupported and forwards abort signal', async () => {
  const controller = new AbortController();
  let receivedSignal = null;

  const res = await checkForAppUpdates({
    getVersion: async () => '2.0.0',
    getPlatform: () => 'linux',
    getArch: () => 'x86_64',
    signal: controller.signal,
    fetchImpl: async (_url, options) => {
      receivedSignal = options?.signal ?? null;
      return {
        ok: true,
        json: async () => ({
          semver: '3.0.0',
          platforms: [
            {
              name: 'linux',
              arch: 'x64',
              downloadUrl: 'javascript:alert(1)',
              infoUrl: '',
            },
          ],
        }),
      };
    },
  });

  assert.ok(receivedSignal);
  assert.equal(res.updateAvailable, false);
  assert.equal(res.platformSupported, false);
});

test('findMatchingPlatform skips entries with invalid URLs in favor of valid portable or universal fallbacks', () => {
  const platforms = [
    { name: 'windows', arch: 'x64', portable: false, downloadUrl: '', infoUrl: 'javascript:bad()' },
    {
      name: 'windows',
      arch: 'x64',
      portable: true,
      downloadUrl: 'https://example.com/win-portable',
    },
    { name: 'macos', arch: 'aarch64', portable: false, downloadUrl: '' },
    { name: 'macos', arch: 'universal', portable: false, downloadUrl: 'https://example.com/mac' },
  ];

  assert.equal(
    findMatchingPlatform(platforms, 'windows', 'x86_64')?.downloadUrl,
    'https://example.com/win-portable',
  );
  assert.equal(
    findMatchingPlatform(platforms, 'macos', 'arm64')?.downloadUrl,
    'https://example.com/mac',
  );
});

test('shouldCheckForUpdates suppresses checks until Flatpak detection resolves and inside Flatpak', () => {
  assert.equal(
    shouldCheckForUpdates({ autoUpdate: true, isFlatpak: false, isFlatpakResolved: false }),
    false,
  );
  assert.equal(
    shouldCheckForUpdates({ autoUpdate: true, isFlatpak: true, isFlatpakResolved: true }),
    false,
  );
  assert.equal(
    shouldCheckForUpdates({ autoUpdate: false, isFlatpak: false, isFlatpakResolved: true }),
    false,
  );
  assert.equal(
    shouldCheckForUpdates({ autoUpdate: true, isFlatpak: false, isFlatpakResolved: true }),
    true,
  );
});

test('checkForAppUpdates propagates external abort signals immediately and during in-flight fetches', async () => {
  const preAborted = new AbortController();
  preAborted.abort(new Error('pre-aborted'));
  let seenPreAborted = false;

  await assert.rejects(
    () =>
      checkForAppUpdates({
        getVersion: async () => '2.0.0',
        signal: preAborted.signal,
        fetchImpl: async (_url, options) => {
          seenPreAborted = Boolean(options?.signal?.aborted);
          throw options.signal.reason;
        },
      }),
    /pre-aborted/,
  );
  assert.equal(seenPreAborted, true);

  const liveController = new AbortController();
  let abortedInFlight = false;
  await assert.rejects(
    () =>
      checkForAppUpdates({
        getVersion: async () => '2.0.0',
        signal: liveController.signal,
        fetchImpl: (_url, options) =>
          new Promise((_resolve, reject) => {
            options.signal.addEventListener('abort', () => {
              abortedInFlight = true;
              reject(options.signal.reason);
            });
            liveController.abort(new Error('cancelled-live'));
          }),
      }),
    /cancelled-live/,
  );
  assert.equal(abortedInFlight, true);
});
