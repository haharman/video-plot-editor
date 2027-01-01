import { expect, test } from 'vitest';
import { laneHeight, rulerStep, snapDelta, snapTargets, zoomAt } from '../src/core/view.ts';
import { bars } from './helpers.ts';

test('used lanes plus an empty one fill the height, down to the minimum', () => {
  expect(laneHeight(300, 2)).toBe(100);
  expect(laneHeight(300, 0)).toBe(300);
  expect(laneHeight(300, 9)).toBe(49);
});

test('snaps the nearest edge, and only within reach', () => {
  const targets = snapTargets(bars({ id: 'a', start: 2, duration: 3 }, { id: 'me', start: 9 }), new Set(['me']), [7]);
  expect(targets).toEqual([0, 7, 2, 5]);
  expect(snapDelta([9, 10], -3.9, targets, 0.2)).toBe(-4);
  expect(snapDelta([9, 10], -1.5, targets, 0.2)).toBe(-1.5);
  expect(snapDelta([9, 10], -2.9, targets, 0.2)).toBe(-3);
});

test('zooming keeps the time under the pointer', () => {
  const next = zoomAt({ scale: 50, scroll: 100 }, 2, 200, 5, 400);
  expect(next).toEqual({ scale: 100, scroll: 400 });
  expect((next.scroll + 200) / next.scale).toBe((100 + 200) / 50);
  expect(zoomAt({ scale: 50, scroll: 0 }, 100, 0, 5, 400).scale).toBe(400);
});

test('ruler labels keep their distance', () => {
  expect([400, 64, 40, 3].map((scale) => rulerStep(scale))).toEqual([0.2, 1, 2, 30]);
});
