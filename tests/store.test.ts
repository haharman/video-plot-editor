import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { formatDiff, hasContentChanges } from '../src/core/diff.ts';
import { formatGuide } from '../src/core/guide.ts';
import { releaseNotes } from '../src/core/notes.ts';
import { ReportSchema } from '../src/core/schema.ts';
import { createPlotServer } from '../src/server/server.ts';
import { StaleError, Store } from '../src/server/store.ts';
import { byId, plot } from './helpers.ts';

let dir: string;
let store: Store;
const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'plot-test-'));
  store = Store.init(dir, 'Demo');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.com');
  mkdirSync(join(dir, 'renders'));
  for (const n of [1, 2]) writeFileSync(join(dir, `renders/v${n}.mp4`), '0123456789');
});
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

const first = () =>
  plot({
    bars: [
      { id: 'a', type: 'video', text: 'Title', start: 0, duration: 2 },
      { id: 'b', type: 'subtitle', text: 'Hello', start: 1, duration: 2, instructions: [{ id: 'i1', text: 'Shorter' }] },
    ],
  });
const report = (version: number, extra: object = {}) => ReportSchema.parse({ version, video: `renders/v${version}.mp4`, ...extra });
const answered = { responses: [{ id: 'i1', status: 'done', response: 'Cut it' }] };

test('a version is handed over as a draft or as the final one, and the AI is told the size', () => {
  store.import(first());
  const handed = store.handOff('draft');
  expect(formatDiff(store.diff(1))).toContain('\nRender: draft 960x540\n');
  // An editor tab with old values cannot change what was asked for.
  store.save({ ...handed.plot, quality: 'final' }, handed.revision);
  expect(store.state().plot.quality).toBe('draft');
  expect(store.finish(report(1, answered)).plot.renders).toMatchObject([{ version: 1, quality: 'draft' }]);

  store.handOff('final');
  const diff = store.diff(2);
  expect(formatDiff(diff)).toContain('\nRender: final 1920x1080 (v1: draft 960x540)\n');
  expect(hasContentChanges(diff)).toBe(false);
  store.recall();
  expect(store.diff().render).toBeUndefined();
});

test('a full round: import, hand over, keep editing, deliver, diff', () => {
  expect(store.import(first()).plot.bars.map((bar) => bar.lane)).toEqual([0, 1]);
  const handed = store.handOff();
  expect(handed).toMatchObject({ pending: 1, plot: { version: 2 } });
  expect(store.diff(1).base).toBeNull();

  const bars = handed.plot.bars.map((bar) => (bar.id === 'a' ? { ...bar, duration: 3 } : bar));
  store.save({ ...handed.plot, bars }, handed.revision);
  expect(byId(store.handedPlot(1).bars, 'a').duration).toBe(2);

  const edited = store.handedPlot(1);
  const done = store.finish(report(1, { ...answered, plot: { ...edited, bars: edited.bars.map((bar) => (bar.id === 'b' ? { ...bar, text: 'Hi' } : bar)) } }));
  expect(done.pending).toBeNull();
  expect(byId(done.plot.bars, 'a').duration).toBe(3);
  expect(byId(done.plot.bars, 'b')).toMatchObject({ text: 'Hi', instructions: [], history: [{ response: 'Cut it' }] });
  expect(byId(store.version(1).bars, 'a').duration).toBe(2);

  // Only the edit made while the AI was working is left to do.
  expect(store.diff()).toMatchObject({ base: 1, target: 2, changed: [{ bar: { id: 'a' } }], unchanged: 1 });
  expect(git('log', '--format=%s')).toBe('plot v1: video from the AI\nplot v1: hand over to the AI');
  expect(git('ls-files')).toBe('.gitignore\nplot.json');
});

test('finds versions after Git packed its refs', () => {
  store.import(first());
  store.handOff();
  git('pack-refs', '--all');
  expect(store.pending()).toBe(1);
  expect(Store.open(dir).recall().pending).toBeNull();
});

test('committing leaves other staged work alone', () => {
  writeFileSync(join(dir, 'notes.txt'), 'mine');
  git('add', 'notes.txt');
  store.import(first());
  store.handOff();
  expect(git('diff', '--cached', '--name-only')).toBe('notes.txt');
  expect(git('show', '--name-only', '--format=', 'HEAD')).toBe('.gitignore\nplot.json');
});

test('taking a version back keeps later edits and refuses the late result', () => {
  store.import(first());
  const { plot: draft, revision } = store.handOff();
  store.save({ ...draft, title: 'New title' }, revision);
  expect(store.recall()).toMatchObject({ pending: null, plot: { version: 1, title: 'New title' } });
  expect(() => store.finish(report(1, answered))).toThrow(/taken back/);
  expect(store.handOff().pending).toBe(1);
});

