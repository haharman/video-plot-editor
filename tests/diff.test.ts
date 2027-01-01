import { expect, test } from 'vitest';
import { diffPlots, formatDiff, hasContentChanges, newlyAsked } from '../src/core/diff.ts';
import { moveBars, resizeBar } from '../src/core/timeline.ts';
import { plot } from './helpers.ts';

const v2 = () =>
  plot({
    version: 2,
    bars: [
      { id: 'a', type: 'video', text: 'Title', start: 0, duration: 2, locked: true },
      { id: 'b', type: 'video', text: 'Gameplay', start: 2, duration: 4 },
      { id: 'c', type: 'subtitle', text: 'Coins', start: 6, duration: 1 },
      { id: 'd', type: 'video', text: 'Result', start: 6, duration: 3 },
    ],
  });

test('reports one rippled drag as one shift', () => {
  const base = v2();
  const diff = diffPlots(base, { ...base, version: 3, bars: resizeBar(base.bars, 'b', 'end', 8, true) });
  expect(diff.shifts).toEqual([{ ids: ['c', 'd'], delta: 2, from: 6 }]);
  expect(diff.changed.map(({ bar, changes }) => [bar.id, changes])).toEqual([
    ['b', [{ field: 'duration', before: 4, after: 6 }]],
  ]);
  expect(diff.unchanged).toBe(1);
});

test('a shifted bar still reports its other edits', () => {
  const base = v2();
  const bars = moveBars(base.bars, ['c', 'd'], 1).map((bar) => (bar.id === 'c' ? { ...bar, text: 'More coins' } : bar));
  const diff = diffPlots(base, { ...base, version: 3, bars });
  expect(diff.shifts).toHaveLength(1);
  expect(diff.changed).toMatchObject([{ bar: { id: 'c' }, changes: [{ field: 'text' }] }]);
});

test('does not call a partial group "everything from here on"', () => {
  const base = v2();
  const diff = diffPlots(base, { ...base, version: 3, bars: moveBars(base.bars, ['a', 'd'], 1) });
  expect(diff.shifts).toEqual([{ ids: ['a', 'd'], delta: 1 }]);
});

test('ignores lanes and locks, and lists instruction bars only as instructions', () => {
  const base = v2();
  const range = plot({
    bars: [{ id: 'r', type: 'instruction', start: 4, duration: 4, instructions: [{ id: 'i3', text: 'Build up' }] }],
  }).bars;
  const bars = [...base.bars.map((bar) => ({ ...bar, lane: bar.lane + 1, locked: false })), ...range];
  const diff = diffPlots(base, { ...base, version: 3, bars });
  expect(hasContentChanges(diff)).toBe(false);
  expect(diff.instructions).toMatchObject([{ scope: 'range', instruction: { id: 'i3' } }]);
});

test('reports sound bars like any other content', () => {
  const base = v2();
  const sound = plot({ bars: [{ id: 's', type: 'audio', text: 'Coin sound', start: 6, duration: 1 }] }).bars;
  const diff = diffPlots(base, { ...base, version: 3, bars: [...base.bars, ...sound] });
  expect(diff.added.map((bar) => bar.id)).toEqual(['s']);
  expect(formatDiff(diff)).toContain('s audio "Coin sound": added');
  expect(formatDiff(diff, 'ja')).toContain('s 音 "Coin sound": 追加');
});

test('an older plot with a separate name keeps both texts', () => {
  const [shot, line] = plot({
    bars: [
      { id: 'a', type: 'video', name: 'Title', text: 'The tool in the middle', start: 0, duration: 1 },
      { id: 'b', type: 'subtitle', name: '', text: 'Hello', start: 0, duration: 1 },
    ],
  }).bars;
  expect([shot, line].map((bar) => bar!.text)).toEqual(['Title\nThe tool in the middle', 'Hello']);
  expect(shot).not.toHaveProperty('name');
});

