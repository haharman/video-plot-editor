import { useEffect, type CSSProperties } from 'react';
import type { Bar } from '../core/schema.ts';
import { reportRows, type ReportRow } from '../core/report.ts';
import { endOf, totalDuration } from '../core/timeline.ts';
import { gridFor } from '../core/view.ts';
import { barLabel, openQuestions, useApp, useEditorState } from './context.ts';
import { Icon, type IconName } from './icons.tsx';

const ITEM_ICONS = { done: 'check', blocked: 'warning', proposal: 'instruction' } as const satisfies Record<string, IconName>;

/** Shown when the AI delivers a version: every change as before and after on one shared time scale. */
export function Report({ onShow, onAsk }: { onShow: (bar: Bar | undefined) => void; onAsk: () => void }) {
  const { editor, words } = useApp();
  const { report, draft } = useEditorState();
  useEffect(() => {
    if (!report) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') editor.closeReport(); };
    addEventListener('keydown', close);
    return () => removeEventListener('keydown', close);
  }, [report, editor]);
  if (!report) return null;

  const { before, after } = report;
  const heading = report.reopened ? words.notesOf(after.version) : words.created(after.version);
  const open = openQuestions(draft);
  const rows = reportRows(before, after, draft);
  const note = after.renders.find((render) => render.version === after.version)?.note;
  const total = Math.max(1, totalDuration(after.bars), before ? totalDuration(before.bars) : 0);
  const at = (t: number) => `${(t / total) * 100}%`;
  const { thick } = gridFor(300 / total, 300);
  const marks = Array.from({ length: Math.floor(total / thick) + 1 }, (_, i) => i * thick);
  const value = (v: string | number) => (typeof v === 'number' ? String(v) : v || words.nothingThere);

  const title = (row: ReportRow) => {
    const bar = row.spans[0]?.after ?? row.spans[0]?.before;
    if (row.kind === 'whole') return <b>{words.tabAll}</b>;
    if (row.kind === 'moved') return <b>{words.movedTogether(row.spans.length)}</b>;
    return <><Icon name={bar!.type} size={13} /><b>{barLabel(bar!, words)}</b></>;
  };

  return (
    <section className="report" role="dialog" aria-label={heading}>
      <div className="report-head">
        <h2>{heading}</h2>
        <button className="tool" aria-label={words.dismiss} title={words.dismiss} onClick={editor.closeReport}><Icon name="close" size={13} /></button>
      </div>
      {note && <p className="note">{note}</p>}
      {open > 0 && <button className="to-questions" onClick={onAsk}><Icon name="bell" size={14} />{words.questions(open)}</button>}
      {rows.length === 0 ? <p className="note">{words.noChanges}</p> : (
        <div className="report-rows">
          <div className="report-scale"><span>{before && <><i className="key was" />V{before.version}</>}<i className="key now" />V{after.version}</span>
            <div className="track">{marks.map((t) => <span key={t} style={{ left: at(t) }}>{t}</span>)}</div>
          </div>
          {rows.map((row) => (
            <button key={row.key} className={`report-row ${row.kind}`} onClick={() => onShow(row.spans[0]?.after)}>
              <div className="what">
                <div className="who">{title(row)}
                  {(row.kind === 'added' || row.kind === 'removed') && <em>{words[row.kind]}</em>}
                  {row.delta !== undefined && <em>{row.delta > 0 ? '+' : '−'}{Math.abs(row.delta).toFixed(2)}</em>}
                </div>
                {row.changes.map((change) => (
                  <div className="change" key={change.field}><span>{words.fields[change.field] ?? change.field}</span> <s>{value(change.before)}</s> → {value(change.after)}</div>
                ))}
                {row.items.map((item, i) => (
                  <div className={`answer ${item.kind}`} key={i}><Icon name={ITEM_ICONS[item.kind]} size={12} />
                    <div>{item.text}{(item.note || item.kind === 'proposal') && <small>{item.kind === 'proposal' ? words.proposal : item.note}</small>}</div>
                  </div>
                ))}
              </div>
              <div className="track">
                {marks.map((t) => <i key={t} className="mark" style={{ left: at(t) }} />)}
                {row.spans.map((span) => (['before', 'after'] as const).map((side) => {
                  const bar = span[side];
                  return bar && <i key={`${bar.id}${side}`} className={`${side} ${bar.type}`} style={{ left: at(bar.start), width: at(endOf(bar) - bar.start), ...(side === 'after' && span.before && { '--was-left': at(span.before.start), '--was-width': at(endOf(span.before) - span.before.start) }) } as CSSProperties} />;
                }))}
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
