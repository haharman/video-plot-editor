import { describe, expect, test } from 'vitest';
import { arrange, DECK, NOTHING, type Screen } from '../src/core/layout.ts';

const WIDE = 16 / 9;
const TALL = 9 / 16;
const screen = (width: number, height: number, ratio = WIDE, lanes = 5): Screen => ({ width, height, ratio, lanes, header: width < 760 ? 55 : 32 });

describe('the arrangement follows the screen and the video', () => {
  test.each([
    ['a desktop', 1920, 1080, WIDE, true],
    ['a small laptop', 1280, 720, WIDE, true],
    ['half a screen, wide video', 620, 1000, WIDE, false],
    ['half a screen, tall video', 620, 1000, TALL, true],
    ['a low window', 900, 600, WIDE, true],
    ['a phone', 400, 800, WIDE, false],
    ['a tall monitor, wide video', 1080, 1920, WIDE, false],
    ['a desktop, tall video', 1920, 1080, TALL, true],
  ])('%s', (_, width, height, ratio, beside) => {
    expect(arrange(screen(width, height, ratio)).beside).toBe(beside);
  });
});

test('everything fits the height of the window, whatever it is', () => {
  for (const width of [360, 400, 620, 900, 1300, 2560]) {
    for (const height of [420, 600, 800, 1000, 1600]) {
      for (const ratio of [WIDE, 1, TALL, 21 / 9]) {
        for (const chosen of [undefined, { ...NOTHING, top: 0.9, left: 0.9, preview: 5000, timeline: 5000 }, { ...NOTHING, top: 0, left: 0, preview: 0, timeline: 0 }]) {
          const s = screen(width, height, ratio, 8);
          const { beside, preview, timeline } = arrange(s, chosen);
          const room = height - s.header - DECK;
          const input = beside ? { width: width - preview.width, height: preview.height } : { width, height: room - preview.height - timeline };
          const at = `${width}x${height} ${ratio.toFixed(2)} ${beside ? 'beside' : 'stacked'} ${JSON.stringify(chosen)}`;
          expect(Math.min(preview.width, preview.height, timeline), at).toBeGreaterThanOrEqual(chosen ? 72 : 80);
          expect(input.height, at).toBeGreaterThanOrEqual(80);
          expect(input.width, at).toBeGreaterThanOrEqual(width * 0.19);
          if (beside) expect(preview.height + timeline, at).toBe(room);
        }
      }
    }
  }
});

test('a small gain does not turn the screen around', () => {
  let flips = 0;
  let present: boolean | undefined;
  for (let i = 0; i < 400; i++) {
    // A window wobbling around the width where both are equally good.
    const next = arrange(screen(700 + (i % 2) * 6 + (i % 7), 900), undefined, present).beside;
    if (present !== undefined && next !== present) flips++;
    present = next;
  }
  expect(flips).toBeLessThanOrEqual(1);
});

test('dragging a border keeps the arrangement', () => {
  const s = screen(1300, 800);
  expect(arrange(s, { ...NOTHING, top: 0.3, left: 0.3 })).toMatchObject({ beside: true, preview: { width: 390 } });
  expect(arrange(screen(620, 1000), { ...NOTHING, preview: 200, timeline: 250 })).toMatchObject({ beside: false, preview: { height: 200 }, timeline: 250 });
});

describe('the short timeline', () => {
  const short = { ...NOTHING, wide: false };

  test('leaves the input panel its width and the strip above the timeline its buttons, whatever was dragged', () => {
    for (const width of [730, 900, 1300, 2560]) {
      for (const height of [420, 600, 900, 1600]) {
        for (const ratio of [WIDE, 1, TALL, 21 / 9]) {
          for (const dragged of [{ top: null, left: null }, { top: 0.9, left: 0.9 }, { top: 0, left: 0 }]) {
            const s = screen(width, height, ratio, 8);
            const { beside, short: isShort, preview, timeline } = arrange(s, { ...short, short: dragged });
            if (!beside) continue;
            const at = `${width}x${height} ${ratio.toFixed(2)} ${JSON.stringify(dragged)}`;
            expect(isShort, at).toBe(true);
            expect(preview.width, at).toBeGreaterThanOrEqual(450);
            expect(width - preview.width, at).toBeGreaterThanOrEqual(280);
            expect(Math.min(preview.height, timeline), at).toBeGreaterThanOrEqual(80);
            expect(preview.height + timeline, at).toBe(height - s.header - DECK);
          }
        }
      }
    }
  });

  test('gives what the video cannot use to the timeline', () => {
    const { preview } = arrange(screen(1280, 900), short);
    expect(preview.height).toBe(Math.ceil(preview.width / WIDE));
    expect(arrange(screen(1920, 1080, TALL), short).preview.width).toBe(960);
  });

  test('has borders of its own', () => {
    const s = screen(1300, 800);
    const dragged = { ...NOTHING, top: 0.3, left: 0.3, short: { top: 0.5, left: 0.6 } };
    expect(arrange(s, dragged).preview).toEqual(arrange(s, { ...dragged, short: NOTHING.short }).preview);
    expect(arrange(s, { ...dragged, wide: false }).preview).toEqual({ width: 780, height: 384 });
  });

  test('is offered only where there is room, and does not turn the screen around', () => {
    expect(arrange(screen(1300, 800)).short).toBe(false);
    for (const [width, height, ratio] of [[620, 1000, WIDE], [620, 1000, TALL], [400, 800, WIDE], [1080, 1920, WIDE]] as const) {
      const s = screen(width, height, ratio);
      expect(arrange(s).short).toBeNull();
      expect(arrange(s, short)).toEqual(arrange(s));
    }
  });
});
