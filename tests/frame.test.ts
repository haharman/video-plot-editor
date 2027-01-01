import { expect, test } from 'vitest';
import { diffPlots, formatDiff } from '../src/core/diff.ts';
import { draftSizes, frameFor, ratioOf, RATIOS, reshape, resizeFrame } from '../src/core/frame.ts';
import { PlotSchema } from '../src/core/schema.ts';
import { plot } from './helpers.ts';

test('recognises the usual shapes, and only those', () => {
  expect([ratioOf(1920, 1080), ratioOf(1080, 1920), ratioOf(3840, 2160), ratioOf(854, 480), ratioOf(1000, 700)]).toEqual(['16:9', '9:16', '16:9', '16:9', undefined]);
});

test('changing the shape keeps the shorter side, and the result has that shape', () => {
  expect(reshape(1920, 1080, '9:16')).toEqual({ width: 1080, height: 1920 });
  expect(reshape(1920, 1080, '4:5')).toEqual({ width: 1080, height: 1350 });
  for (const ratio of RATIOS) for (const short of [720, 1080, 2160]) {
    const { width, height } = reshape(short * 2, short, ratio);
    expect(ratioOf(width, height)).toBe(ratio);
  }
});

test('the other side follows the shape, or stays without one', () => {
  expect(resizeFrame({ width: 1920, height: 1080 }, 'width', 3840, '16:9')).toEqual({ width: 3840, height: 2160 });
  expect(resizeFrame({ width: 1920, height: 1080 }, 'height', 720, '16:9')).toEqual({ width: 1280, height: 720 });
  expect(resizeFrame({ width: 1000, height: 700 }, 'width', 900)).toEqual({ width: 900, height: 700 });
});

test('the AI is told about new requirements', () => {
  const base = plot({ version: 1 });
  const text = formatDiff(diffPlots(base, plot({ version: 2, width: 1080, height: 1920, minLength: 15, maxLength: 30 })));
  expect(text).toContain('width 1920 -> 1080');
  expect(text).toContain('maxLength none -> 30.0s');
  expect(PlotSchema.safeParse({ minLength: 30, maxLength: 20 }).success).toBe(false);
  expect(PlotSchema.safeParse({ minLength: 30 }).success).toBe(true);
});

test('a draft is a smaller frame of the same shape', () => {
  const frame = { width: 1920, height: 1080, draftSize: 540 };
  expect(frameFor(frame, 'draft')).toEqual({ width: 960, height: 540 });
  expect(frameFor(frame, 'final')).toEqual({ width: 1920, height: 1080 });
  expect(frameFor({ width: 1080, height: 1920, draftSize: 360 }, 'draft')).toEqual({ width: 360, height: 640 });
  // Never larger than the finished video.
  expect(frameFor({ width: 640, height: 360, draftSize: 540 }, 'draft')).toEqual({ width: 640, height: 360 });
  expect(draftSizes(frame)).toEqual([720, 540, 360, 240]);
  expect(draftSizes({ ...frame, draftSize: 480 })).toEqual([720, 540, 480, 360, 240]);
});
