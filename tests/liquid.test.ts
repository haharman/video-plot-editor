import { expect, test } from 'vitest';
import { flow, type Box } from '../src/web/liquid.ts';

const one: Box[] = [{ x: 8, y: 8, width: 600, height: 300 }];
const two: Box[] = [{ x: 8, y: 8, width: 296, height: 300 }, { x: 312, y: 8, width: 296, height: 300 }];

test('a sheet parts from its middle and comes to rest exactly on the two panes', () => {
  const start = flow(one, two, 0);
  expect(start.sheets.map(({ x, width }) => [x, width])).toEqual([[8, 300], [308, 300]]);
  expect(start.pull).toBeGreaterThan(0);
  expect(flow(one, two, 1)).toEqual({ sheets: two, pull: 0 });
});

test('two sheets run together into one', () => {
  expect(flow(two, one, 0).sheets).toEqual(two);
  const [left, right] = flow(two, one, 0.999).sheets;
  expect(left!.x + left!.width).toBeCloseTo(right!.x, 0);
  expect(flow(two, one, 1)).toEqual({ sheets: one, pull: 0 });
});

test('panes that only change their size are followed at once', () => {
  const wider = [{ ...two[0]!, width: 350 }, two[1]!];
  expect(flow(two, wider, 0.2)).toEqual({ sheets: wider, pull: 0 });
});
