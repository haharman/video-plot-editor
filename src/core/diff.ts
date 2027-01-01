import { frameFor } from './frame.ts';
import { roundTime, type Bar, type Instruction, type Plot, type Quality, type Question } from './schema.ts';
import { endOf } from './timeline.ts';

const BAR_FIELDS = ['text', 'material', 'start', 'duration'] as const;
const SETTING_FIELDS = ['title', 'fps', 'width', 'height', 'minLength', 'maxLength', 'font', 'colors', 'rules'] as const;
const RULE_FIELDS = ['font', 'colors', 'rules'] as const;

export interface FieldChange {
  field: string;
  before: string | number;
  after: string | number;
}

/** Bars that moved together, reported once so that one drag does not look like many edits. */
export interface Shift {
  ids: string[];
  delta: number;
  /** Set when the group is every surviving bar from this second (of the old version) onward. */
  from?: number;
}

export interface OpenInstruction {
  instruction: Instruction;
  scope: 'global' | 'bar' | 'range';
  bar?: Bar;
}

/** What is asked for, and the size to render at. */
export interface Target {
  quality: Quality;
  width: number;
  height: number;
}

export interface PlotDiff {
  /** null for a first version: there is nothing to compare with. */
  base: number | null;
  target: number;
  /** Only for versions handed over: until then it is not decided. `before` is the video compared with. */
  render?: Target & { before?: Target };
  settings: FieldChange[];
  added: Bar[];
  removed: Bar[];
  changed: { bar: Bar; changes: FieldChange[] }[];
  shifts: Shift[];
  instructions: OpenInstruction[];
  /** The AI's earlier questions, answered or not. */
  questions: { question: Question; bar?: Bar }[];
  /** What holds for every version, given in full each time. */
  rules: Record<(typeof RULE_FIELDS)[number], string>;
  unchanged: number;
  locked: string[];
}

function barChanges(before: Bar, after: Bar): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const field of BAR_FIELDS) {
    if (before[field] !== after[field]) changes.push({ field, before: before[field], after: after[field] });
  }
  for (const side of ['in', 'out'] as const) {
    for (const field of ['duration', 'instruction'] as const) {
      if (before[side][field] !== after[side][field]) {
        changes.push({ field: `${side}.${field}`, before: before[side][field], after: after[side][field] });
      }
    }
  }
  return changes;
}

export function openInstructions(plot: Plot): OpenInstruction[] {
  return [
    ...plot.instructions.map((instruction): OpenInstruction => ({ instruction, scope: 'global' })),
    ...[...plot.bars]
      .sort((a, b) => a.start - b.start)
      .flatMap((bar) =>
        bar.instructions.map(
          (instruction): OpenInstruction => ({ instruction, scope: bar.type === 'instruction' ? 'range' : 'bar', bar }),
        ),
      ),
  ];
}

const targetOf = (plot: Plot): Target => ({ quality: plot.quality ?? 'final', ...frameFor(plot, plot.quality) });

/** The difference of a version handed over, with the size asked for. */
export const diffHanded = (base: Plot | null, target: Plot): PlotDiff => ({
  ...diffPlots(base, target),
  render: { ...targetOf(target), ...(base && { before: targetOf(base) }) },
});

