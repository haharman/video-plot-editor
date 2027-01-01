import { newId, type Bar, type HistoryEntry, type Instruction, type Plot, type Question, type Report } from './schema.ts';
import { fitFades, POINT_SPAN, settleLanes } from './timeline.ts';

const MERGED_FIELDS = ['type', 'text', 'material', 'start', 'duration', 'lane', 'in', 'out'] as const;
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export class ReportError extends Error {}

/** Refuses reports that would silently drop work or break a lock. */
export function checkReport(handed: Plot, report: Report): void {
  if (report.version !== handed.version) {
    throw new ReportError(`The report is for v${report.version}, but v${handed.version} was handed over.`);
  }
  const plotOnly = handed.quality === 'plot';
  if (plotOnly && report.video) throw new ReportError(`Only the plot of v${handed.version} is asked for. Leave out the video.`);
  if (plotOnly && !report.plot) throw new ReportError(`The revised plot of v${handed.version} is missing. Add it with --plot <file>.`);
  if (!plotOnly && !report.video) throw new ReportError('The report has no video.');
  const open = new Set([handed, ...handed.bars].flatMap((owner) => owner.instructions.map((item) => item.id)));
  const answered = new Set<string>();
  for (const { id, status } of report.responses) {
    if (status === 'later' && !plotOnly) throw new ReportError(`"${id}": "later" is only for versions without a video. Use "blocked".`);
    if (!open.has(id)) throw new ReportError(`Unknown instruction "${id}".`);
    if (answered.has(id)) throw new ReportError(`Instruction "${id}" is answered twice.`);
    answered.add(id);
  }
  const missing = [...open].filter((id) => !answered.has(id));
  if (missing.length) {
    throw new ReportError(`No response for: ${missing.join(', ')}. Use status "blocked" for what could not be done.`);
  }
  const bars = new Set((report.plot ?? handed).bars.map((bar) => bar.id));
  for (const { bar } of report.questions) {
    if (bar !== undefined && !bars.has(bar)) throw new ReportError(`A question is about the unknown bar "${bar}".`);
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
    if (!response || response.status === 'later') continue;
    const now = instructions.find((item) => item.id === asked.id);
    if (response.status === 'blocked') {
      const blocked = { version: report.version, reason: response.response };
      instructions = instructions.map((item) => (item.id === asked.id ? { ...item, blocked } : item));
      continue;
    }
    history.push({ id: asked.id, kind: 'instruction', text: asked.text || asked.again?.text || '', response: response.response, version: report.version });
    // Reworded while the AI was working: the new wording is a new request.
    instructions = instructions.flatMap((item) => {
      if (item.id !== asked.id) return [item];
      return now && now.text !== asked.text ? [{ id: newId('i'), text: now.text, ...(now.again && { again: now.again }) }] : [];
    });
  }
  return { instructions, history };
}

/** Answers the AI has worked from go to the history of what they were about, and its new questions come in. */
function settleQuestions(handed: Plot, plot: Plot, report: Report, renamed = new Map<string, string>()): Plot {
  const used = new Map(handed.questions.map((question) => [question.id, question.answer]));
  // Answered differently in the meantime: that answer is for the next version.
  const isSettled = ({ id, answer: given }: Question) => given !== undefined && used.get(id) === given;
  const settled = plot.questions.filter(isSettled);
  const bars = new Set(plot.bars.map((bar) => bar.id));
  const entries = (about: (question: Question) => boolean) =>
    settled.filter(about).map(({ id, text, answer: given = '' }): HistoryEntry => ({ id, kind: 'question', text, response: given, version: report.version }));
  const taken = new Set(plot.questions.map((question) => question.id));
  const asked = report.questions.map((question, i): Question => {
    const name = `q${report.version}_${i + 1}`;
    const bar = question.bar === undefined ? undefined : (renamed.get(question.bar) ?? question.bar);
    return { ...question, id: taken.has(name) ? newId('q', taken) : name, ...(bar && { bar }) };
  });
  return {
    ...plot,
    bars: plot.bars.map((bar) => ({ ...bar, history: [...bar.history, ...entries((question) => question.bar === bar.id)] })),
    history: [...plot.history, ...entries((question) => question.bar === undefined || !bars.has(question.bar))],
    questions: [...plot.questions.filter((question) => !isSettled(question)), ...asked],
  };
}

