import { describe, expect, test } from 'vitest';
import { checkReport, mergeResult, resultPlot } from '../src/core/merge.ts';
import { ReportSchema, type Plot } from '../src/core/schema.ts';
import { byId, plot } from './helpers.ts';

const handed = () =>
  plot({
    version: 3,
    instructions: [{ id: 'i1', text: 'Faster' }],
    bars: [
      { id: 'a', type: 'video', text: 'Title', start: 0, duration: 2, locked: true },
      { id: 'b', type: 'subtitle', text: 'Long words', start: 2, duration: 2, instructions: [{ id: 'i2', text: 'Shorter' }] },
      { id: 'c', type: 'video', text: 'End', start: 4, duration: 2 },
    ],
  });
const edit = (source: Plot, id: string, change: object): Plot => ({
  ...source,
  bars: source.bars.map((bar) => (bar.id === id ? { ...bar, ...change } : bar)),
});
const draftOf = (source: Plot): Plot => ({ ...source, version: 4 });
const report = (extra: object = {}) =>
  ReportSchema.parse({
    version: 3,
    video: 'renders/v3.mp4',
    responses: [
      { id: 'i1', status: 'done', response: 'Cut 2s' },
      { id: 'i2', status: 'done', response: 'Shortened' },
    ],
    ...extra,
  });

describe('checkReport', () => {
  test('accepts a complete report', () => expect(() => checkReport(handed(), report())).not.toThrow());
  test.each([
    ['another version', { version: 2 }, /v2/],
    ['a missing response', { responses: [{ id: 'i1', status: 'done', response: 'ok' }] }, /i2/],
    ['an unknown instruction', { responses: [{ id: 'zz', status: 'done', response: 'ok' }] }, /zz/],
    ['a changed locked bar', { plot: edit(handed(), 'a', { text: 'Other' }) }, /locked/],
    ['a deleted locked bar', { plot: { ...handed(), bars: handed().bars.slice(1) } }, /locked/],
  ])('rejects %s', (_, extra, message) => {
    expect(() => checkReport(handed(), report(extra))).toThrow(message);
  });
});

describe('mergeResult', () => {
  test('moves handled instructions to history with the answer', () => {
    const merged = mergeResult(handed(), draftOf(handed()), report());
    expect(merged).toMatchObject({ version: 4, instructions: [], renders: [{ version: 3, video: 'renders/v3.mp4' }] });
    expect(merged.history).toMatchObject([{ id: 'i1', text: 'Faster', response: 'Cut 2s', version: 3 }]);
    expect(byId(merged.bars, 'b')).toMatchObject({ instructions: [], history: [{ id: 'i2', version: 3 }] });
  });

  test('keeps a blocked instruction open with the reason', () => {
    const responses = [
      { id: 'i1', status: 'blocked', response: 'No footage' },
      { id: 'i2', status: 'done', response: 'ok' },
    ];
    const merged = mergeResult(handed(), draftOf(handed()), report({ responses }));
    expect(merged.instructions).toEqual([{ id: 'i1', text: 'Faster', blocked: { version: 3, reason: 'No footage' } }]);
    expect(merged.history).toEqual([]);
  });

  test('an instruction reworded meanwhile stays open as a new one', () => {
    const draft = edit(draftOf(handed()), 'b', { instructions: [{ id: 'i2', text: 'Even shorter' }] });
    const bar = byId(mergeResult(handed(), draft, report()).bars, 'b');
    expect(bar.instructions).toMatchObject([{ text: 'Even shorter' }]);
    expect(bar.instructions[0]!.id).not.toBe('i2');
    expect(bar.history).toMatchObject([{ id: 'i2', text: 'Shorter' }]);
  });

  test('combines edits to different fields', () => {
    const merged = mergeResult(handed(), edit(draftOf(handed()), 'b', { start: 2.5 }), report({ plot: edit(handed(), 'b', { text: 'Short' }) }));
    expect(byId(merged.bars, 'b')).toMatchObject({ start: 2.5, text: 'Short' });
  });

  test('the human wins a conflict and the AI edit is kept as a proposal', () => {
    const merged = mergeResult(handed(), edit(draftOf(handed()), 'b', { text: 'Mine' }), report({ plot: edit(handed(), 'b', { text: 'AI' }) }));
    const bar = byId(merged.bars, 'b');
    expect(bar.text).toBe('Mine');
    expect(bar.history.at(-1)).toMatchObject({ kind: 'proposal', text: 'text: "AI"' });
  });

  test('a bar locked meanwhile is left alone', () => {
    const merged = mergeResult(handed(), edit(draftOf(handed()), 'c', { locked: true }), report({ plot: edit(handed(), 'c', { start: 5 }) }));
    expect(byId(merged.bars, 'c')).toMatchObject({ start: 4, history: [{ kind: 'proposal' }] });
  });

  test('handles bars added and removed on both sides', () => {
    const added = (name: string) => plot({ bars: [{ id: 'x', type: 'video', text: name, start: 8, duration: 1 }] }).bars[0]!;
    const base = draftOf(handed());
    const draft = { ...base, bars: [...base.bars.filter((bar) => bar.id !== 'b'), added('human')] };
    const ai = { ...handed(), bars: [...handed().bars.filter((bar) => bar.id !== 'c'), added('ai')] };
    const merged = mergeResult(handed(), draft, report({ plot: ai }));
    expect(merged.bars.map((bar) => bar.text)).toEqual(['Title', 'human', 'ai']);
    expect(new Set(merged.bars.map((bar) => bar.id)).size).toBe(3);
    expect(new Set(merged.bars.map((bar) => `${bar.lane}@${bar.start}`)).size).toBe(3);
  });

  test('the result plot matches the video, not the later draft', () => {
    const result = resultPlot(handed(), report({ plot: edit(handed(), 'b', { text: 'Short' }) }));
    expect(result).toMatchObject({ version: 3, renders: [{ version: 3 }] });
    expect(byId(result.bars, 'b').text).toBe('Short');
  });
});
