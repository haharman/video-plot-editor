import { importPlot, rebase } from '../core/merge.ts';
import { newestVideo, newId, type Bar, type BarType, type Plot, type Quality } from '../core/schema.ts';
import { duplicateBars, insertBars, POINT_SPAN, settleLanes, usualLength } from '../core/timeline.ts';
import type { AiStatus } from '../core/status.ts';
import { StaleSave, type Backend, type RemoteState } from './backend.ts';

export interface EditorState {
  ready: boolean;
  draft: Plot;
  /** The version the AI is working on, and the plot it got. */
  pending: number | null;
  pendingPlot: Plot | null;
  /** The newest version from the AI. Changes are shown against it. */
  base: Plot | null;
  /** The newest version with a video. Older than `base` when only the plot was revised since. */
  filmed: Plot | null;
  /** A past version being looked at. null: the draft. */
  viewing: Plot | null;
  /** The version on screen was opened by itself, because the AI is rewriting its plot. */
  held: boolean;
  /** The version the AI was working on when the draft was edited, until the human has taken note of it. */
  apart: number | null;
  /** The version that just arrived, until its release notes have been seen. */
  arrived: number | null;
  selection: string[];
  /** Bars that were copied or cut, to be pasted. */
  copied: Bar[];
  canUndo: boolean;
  canRedo: boolean;
  error: string | null;
  /** The draft differs from the file. */
  unsaved: boolean;
  ai: AiStatus;
}

const EMPTY: Plot = {
  schemaVersion: 1, title: '', version: 1, fps: 30, width: 1920, height: 1080, draftSize: 540, minLength: 0, maxLength: 0,
  font: '', colors: '', rules: '', questions: [], bars: [], instructions: [], history: [], renders: [],
};
const SAVE_DELAY = 300;
const MERGE_WINDOW = 1000;

/** Whether the draft is still what was handed over. */
const sameContent = (handed: Plot, draft: Plot) => JSON.stringify(handed.bars) === JSON.stringify(draft.bars) && JSON.stringify(handed.instructions) === JSON.stringify(draft.instructions);

/** Holds the draft, saves it, and folds in what happens elsewhere. */
export class Editor {
  state: EditorState = {
    ready: false, draft: EMPTY, pending: null, pendingPlot: null, base: null, filmed: null, viewing: null, held: false, apart: null, arrived: null,
    selection: [], copied: [], canUndo: false, canRedo: false, error: null, unsaved: false, ai: { waiting: false, handed: null, read: null, active: null, watched: null, command: '', dir: '' },
  };
  readonly backend: Backend;
  private readonly listeners = new Set<() => void>();
  /** The plot as last confirmed by the backend. */
  private saved = EMPTY;
  private revision = '';
  private undoStack: Plot[] = [];
  private redoStack: Plot[] = [];
  private lastEdit = { key: '', at: 0 };
  private timer: ReturnType<typeof setTimeout> | undefined;
  private autosave = true;
  /** The version for which the human was told that edits go into the next one. */
  private told = 0;
  private readonly handedOver = new Map<number, Plot>();
  /** Backend calls run one after another. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(backend: Backend) {
    this.backend = backend;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getState = (): EditorState => this.state;

  /** What is on screen: the draft, or the past version being looked at. */
  get shown(): Plot {
    return this.state.viewing ?? this.state.draft;
  }

  start(): () => void {
    const refresh = () => void this.enqueue(async () => this.receive(await this.backend.load()));
    refresh();
    const stop = this.backend.subscribe(refresh, (ai) => this.set({ ai }));
    return () => {
      stop();
      clearTimeout(this.timer);
    };
  }

  /** Edits the draft. Edits sharing a `key` in quick succession are undone together. */
  edit(change: (plot: Plot) => Plot, key = ''): void {
    if (this.state.viewing) return;
    const { draft } = this.state;
    const next = change(draft);
    if (next === draft) return;
    const now = Date.now();
    if (!key || key !== this.lastEdit.key || now - this.lastEdit.at > MERGE_WINDOW) {
      this.undoStack = [...this.undoStack.slice(-199), draft];
    }
    this.lastEdit = { key, at: now };
    this.redoStack = [];
    this.replace(next);
    const { pending } = this.state;
    if (pending !== null && pending !== this.told) {
      this.told = pending;
      this.set({ apart: pending });
    }
  }

  /** The human knows that the AI works on another version than the one being edited. */
  dismiss = (): void => this.set({ apart: null });