/** The plot as finished by the AI, which its video shows: the handed version plus the AI's own edits. */
export function resultPlot(handed: Plot, report: Report): Plot {
  const original = new Map(handed.bars.map((bar) => [bar.id, bar]));
  const bars = (report.plot?.bars ?? handed.bars).map((bar): Bar => {
    const before = original.get(bar.id);
    if (!before) return { ...bar, locked: false, instructions: [], history: [] };
    return { ...bar, locked: before.locked, ...answer(before, before, report) };
  });
  return settleQuestions(handed, {
    ...handed,
    ...answer(handed, handed, report),
    bars,
    renders: [
      ...handed.renders.filter((render) => render.version !== report.version),
      { version: report.version, ...(report.video && { video: report.video }), note: report.note, quality: handed.quality },
    ],
  }, report);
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
      answered.history.push(proposal(report.version, 'delete this bar', { remove: true }));
      return [answered];
    }
    const merged: Bar = { ...answered };
    const rejected: string[] = [];
    const patch: HistoryEntry['patch'] = {};
    for (const field of MERGED_FIELDS) {
      if (same(base[field], ai[field]) || same(ours[field], ai[field])) continue;
      if (!ours.locked && same(base[field], ours[field])) {
        Object.assign(merged, { [field]: ai[field] });
        touched.add(ours.id);
      } else if (field !== 'lane') {
        rejected.push(`${field}: ${JSON.stringify(ai[field])}`);
        Object.assign(patch, { [field]: ai[field] });
      }
    }
    if (rejected.length) merged.history = [...merged.history, proposal(report.version, rejected.join(', '), { patch })];
    return [fitFades(merged)];
  });

  const taken = new Set(draft.bars.map((bar) => bar.id));
  const renamed = new Map<string, string>();
  for (const bar of result.bars) {
    if (before.has(bar.id)) continue;
    const id = taken.has(bar.id) ? newId('b', taken) : bar.id;
    taken.add(id);
    renamed.set(bar.id, id);
    touched.add(id);
    bars.push({ ...bar, id });
  }

  return settleQuestions(handed, {
    ...draft,
    ...answer(handed, draft, report),
    bars: settleLanes(bars, touched, POINT_SPAN),
    renders: result.renders,
  }, report, renamed);
}

const proposal = (version: number, text: string, edit: Pick<HistoryEntry, 'patch' | 'remove'>): HistoryEntry => ({
  id: newId('i'),
  kind: 'proposal',
  text,
  response: '',
  version,
  ...edit,
});

/** Puts a rejected AI edit in place after all. */
export function adopt(plot: Plot, barId: string, entry: HistoryEntry): Plot {
  if (entry.remove) return { ...plot, bars: settleLanes(plot.bars.filter((bar) => bar.id !== barId), []) };
  const bars = plot.bars.map((bar) =>
    bar.id === barId ? fitFades({ ...bar, ...entry.patch, history: bar.history.filter((item) => item.id !== entry.id) }) : bar);
  return { ...plot, bars: settleLanes(bars, [barId], POINT_SPAN) };
}

/** Their list, with what we added and without what we took out. */
function mergeList<T extends { id: string; version?: number }>(base: T[], ours: T[], theirs: T[]): T[] {
  const key = (item: T) => `${item.id}:${item.version}`;
  const keys = (list: T[]) => new Set(list.map(key));
  const [before, local, remote] = [keys(base), keys(ours), keys(theirs)];
  return [
    ...theirs.filter((item) => !before.has(key(item)) || local.has(key(item))),
    ...ours.filter((item) => !before.has(key(item)) && !remote.has(key(item))),
  ];
}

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
    return [b && o ? fitFades({ ...pick(b, o, bar), history: mergeList(b.history, o.history, bar.history) }) : bar];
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
  const answers = (plot: Plot) => new Map(plot.questions.map((question) => [question.id, question.answer]));
  const [asBefore, asOurs] = [answers(base), answers(ours)];
  const questions = mergeList(base.questions, ours.questions, theirs.questions).map((question): Question => {
    if (!asOurs.has(question.id) || asOurs.get(question.id) === asBefore.get(question.id)) return question;
    return { ...question, answer: asOurs.get(question.id) };
  });
  // Version and renders belong to the project, never to an unsaved edit.
  return { ...open(pick(base, ours, theirs)), bars: bars.map(open), questions, history: mergeList(base.history, ours.history, theirs.history), version: theirs.version, renders: theirs.renders, quality: theirs.quality };
}

/** Brings outside JSON in as the draft. The project keeps its own version number and videos. */
export const importPlot = (current: Plot, incoming: Plot): Plot => ({
  ...incoming,
  version: current.version,
  renders: current.renders,
  quality: current.quality,
  bars: settleLanes(incoming.bars, incoming.bars.map((bar) => bar.id), POINT_SPAN),
});
