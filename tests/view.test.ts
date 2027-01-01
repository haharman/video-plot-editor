import { expect, test } from 'vitest';
import { gridFor, laneHeight, MAX_LINES, snapDelta, snapTargets, zoomAt } from '../src/core/view.ts';
import { bars } from './helpers.ts';

test('used lanes plus an empty one fill the height, down to the minimum', () => {
  expect(laneHeight(300, 2)).toBe(100);
  expect(laneHeight(300, 0)).toBe(300);
  expect(laneHeight(300, 9)).toBe(44);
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

test('the grid follows the scale and never exceeds the line limit', () => {
  const at = (seconds: number) => gridFor(1000 / seconds, 1000);
  expect(at(32)).toEqual({ thin: 2, thick: 10 });
  expect(at(100)).toEqual({ thin: 5, thick: 30 });
  expect(at(2)).toEqual({ thin: 0.1, thick: 1 });
  for (let seconds = 1; seconds < 10_000; seconds *= 1.3) {
    const { thin, thick } = at(seconds);
    expect(seconds / thin).toBeLessThanOrEqual(MAX_LINES);
    expect(Number.isInteger(Math.round((thick / thin) * 1e6) / 1e6)).toBe(true);
  }
});