test('formats a work order', () => {
  const base = v2();
  const target = plot({
    ...base,
    version: 3,
    instructions: [{ id: 'i1', text: 'Faster overall' }],
    bars: [
      ...base.bars
        .filter((bar) => bar.id !== 'd')
        .map((bar) => (bar.id === 'b' ? { ...bar, instructions: [{ id: 'i2', text: 'Closer' }], out: { duration: 1, instruction: '' } } : bar)),
      { id: 'r', type: 'instruction', start: 4, duration: 0, instructions: [{ id: 'i3', text: 'Sound here', blocked: { version: 2, reason: 'no audio' } }] },
      { id: 'e', type: 'video', text: 'Outro', start: 9, duration: 2.5 },
    ],
  });
  expect(formatDiff(diffPlots(base, target))).toBe(
    `v2 -> v3

Changes
- b video "Gameplay": out.duration 0.0s -> 1.0s
- e video "Outro": added (9.0s-11.5s)
- d video "Result": removed (6.0s-9.0s)

Instructions
- i1 (whole video): Faster overall
- i2 (b video "Gameplay"): Closer
- i3 (4.0s): Sound here [blocked in v2: no audio]

Unchanged: 2 bar(s)
Locked (do not change): a`,
  );
  expect(formatDiff(diffPlots(null, target), 'ja')).toMatch(/^v3 （最初の版|^v3 \(最初の版/);
});

test('tells the AI the answers, what was sent back, and the rules in full', () => {
  const again = { text: 'Closer', response: 'Zoomed 10%', version: 1 };
  const before = plot({ version: 1, bars: [{ id: 'a', type: 'video', text: 'Title', start: 0, duration: 2 }] });
  const after = plot({
    version: 2, font: 'Noto Sans JP', colors: 'headings #ffcc00', rules: 'Short subtitles\n\nNo red',
    bars: [{ id: 'a', type: 'video', text: 'Title', material: 'clips/a.mp4', start: 0, duration: 2, instructions: [{ id: 'i1', text: 'Still too far', again }] }],
    questions: [
      { id: 'q1', text: 'Which music?', bar: 'a', options: ['Piano'], assumed: 'None', answer: 'Piano' },
      { id: 'q2', text: 'Show the URL?', assumed: 'Yes' },
    ],
  });
  const text = formatDiff(diffPlots(before, after));
  expect(text).toContain('- a video "Title": material "" -> "clips/a.mp4"');
  expect(text).toContain('- i1 (a video "Title"): Still too far [again: "Closer", v1 answered "Zoomed 10%"]');
  expect(text).toContain(`Answers to your questions
- q1 (a video "Title"): Which music? -> "Piano" (you assumed "None")

Not answered (keep to what you assumed)
- q2 (whole video): Show the URL? (you assumed "Yes")

Rules (for every version)
- font: Noto Sans JP
- colors: headings #ffcc00
- Short subtitles
- No red
`);
});

test('only what was asked for since the last handover counts as new', () => {
  const ask = (id: string, text: string) => ({ instructions: [{ id, text }] });
  const handed = plot({ bars: [
    { id: 'a', type: 'video', start: 0, duration: 1, ...ask('i1', 'Slower') },
    { id: 'b', type: 'video', start: 1, duration: 1 },
    { id: 'n', type: 'instruction', text: 'Faster here', start: 1, duration: 0 },
  ] });
  const now = (change: object) => plot({ bars: handed.bars.map((bar) => (bar.id === 'b' ? { ...bar, ...change } : bar)) }).bars;
  expect([...newlyAsked(handed.bars, [null, null])]).toEqual(['a', 'n']);
  expect([...newlyAsked(handed.bars, [null, handed])]).toEqual([]);
  // Edits by hand are no instruction.
  expect([...newlyAsked(now({ text: 'Other', duration: 3 }), [null, handed])]).toEqual([]);
  expect([...newlyAsked(now(ask('i2', 'Brighter')), [null, handed])]).toEqual(['b']);
  // An instruction in new words is a new one.
  expect([...newlyAsked(handed.bars.map((bar) => (bar.id === 'n' ? { ...bar, text: 'Slower here' } : bar)), [handed, null])]).toEqual(['n']);
});