/** Facts only. What has to be re-shot or re-cut is for the AI to decide. */
export function diffPlots(base: Plot | null, target: Plot): PlotDiff {
  // Instruction bars are requests, not content: they are listed under `instructions`.
  const content = (plot: Plot | null) => (plot?.bars ?? []).filter((bar) => bar.type !== 'instruction');
  const before = new Map(content(base).map((bar) => [bar.id, bar]));
  const after = content(target);
  const afterIds = new Set(after.map((bar) => bar.id));

  const added = after.filter((bar) => !before.has(bar.id));
  const removed = [...before.values()].filter((bar) => !afterIds.has(bar.id));
  const survivors = after.flatMap((bar) => {
    const old = before.get(bar.id);
    return old ? [{ old, bar, changes: barChanges(old, bar) }] : [];
  });

  const byDelta = new Map<number, typeof survivors>();
  for (const item of survivors) {
    const delta = roundTime(item.bar.start - item.old.start);
    if (delta !== 0) byDelta.set(delta, [...(byDelta.get(delta) ?? []), item]);
  }
  const shifts: Shift[] = [];
  const grouped = new Set<string>();
  for (const [delta, items] of byDelta) {
    if (items.length < 2) continue;
    const from = Math.min(...items.map((item) => item.old.start));
    const isTail = survivors.filter((item) => item.old.start >= from).length === items.length;
    shifts.push({ ids: items.map((item) => item.bar.id), delta, ...(isTail ? { from } : {}) });
    for (const item of items) grouped.add(item.bar.id);
  }

  const changed = survivors.flatMap(({ bar, changes }) => {
    const own = grouped.has(bar.id) ? changes.filter((change) => change.field !== 'start') : changes;
    return own.length ? [{ bar, changes: own }] : [];
  });

  return {
    base: base?.version ?? null,
    target: target.version,
    settings: base
      ? SETTING_FIELDS.filter((field) => base[field] !== target[field]).map((field) => ({
          field,
          before: base[field],
          after: target[field],
        }))
      : [],
    added,
    removed,
    changed,
    shifts,
    instructions: openInstructions(target),
    questions: target.questions.map((question) => {
      const bar = target.bars.find((item) => item.id === question.bar);
      return { question, ...(bar && { bar }) };
    }),
    rules: { font: target.font, colors: target.colors, rules: target.rules },
    unchanged: survivors.filter((item) => item.changes.length === 0).length,
    locked: target.bars.filter((bar) => bar.locked).map((bar) => bar.id),
  };
}

export const hasContentChanges = (diff: PlotDiff): boolean =>
  diff.settings.length + diff.added.length + diff.removed.length + diff.changed.length + diff.shifts.length > 0;

export type Lang = 'en' | 'ja';

const WORDS = {
  en: {
    first: 'first version: nothing to compare with, read the whole plot',
    render: 'Render', plot: 'nothing, only revise the plot', draft: 'draft', final: 'final',
    changes: 'Changes', instructions: 'Instructions', none: 'none',
    video: 'video', subtitle: 'subtitle', audio: 'audio', instruction: 'instruction',
    answers: 'Answers to your questions', open: 'Not answered (keep to what you assumed)', assumed: 'you assumed',
    rules: 'Rules (for every version)', again: 'again', answered: 'answered', material: 'material',
    added: 'added', removed: 'removed', global: 'whole video', blocked: 'blocked in',
    unchanged: (n: number) => `Unchanged: ${n} bar(s)`,
    locked: 'Locked (do not change)',
    shift: (n: number, ids: string, from?: number) =>
      from === undefined ? `${n} bars (${ids}) moved together` : `all ${n} bars from ${sec(from)} on moved together`,
  },
  ja: {
    first: '最初の版: 比較対象なし。プロット全体を読むこと',
    render: '書き出し', plot: 'なし。プロットの修正のみ', draft: '下書き', final: '本番',
    changes: '変更', instructions: '指示', none: 'なし',
    video: '映像', subtitle: '字幕', audio: '音', instruction: '指示',
    answers: '質問への答え', open: '未回答（仮の答えのまま進める）', assumed: '仮の答え',
    rules: '決まり（毎回守る）', again: 'やり直し', answered: '返答', material: '素材',
    added: '追加', removed: '削除', global: '全体', blocked: '対応不可',
    unchanged: (n: number) => `変更なし: ${n}本`,
    locked: '確定済み（変更禁止）',
    shift: (n: number, ids: string, from?: number) =>
      from === undefined ? `${n}本（${ids}）をまとめて移動` : `${sec(from)}以降の${n}本をまとめて移動`,
  },
} as const;

const sec = (t: number): string => `${t.toFixed(2).replace(/0$/, '')}s`;
const show = (field: string, value: string | number): string =>
  /Length/.test(field) && value === 0 ? 'none' : typeof value === 'string' ? JSON.stringify(value) : /start|duration|Length/.test(field) ? sec(value) : String(value);

