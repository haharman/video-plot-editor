import { newId, type Bar, type HistoryEntry, type Instruction, type Plot, type Report } from './schema.ts';
import { fitFades, POINT_SPAN, settleLanes } from './timeline.ts';

const MERGED_FIELDS = ['type', 'text', 'start', 'duration', 'lane', 'in', 'out'] as const;
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export class ReportError extends Error {}

/** Refuses reports that would silently drop work or break a lock. */
export function checkReport(handed: Plot, report: Report): void {
  if (report.version !== handed.version) {
    throw new ReportError(`The report is for v${report.version}, but v${handed.version} was handed over.`);
  }
  const open = new Set([handed, ...handed.bars].flatMap((owner) => owner.instructions.map((item) => item.id)));
  const answered = new Set<string>();
  for (const { id } of report.responses) {
    if (!open.has(id)) throw new ReportError(`Unknown instruction "${id}".`);
    if (answered.has(id)) throw new ReportError(`Instruction "${id}" is answered twice.`);
    answered.add(id);
  }
  const missing = [...open].filter((id) => !answered.has(id));
  if (missing.length) {
    throw new ReportError(`No response for: ${missing.join(', ')}. Use status "blocked" for what could not be done.`);
  }
  if (!report.plot) return;
  const edited = new Map(report.plot.bars.map((bar) => [bar.id, bar]));
  for (const bar of handed.bars.filter((b) => b.locked)) {
    const now = edited.get(bar.id);
    if (!now || MERGED_FIELDS.some((field) => field !== 'lane' && !same(bar[field], now[field]))) {
      throw new ReportError(`Bar "${bar.id}" is locked and must not be changed.`);
    }
  }
}

interface Owner {
  instructions: Instruction[];
  history: HistoryEntry[];
}

/** Moves answered instructions of one owner (the plot or a bar) into its history. */
function answer(handed: Owner, current: Owner, report: Report): Owner {
  const responses = new Map(report.responses.map((response) => [response.id, response]));
  const history = [...current.history];
  let instructions = current.instructions;
  for (const asked of handed.instructions) {
    const response = responses.get(asked.id);
    if (!response) continue;
    const now = instructions.find((item) => item.id === asked.id);
    if (response.status === 'blocked') {
      const blocked = { version: report.version, reason: response.response };
      instructions = instructions.map((item) => (item.id === asked.id ? { ...item, blocked } : item));
      continue;
    }
    history.push({ id: asked.id, kind: 'instruction', text: asked.text, response: response.response, version: report.version });
    // Reworded while the AI was working: the new wording is a new request.
    instructions = instructions.flatMap((item) => {
      if (item.id !== asked.id) return [item];
      return now && now.text !== asked.text ? [{ id: newId('i'), text: now.text }] : [];
    });
  }
  return { instructions, history };
}

/** The plot the finished video was made from: the handed version plus the AI's own edits. */
export function resultPlot(handed: Plot, report: Report): Plot {
  const original = new Map(handed.bars.map((bar) => [bar.id, bar]));
  const bars = (report.plot?.bars ?? handed.bars).map((bar): Bar => {
    const before = original.get(bar.id);
    if (!before) return { ...bar, locked: false, instructions: [], history: [] };
    return { ...bar, locked: before.locked, ...answer(before, before, report) };
  });
  return {
    ...handed,
    ...answer(handed, handed, report),
    bars,
    renders: [
      ...handed.renders.filter((render) => render.version !== report.version),
      { version: report.version, video: report.video, note: report.note, quality: handed.quality },
    ],
  };
}

