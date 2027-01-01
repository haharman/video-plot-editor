import { expect, test } from 'vitest';
import { colorAt, fromHsv, toColor, toHsv } from '../src/web/color.ts';

const at = (text: string) => colorAt(text.replace('|', ''), text.indexOf('|'));

test('a colour begins with a # after a space, or at the very start', () => {
  expect(at('title #|')).toEqual({ start: 6, end: 7, digits: '' });
  expect(at('#f|')).toEqual({ start: 0, end: 2, digits: 'f' });
  expect(at('line\n#4A|')).toMatchObject({ digits: '4A' });
  expect(at('題名　＃ｆ８|')).toEqual({ start: 3, end: 6, digits: 'f8' });
  for (const text of ['title#|', 'no 1|', '# |', '#vt|', '#1234567|']) expect(at(text)).toBeNull();
});
test('digits behind the caret belong to it', () => {
  expect(at('a #ff|00')).toEqual({ start: 2, end: 7, digits: 'ff00' });
  expect(at('a #|ff0000 b')).toEqual({ start: 2, end: 9, digits: 'ff0000' });
});
test('three digits are short for six', () => {
  expect([toColor('f80'), toColor('FF8800'), toColor('ff88')]).toEqual(['#ff8800', '#ff8800', null]);
});
test('goes to hue and back without a change', () => {
  for (const color of ['#000000', '#ffffff', '#ff0000', '#4a78ad', '#8460a8', '#357a5a', '#0000ff', '#808080']) expect(fromHsv(toHsv(color))).toBe(color);
});