export function formatDiff(diff: PlotDiff, lang: Lang = 'en'): string {
  const w = WORDS[lang];
  const label = (bar: Bar, text = bar.text.split('\n')[0]) => `${bar.id} ${w[bar.type]} ${JSON.stringify(text)}`;
  const range = (bar: Bar) => (bar.duration === 0 ? sec(bar.start) : `${sec(bar.start)}-${sec(endOf(bar))}`);
  const fields = (changes: FieldChange[]) =>
    changes.map((c) => `${c.field} ${show(c.field, c.before)} -> ${show(c.field, c.after)}`).join(', ');

  const changes = [
    ...diff.settings.map((change) => `- ${fields([change])}`),
    ...diff.shifts.map((s) => `- ${w.shift(s.ids.length, s.ids.join(', '), s.from)}: ${s.delta > 0 ? '+' : '-'}${sec(Math.abs(s.delta))}`),
    ...diff.changed.map(({ bar, changes: list }) => `- ${label(bar)}: ${fields(list)}`),
    ...diff.added.map((bar) => `- ${label(bar, bar.text)}: ${w.added} (${range(bar)})${bar.material && `, ${w.material} ${JSON.stringify(bar.material)}`}`),
    ...diff.removed.map((bar) => `- ${label(bar)}: ${w.removed} (${range(bar)})`),
  ];
  const instructions = diff.instructions.map(({ instruction, scope, bar }) => {
    const where = scope === 'global' || !bar ? w.global : scope === 'range' ? range(bar) : label(bar);
    const blocked = instruction.blocked
      ? ` [${w.blocked} v${instruction.blocked.version}: ${instruction.blocked.reason}]`
      : '';
    const { again } = instruction;
    const before = again ? ` [${w.again}: ${JSON.stringify(again.text)}, v${again.version} ${w.answered} ${JSON.stringify(again.response)}]` : '';
    return `- ${instruction.id} (${where}): ${instruction.text}${before}${blocked}`;
  });
  const question = ({ question: { id, text, at, assumed, answer }, bar }: PlotDiff['questions'][number]) =>
    `- ${id} (${bar ? label(bar) : at === undefined ? w.global : sec(at)}): ${text}${answer === undefined ? '' : ` -> ${JSON.stringify(answer)}`} (${w.assumed} ${JSON.stringify(assumed)})`;
  const section = (title: string, list: string[]) => (list.length ? [title, ...list, ''] : []);

  const size = (target: Target) => (target.quality === 'plot' ? w.plot : `${w[target.quality]} ${target.width}x${target.height}`);
  const { render } = diff;
  const resized = render?.before && render.quality !== 'plot' && size(render.before) !== size(render) ? ` (v${diff.base}: ${size(render.before)})` : '';
  const lines = diff.base === null
    ? [`v${diff.target} (${w.first})`]
    : [`v${diff.base} -> v${diff.target}`, '', w.changes, ...(changes.length ? changes : [`- ${w.none}`])];
  if (render) lines.splice(1, 0, `${w.render}: ${size(render)}${resized}`);
  lines.push('', w.instructions, ...(instructions.length ? instructions : [`- ${w.none}`]), '');
  lines.push(
    ...section(w.answers, diff.questions.filter((item) => item.question.answer !== undefined).map(question)),
    ...section(w.open, diff.questions.filter((item) => item.question.answer === undefined).map(question)),
    ...section(w.rules, RULE_FIELDS.flatMap((field) =>
      diff.rules[field].split('\n').filter((line) => line.trim()).map((line) => `- ${field === 'rules' ? '' : `${field}: `}${line.trim()}`))),
  );
  if (diff.base !== null) lines.push(w.unchanged(diff.unchanged));
  if (diff.locked.length) lines.push(`${w.locked}: ${diff.locked.join(', ')}`);
  return lines.join('\n').trimEnd();
}

/** The bars with an instruction that is in none of the plots before, neither open nor in these words. Instructions given as bars count too. */
export function newlyAsked(bars: Bar[], before: (Plot | null)[]): Set<string> {
  const asks = (bar: Bar) => [...(bar.type === 'instruction' ? [{ id: bar.id, text: bar.text }] : []), ...bar.instructions].map(({ id, text }) => `${id}\n${text}`);
  const known = new Set(before.flatMap((plot) => plot?.bars.flatMap(asks) ?? []));
  return new Set(bars.filter((bar) => asks(bar).some((ask) => !known.has(ask))).map((bar) => bar.id));
}