test('refuses stale saves, double hand-overs, silent overwrites and files outside the project', () => {
  const { plot: draft, revision } = store.import(first());
  store.save({ ...draft, title: 'x' }, revision);
  expect(() => store.save(draft, revision)).toThrow(StaleError);
  expect(() => store.import(first())).toThrow(/--force/);
  store.handOff();
  expect(() => store.handOff()).toThrow(/still working/);
  expect(() => store.finish(report(1, { ...answered, video: '../outside.mp4' }))).toThrow(/No such file|outside/);
  expect(() => store.finish(report(1, { ...answered, video: process.execPath }))).toThrow(/outside/);
  expect(store.pending()).toBe(1);
});

interface Reply {
  status: number;
  text: string;
  headers: Record<string, unknown>;
}

test('the AI leaves a trace when it waits and when it reads the diff', () => {
  const nothing = { waiting: false, handed: null, read: null };
  expect(store.aiStatus()).toEqual(nothing);
  store.setWaiting(true);
  expect(store.aiStatus().waiting).toBe(true);
  // A killed command cannot say goodbye, but its last sign of life grows old.
  const old = new Date(Date.now() - 60_000);
  utimesSync(join(dir, '.plot/waiting'), old, old);
  expect(store.aiStatus().waiting).toBe(false);
  store.setWaiting(true);
  store.setWaiting(false);

  store.import(first());
  store.markRead(1);
  expect(store.aiStatus()).toEqual(nothing); // Nothing was handed over yet.
  store.handOff();
  expect(store.aiStatus()).toEqual({ ...nothing, handed: expect.any(String) });
  store.markRead(1);
  utimesSync(join(dir, '.plot/read'), old, old);
  store.markRead(1);
  expect(store.aiStatus().read).toBe(old.toISOString()); // The first time counts.
  store.recall();
  expect(store.aiStatus()).toEqual(nothing);

  store.handOff();
  store.markRead(1);
  store.finish(report(1, answered));
  expect(store.aiStatus()).toEqual(nothing);
  expect(git('status', '--short')).not.toContain('.plot');
});

test('the guide that comes with the diff leads to a report that is accepted', () => {
  store.import(first());
  store.handOff();
  const command = (args: string) => `plot ${args}`;
  const guide = formatGuide(store.handedPlot(1), command);
  expect(guide).toContain('Read the whole plot: plot show v1');
  const example = JSON.parse(guide.split('\n').find((line) => line.startsWith('{'))!);
  expect(example.responses).toMatchObject([{ id: 'i1' }]);
  store.finish(ReportSchema.parse(example));

  store.handOff();
  expect(formatGuide(store.handedPlot(2), command)).toContain('Apply only the above to renders/v1.mp4.');
});

test('the guide says what sizes mean in a draft, and that downloads need permission', () => {
  store.import(first());
  store.handOff();
  const plot = store.handedPlot(1);
  const guide = (quality: 'draft' | 'final') => formatGuide({ ...plot, width: 1920, height: 1080, draftSize: 540, quality }, (args) => `plot ${args}`);
  expect(guide('draft')).toContain('final 1920x1080. In this draft, multiply them by 0.5.');
  expect(guide('final')).not.toContain('multiply');
  expect(guide('final')).toContain('Download nothing');
});

