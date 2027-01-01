import { diffPlots, type FieldChange } from './diff.ts';
import { roundTime, type Bar, type HistoryEntry, type Plot } from './schema.ts';
import { endOf, totalDuration } from './timeline.ts';

/** One thing to know about a new version. */
export interface Note {
  key: string;
  /** `later`: still open, to be done once a video is made. */
  kind: 'done' | 'later' | 'blocked' | 'added' | 'removed' | 'changed' | 'moved' | 'proposal';
  /** The bars it is about, as they are in the new video, or as they were for `removed`. Empty for the whole video. */
  bars: Bar[];
  /** What was asked for. */
  text: string;
  /** The AI's answer, or why it could not be done. */
  reply: string;
  changes: FieldChange[];
  /** Set for `moved`: how far the bars went together, in seconds. */
  delta?: number;
}

export interface ReleaseNotes {
  /** What came of each instruction, with what could not be done first. */
  answers: Note[];
  /** What the AI changed without being asked, in time order. */
  changes: Note[];
  /** The AI's edits that lost to a later edit by the human, and can still be adopted. */
  proposals: Note[];
}

/**
 * What the AI made of a version. `handed` is the plot as it got it, so what the human changed is not in here.
 * `draft` is where the AI's lost edits are kept.
 */
export function releaseNotes(handed: Plot | null, after: Plot, draft: Plot): ReleaseNotes {
  const { version } = after;
  const now = new Map(after.bars.map((bar) => [bar.id, bar]));
  const note = (key: string, kind: Note['kind'], bars: Bar[], more: Partial<Note> = {}): Note => ({ key, kind, bars, text: '', reply: '', changes: [], ...more });
  const byStart = (a: Bar, b: Bar) => a.start - b.start;

  const owners: [Plot | Bar, Bar[]][] = [[after, []], ...[...after.bars].sort(byStart).map((bar): [Bar, Bar[]] => [bar, [bar]])];
  const blocked = owners.flatMap(([owner, bars]) => owner.instructions.flatMap((item) =>
    item.blocked?.version === version ? [note(item.id, 'blocked', bars, { text: item.text, reply: item.blocked.reason })] : []));
  const later = after.quality !== 'plot' ? [] : owners.flatMap(([owner, bars]) => owner.instructions
    .filter((item) => item.blocked?.version !== version)
    .map((item) => note(item.id, 'later', bars, { text: item.text || item.again?.text || '' })));
  const done = owners.flatMap(([owner, bars]) => owner.history
    .filter((entry) => entry.version === version && entry.kind === 'instruction')
    .map((entry) => note(entry.id, 'done', bars, { text: entry.text, reply: entry.response })));

  const changes: Note[] = [];
  if (handed) {
    const diff = diffPlots(handed, after);
    for (const { bar, changes: fields } of diff.changed) {
      // What changed on a bar belongs to the answer about it, if there is one.
      const answer = done.find((item) => item.bars[0]?.id === bar.id);
      if (answer) answer.changes = fields;
      else changes.push(note(bar.id, 'changed', [bar], { changes: fields }));
    }
    diff.added.forEach((bar) => changes.push(note(bar.id, 'added', [bar])));
    diff.removed.forEach((bar) => changes.push(note(bar.id, 'removed', [bar])));
    diff.shifts.forEach(({ ids, delta }, i) => changes.push(note(`shift${i}`, 'moved', ids.map((id) => now.get(id)!).sort(byStart), { delta })));
    changes.sort((a, b) => byStart(a.bars[0]!, b.bars[0]!));
    if (diff.settings.length) changes.unshift(note('settings', 'changed', [], { changes: diff.settings }));
  }

  const proposals = draft.bars.flatMap((bar) => bar.history
    .filter((entry) => entry.version === version && canAdopt(entry))
    .map((entry) => note(entry.id, 'proposal', [now.get(bar.id) ?? bar], { changes: patchChanges(bar, entry.patch) })));
  return { answers: [...blocked, ...later, ...done], changes, proposals };
}

export const canAdopt = (entry: HistoryEntry): boolean => entry.patch !== undefined || entry.remove === true;

/** What an AI edit would change on a bar. */
export function patchChanges(bar: Bar, patch: HistoryEntry['patch'] = {}): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const field of ['type', 'text', 'material', 'start', 'duration'] as const) {
    if (patch[field] !== undefined) changes.push({ field, before: bar[field], after: patch[field] });
  }
  for (const side of ['in', 'out'] as const) {
    for (const field of ['duration', 'instruction'] as const) {
      const next = patch[side]?.[field];
      if (next !== undefined && next !== bar[side][field]) changes.push({ field: `${side}.${field}`, before: bar[side][field], after: next });
    }
  }
  return changes;
}

export interface Range { from: number; to: number }

/** Shorter than this, a loop is a flicker. */
const SHORTEST = 2;

/** The part of a video to watch for some bars, for a moment, or, with neither, all of it. */
export function rangeOf(plot: Plot, bars: Bar[], at?: number): Range {
  const total = totalDuration(plot.bars);
  if (!bars.length && at === undefined) return { from: 0, to: total };
  const from = at ?? Math.min(...bars.map((bar) => bar.start));
  const to = at ?? Math.max(...bars.map(endOf));
  const missing = Math.max(0, SHORTEST - (to - from)) / 2;
  // Kept inside the video, and as long as possible there.
  const start = Math.max(0, Math.min(from - missing, total - SHORTEST));
  return { from: roundTime(start), to: roundTime(Math.min(total, Math.max(to + missing, start + SHORTEST))) };
}
