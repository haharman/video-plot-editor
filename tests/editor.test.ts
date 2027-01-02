import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Plot } from '../src/core/schema.ts';
import { StaleSave, type Backend, type RemoteState } from '../src/web/backend.ts';
import { Editor } from '../src/web/editor.ts';
import { byId, plot } from './helpers.ts';

/** A backend in memory, with a handle for changes made by someone else. */
function fake() {
  let remote: RemoteState = {
    plot: plot({ bars: [{ id: 'a', type: 'video', text: 'A', start: 0, duration: 2 }, { id: 'b', type: 'subtitle', text: 'B', start: 0, duration: 1, lane: 1 }] }),
    revision: '0', pending: null,
  };
  let notify = () => {};
  const put = (next: Plot) => (remote = { ...remote, plot: next, revision: String(Number(remote.revision) + 1) });
  const backend: Backend = {
    load: async () => remote,
    save: vi.fn(async (next: Plot, revision: string) => {
      if (revision !== remote.revision) throw new StaleSave('stale');
      return put(next);
    }),
    handOff: async () => remote,
    recall: async () => remote,
    version: async () => remote.plot,
    handed: async () => remote.plot,
    subscribe: (callback) => ((notify = callback), () => {}),
    mediaUrl: (path) => path,
  };
  const elsewhere = (change: (p: Plot) => Plot, tell = true) => {
    put(change(remote.plot));
    if (tell) notify();
  };
  return { backend, elsewhere, saved: () => remote.plot };
}
const rename = (id: string, name: string) => (p: Plot): Plot => ({ ...p, bars: p.bars.map((bar) => (bar.id === id ? { ...bar, text: name } : bar)) });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
const settle = () => vi.advanceTimersByTimeAsync(1000);

async function started() {
  const server = fake();
  const editor = new Editor(server.backend);
  editor.start();
  await settle();
  return { ...server, editor };
}

test('saves once after a burst of edits, and undoes the burst as one', async () => {
  const { editor, backend, saved } = await started();
  for (const name of ['x', 'xy', 'xyz']) editor.edit(rename('a', name), 'name:a');
  await settle();
  expect(backend.save).toHaveBeenCalledTimes(1);
  expect(byId(saved().bars, 'a').text).toBe('xyz');
  editor.undo();
  await settle();
  expect(byId(saved().bars, 'a').text).toBe('A');
  editor.redo();
  expect(byId(editor.state.draft.bars, 'a').text).toBe('xyz');
});

test('rewinding brings back an earlier content, and nothing else', async () => {
  const { editor, elsewhere } = await started();
  const renders = [1, 2].map((version) => ({ version, video: `v${version}.mp4`, note: '' }));
  elsewhere((p) => ({ ...rename('a', 'now')(p), title: 'New name', version: 3, renders }));
  await settle();
  editor.rewind(plot({ ...rename('a', 'then')(editor.state.draft), title: 'Old name', version: 1, renders: renders.slice(0, 1) }));
  const { draft } = editor.state;
  expect([byId(draft.bars, 'a').text, draft.title, draft.version, draft.renders.length]).toEqual(['then', 'New name', 3, 2]);
  editor.undo();
  expect(byId(editor.state.draft.bars, 'a').text).toBe('now');
});

test('keeps unsaved edits when something arrives from elsewhere', async () => {
  const { editor, elsewhere, saved } = await started();
  editor.edit(rename('a', 'mine'));
  elsewhere(rename('b', 'theirs'));
  await settle();
  for (const list of [editor.state.draft.bars, saved().bars]) {
    expect([byId(list, 'a').text, byId(list, 'b').text]).toEqual(['mine', 'theirs']);
  }
});

test('undo takes back my edit but not what arrived after it', async () => {
  const { editor, elsewhere } = await started();
  editor.edit(rename('a', 'mine'));
  await settle();
  elsewhere(rename('b', 'theirs'));
  await settle();
  expect(editor.state.canUndo).toBe(true);
  editor.undo();
  expect(editor.state.draft.bars.map((bar) => bar.text)).toEqual(['A', 'theirs']);
  editor.redo();
  expect(editor.state.draft.bars.map((bar) => bar.text)).toEqual(['mine', 'theirs']);
});

