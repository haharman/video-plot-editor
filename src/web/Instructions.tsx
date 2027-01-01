import { useEffect, useRef, useState } from 'react';
import { adopt } from '../core/merge.ts';
import { newId, type Bar, type HistoryEntry, type Instruction } from '../core/schema.ts';
import { useApp, useEditorState } from './context.ts';
import { Icon } from './icons.tsx';
import { TextField } from './TextField.tsx';

interface Props {
  /** null: the whole video. */
  owner: Bar | null;
  instructions: Instruction[];
  history: HistoryEntry[];
  disabled: boolean;
}

const HISTORY_ICONS = { instruction: 'check', proposal: 'instruction', question: 'question' } as const;
const canAdopt = (entry: HistoryEntry) => entry.patch !== undefined || entry.remove === true;

/** What is asked for one bar or for the whole video, with what came of it below. */
export function Instructions({ owner, instructions, history, disabled }: Props) {
  const { editor, words } = useApp();
  const { pending, pendingPlot } = useEditorState();
  const [text, setText] = useState('');
  /** The instruction just sent back, which is waiting for a word on what is wrong. */
  const [returned, setReturned] = useState('');
  const section = useRef<HTMLDivElement>(null);
  const handed = new Map(
    (pendingPlot ? [pendingPlot, ...pendingPlot.bars] : []).flatMap((item) => item.instructions.map((i) => [i.id, i.text] as const)),
  );
  const isNew = owner?.type === 'instruction' && instructions.length + history.length === 0;
  useEffect(() => {
    if (isNew) section.current?.querySelector<HTMLElement>('.next')?.focus();
  }, [isNew]);

  const change = (next: (list: Instruction[]) => Instruction[], key?: string) =>
    owner
      ? editor.editBars([owner.id], (bar) => ({ ...bar, instructions: next(bar.instructions) }), key)
      : editor.edit((plot) => ({ ...plot, instructions: next(plot.instructions) }), key);
  const add = () => {
    if (!text.trim()) return;
    change((list) => [...list, { id: newId('i'), text: text.trim() }]);
    setText('');
  };
  const sendBack = ({ text: asked, response, version }: HistoryEntry) => {
    const id = newId('i');
    change((list) => [...list, { id, text: '', again: { text: asked, response, version } }]);
    setReturned(id);
  };
  const isBack = (entry: HistoryEntry) => instructions.some(({ again }) => again?.version === entry.version && again.text === entry.text);

  const past = [...history].reverse();
  const proposals = owner ? past.filter(canAdopt) : [];
  const handled = past.filter((entry) => !canAdopt(entry));
  return (
    <div className="asks" ref={section}>
      {instructions.map((item) => (
        <div className={disabled ? 'ask off' : 'ask'} key={item.id}>
          {item.again && <small className="before">{item.again.text}<br />V{item.again.version} {item.again.response}</small>}
          <TextField className="field" disabled={disabled} aria-label={words.instructionBar} value={item.text} autoFocus={item.id === returned}
            placeholder={item.again && words.againHint} onText={(next) => change((list) => list.map((i) => (i.id === item.id ? { ...i, text: next } : i)), `i:${item.id}`)} />
          {!disabled && <button className="tool" aria-label={words.remove} title={words.remove} onClick={() => change((list) => list.filter((i) => i.id !== item.id))}><Icon name="close" size={12} /></button>}
          {item.blocked && <small className="blocked"><Icon name="warning" size={12} />{words.blocked(item.blocked.version)}: {item.blocked.reason}</small>}
          {pending !== null && handed.get(item.id) === item.text && <small>{words.inProgress(pending)}</small>}
        </div>
      ))}
      <TextField className="field two next" disabled={disabled} placeholder={owner ? words.write : undefined} aria-label={words.instructionBar} value={text}
        onText={setText} onBlur={add}
        onKeyDown={(e) => {
          // Enter also ends Japanese conversion; that one must not submit.
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          add();
        }} />
      {owner && proposals.length > 0 && <h3>{words.proposals}</h3>}
      {owner && proposals.map((entry) => <Proposal key={entry.id} bar={owner} entry={entry} disabled={disabled} />)}
      {handled.length > 0 && <h3 className="handled">{words.done}</h3>}
      {handled.map((entry) => (
        <div className="item past" key={`${entry.id}:${entry.version}`}>
          <Icon name={HISTORY_ICONS[entry.kind]} />
          <div>{entry.text}<small>V{entry.version} {entry.kind === 'proposal' ? words.proposal : entry.response}</small></div>
          {!disabled && entry.kind === 'instruction' && !isBack(entry) && <button className="quiet" title={words.againTip} onClick={() => sendBack(entry)}>{words.again}</button>}
        </div>
      ))}
    </div>
  );
}

/** An AI edit that lost to one by the human: what it would change, and a button to take it after all. */
function Proposal({ bar, entry, disabled }: { bar: Bar; entry: HistoryEntry; disabled: boolean }) {
  const { editor, words } = useApp();
  const { patch = {} } = entry;
  const rows: [string, string | number, string | number][] = [];
  for (const field of ['text', 'material', 'start', 'duration'] as const) {
    if (patch[field] !== undefined) rows.push([field, bar[field], patch[field]]);
  }
  if (patch.type) rows.push(['type', words.type[bar.type], words.type[patch.type]]);
  for (const side of ['in', 'out'] as const) {
    for (const field of ['duration', 'instruction'] as const) {
      const next = patch[side]?.[field];
      if (next !== undefined && next !== bar[side][field]) rows.push([`${side}.${field}`, bar[side][field], next]);
    }
  }
  const show = (value: string | number) => (typeof value === 'number' ? `${value.toFixed(2)} s` : value || words.nothingThere);
  /** Turned down: it stays on record, but is no longer offered. */
  const dismiss = () => {
    const { patch: _, remove: __, ...record } = entry;
    editor.editBars([bar.id], (b) => ({ ...b, history: b.history.map((item) => (item.id === entry.id ? record : item)) }));
  };
  return (
    <div className={disabled ? 'offer off' : 'offer'}>
      <div>
        {entry.remove && <div>{words.removeBar}</div>}
        {rows.map(([field, before, after]) => <div key={field}><span>{words.fields[field] ?? field}</span> <s>{show(before)}</s> → {show(after)}</div>)}
      </div>
      {!disabled && (
        <>
          <button className="quiet" onClick={() => editor.edit((plot) => adopt(plot, bar.id, entry))}>{words.adopt}</button>
          <button className="tool" aria-label={words.dismiss} title={words.dismiss} onClick={dismiss}><Icon name="close" size={12} /></button>
        </>
      )}
    </div>
  );
}
