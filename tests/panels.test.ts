import { expect, test } from 'vitest';
import { DEFAULT_SIDES, leftWidth, PANEL_MIN, panesFor, TABS, type Tab } from '../src/web/panels.ts';

const wide = PANEL_MIN * 2;
const show = (width: number, recent: Tab[], sides = DEFAULT_SIDES) => panesFor(width, sides, recent).map(({ side, tabs, open }) => `${side}:${tabs.join('+')}>${open}`);

test('there are two panes as soon as two panels fit, each with its own panel open', () => {
  expect(show(wide - 1, ['notes', 'ask'])).toEqual(['left:bar+all+ask+notes>notes']);
  expect(show(wide, ['notes', 'ask'])).toEqual(['left:bar+all+ask>ask', 'right:notes>notes']);
});

test('a panel moved to the other side is open there, and a side left empty goes away', () => {
  const sides = { ...DEFAULT_SIDES, ask: 'right' as const };
  expect(show(wide, ['ask', ...TABS], sides)).toEqual(['left:bar+all>bar', 'right:ask+notes>ask']);
  expect(show(wide, ['notes'], { ...DEFAULT_SIDES, notes: 'left' })).toEqual(['left:bar+all+ask+notes>notes']);
});

test('neither pane gets narrower than a panel', () => {
  expect(leftWidth(800, null)).toBe(400);
  expect([leftWidth(800, 0.1), leftWidth(800, 0.9)]).toEqual([PANEL_MIN, 800 - PANEL_MIN]);
});
