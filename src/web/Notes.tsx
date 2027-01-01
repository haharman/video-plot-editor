import { useEffect, useState, type ReactNode } from 'react';
import type { FieldChange } from '../core/diff.ts';
import { rangeOf, releaseNotes, type Note, type Range } from '../core/notes.ts';
import type { BarType, Plot, Question } from '../core/schema.ts';
import { barLabel, useApp, useEditorState } from './context.ts';
import { Icon, type IconName } from './icons.tsx';
import type { Tab } from './panels.ts';

/** The motion of a version that has just arrived, in styles.css. */
const ARRIVAL_MS = 1000;

interface Props {
  /** Set while this version has just arrived. */
  arrived: number | null;
  onSeen: () => void;
  /** The part of the new video to play while the pointer is on something. */
  onPoint: (range: Range | null) => void;
  onOpen: (tab: Tab) => void;
}

/** The plot whose notes are shown: the past version on screen, or the newest one with a video. */
export function useNoted(): Plot | null {
  const { base, draft, viewing } = useEditorState();
  if (!viewing) return base;
  return draft.renders.some((render) => render.version === viewing.version) ? viewing : null;
}

/** What is new in a version: answers to the instructions, other changes, and what the AI wants to know. */
export function Notes({ arrived, onSeen, onPoint, onOpen }: Props) {
  const { editor, words } = useApp();
  const { draft, viewing } = useEditorState();
  const after = useNoted();
  /** The version before, once it is loaded. */
  const [earlier, setEarlier] = useState<{ of: number; plot: Plot | null } | null>(null);
  const version = after?.version;
  useEffect(() => {
    if (version === undefined) return;
    let alive = true;
    void editor.before(version).then((plot) => { if (alive) setEarlier({ of: version, plot }); });
    return () => { alive = false; };
  }, [editor, version]);

  const isNew = arrived !== null && arrived === version;
  useEffect(() => {
    if (!isNew) return;
    const timer = setTimeout(onSeen, ARRIVAL_MS);
    return () => clearTimeout(timer);
    // `onSeen` is another function on every render, which must not start the wait again.
  }, [isNew]);
  // A panel that closes under the pointer never sees it leave.
  useEffect(() => () => onPoint(null), []);

  if (!after) return <div className="nothing"><Icon name="notes" size={44} /><p>{words.noNotes}</p></div>;
  if (earlier?.of !== after.version) return null;

  const { answers, changes, proposals } = releaseNotes(earlier.plot, after, draft);
  const questions = (viewing ?? draft).questions.filter((question) => question.answer === undefined);
  const done = answers.filter((note) => note.kind === 'done').length;
  const summary = after.renders.find((render) => render.version === after.version)?.note;
  const shown = (viewing ?? draft).bars;

  const open = (note: Note) => {
    if (!note.bars.length) return onOpen('all');
    const ids = note.bars.map((bar) => bar.id).filter((id) => shown.some((bar) => bar.id === id));
    editor.select(ids);
    onOpen('bar');
  };
  const row = (key: string, icon: IconName, kind: string, range: Range, onClick: (() => void) | null, body: ReactNode) => {
    const props = {
      className: `note-row ${kind}`,
      onPointerEnter: () => onPoint(range), onPointerLeave: () => onPoint(null),
      onFocus: () => onPoint(range), onBlur: () => onPoint(null),
    };
    const content = <><Icon name={icon} size={13} /><div>{body}</div></>;
    // There is nothing left to open for a bar that is gone.
    return onClick ? <button key={key} {...props} onClick={onClick}>{content}</button> : <div key={key} {...props}>{content}</div>;
  };
  const noteRow = (note: Note, icon: IconName, kind: string, title: string, lines: string[]) => {
    const gone = note.bars.length > 0 && !note.bars.some((bar) => shown.some((item) => item.id === bar.id));
    return row(`${note.kind}:${note.bars[0]?.id ?? ''}:${note.key}`, icon, kind, rangeOf(after, note.bars), gone ? null : () => open(note),
      <>{title}{lines.filter(Boolean).map((line, i) => <small key={i}>{line}</small>)}</>);
  };
  const nameOf = ({ bars }: Note) => {
    const [first, ...rest] = bars;
    return first ? words.quoted(barLabel(first, words), rest.length) : words.tabAll;
  };
  const says = (change: FieldChange) => {
    const { field, before, after: next } = change;
    if (field === 'type') return words.became(words.fields.type!, words.type[before as BarType], words.type[next as BarType]);
    const delta = typeof before === 'number' && typeof next === 'number' ? next - before : 0;
    if (field === 'start') return words.startsBy(delta);
    if (field === 'duration') return words.longerBy(delta, Number(before), Number(next));
    return words.became(words.fields[field] ?? field, flat(before) || words.nothingThere, flat(next) || words.nothingThere);
  };
  const question = (item: Question) => row(item.id, 'question', '', rangeOf(after, after.bars.filter((bar) => bar.id === item.bar), after.bars.some((bar) => bar.id === item.bar) ? undefined : item.at),
    () => onOpen('ask'), <>{item.text}<small>{words.assumedNow(item.assumed)}</small></>);

  return (
    <div className={isNew ? 'notes-list arrived' : 'notes-list'} key={after.version}>
      <div className="notes-head"><h2>V{after.version}</h2>{answers.length > 0 && <span>{words.handled(done, answers.length)}</span>}</div>
      {summary && <p className="note">{summary}</p>}
      {earlier.plot && answers.length + changes.length + proposals.length === 0 && <p className="note">{words.noChanges}</p>}
      {answers.length > 0 && <h3>{words.answers}</h3>}
      {answers.map((note) => noteRow(note, note.kind === 'done' ? 'check' : 'warning', note.kind, note.text, [note.kind === 'done' ? note.reply : words.couldNot(note.reply), ...note.changes.map(says)]))}
      {changes.length > 0 && <h3>{answers.length > 0 ? words.otherChanges : words.changes}</h3>}
      {changes.map((note) => {
        const lines = note.kind === 'added' || note.kind === 'removed' ? [words[note.kind]] : note.delta !== undefined ? [words.startsBy(note.delta)] : note.changes.map(says);
        return noteRow(note, note.bars[0]?.type ?? 'notes', `of-kind ${note.bars[0]?.type ?? ''}`, nameOf(note), lines);
      })}
      {proposals.length > 0 && <h3>{words.proposals}</h3>}
      {proposals.map((note) => noteRow(note, 'instruction', '', nameOf(note), note.changes.length ? note.changes.map(says) : [words.removeBar]))}
      {questions.length > 0 && <h3>{words.questions(questions.length)}</h3>}
      {questions.map(question)}
    </div>
  );
}

const flat = (value: string | number) => String(value).replace(/\s*\n\s*/g, ' ');