  /** Changes bars by id. Locked bars stay as they are. */
  editBars(ids: string[], change: (bar: Bar) => Bar, key?: string): void {
    this.edit((plot) => {
      let touched = false;
      const bars = plot.bars.map((bar) => {
        if (!ids.includes(bar.id) || bar.locked) return bar;
        touched = true;
        return change(bar);
      });
      return touched ? { ...plot, bars } : plot;
    }, key);
  }

  setLocked(ids: string[], locked: boolean): void {
    this.edit((plot) => ({ ...plot, bars: plot.bars.map((bar) => (ids.includes(bar.id) ? { ...bar, locked } : bar)) }));
  }

  addBar(type: BarType, start: number, lane: number, text: string, duration = usualLength(this.state.draft.bars, type)): void {
    const id = newId('b', this.state.draft.bars.map((bar) => bar.id));
    const bar: Bar = {
      id, type, start, lane, text, material: '', duration, locked: false,
      in: { duration: 0, instruction: '' }, out: { duration: 0, instruction: '' }, instructions: [], history: [],
    };
    this.edit((plot) => ({ ...plot, bars: settleLanes([...plot.bars, bar], [id], POINT_SPAN) }));
    this.select([id]);
  }

  removeBars(ids: string[]): void {
    this.edit((plot) => {
      const left = plot.bars.filter((bar) => !ids.includes(bar.id) || bar.locked);
      return left.length === plot.bars.length ? plot : { ...plot, bars: settleLanes(left, []) };
    });
    this.select([]);
  }

  /** Puts copies of the bars right after them and selects those. With `push`, what follows makes room. */
  duplicate(ids: string[], push = false): void {
    this.add(this.state.draft.bars.filter((bar) => ids.includes(bar.id)), (bars, copies) => duplicateBars(bars, ids, copies, push));
  }

  /** Also takes bars out of a past version. */
  copy(ids: string[]): void {
    const copied = this.shown.bars.filter((bar) => ids.includes(bar.id));
    if (copied.length) this.set({ copied });
  }

  cut(ids: string[]): void {
    if (this.state.viewing) return;
    const free = this.state.draft.bars.filter((bar) => ids.includes(bar.id) && !bar.locked).map((bar) => bar.id);
    if (!free.length) return;
    this.copy(free);
    this.removeBars(free);
  }

  paste(at: number): void {
    this.add(this.state.copied, (bars, copies) => insertBars(bars, copies, at));
  }

  /** Adds unlocked copies with nothing behind them, and selects them. Open instructions hold for a copy, too. */
  private add(originals: Bar[], place: (bars: Bar[], copies: Bar[]) => Bar[]): void {
    if (this.state.viewing || !originals.length) return;
    const taken = this.state.draft.bars.map((bar) => bar.id);
    const copies = originals.map((bar): Bar => {
      const id = newId('b', taken);
      taken.push(id);
      return { ...bar, id, locked: false, instructions: bar.instructions.map((item) => ({ ...item, id: newId('i') })), history: [] };
    });
    this.edit((plot) => ({ ...plot, bars: place(plot.bars, copies) }));
    this.select(copies.map((bar) => bar.id));
  }

  /** Replaces the draft's content, as one undoable edit. */
  import(incoming: Plot): void {
    this.edit((plot) => importPlot(plot, incoming));
    this.select([]);
  }

  /** Gives the draft the content of an earlier version, as one undoable edit. The number, the name and the versions in between stay. */
  rewind(earlier: Plot): void {
    this.import({ ...earlier, title: this.state.draft.title });
  }

  undo = (): void => this.travel('undoStack', 'redoStack');
  redo = (): void => this.travel('redoStack', 'undoStack');

  select(selection: string[]): void {
    this.set({ selection });
  }

  async view(version: number | null): Promise<void> {
    try {
      this.set({ viewing: version === null ? null : await this.backend.version(version), held: false, error: null });
    } catch (error) {
      this.set({ error: (error as Error).message });
    }
  }

  /** The release notes of the version that arrived are on screen. */
  seen = (): void => this.set({ arrived: null });

  /** A version as the AI got it. null if that cannot be read. */
  async handed(version: number): Promise<Plot | null> {
    try {
      // What was handed over stays as it is, so once is enough.
      const plot = this.handedOver.get(version) ?? await this.backend.handed(version);
      this.handedOver.set(version, plot);
      return plot;
    } catch (error) {
      this.set({ error: (error as Error).message });
      return null;
    }
  }

