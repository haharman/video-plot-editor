import { useEffect, useState, type ReactNode } from 'react';
import type { FieldChange } from '../core/diff.ts';
import { rangeOf, releaseNotes, type Note, type Range } from '../core/notes.ts';
import type { BarType, Plot, Question } from '../core/schema.ts';
import { barLabel, useApp, useEditorState } from './context.ts';
import { Icon, type IconName } from './icons.tsx';
import type { Tab } from './panels.ts';
import { Press } from './Press.tsx';

/** The motion of a version that has just arrived, in styles.css. */
const ARRIVAL_MS = 1000;

interface Props {
  /** Set while this version has just arrived. */
  arrived: number | null;
  onSeen: () => void;
  /** Whether a part of the new video is being played. Null ends it. */
  playing: boolean;
  onPlay: (range: Range | null) => void;
  onOpen: (tab: Tab) => void;
  /** Whether a panel opens next to the notes, and not in their place. */
  opensBeside: (tab: Tab) => boolean;
}

/** The plot whose notes are shown: the past version on screen, or the newest one from the AI. */
export function useNoted(): Plot | null {
  const { base, draft, viewing } = useEditorState();
  if (!viewing) return base;
  return draft.renders.some((render) => render.version === viewing.version) ? viewing : null;
}

/** What the AI made of a version: answers to the instructions, what it changed unasked, and what it wants to know. */
export function Notes({ arrived, onSeen, playing, onPlay, onOpen, opensBeside }: Props) {
  const { editor, words } = useApp();
  const { draft, viewing } = useEditorState();
  const after = useNoted();
  /** The version as the AI got it, once it is loaded. */
  const [handed, setHanded] = useState<{ of: number; plot: Plot | null } | null>(null);
  const version = after?.version;
  useEffect(() => {
    if (version === undefined) return;
    let alive = true;
    void editor.handed(version).then((plot) => { if (alive) setHanded({ of: version, plot }); });
    return () => { alive = false; };
  }, [editor, version]);

  const isNew = arrived !== null && arrived === version;
  useEffect(() => {
    if (!isNew) return;
    const timer = setTimeout(onSeen, ARRIVAL_MS);
    return () => clearTimeout(timer);
    // `onSeen` is another function on every render, which must not start the wait again.
  }, [isNew]);
  /** The entry whose part was played last. */
  const [current, setCurrent] = useState('');
  // Nothing goes on playing from a list that is gone.
  useEffect(() => () => onPlay(null), [version]);

  if (!after) return <div className="nothing"><Icon name="notes" size={44} /><p>{words.noNotes}</p></div>;
  if (handed?.of !== after.version) return null;

  const { answers, changes, proposals } = releaseNotes(handed.plot, after, draft);
  const questions = (viewing ?? draft).questions.filter((question) => question.answer === undefined);
  const done = answers.filter((note) => note.kind === 'done').length;
  const { note: summary, video } = after.renders.find((render) => render.version === after.version) ?? {};
  const shown = (viewing ?? draft).bars;

  const open = (note: Note) => {
    if (!note.bars.length) return;
    const ids = note.bars.map((bar) => bar.id).filter((id) => shown.some((bar) => bar.id === id));
    editor.select(ids);
  };
  /** An entry plays its part of the video. Its coloured sign and name open the panel it is about, as does all of it where both fit. */
  const row = (key: string, icon: IconName, kind: string, range: Range, tab: Tab, show: (() => void) | null, name: string, body: ReactNode) => {
    const opens = show && (() => {
      show();
      onOpen(tab);
    });
    const on = playing && current === key;
    const beside = opens !== null && opensBeside(tab);
    const press = () => {
      setCurrent(key);
      if (video) onPlay(on ? null : range);
      if (beside) opens();
    };
    // There is nothing left to open for a bar that is gone.
    const opener = (label: ReactNode, hint?: string) => (opens ? <Press className="opener" aria-label={hint} title={hint} onPress={opens}>{label}</Press> : label);
    return (
      <Press key={key} className={`note-row ${kind} ${on ? 'on' : ''}`} aria-pressed={on} disabled={!video && !beside} onPress={press}>
        {opener(<Icon name={icon} size={13} />, words.opens[tab])}
        <span className="said">{name && opener(<span className="of-name">{name}</span>)}{body}</span>
      </Press>
    );
  };
  const noteRow = (note: Note, icon: IconName, kind: string, name: string, body: ReactNode, key = '') => {
    const gone = note.bars.length > 0 && !note.bars.some((bar) => shown.some((item) => item.id === bar.id));
    return row(`${note.kind}:${note.bars[0]?.id ?? ''}:${note.key}:${key}`, icon, kind, rangeOf(after, note.bars), note.bars.length ? 'bar' : 'all', gone ? null : () => open(note), name, body);
  };
  /** The answer, with what changed on the bar for it. */
  const answer = (note: Note) => {
    const text = note.kind === 'done' ? note.reply : note.kind === 'later' ? words.withVideo : words.couldNot(note.reply);
    return <>{note.text}{(text || note.changes.length > 0) && <small>{text}{note.changes.length > 0 && words.aside(note.changes.map(says))}</small>}</>;
  };
  /** One line for everything done unasked: the name of the bar, then what happened to it. */
  const unasked = (note: Note) => {
    const [first, ...rest] = note.bars;
    const line = (name: string, what: string, key = '') => noteRow(note, first?.type ?? 'notes', first?.type ?? '', name, what, key);
    const name = first ? barLabel(first, words) : '';
    if (note.kind === 'added') return [line(name, words.wasAdded)];
    if (note.kind === 'removed') return [line(name, words.wasRemoved)];
    if (note.delta !== undefined) return [line(name, words.movedBy(rest.length, note.delta))];
    return note.changes.map(({ field, before, after: next }) => {
      const label = words.fields[field] ?? field;
      if (!first) return line(label, words.setTo('', flat(next)), field);
      const by = Number(next) - Number(before);
      if (field === 'start') return line(name, words.movedBy(0, by), field);
      if (field === 'duration') return line(name, words.stretchedBy(by), field);
      if (field === 'type') return line(name, words.setTo(label, words.type[next as BarType]), field);
      const old = field === 'text' ? String(before).trim().split('\n')[0] : '';
      return line(old || name, words.setTo(label, field.endsWith('.duration') ? words.seconds(Number(next)) : flat(next)), field);
    });
  };
  const says = (change: FieldChange) => {
    const { field, before, after: next } = change;
    if (field === 'type') return words.became(words.fields.type!, words.type[before as BarType], words.type[next as BarType]);
    const delta = typeof before === 'number' && typeof next === 'number' ? next - before : 0;
    if (field === 'start') return words.startsBy(delta);
    if (field === 'duration') return words.longerBy(delta);
    return words.became(words.fields[field] ?? field, flat(before) || words.nothingThere, flat(next) || words.nothingThere);
  };
  const question = (item: Question) => row(item.id, 'question', '', rangeOf(after, after.bars.filter((bar) => bar.id === item.bar), after.bars.some((bar) => bar.id === item.bar) ? undefined : item.at),
    'ask', () => undefined, '', <>{item.text}<small>{words.assumedNow(item.assumed)}</small></>);

  return (
    <div className={isNew ? 'notes-list arrived' : 'notes-list'} key={after.version}>
      <div className="notes-head"><Icon name="notes" size={26} /><h2>V{after.version}</h2>{summary && <p title={summary}>{summary}</p>}</div>
      {handed.plot && answers.length + changes.length + proposals.length === 0 && <p className="note">{words.nothingUnasked}</p>}
      {answers.length > 0 && <h3>{words.answers}<small>{words.handled(done, answers.length)}</small></h3>}
      {answers.map((note) => noteRow(note, note.kind === 'done' ? 'check' : note.kind === 'later' ? 'instruction' : 'warning', note.kind, '', answer(note)))}
      {changes.length > 0 && <h3>{words.unasked}</h3>}
      {changes.flatMap(unasked)}
      {proposals.length > 0 && <h3>{words.proposals}</h3>}
      {proposals.map((note) => noteRow(note, 'instruction', note.bars[0]!.type, barLabel(note.bars[0]!, words), words.aside(note.changes.length ? note.changes.map(says) : [words.removeBar])))}
      {questions.length > 0 && <h3>{words.questions(questions.length)}</h3>}
      {questions.map(question)}
    </div>
  );
}

const flat = (value: string | number) => String(value).replace(/\s*\n\s*/g, ' ');
