import { describe, expect, test } from 'vitest';
import { PlotSchema } from '../src/core/schema.ts';
import { activeBars, duplicateBars, insertBars, moveBars, opacityAt, overlappingSubtitles, resizeBar, resizeBars, sameScene, settleLanes, soundTime, tidyLanes, usualLength } from '../src/core/timeline.ts';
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

test('bars that touch share a lane, whatever the sum of their decimals', () => {
  const list = bars({ id: 'a', start: 5.16, duration: 1.4 }, { id: 'b', start: 6.56, duration: 1.88 }, { id: 'c', start: 8.44, duration: 0.94 });
  expect(settleLanes(list, ['a', 'b', 'c']).map((bar) => bar.lane)).toEqual([0, 0, 0]);
});

describe('resizing several bars', () => {
  // a and b are picked; x lies between them, y and z after them.
  const list = () => bars(
    { id: 'a', start: 2, duration: 2, in: { duration: 1 } }, { id: 'x', start: 4, duration: 1, lane: 1 }, { id: 'b', start: 5, duration: 3 },
    { id: 'y', start: 8, duration: 1 }, { id: 'z', start: 12, duration: 1 },
  );
  const spans = (result: ReturnType<typeof bars>) => Object.fromEntries(result.map((bar) => [bar.id, [bar.start, bar.duration]]));
  const rest = { x: [4, 1], y: [8, 1], z: [12, 1] };

  test('each keeps its place and loses the same amount', () => {
    expect(spans(resizeBars(list(), ['a', 'b'], 'b', 'end', 7))).toEqual({ ...rest, a: [2, 1], b: [5, 2] });
    expect(spans(resizeBars(list(), ['a', 'b'], 'a', 'start', 3))).toEqual({ ...rest, a: [3, 1], b: [6, 2] });
  });
  test('stops before the shortest vanishes, and at the start of the video', () => {
    expect(spans(resizeBars(list(), ['a', 'b'], 'b', 'end', 0))).toEqual({ ...rest, a: [2, 0.1], b: [5, 1.1] });
    expect(spans(resizeBars(list(), ['a', 'b'], 'b', 'start', -9))).toEqual({ ...rest, a: [0, 4], b: [3, 5] });
    expect(spans(resizeBars(list(), ['a', 'b'], 'a', 'start', -9, { scale: true }))).toMatchObject({ a: [0, 2.67], b: [4, 4] });
  });
  test('scaling squeezes places, lengths and fades together, like fast forward', () => {
    const half = resizeBars(list(), ['a', 'b'], 'b', 'end', 5, { scale: true });
    expect(spans(half)).toEqual({ ...rest, a: [2, 1], b: [3.5, 1.5] });
    expect(byId(half, 'a').in.duration).toBe(0.5);
    // Any edge will do: this one is at 4, two seconds into the group.
    expect(spans(resizeBars(list(), ['a', 'b'], 'a', 'end', 3, { scale: true }))).toMatchObject({ a: [2, 1], b: [3.5, 1.5] });
    expect(spans(resizeBars(list(), ['a', 'b'], 'a', 'start', 5, { scale: true }))).toMatchObject({ a: [5, 1], b: [6.5, 1.5] });
  });
  test('ripple closes up what comes after the group, and leaves the rest', () => {
    expect(spans(resizeBars(list(), ['a', 'b'], 'b', 'end', 7, { ripple: true }))).toEqual({ x: [4, 1], a: [2, 1], b: [5, 2], y: [7, 1], z: [11, 1] });
    expect(spans(resizeBars(list(), ['a', 'b'], 'b', 'end', 5, { scale: true, ripple: true }))).toEqual({ x: [4, 1], a: [2, 1], b: [3.5, 1.5], y: [5, 1], z: [9, 1] });
  });
  test('scaling keeps bars that touch touching, and points stay points', () => {
    const chain = bars({ id: 'a', start: 0, duration: 1 }, { id: 'b', start: 1, duration: 1 }, { id: 'c', start: 2, duration: 1 }, { id: 'p', start: 2, duration: 0, lane: 1 });
    for (const t of [0.5, 1, 1.7, 2.345, 4.4]) {
      const [a, b, c, p] = resizeBars(chain, ['a', 'b', 'c', 'p'], 'c', 'end', t, { scale: true });
      expect([a!.start + a!.duration, b!.start + b!.duration, p!.duration]).toEqual([expect.closeTo(b!.start, 5), expect.closeTo(c!.start, 5), 0]);
    }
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

test('a new bar is as long as the others of its kind usually are', () => {
  const of = (type: string, ...lengths: number[]) => usualLength(bars(...lengths.map((duration, i) => ({ id: `x${i}`, type, start: i, duration })), { id: 'other', type: 'audio', duration: 30 }), type as 'video');
  expect(of('video')).toBe(2);
  expect(of('video', 4, 5)).toBe(4.5);
  expect(of('video', 0, 0)).toBe(2);
  // One that is far longer or shorter does not count, nor does a point.
  expect(of('subtitle', 3, 3.5, 4, 20, 0.5, 0)).toBe(3.5);
  expect(of('subtitle', 2, 2, 20)).toBe(2);
  expect(of('instruction', 5, 5)).toBe(0);
});

describe('copies', () => {
  const copy = (list: ReturnType<typeof bars>, ...ids: string[]) => list.filter((bar) => ids.includes(bar.id)).map((bar) => ({ ...bar, id: `${bar.id}2` }));
  const placed = (list: ReturnType<typeof bars>) => Object.fromEntries(list.map((bar) => [bar.id, [bar.start, bar.lane]]));

  test('go right after the bar, on a lane below when something is there', () => {
    expect(placed(duplicateBars(abc(), ['a'], copy(abc(), 'a')))).toEqual({ a: [0, 0], b: [2, 0], c: [4, 0], a2: [2, 1] });
  });
  test('push what follows, and leave what is already running', () => {
    const list = [...abc(), ...bars({ id: 'music', start: 1, duration: 9, lane: 1 }, { id: 'kept', start: 4, duration: 1, lane: 2, locked: true })];
    expect(placed(duplicateBars(list, ['a', 'b'], copy(list, 'a', 'b'), true))).toEqual({
      a: [0, 0], b: [2, 0], a2: [4, 0], b2: [6, 0], c: [8, 0], music: [1, 1], kept: [8, 2],
    });
  });
  test('of a point stay clear of it', () => {
    const list = bars({ id: 'p', type: 'instruction', start: 1, duration: 0 }, { id: 'q', start: 1, duration: 1, lane: 1 });
    expect(placed(duplicateBars(list, ['p'], copy(list, 'p')))).toEqual({ p: [1, 0], q: [1, 1], p2: [1.3, 0] });
  });
  test('keep their distances where they are pasted', () => {
    expect(placed(insertBars(abc(), copy(abc(), 'b', 'c'), 7.5))).toEqual({ a: [0, 0], b: [2, 0], c: [4, 0], b2: [7.5, 0], c2: [9.5, 0] });
  });
});

test('switching versions lands on the same scene', () => {
  const v3 = bars({ id: 'a', duration: 5 }, { id: 'b', start: 5, duration: 4 }, { id: 'new', start: 9, duration: 2 });
  const v2 = bars({ id: 'a', duration: 3 }, { id: 'b', start: 3, duration: 2 });
  expect(sameScene(v3, v2, 6)).toBe(4);
  expect(sameScene(v3, v2, 8.5)).toBe(4.99);
  expect(sameScene(v3, v2, 10)).toBe(5);
});

test('the sound moves along with its scene, and runs on through what is new', () => {
  const draft = bars({ id: 'a', start: 0, duration: 3 }, { id: 'new', start: 3, duration: 1 }, { id: 'b', start: 4, duration: 2 });
  const video = bars({ id: 'a', start: 0, duration: 2 }, { id: 'b', start: 2, duration: 2 });
  expect([1, 2.5, 3.5, 4.5, 7].map((time) => soundTime(draft, video, time))).toEqual([1, 2.5, 3.5, 2.5, 5]);
  expect(soundTime(draft, [], 3.5)).toBe(3.5);
});
