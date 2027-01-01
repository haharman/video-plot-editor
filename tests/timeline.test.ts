import { describe, expect, test } from 'vitest';
import { PlotSchema } from '../src/core/schema.ts';
import { activeBars, moveBars, opacityAt, overlappingSubtitles, resizeBar, sameScene, settleLanes, tidyLanes } from '../src/core/timeline.ts';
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

describe('tidying lanes', () => {
  const layout = (list: ReturnType<typeof bars>) => list.map((bar) => bar.lane);

  test('keeps the order the types are arranged in, one lane each', () => {
    const list = bars(
      { id: 's1', type: 'subtitle', start: 0, duration: 4, lane: 0 },
      { id: 'v1', start: 0, duration: 5, lane: 1 },
      { id: 'v2', start: 5, duration: 2, lane: 3 },
      { id: 's2', type: 'subtitle', start: 6, duration: 1, lane: 4 },
      { id: 'a', type: 'audio', start: 0, duration: 7, lane: 2 },
    );
    expect(layout(tidyLanes(list))).toEqual([0, 1, 1, 0, 2]);
  });

  test('types on the same lane go by how much of it they fill', () => {
    const list = bars({ id: 'v', start: 0, duration: 1 }, { id: 'a', type: 'audio', start: 2, duration: 5 });
    expect(layout(tidyLanes(list))).toEqual([1, 0]);
  });

  test('the bars that fill the lane best stay, and the rest goes right below', () => {
    const list = bars(
      { id: 'short', start: 1, duration: 1 }, { id: 'long', start: 0, duration: 9 }, { id: 'later', start: 4, duration: 1 },
      { id: 's', type: 'subtitle', start: 0, duration: 2, lane: 5 },
    );
    expect(layout(tidyLanes(list))).toEqual([1, 0, 1, 2]);
  });

  test('left-over bars of different types share a lane at the bottom', () => {
    const list = bars(
      { id: 'v1', start: 0, duration: 4 }, { id: 'v2', start: 1, duration: 1, lane: 1 },
      { id: 's1', type: 'subtitle', start: 3, duration: 4, lane: 2 }, { id: 's2', type: 'subtitle', start: 5, duration: 1, lane: 3 },
    );
    expect(layout(tidyLanes(list))).toEqual([0, 2, 1, 2]);
  });

  test('never overlaps, keeps times, uses no lane too many, and settles at once', () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
    const types = ['video', 'subtitle', 'audio', 'instruction'];
    for (let round = 0; round < 150; round++) {
      const list = bars(...Array.from({ length: 1 + random(14) }, (_, i) => ({ id: `b${i}`, type: types[random(4)], start: random(80) / 10, duration: random(40) / 10, lane: random(6) })));
      const tidy = tidyLanes(list, 0.3);
      const end = (bar: (typeof tidy)[number]) => bar.start + Math.max(0.3, bar.duration) - 1e-9;
      for (const a of tidy) for (const b of tidy) if (a !== b && a.lane === b.lane) expect(a.start < end(b) && b.start < end(a)).toBe(false);
      expect(tidy.map(({ lane, ...rest }) => rest)).toEqual(list.map(({ lane, ...rest }) => rest));
      expect([...new Set(layout(tidy))].sort((a, b) => a - b)).toEqual(Array.from({ length: Math.max(...layout(tidy)) + 1 }, (_, i) => i));
      expect(tidyLanes(tidy, 0.3)).toBe(tidy);
    }
  });
});

test('switching versions lands on the same scene', () => {
  const v3 = bars({ id: 'a', duration: 5 }, { id: 'b', start: 5, duration: 4 }, { id: 'new', start: 9, duration: 2 });
  const v2 = bars({ id: 'a', duration: 3 }, { id: 'b', start: 3, duration: 2 });
  expect(sameScene(v3, v2, 6)).toBe(4);
  expect(sameScene(v3, v2, 8.5)).toBe(4.99);
  expect(sameScene(v3, v2, 10)).toBe(5);
});
