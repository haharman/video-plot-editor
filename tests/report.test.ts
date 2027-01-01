import { expect, test } from 'vitest';
import { reportRows } from '../src/core/report.ts';
import { plot } from './helpers.ts';

const bar = (id: string, start: number, more: object = {}) => ({ id, type: 'video', text: id, start, duration: 2, ...more });
const done = (id: string, version = 2) => ({ id, text: id, response: 'ok', version });

test('lists changes in time order, with the answers of this version only', () => {
  const before = plot({ version: 1, bars: [bar('a', 0), bar('b', 2), bar('c', 4), bar('d', 6), bar('gone', 9)] });
  const after = plot({
    version: 2,
    history: [done('g1'), done('old', 1)],
    bars: [
      bar('a', 0, { history: [done('i1')] }),
      bar('b', 2, { duration: 1, instructions: [{ id: 'i2', text: 'louder', blocked: { version: 2, reason: 'no sound' } }] }),
      bar('c', 5), bar('d', 7), bar('new', 12),
      bar('note', 1, { type: 'instruction', history: [done('i3')] }),
    ],
  });
  const rows = reportRows(before, after, after);
  expect(rows.map((row) => `${row.key}:${row.kind}`)).toEqual(['whole:whole', 'a:same', 'note:same', 'b:changed', 'shift0:moved', 'gone:removed', 'new:added']);
  expect(rows[0]?.items).toEqual([{ kind: 'done', text: 'g1', note: 'ok' }]);
  expect(rows[3]?.changes).toEqual([{ field: 'duration', before: 2, after: 1 }]);
  expect(rows[3]?.items).toEqual([{ kind: 'blocked', text: 'louder', note: 'no sound' }]);
  expect(rows[4]).toMatchObject({ delta: 1, spans: [{ before: { start: 4 }, after: { start: 5 } }, { before: { start: 6 }, after: { start: 7 } }] });
});

test('the first version lists answers only, and lost AI edits come from the draft', () => {
  const after = plot({ version: 1, bars: [bar('a', 0), bar('b', 2)] });
  const draft = plot({ version: 2, bars: [bar('a', 0, { history: [{ id: 'p', kind: 'proposal', text: 'start 1', version: 1 }] }), bar('b', 2)] });
  expect(reportRows(null, after, after)).toEqual([]);
  expect(reportRows(null, after, draft).map((row) => [row.key, row.items[0]?.kind])).toEqual([['a', 'proposal']]);
});
