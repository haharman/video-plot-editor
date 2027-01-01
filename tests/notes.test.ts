import { describe, expect, test } from 'vitest';
import { rangeOf, releaseNotes, type Note } from '../src/core/notes.ts';
import { plot } from './helpers.ts';

const bar = (id: string, start: number, more: object = {}) => ({ id, type: 'video', text: id, start, duration: 2, ...more });
const done = (id: string, version = 2) => ({ id, text: id, response: 'ok', version });
const short = (notes: Note[]) => notes.map((note) => `${note.kind}:${note.bars.map((item) => item.id).join('+')}`);

test('answers come first, and only those of this version', () => {
  const before = plot({ version: 1, bars: [bar('a', 0), bar('b', 2), bar('c', 4), bar('d', 6), bar('gone', 9)] });
  const after = plot({
    version: 2, title: 'New',
    history: [done('g1'), done('old', 1)],
    bars: [
      bar('a', 0, { text: 'A', history: [done('i1')] }),
      bar('b', 2, { duration: 1, instructions: [{ id: 'i2', text: 'louder', blocked: { version: 2, reason: 'no sound' } }] }),
      bar('c', 5), bar('d', 7), bar('new', 12),
      bar('note', 1, { type: 'instruction', history: [done('i3')] }),
    ],
  });
  const { answers, changes } = releaseNotes(before, after, after);
  expect(short(answers)).toEqual(['blocked:b', 'done:', 'done:a', 'done:note']);
  expect(answers[0]).toMatchObject({ text: 'louder', reply: 'no sound', changes: [] });
  // What changed on an answered bar is told with the answer, not twice.
  expect(answers[2]).toMatchObject({ reply: 'ok', changes: [{ field: 'text', before: 'a', after: 'A' }] });
  expect(short(changes)).toEqual(['changed:', 'changed:b', 'moved:c+d', 'removed:gone', 'added:new']);
  expect(changes[1]?.changes).toEqual([{ field: 'duration', before: 2, after: 1 }]);
  expect(changes[2]?.delta).toBe(1);
});

test('the first version lists answers only, and lost AI edits come from the draft', () => {
  const after = plot({ version: 1, bars: [bar('a', 0), bar('b', 2)] });
  const proposal = (id: string, more: object) => ({ id, kind: 'proposal', text: id, version: 1, ...more });
  const draft = plot({ version: 2, bars: [bar('a', 0, { start: 3, history: [proposal('p', { patch: { start: 1 } }), proposal('turned down', {})] }), bar('b', 2)] });
  expect(releaseNotes(null, after, after)).toEqual({ answers: [], changes: [], proposals: [] });
  const { proposals } = releaseNotes(null, after, draft);
  expect(short(proposals)).toEqual(['proposal:a']);
  expect(proposals[0]?.changes).toEqual([{ field: 'start', before: 3, after: 1 }]);
});

describe('the part to watch', () => {
  const video = plot({ bars: [bar('a', 0), bar('b', 2), bar('pin', 5, { duration: 0 }), bar('end', 8)] });
  const range = (...ids: string[]) => rangeOf(video, video.bars.filter((item) => ids.includes(item.id)));
  test.each([
    ['a bar', range('b'), 2, 4],
    ['several bars', range('a', 'pin'), 0, 5],
    ['a pin, with a second on either side', range('pin'), 4, 6],
    ['a moment at the very start', rangeOf(video, [], 0), 0, 2],
    ['a moment past the end', rangeOf(video, [], 30), 8, 10],
    ['the whole video', rangeOf(video, []), 0, 10],
  ])('%s', (_, actual, from, to) => expect(actual).toEqual({ from, to }));
});
