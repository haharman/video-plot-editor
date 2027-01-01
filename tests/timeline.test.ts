import { describe, expect, test } from 'vitest';
import { PlotSchema } from '../src/core/schema.ts';
import { activeBars, moveBars, opacityAt, overlappingSubtitles, resizeBar, sameScene, settleLanes } from '../src/core/timeline.ts';
import { bars, byId } from './helpers.ts';

const abc = () => bars({ id: 'a', start: 0, duration: 2 }, { id: 'b', start: 2, duration: 2 }, { id: 'c', start: 4, duration: 2 });
const starts = (list: { start: number }[]) => list.map((bar) => bar.start);

describe('schema', () => {
  test('fills defaults and rounds times', () => {
    const [bar] = bars({ id: 'a', start: 1.23456 });
    expect(bar).toMatchObject({ start: 1.23, lane: 0, locked: false, in: { duration: 0, instruction: '' } });
  });
  test.each([
    ['duplicate bar ids', [{ id: 'a' }, { id: 'a' }]],
    ['fades longer than the bar', [{ id: 'a', in: { duration: 0.6 }, out: { duration: 0.6 } }]],
    ['misspelled keys', [{ id: 'a', lenght: 3 }]],
  ])('rejects %s', (_, input) => {
    expect(PlotSchema.safeParse({ bars: input.map((b) => ({ type: 'video', start: 0, duration: 1, ...b })) }).success).toBe(false);
  });
});

describe('preview', () => {
  test('fades are linear and live inside the bar', () => {
    const [bar] = bars({ id: 'a', start: 1, duration: 4, in: { duration: 1 }, out: { duration: 2 } });
    expect([0.9, 1, 1.5, 2.5, 4, 5].map((t) => opacityAt(bar!, t))).toEqual([0, 0, 0.5, 1, 0.5, 0]);
  });
  test('a later start is drawn on top, whatever the lane', () => {
    const list = bars({ id: 'late', start: 1, duration: 3, lane: 0 }, { id: 'early', start: 0, duration: 3, lane: 5 });
    expect(activeBars(list, 'video', 2).map((bar) => bar.id)).toEqual(['early', 'late']);
  });
  test('flags overlapping subtitles but not touching ones', () => {
    const list = bars(
      { id: 'a', type: 'subtitle', start: 0, duration: 2 },
      { id: 'b', type: 'subtitle', start: 1, duration: 2 },
      { id: 'c', type: 'subtitle', start: 3, duration: 2 },
    );
    expect([...overlappingSubtitles(list)]).toEqual(['a', 'b']);
  });
});

describe('dragging', () => {
  test('moves only the bar, or everything after it with ripple', () => {
    expect(starts(moveBars(abc(), ['b'], 1))).toEqual([0, 3, 4]);
    expect(starts(moveBars(abc(), ['b'], 1, true))).toEqual([0, 3, 5]);
  });
  test('never moves before zero and keeps the spacing', () => {
    expect(starts(moveBars(abc(), ['b'], -9, true))).toEqual([0, 0, 2]);
  });
  test('resizing the end ripples by the same amount', () => {
    expect(starts(resizeBar(abc(), 'a', 'end', 3))).toEqual([0, 2, 4]);
    expect(starts(resizeBar(abc(), 'a', 'end', 3, true))).toEqual([0, 3, 5]);
    expect(starts(resizeBar(abc(), 'a', 'end', 1, true))).toEqual([0, 1, 3]);
  });
  test('resizing the start keeps the end', () => {
    expect(byId(resizeBar(abc(), 'b', 'start', 3), 'b')).toMatchObject({ start: 3, duration: 1 });
  });
  test('shrinking squeezes the fades, down to a point', () => {
    const list = bars({ id: 'a', duration: 4, in: { duration: 1 }, out: { duration: 3 } });
    expect(resizeBar(list, 'a', 'end', 2)[0]).toMatchObject({ in: { duration: 0.5 }, out: { duration: 1.5 } });
    expect(resizeBar(list, 'a', 'end', -1)[0]).toMatchObject({ duration: 0, in: { duration: 0 }, out: { duration: 0 } });
  });
});

describe('lanes', () => {
  test('an overlapping bar drops to a new lane below', () => {
    const moved = moveBars(abc(), ['b'], 1);
    expect(settleLanes(moved, ['b']).map((bar) => bar.lane)).toEqual([0, 1, 0]);
  });
  test('uses a free lane below before adding one, and removes empty lanes', () => {
    const list = bars({ id: 'a', duration: 2 }, { id: 'b', start: 5, lane: 1 }, { id: 'c', start: 1, lane: 0 }, { id: 'd', lane: 7 });
    expect(settleLanes(list, ['c']).map((bar) => bar.lane)).toEqual([0, 1, 1, 2]);
  });
  test('points need room too', () => {
    const list = bars({ id: 'a', duration: 0 }, { id: 'b', duration: 0 });
    expect(settleLanes(list, ['b']).map((bar) => bar.lane)).toEqual([0, 1]);
  });
});

test('switching versions lands on the same scene', () => {
  const v3 = bars({ id: 'a', duration: 5 }, { id: 'b', start: 5, duration: 4 }, { id: 'new', start: 9, duration: 2 });
  const v2 = bars({ id: 'a', duration: 3 }, { id: 'b', start: 3, duration: 2 });
  expect(sameScene(v3, v2, 6)).toBe(4);
  expect(sameScene(v3, v2, 8.5)).toBe(4.99);
  expect(sameScene(v3, v2, 10)).toBe(5);
});