test('a version can ask for a revised plot only, and the next video catches up with all of it', () => {
  const command = (args: string) => `plot ${args}`;
  store.import(first());
  store.handOff('draft');
  store.finish(report(1, answered));
  const { plot: draft, revision } = store.state();
  const bars = draft.bars.map((bar) => (bar.id === 'a' ? { ...bar, instructions: [{ id: 'i2', text: 'Split it' }, { id: 'i3', text: 'Brighter' }] } : bar));
  store.save({ ...draft, bars }, revision);
  store.handOff('plot');
  expect(formatDiff(store.diff(2))).toContain('\nRender: nothing, only revise the plot\n');

  const guide = formatGuide(store.handedPlot(2), command);
  expect(guide).toContain('Make no video');
  const example = JSON.parse(guide.split('\n').find((line) => line.startsWith('{'))!);
  expect(example).not.toHaveProperty('video');
  const edited = store.handedPlot(2);
  const revised = { ...edited, bars: edited.bars.map((bar) => (bar.id === 'a' ? { ...bar, duration: 1 } : bar)) };
  const reply = { version: 2, responses: [{ id: 'i2', status: 'done', response: 'Halved' }, { id: 'i3', status: 'later', response: 'In the video' }] };
  expect(() => store.finish(ReportSchema.parse(reply))).toThrow(/--plot/);
  expect(() => store.finish(report(2, { ...reply, plot: revised }))).toThrow(/Leave out the video/);
  const done = store.finish(ReportSchema.parse({ ...reply, plot: revised })).plot;
  expect(done.renders.map(({ version, video, quality }) => [version, video, quality])).toEqual([[1, 'renders/v1.mp4', 'draft'], [2, undefined, 'plot']]);
  expect(byId(done.bars, 'a')).toMatchObject({ duration: 1, instructions: [{ id: 'i3' }], history: [{ id: 'i2', response: 'Halved' }] });
  expect(releaseNotes(edited, store.version(2), done).answers.map((note) => [note.kind, note.text])).toEqual([['later', 'Brighter'], ['done', 'Split it']]);
  expect(git('log', '-1', '--format=%s')).toBe('plot v2: plot from the AI');

  // The draft is compared with the revised plot, but a video with the last one filmed.
  expect(store.diff()).toMatchObject({ base: 2, changed: [] });
  store.handOff('final');
  expect(store.diff(3)).toMatchObject({ base: 1, changed: [{ bar: { id: 'a' } }], instructions: [{ instruction: { id: 'i3' } }], render: { before: { quality: 'draft' } } });
  expect(formatGuide(store.handedPlot(3), command)).toContain('Apply only the above to renders/v1.mp4.');
  writeFileSync(join(dir, 'renders/v3.mp4'), '0123456789');
  expect(() => store.finish(ReportSchema.parse({ version: 3 }))).toThrow(/no video/);
  expect(() => store.finish(report(3, { responses: [{ id: 'i3', status: 'later', response: 'x' }] }))).toThrow(/blocked/);
});

test('the editor hears when a file of the project changes, but not about the plot itself', async () => {
  store.import(first());
  mkdirSync(join(dir, 'work'), { recursive: true });
  const server: Server = createPlotServer(store, join(dir, 'web'));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  let said = '';
  const active = () => JSON.parse(said.split('event: ai\ndata: ').at(-1)!.split('\n')[0]!).active as string | null;
  const req = request({ port, host: '127.0.0.1', path: '/api/events' }, (res) => res.on('data', (chunk) => (said += chunk)));
  req.on('error', () => undefined);
  req.end();
  try {
    await expect.poll(() => said, { timeout: 3000 }).toContain('event: ai');
    store.import(first(), true);
    await expect.poll(() => said, { timeout: 3000 }).toContain('event: change');
    await new Promise((done) => setTimeout(done, 700));
    expect(active()).toBeNull();
    writeFileSync(join(dir, 'work/frame.jpg'), 'x');
    await expect.poll(active, { timeout: 3000 }).not.toBeNull();
  } finally {
    req.destroy();
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
});

test('the server saves, reports conflicts, streams ranges and turns other origins away', async () => {
  store.import(first());
  const server: Server = createPlotServer(store, join(dir, 'web'));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  const call = (method: string, path: string, headers: Record<string, string> = {}, data?: object) =>
    new Promise<Reply>((done, fail) => {
      const req = request({ port, host: '127.0.0.1', method, path, headers: { 'content-type': 'application/json', ...headers } }, (res) => {
        let text = '';
        res.on('data', (chunk) => (text += chunk));
        res.on('end', () => done({ status: res.statusCode ?? 0, text, headers: res.headers }));
      });
      req.on('error', fail);
      req.end(data && JSON.stringify(data));
    });
  try {
    const state = JSON.parse((await call('GET', '/api/state')).text);
    const save = { plot: { ...state.plot, title: 'Saved' }, revision: state.revision };
    expect((await call('PUT', '/api/plot', {}, save)).status).toBe(200);
    expect((await call('PUT', '/api/plot', {}, save)).status).toBe(409);
    expect((await call('PUT', '/api/plot', {}, { plot: { bars: 1 }, revision: '' })).status).toBe(400);

    const part = await call('GET', '/media/renders/v1.mp4', { range: 'bytes=2-4' });
    expect(part).toMatchObject({ status: 206, text: '234', headers: { 'content-range': 'bytes 2-4/10' } });
    expect((await call('GET', '/media/renders/v1.mp4', { range: 'bytes=-3' })).text).toBe('789');
    expect((await call('GET', '/media/renders/v1.mp4', { range: 'bytes=99-' })).status).toBe(416);
    expect((await call('GET', '/media/plot.json')).status).toBe(404);
    expect((await call('GET', '/..%2f..%2fplot.json')).status).toBe(404);

    expect((await call('GET', '/api/state', { host: 'evil.example' })).status).toBe(403);
    expect((await call('POST', '/api/handoff', { origin: 'http://evil.example' }, { revision: '' })).status).toBe(403);
    expect(store.pending()).toBeNull();
  } finally {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
});