test('an instruction answered meanwhile does not reopen', async () => {
  const { editor, elsewhere } = await started();
  const ask = (id: string) => (p: Plot): Plot => ({ ...p, instructions: [...p.instructions, { id, text: id }] });
  editor.edit(ask('i1'));
  await settle();
  editor.edit(ask('i2'));
  elsewhere((p) => ({ ...p, instructions: [], history: [{ id: 'i1', kind: 'instruction', text: 'i1', response: 'ok', version: 1 }] }));
  await settle();
  expect(editor.state.draft.instructions.map((item) => item.id)).toEqual(['i2']);
  editor.undo();
  expect(editor.state.draft.instructions).toEqual([]);
});

test('recovers from a lost race without being told', async () => {
  const { editor, elsewhere, saved } = await started();
  elsewhere(rename('b', 'theirs'), false);
  editor.edit(rename('a', 'mine'));
  await settle();
  expect(saved().bars.map((bar) => bar.text)).toEqual(['mine', 'theirs']);
});

test('locked bars and past versions cannot be edited', async () => {
  const { editor } = await started();
  editor.setLocked(['a'], true);
  editor.editBars(['a', 'b'], (bar) => ({ ...bar, start: 5 }));
  editor.removeBars(['a', 'b']);
  expect(editor.state.draft.bars.map((bar) => [bar.id, bar.start])).toEqual([['a', 0]]);
  await editor.view(1);
  editor.edit(rename('a', 'no'));
  expect(byId(editor.state.draft.bars, 'a').text).toBe('A');
});

test('copies are new, unlocked bars, and locked ones are not cut', async () => {
  const { editor } = await started();
  const ask = { id: 'i_1', text: 'brighter' };
  const done = { id: 'i_0', kind: 'instruction' as const, text: 'x', response: 'y', version: 1 };
  editor.editBars(['a'], (bar) => ({ ...bar, instructions: [ask], history: [done] }));
  editor.setLocked(['a'], true);
  editor.duplicate(['a']);
  const [id] = editor.state.selection;
  expect(byId(editor.state.draft.bars, id!)).toMatchObject({ text: 'A', start: 2, locked: false, history: [], instructions: [{ text: 'brighter' }] });
  expect(byId(editor.state.draft.bars, id!).instructions[0]!.id).not.toBe('i_1');
  editor.undo();
  editor.cut(['a', 'b']);
  expect(editor.state.draft.bars.map((bar) => bar.id)).toEqual(['a']);
  editor.paste(4);
  editor.paste(6);
  expect(editor.state.draft.bars.map((bar) => [bar.text, bar.start])).toEqual([['A', 0], ['B', 4], ['B', 6]]);
  await editor.view(1);
  editor.paste(8);
  expect(editor.state.draft.bars).toHaveLength(3);
});

test('a handed-over version can be looked at, until it is delivered or taken back', async () => {
  const remote = (version: number, pending: number | null, renders: number[], revision: string): RemoteState => ({
    plot: plot({ version, renders: renders.map((n) => ({ version: n, video: `renders/v${n}.mp4` })) }), revision, pending,
  });
  let now = remote(3, 2, [1], '1');
  let delivered = false;
  let notify = () => {};
  const { backend } = fake();
  const editor = new Editor({
    ...backend, load: async () => now, subscribe: (callback) => ((notify = callback), () => {}),
    version: async (version) => plot({ version, title: version === 2 && delivered ? 'result' : 'handed' }),
  });
  editor.start();
  await settle();
  await editor.view(2);
  expect(editor.state.viewing).toMatchObject({ version: 2, title: 'handed' });

  delivered = true;
  now = remote(3, null, [1, 2], '2');
  notify();
  await settle();
  expect(editor.state.viewing?.title).toBe('result');

  now = remote(4, 3, [1, 2], '3');
  notify();
  await settle();
  await editor.view(3);
  now = remote(3, null, [1, 2], '4');
  notify();
  await settle();
  expect(editor.state.viewing).toBeNull();
});

