import { diffPlots, type FieldChange } from './diff.ts';
import type { Bar, Plot } from './schema.ts';

export interface ReportItem {
  kind: 'done' | 'blocked' | 'proposal';
  text: string;
  note: string;
}

/** One line of "what is new in this video". */
export interface ReportRow {
  key: string;
  kind: 'whole' | 'added' | 'removed' | 'changed' | 'moved' | 'same';
  /** The bars it is about, as they were and as they are. Empty for the whole video. */
  spans: { before?: Bar; after?: Bar }[];
  /** Set for `moved`: how far the group went, in seconds. */
  delta?: number;
  changes: FieldChange[];
  items: ReportItem[];
}

/**
 * What changed between the last video and the new one, with the AI's answers next to the bars they are about.
 * `draft` holds the AI's edits that lost to a later edit by the human.
 */
export function reportRows(before: Plot | null, after: Plot, draft: Plot): ReportRow[] {
  const { version } = after;
  const diff = diffPlots(before, after);
  const old = new Map(before?.bars.map((bar) => [bar.id, bar]));
  const now = new Map(after.bars.map((bar) => [bar.id, bar]));
  const drafts = new Map<string | null, Plot | Bar>([[null, draft], ...draft.bars.map((bar) => [bar.id, bar] as const)]);

  const items = (owner: Plot | Bar, id: string | null): ReportItem[] => [
    ...owner.history
      .filter((entry) => entry.version === version && entry.kind === 'instruction')
      .map((entry): ReportItem => ({ kind: 'done', text: entry.text, note: entry.response })),
    ...owner.instructions.flatMap((item): ReportItem[] =>
      item.blocked?.version === version ? [{ kind: 'blocked', text: item.text, note: item.blocked.reason }] : []),
    ...(drafts.get(id)?.history ?? [])
      .filter((entry) => entry.version === version && entry.kind === 'proposal')
      .map((entry): ReportItem => ({ kind: 'proposal', text: entry.text, note: entry.response })),
  ];

  const rows = new Map<string, ReportRow>();
  const row = (id: string, kind: ReportRow['kind'], changes: FieldChange[] = []) => {
    const [a, b] = [old.get(id), now.get(id)];
    rows.set(id, { key: id, kind, spans: [{ ...(a && { before: a }), ...(b && { after: b }) }], changes, items: b ? items(b, id) : [] });
  };
  // Without an earlier video everything is new, and listing it all would say nothing.
  if (before) {
    diff.added.forEach((bar) => row(bar.id, 'added'));
    diff.removed.forEach((bar) => row(bar.id, 'removed'));
    diff.changed.forEach(({ bar, changes }) => row(bar.id, 'changed', changes));
  }
  for (const bar of after.bars) {
    if (!rows.has(bar.id) && items(bar, bar.id).length) row(bar.id, 'same');
  }

  const startOf = ({ spans }: ReportRow) => Math.min(...spans.map((span) => (span.after ?? span.before)!.start));
  const moved = (before ? diff.shifts : []).map((shift, i): ReportRow => ({
    key: `shift${i}`, kind: 'moved', delta: shift.delta, changes: [], items: [],
    spans: shift.ids.map((id) => ({ before: old.get(id)!, after: now.get(id)! })),
  }));
  const whole = items(after, null);
  return [
    ...(whole.length + diff.settings.length ? [{ key: 'whole', kind: 'whole', spans: [], changes: diff.settings, items: whole } satisfies ReportRow] : []),
    ...[...rows.values(), ...moved].sort((a, b) => startOf(a) - startOf(b)),
  ];
}
