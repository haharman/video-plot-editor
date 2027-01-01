import { createHash } from 'node:crypto';
import {
  closeSync, existsSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { z } from 'zod';
import { diffHanded, diffPlots, type PlotDiff } from '../core/diff.ts';
import { checkReport, importPlot, mergeResult, ReportError, resultPlot } from '../core/merge.ts';
import { newestVideo, PlotSchema, type Plot, type Quality, type Report } from '../core/schema.ts';
import type { AiStatus } from '../core/status.ts';
import { Git } from './git.ts';

const FILE = 'plot.json';
/** `plot wait` shows a sign of life every second. After this long without one it is gone. */
const HEARTBEAT_LOST = 5000;
const handedTag = (version: number) => `plot/v${version}`;
const resultTag = (version: number) => `plot/v${version}-result`;
const serialize = (plot: Plot) => `${JSON.stringify(plot, null, 2)}\n`;

/** A request that cannot be met as asked. The message is meant to be shown. */
export class StoreError extends Error {}
/** The plot changed since the caller read it. */
export class StaleError extends StoreError {}

export interface State {
  plot: Plot;
  /** Identifies the saved content. Send it back when saving. */
  revision: string;
  /** The version the AI is working on, if any. */
  pending: number | null;
}

export function parsePlot(json: string, source: string): Plot {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch (error) {
    throw new StoreError(`${source} is not valid JSON: ${(error as Error).message}`);
  }
  const parsed = PlotSchema.safeParse(data);
  if (!parsed.success) throw new StoreError(`${source} is not a valid plot:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

/**
 * The only way a project folder is written, by the editor's server and by the `plot` command alike.
 * plot.json holds the draft; Git holds every version that was handed over or finished.
 */
export class Store {
  readonly dir: string;
  private readonly git: Git;
  /** Finished versions never change, so each is read from Git once. */
  private readonly finished = new Map<number, Plot>();

  constructor(dir: string) {
    this.dir = resolve(dir);
    this.git = new Git(this.dir);
  }

  static init(dir: string, title = ''): Store {
    mkdirSync(dir, { recursive: true });
    const store = new Store(dir);
    if (!store.git.isRoot()) store.git.init();
    const ignore = join(store.dir, '.gitignore');
    if (!existsSync(ignore)) writeFileSync(ignore, '.plot/\nrenders/\nwork/\n');
    if (!existsSync(store.file)) writeFileSync(store.file, serialize(PlotSchema.parse({ title })));
    return store;
  }

  static open(dir: string): Store {
    const store = new Store(dir);
    if (!existsSync(store.file)) throw new StoreError(`No ${FILE} in ${store.dir}. Create a project with: plot init`);
    if (!store.git.isRoot()) throw new StoreError(`${store.dir} is not the top of a Git repository. Run: plot init`);
    return store;
  }

  get file(): string {
    return join(this.dir, FILE);
  }

  /** Exists while a version waits for the AI. Lets `plot wait` poll without starting Git. */
  get signal(): string {
    return join(this.dir, '.plot', 'handoff');
  }

  /** Touched every second by `plot wait`. */
  private get heartbeat(): string {
    return join(this.dir, '.plot', 'waiting');
  }

  private get receipt(): string {
    return join(this.dir, '.plot', 'read');
  }

  /** Says that the AI is there and will take the next version at once; `false` takes it back. */
  setWaiting(waiting: boolean): void {
    if (!waiting) return rmSync(this.heartbeat, { force: true });
    mkdirSync(join(this.dir, '.plot'), { recursive: true });
    writeFileSync(this.heartbeat, String(process.pid));
  }

  /** Notes that the diff of the pending version was read. Only the first time counts. */
  markRead(version: number): void {
    if (version !== this.pending() || existsSync(this.receipt)) return;
    mkdirSync(join(this.dir, '.plot'), { recursive: true });
    writeFileSync(this.receipt, '');
  }

  aiStatus(): Pick<AiStatus, 'waiting' | 'handed' | 'read'> {
    const touched = (path: string) => statSync(path, { throwIfNoEntry: false })?.mtime;
    // A killed process leaves its file behind, but stops touching it.
    const beat = touched(this.heartbeat)?.getTime() ?? 0;
    return {
      waiting: Date.now() - beat < HEARTBEAT_LOST,
      handed: touched(this.signal)?.toISOString() ?? null,
      read: touched(this.receipt)?.toISOString() ?? null,
    };
  }

  state(): State {
    return { ...this.readDraft(), pending: this.pending() };
  }

  pending(): number | null {
    const { handed, finished } = this.versions();
    const latest = handed.at(-1);
    return latest !== undefined && !finished.includes(latest) ? latest : null;
  }

  /** The plot of a past version: as finished by the AI, or as handed over when it is not finished. */
  version(version: number): Plot {
    const { handed, finished } = this.versions();
    if (finished.includes(version)) return this.readFinished(version);
    if (handed.includes(version)) return this.readVersion(handedTag(version));
    throw new StoreError(`There is no v${version}.`);
  }

  /**
   * Without a version, compares the draft with the newest finished version. A version to be filmed is compared with
   * the newest one that has a video: what happened to the plot since then is not in any video yet.
   */
  diff(version?: number): PlotDiff {
    const target = version === undefined ? this.readDraft().plot : this.readVersion(this.handed(version));
    const filmed = version !== undefined && target.quality !== 'plot';
    const base = this.versions().finished.findLast((v) => v < target.version && (!filmed || newestVideo(this.readFinished(v))?.version === v));
    return (version === undefined ? diffPlots : diffHanded)(base === undefined ? null : this.readFinished(base), target);
  }

  /** The plot exactly as it was handed over. */
  handedPlot(version: number): Plot {
    return this.readVersion(this.handed(version));
  }

  save(plot: Plot, revision: string): State {
    return this.locked(() => {
      const current = this.readDraft();
      if (current.revision !== revision) throw new StaleError('The plot changed in the meantime.');
      // The project owns these; an editor tab may hold old values.
      this.write({ ...plot, version: current.plot.version, renders: current.plot.renders, quality: current.plot.quality });
      return this.state();
    });
  }

  import(incoming: Plot, force = false): State {
    return this.locked(() => {
      const { plot } = this.readDraft();
      if (plot.bars.length && !force) throw new StoreError('The draft already has bars. Use --force to replace it.');
      this.write(importPlot(plot, incoming));
      return this.state();
    });
  }

  /** Fixes the draft as a version, and says what is to be made of it. */
  handOff(quality: Quality = 'final', revision?: string): State {
    return this.locked(() => {
      const current = this.readDraft();
      if (revision !== undefined && current.revision !== revision) throw new StaleError('The plot changed in the meantime.');
      const pending = this.pending();
      if (pending !== null) throw new StoreError(`The AI is still working on v${pending}.`);
      const plot: Plot = { ...current.plot, quality };
      if (!plot.bars.length && !plot.instructions.length) throw new StoreError('The plot is empty.');
      this.commit(plot, `plot v${plot.version}: hand over to the AI`, handedTag(plot.version));
      this.write({ ...plot, version: plot.version + 1 });
      mkdirSync(join(this.dir, '.plot'), { recursive: true });
      rmSync(this.receipt, { force: true });
      writeFileSync(this.signal, String(plot.version));
      return this.state();
    });
  }

  /** Takes the version back from the AI. The edits made since then stay in the draft. */
  recall(): State {
    return this.locked(() => {
      const pending = this.pending();
      if (pending === null) throw new StoreError('Nothing is waiting for the AI.');
      this.git.deleteTag(handedTag(pending));
      this.write({ ...this.readDraft().plot, version: pending });
      rmSync(this.signal, { force: true });
      rmSync(this.receipt, { force: true });
      return this.state();
    });
  }

  finish(report: Report): State {
    return this.locked(() => {
      const pending = this.pending();
      if (pending === null) throw new StoreError('No version is waiting for a result. It may have been taken back.');
      const handed = this.readVersion(handedTag(pending));
      const video = report.video && relative(this.dir, this.media(report.video)).split(sep).join('/');
      const checked = { ...report, ...(video && { video }) };
      try {
        checkReport(handed, checked);
      } catch (error) {
        if (error instanceof ReportError) throw new StoreError(error.message);
        throw error;
      }
      const { plot: draft } = this.readDraft();
      const merged = PlotSchema.parse(mergeResult(handed, draft, checked));
      this.commit(PlotSchema.parse(resultPlot(handed, checked)), `plot v${pending}: ${video ? 'video' : 'plot'} from the AI`, resultTag(pending));
      this.write(merged);
      rmSync(this.signal, { force: true });
      rmSync(this.receipt, { force: true });
      return this.state();
    });
  }

  /** Resolves a path to a real file, refusing anything outside the project folder. */
  media(path: string): string {
    const full = resolve(this.dir, path);
    if (!existsSync(full) || !statSync(full).isFile()) throw new StoreError(`No such file: ${path}`);
    const inside = relative(realpathSync(this.dir), realpathSync(full));
    if (inside.startsWith('..') || isAbsolute(inside)) throw new StoreError(`${path} is outside the project folder.`);
    return full;
  }

  private handed(version: number): string {
    if (!this.versions().handed.includes(version)) throw new StoreError(`v${version} was never handed over.`);
    return handedTag(version);
  }

  private versions(): { handed: number[]; finished: number[] } {
    const handed: number[] = [];
    const finished: number[] = [];
    for (const tag of this.git.tags('plot')) {
      const match = /^v(\d+)(-result)?$/.exec(tag);
      if (match) (match[2] ? finished : handed).push(Number(match[1]));
    }
    const ascending = (a: number, b: number) => a - b;
    return { handed: handed.sort(ascending), finished: finished.sort(ascending) };
  }

  private readFinished(version: number): Plot {
    const plot = this.finished.get(version) ?? this.readVersion(resultTag(version));
    this.finished.set(version, plot);
    return plot;
  }

  private readVersion(tag: string): Plot {
    return parsePlot(this.git.read(tag, FILE), tag);
  }

  private readDraft(): { plot: Plot; revision: string } {
    const json = readFileSync(this.file, 'utf8');
    return { plot: parsePlot(json, FILE), revision: createHash('sha1').update(json).digest('hex') };
  }

  private write(plot: Plot): void {
    const temporary = `${this.file}.tmp`;
    writeFileSync(temporary, serialize(plot));
    renameSync(temporary, this.file);
  }

  private commit(plot: Plot, message: string, tag: string): void {
    const ignore = join(this.dir, '.gitignore');
    const files: Record<string, string> = { [FILE]: serialize(plot) };
    if (existsSync(ignore)) files['.gitignore'] = readFileSync(ignore, 'utf8');
    this.git.commit(files, message, tag);
  }

  /** One writer at a time, across the server and the command line. */
  private locked<T>(action: () => T): T {
    mkdirSync(join(this.dir, '.plot'), { recursive: true });
    const path = join(this.dir, '.plot', 'lock');
    const deadline = Date.now() + 10_000;
    for (;;) {
      try {
        closeSync(openSync(path, 'wx'));
        break;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code !== 'EEXIST' && code !== 'EPERM') throw error;
        const age = Date.now() - (statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
        if (age > 30_000) rmSync(path, { force: true });
        else if (Date.now() > deadline) throw new StoreError(`The project is locked by another process (${path}).`);
        else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
      }
    }
    try {
      return action();
    } finally {
      rmSync(path, { force: true });
    }
  }
}