/** An editor, and a way to let something happen to the project: the AI takes a version, or delivers one. */
function project() {
  let now: RemoteState;
  let notify = () => {};
  const bars = (text: string) => [{ id: 'a', type: 'video' as const, text, start: 0, duration: 2 }];
  const handed = (quality: 'plot' | 'draft') => plot({ version: 2, quality, bars: bars('A') });
  const state = (pending: number | null, quality: 'plot' | 'draft', draft = 'A', revision = '1') => {
    now = { plot: plot({ version: 3, quality, bars: bars(draft), renders: pending ? [] : [{ version: 2 }] }), revision, pending };
    version = async () => handed(quality);
    notify();
    return settle();
  };
  let version = async () => handed('plot');
  const editor = new Editor({
    ...fake().backend, load: async () => now, version: () => version(), subscribe: (callback) => ((notify = callback), () => {}),
    save: async (next) => (now = { ...now, plot: next, revision: `${now.revision}+` }),
  });
  return { editor, state };
}

test('while the AI rewrites the plot, its version is on screen until the human goes on with the next one', async () => {
  const { editor, state } = project();
  await state(null, 'plot');
  editor.start();
  await settle();
  await state(2, 'plot');
  expect(editor.state).toMatchObject({ held: true, viewing: { version: 2 } });
  editor.edit(rename('a', 'mine'));
  expect(editor.state.draft.bars[0]!.text).toBe('A');
  await state(null, 'plot', 'from the AI', '2');
  expect(editor.state).toMatchObject({ held: false, viewing: null });

  await state(2, 'plot', 'A', '3');
  await editor.view(null);
  editor.edit(rename('a', 'mine'));
  expect(editor.state).toMatchObject({ held: false, viewing: null, apart: 2 });
  expect(editor.state.draft.bars[0]!.text).toBe('mine');
});

test('what was edited already is not hidden when the editor opens', async () => {
  const { editor, state } = project();
  await state(2, 'plot', 'edited before');
  editor.start();
  await settle();
  expect(editor.state).toMatchObject({ held: false, viewing: null });
});

test('while the AI makes a video the draft stays open, and the first edit says once where it goes', async () => {
  const { editor, state } = project();
  await state(2, 'draft');
  editor.start();
  await settle();
  expect(editor.state).toMatchObject({ held: false, viewing: null, apart: null });
  editor.edit(rename('a', 'mine'));
  expect(editor.state.apart).toBe(2);
  editor.dismiss();
  editor.edit(rename('a', 'mine again'));
  expect(editor.state.apart).toBeNull();
});

test('without autosave only saving by hand writes, and changes from elsewhere still come in', async () => {
  const { editor, backend, elsewhere, saved } = await started();
  editor.setAutosave(false);
  editor.edit(rename('a', 'mine'));
  await settle();
  expect(backend.save).not.toHaveBeenCalled();
  expect(editor.state.unsaved).toBe(true);

  elsewhere(rename('b', 'theirs'));
  await settle();
  expect(byId(editor.state.draft.bars, 'a').text).toBe('mine');
  expect(byId(editor.state.draft.bars, 'b').text).toBe('theirs');
  expect(byId(saved().bars, 'a').text).toBe('A');
  await editor.recall();
  expect(backend.save).not.toHaveBeenCalled();

  editor.save();
  await settle();
  expect(byId(saved().bars, 'a').text).toBe('mine');
  expect(editor.state.unsaved).toBe(false);

  // What goes to the AI is always saved, and so is what was open when autosave comes back on.
  editor.edit(rename('a', 'for the AI'));
  await editor.handOff('draft');
  expect(byId(saved().bars, 'a').text).toBe('for the AI');
  editor.edit(rename('a', 'last'));
  editor.setAutosave(true);
  await settle();
  expect(byId(saved().bars, 'a').text).toBe('last');
});
