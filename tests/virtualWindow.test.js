import assert from 'node:assert/strict';
import test from 'node:test';
import { computeVirtualRange } from '../src/utils/virtualWindow.js';

test('computeVirtualRange handles empty and invalid inputs safely', () => {
  assert.deepEqual(
    computeVirtualRange({ itemCount: 0, itemHeight: 50, scrollTop: 100, viewportHeight: 500 }),
    {
      startIndex: 0,
      endIndex: 0,
      topSpacerHeight: 0,
      bottomSpacerHeight: 0,
      totalHeight: 0,
    },
  );
  assert.deepEqual(
    computeVirtualRange({ itemCount: 10, itemHeight: 0, scrollTop: 0, viewportHeight: 500 }),
    {
      startIndex: 0,
      endIndex: 0,
      topSpacerHeight: 0,
      bottomSpacerHeight: 0,
      totalHeight: 0,
    },
  );
});

test('computeVirtualRange renders entire list without spacers when items fit viewport', () => {
  assert.deepEqual(
    computeVirtualRange({
      itemCount: 5,
      itemHeight: 50,
      scrollTop: 0,
      viewportHeight: 500,
      overscan: 3,
    }),
    {
      startIndex: 0,
      endIndex: 5,
      topSpacerHeight: 0,
      bottomSpacerHeight: 0,
      totalHeight: 250,
    },
  );
});

test('computeVirtualRange slices middle window with overscan and accurate spacer heights', () => {
  const range = computeVirtualRange({
    itemCount: 1000,
    itemHeight: 50,
    scrollTop: 2500,
    viewportHeight: 500,
    overscan: 4,
  });

  // visibleStart = 50, visibleEnd = 60 -> with overscan 4: [46, 64)
  assert.deepEqual(range, {
    startIndex: 46,
    endIndex: 64,
    topSpacerHeight: 46 * 50,
    bottomSpacerHeight: (1000 - 64) * 50,
    totalHeight: 50_000,
  });
});

test('computeVirtualRange clamps scrollTop cleanly when itemCount shrinks after filtering', () => {
  const range = computeVirtualRange({
    itemCount: 4,
    itemHeight: 50,
    scrollTop: 10_000,
    viewportHeight: 500,
    overscan: 2,
  });

  assert.deepEqual(range, {
    startIndex: 0,
    endIndex: 4,
    topSpacerHeight: 0,
    bottomSpacerHeight: 0,
    totalHeight: 200,
  });
});
