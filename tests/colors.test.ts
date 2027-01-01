import { expect, test } from 'vitest';
import { scrollStep } from '../src/core/view.ts';
import { colorVars, DEFAULT_COLORS, shade } from '../src/web/settings.ts';

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
};

test('the light shade is lighter and the locked one darker than the colour itself, and text stays readable', () => {
  const vars = colorVars(DEFAULT_COLORS);
  for (const type of ['video', 'subtitle', 'audio', 'instruction']) {
    const [plain, changed, locked] = ['', '-light', '-locked'].map((suffix) => vars[`--${type}${suffix}`]!) as [string, string, string];
    expect(contrast(changed, plain)).toBeGreaterThan(1.5);
    expect(contrast(plain, locked)).toBeGreaterThan(1.5);
    expect(light(changed)).toBeGreaterThan(light(plain));
    for (const suffix of ['', '-light', '-locked']) expect(contrast(vars[`--${type}${suffix}`]!, vars[`--on-${type}${suffix}`]!)).toBeGreaterThan(4.5);
  }
  expect([shade('#808080', 1), shade('#808080', -1), shade('#010203', 0)]).toEqual(['#ffffff', '#000000', '#010203']);
});

test('a sideways swipe scrolls sideways, and Shift turns a wheel sideways', () => {
  expect(scrollStep(40, 3, false)).toEqual({ x: 40, y: 0 });
  expect(scrollStep(3, 40, false)).toEqual({ x: 0, y: 40 });
  expect(scrollStep(0, 40, true)).toEqual({ x: 40, y: 0 });
});