/** Three-way merge by bar and field. Where both sides edited, the human's edit wins and the AI's is kept as a proposal. */
export function mergeResult(handed: Plot, draft: Plot, report: Report): Plot {
  const result = resultPlot(handed, report);
  const before = new Map(handed.bars.map((bar) => [bar.id, bar]));
  const theirs = new Map(result.bars.map((bar) => [bar.id, bar]));
  const touched = new Set<string>();

  const bars = draft.bars.flatMap((ours): Bar[] => {
    const base = before.get(ours.id);
    if (!base) return [ours];
    const answered = { ...ours, ...answer(base, ours, report) };
    const ai = theirs.get(ours.id);
    const humanEdited = ours.locked || MERGED_FIELDS.some((field) => !same(base[field], ours[field]));
    if (!ai) {
      if (!humanEdited && same(base.instructions, ours.instructions)) return [];
      answered.history.push(proposal(report.version, 'delete this bar'));
      return [answered];
    }
    const merged: Bar = { ...answered };
    const rejected: string[] = [];
    for (const field of MERGED_FIELDS) {
      if (same(base[field], ai[field]) || same(ours[field], ai[field])) continue;
      if (!ours.locked && same(base[field], ours[field])) {
        Object.assign(merged, { [field]: ai[field] });
        touched.add(ours.id);
      } else if (field !== 'lane') {
        rejected.push(`${field}: ${JSON.stringify(ai[field])}`);
      }
    }
    if (rejected.length) merged.history = [...merged.history, proposal(report.version, rejected.join(', '))];
    return [fitFades(merged)];
  });

  const taken = new Set(draft.bars.map((bar) => bar.id));
  for (const bar of result.bars) {
    if (before.has(bar.id)) continue;
    const id = taken.has(bar.id) ? newId('b', taken) : bar.id;
    taken.add(id);
    touched.add(id);
    bars.push({ ...bar, id });
  }

  return {
    ...draft,
    ...answer(handed, draft, report),
    bars: settleLanes(bars, touched, POINT_SPAN),
    renders: result.renders,
  };
}

const proposal = (version: number, text: string): HistoryEntry => ({
  id: newId('i'),
  kind: 'proposal',
  text,
  response: '',
  version,
});

/** Replays unsaved local edits on top of a plot that changed elsewhere. Local edits win. */
export function rebase(base: Plot, ours: Plot, theirs: Plot): Plot {
  const pick = <T extends object>(b: T, o: T, t: T): T => {
    const next = { ...t };
    for (const key of Object.keys(o) as (keyof T)[]) if (!same(b[key], o[key])) next[key] = o[key];
    return next;
  };
  const before = new Map(base.bars.map((bar) => [bar.id, bar]));
  const local = new Map(ours.bars.map((bar) => [bar.id, bar]));
  const remoteIds = new Set(theirs.bars.map((bar) => bar.id));
  const bars = theirs.bars.flatMap((bar) => {
    const b = before.get(bar.id);
    const o = local.get(bar.id);
    if (b && !o) return [];
    return [b && o ? fitFades(pick(b, o, bar)) : bar];
  });
  for (const bar of ours.bars) {
    const b = before.get(bar.id);
    if (!remoteIds.has(bar.id) && (!b || !same(b, bar))) bars.push(bar);
  }
  // An instruction answered in the meantime must not come back as open.
  const answered = new Set([theirs, ...theirs.bars].flatMap((owner) => owner.history.map((entry) => entry.id)));
  const open = <T extends Owner>(owner: T): T =>
    owner.instructions.some((item) => answered.has(item.id))
      ? { ...owner, instructions: owner.instructions.filter((item) => !answered.has(item.id)) }
      : owner;
  // Version and renders belong to the project, never to an unsaved edit.
  return { ...open(pick(base, ours, theirs)), bars: bars.map(open), version: theirs.version, renders: theirs.renders, quality: theirs.quality };
}

/** Brings outside JSON in as the draft. The project keeps its own version number and videos. */
export const importPlot = (current: Plot, incoming: Plot): Plot => ({
  ...incoming,
  version: current.version,
  renders: current.renders,
  quality: current.quality,
  bars: settleLanes(incoming.bars, incoming.bars.map((bar) => bar.id), POINT_SPAN),
});