  /** What is handed over is always saved first, also without autosave. */
  handOff = async (quality: Quality): Promise<void> => {
    this.save();
    await this.enqueue(async () => this.receive(await this.backend.handOff(this.revision, quality)));
  };
  recall = async (): Promise<void> => {
    if (this.autosave) this.save();
    await this.enqueue(async () => this.receive(await this.backend.recall()));
  };

  /** Switching it on saves what is still open. */
  setAutosave(on: boolean): void {
    this.autosave = on;
    if (on) this.save();
    else clearTimeout(this.timer);
  }

  private travel(from: 'undoStack' | 'redoStack', to: 'undoStack' | 'redoStack'): void {
    const plot = this[from].at(-1);
    if (!plot || this.state.viewing) return;
    this[from] = this[from].slice(0, -1);
    this[to] = [...this[to], this.state.draft];
    this.lastEdit = { key: '', at: 0 };
    // Version and videos are the project's, whatever the snapshot says.
    this.replace({ ...plot, version: this.state.draft.version, renders: this.state.draft.renders, quality: this.state.draft.quality });
  }

  private replace(draft: Plot): void {
    this.set({ draft });
    clearTimeout(this.timer);
    if (this.autosave) this.timer = setTimeout(this.save, SAVE_DELAY);
  }

  save = (): void => {
    clearTimeout(this.timer);
    void this.enqueue(async () => {
      for (let attempt = 0; this.state.draft !== this.saved && attempt < 5; attempt++) {
        const sent = this.state.draft;
        try {
          const remote = await this.backend.save(sent, this.revision);
          this.revision = remote.revision;
          this.saved = sent;
          this.set({ error: null });
        } catch (error) {
          if (!(error instanceof StaleSave)) throw error;
          await this.receive(await this.backend.load());
        }
      }
    });
  };

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = this.queue.then(task).catch((error: unknown) => this.set({ error: (error as Error).message }));
    this.queue = run;
    return run;
  }

  private async receive(remote: RemoteState): Promise<void> {
    if (remote.revision !== this.revision) {
      const { draft } = this.state;
      const dirty = draft !== this.saved;
      const base = this.saved;
      const next = dirty ? rebase(base, draft, remote.plot) : remote.plot;
      // Older snapshots know nothing of what just arrived; going back to them must not drop it.
      this.undoStack = this.undoStack.map((plot) => rebase(base, plot, remote.plot));
      this.redoStack = this.redoStack.map((plot) => rebase(base, plot, remote.plot));
      this.saved = remote.plot;
      this.revision = remote.revision;
      const alive = new Set(next.bars.map((bar) => bar.id));
      this.set({ draft: next, selection: this.state.selection.filter((id) => alive.has(id)) });
      if (dirty) this.replace(next);
    }
    const newest = Math.max(0, ...remote.plot.renders.map((render) => render.version));
    const [base, filmed, pendingPlot] = await Promise.all([
      this.finished(newest),
      this.finished(newestVideo(remote.plot)?.version ?? 0),
      remote.pending === null ? null : this.backend.version(remote.pending),
    ]);
    const arrived = this.state.ready && base !== null && base.version > (this.state.base?.version ?? 0);
    let { viewing, held, apart } = this.state;
    if (held && viewing?.version !== remote.pending) [viewing, held] = [null, false];
    if (apart !== remote.pending) apart = null;
    // The version on screen may have got its video just now, or been taken back.
    if (viewing && viewing.version === base?.version) viewing = base;
    else if (viewing && viewing.version >= remote.plot.version) viewing = null;
    // The AI rewrites the whole plot, so edits made meanwhile would meet its own. They wait, unless there are some already.
    const handedNow = remote.pending !== null && remote.pending !== this.state.pending;
    if (handedNow && !viewing && pendingPlot?.quality === 'plot' && sameContent(pendingPlot, this.state.draft)) [viewing, held] = [pendingPlot, true];
    this.set({ ready: true, pending: remote.pending, base, filmed, pendingPlot, viewing, held, apart, error: null, ...(arrived && { arrived: base.version }) });
  }

  /** A finished version never changes, so one already here is not loaded again. 0: none. */
  private finished(version: number): Plot | null | Promise<Plot> {
    const { base, filmed } = this.state;
    return version === 0 ? null : [base, filmed].find((plot) => plot?.version === version) ?? this.backend.version(version);
  }

  private set(change: Partial<EditorState>): void {
    this.state = { ...this.state, ...change, canUndo: this.undoStack.length > 0, canRedo: this.redoStack.length > 0 };
    this.state.unsaved = this.state.draft !== this.saved;
    this.listeners.forEach((listener) => listener());
  }
}
