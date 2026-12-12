import assert from 'node:assert/strict';
import test from 'node:test';
import { getContextMenuPosition, isContextMenuTargetFocused } from '../src/utils/contextMenu.js';

test('getContextMenuPosition uses pointer coordinates when non-zero', () => {
  const event = {
    clientX: 120,
    clientY: 240,
    currentTarget: {
      getBoundingClientRect: () => ({ left: 10, top: 20, width: 200, height: 100 }),
    },
  };

  assert.deepEqual(getContextMenuPosition(event), { x: 120, y: 240 });
});

test('getContextMenuPosition falls back to element rect when triggered at (0, 0)', () => {
  const wideTarget = {
    getBoundingClientRect: () => ({ left: 100, top: 50, width: 200, height: 80 }),
  };
  assert.deepEqual(getContextMenuPosition({ clientX: 0, clientY: 0, currentTarget: wideTarget }), {
    x: 124,
    y: 74,
  });

  const narrowTarget = {
    getBoundingClientRect: () => ({ left: 10.4, top: 20.6, width: 16, height: 12 }),
  };
  assert.deepEqual(
    getContextMenuPosition({ clientX: 0, clientY: 0, currentTarget: null }, narrowTarget),
    { x: 18, y: 27 },
  );

  assert.deepEqual(getContextMenuPosition({ clientX: 0, clientY: 0, currentTarget: null }), {
    x: 0,
    y: 0,
  });
});

test('isContextMenuTargetFocused detects whether the active element is inside the menu container', () => {
  const inputNode = {};
  const outsideNode = {};
  const container = {
    contains: (node) => node === inputNode,
  };

  assert.equal(isContextMenuTargetFocused(container, inputNode), true);
  assert.equal(isContextMenuTargetFocused(container, outsideNode), false);
  assert.equal(isContextMenuTargetFocused(container, null), false);
  assert.equal(isContextMenuTargetFocused(null, inputNode), false);
});
