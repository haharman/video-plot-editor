import { useEffect, useRef, useState } from 'react';
import { roundTime, newId, type Bar, type HistoryEntry, type Instruction } from '../core/schema.ts';
import { endOf, fitFades, resizeBar, settleLanes, POINT_SPAN } from '../core/timeline.ts';
import { barLabel, useApp, useEditorState } from './context.ts';
import { Icon } from './icons.tsx';

type Tab = 'bar' | 'all';

export function Inspector({ tab, onTab }: { tab: Tab; onTab: (tab: Tab) => void }) {
  const { editor, words } = useApp();
  const { selection, viewing, draft, error } = useEditorState();
  const plot = viewing ?? draft;
  const selected = plot.bars.filter((bar) => selection.includes(bar.id));
  const bar = selected.length === 1 ? selected[0] : undefined;
  const locked = selected.length > 0 && selected.every((item) => item.locked);

  return (
    <section className="input">
      <div className="tabs">
        <button className={tab === 'bar' ? 'on' : ''} aria-pressed={tab === 'bar'} onClick={() => onTab('bar')}>{words.tabBar}</button>
        <button className={tab === 'all' ? 'on' : ''} aria-pressed={tab === 'all'} onClick={() => onTab('all')}>{words.tabAll}</button>
        <button className={`lock ${locked ? 'locked' : ''}`} aria-pressed={locked} aria-label={locked ? words.unlock : words.lock} title={locked ? words.unlock : words.lock}
          disabled={selected.length === 0 || viewing !== null} onClick={() => editor.setLocked(selection, !locked)}>
          <Icon name={locked ? 'lock' : 'unlock'} size={18} />
        </button>
      </div>
      <div className="body">
        {error && <p className="problem">{error}</p>}
        {viewing && <p className="note">{words.readOnly}</p>}
        {tab === 'all' ? (
          <Instructions key="all" owner={null} instructions={plot.instructions} history={plot.history} disabled={viewing !== null} />
        ) : bar ? (
          <BarForm key={bar.id} bar={bar} disabled={viewing !== null || bar.locked} />
        ) : (
          <p className="note">{selected.length > 1 ? words.many(selected.length) : words.nothing}</p>
        )}
      </div>
    </section>
  );
}

function BarForm({ bar, disabled }: { bar: Bar; disabled: boolean }) {
  const { editor, words } = useApp();
  const { base, viewing } = useEditorState();
  const old = viewing ? undefined : base?.bars.find((item) => item.id === bar.id);
  const edit = (change: (bar: Bar) => Bar, key?: string) => editor.editBars([bar.id], change, key && `${key}:${bar.id}`);
  const time = (change: (bars: Bar[]) => Bar[], key: string) =>
    editor.edit((plot) => {
      const bars = change(plot.bars);
      return { ...plot, bars: settleLanes(bars, [bar.id], POINT_SPAN) };
    }, `${key}:${bar.id}`);
  const was = (before: number | undefined, now: number) => (before !== undefined && before !== now ? before : undefined);
  const textField = bar.type === 'subtitle' ? 'text' : 'name';
  const before = old && old[textField] !== bar[textField] ? old[textField] : '';

  return (
    <>
      {bar.locked && !viewing && <p className="note">{words.lockedNote}</p>}
      {bar.type !== 'instruction' && (
        <div>
          <label className="name"><Icon name={bar.type} size={18} />
            {bar.type === 'subtitle' ? (
              <textarea className="field" rows={2} aria-label={words.subtitle} disabled={disabled} value={bar.text} onChange={(e) => edit((b) => ({ ...b, text: e.target.value }), 'text')} />
            ) : (
              <input className="field" aria-label={words.name} disabled={disabled} value={bar.name} onChange={(e) => edit((b) => ({ ...b, name: e.target.value }), 'name')} />
            )}
          </label>
          {before && <del>{before}</del>}
        </div>
      )}
      {bar.type === 'instruction' && <div className="name"><Icon name="instruction" size={18} />{barLabel(bar, words)}</div>}
      {bar.type === 'video' && (
        <textarea className="field" rows={2} placeholder={words.memo} aria-label={words.memo} disabled={disabled} value={bar.text} onChange={(e) => edit((b) => ({ ...b, text: e.target.value }), 'memo')} />
      )}
      <div className="nums">
        <NumberField label={words.start} value={bar.start} old={was(old?.start, bar.start)} disabled={disabled}
          onChange={(v) => time((bars) => bars.map((b) => (b.id === bar.id ? { ...b, start: v } : b)), 'start')} />
        <NumberField label={words.duration} value={bar.duration} old={was(old?.duration, bar.duration)} disabled={disabled}
          onChange={(v) => time((bars) => resizeBar(bars, bar.id, 'end', bar.start + v), 'end')} />
        <NumberField label={words.end} value={endOf(bar)} disabled={disabled}
          onChange={(v) => time((bars) => resizeBar(bars, bar.id, 'end', v), 'end')} />
      </div>
      {bar.type !== 'instruction' && bar.duration > 0 && (['in', 'out'] as const).map((side) => (
        <div className="pair" key={side}>
          <NumberField label={words[side]} value={bar[side].duration} old={was(old?.[side].duration, bar[side].duration)} disabled={disabled}
            max={roundTime(bar.duration - bar[side === 'in' ? 'out' : 'in'].duration)}
            onChange={(v) => edit((b) => fitFades({ ...b, [side]: { ...b[side], duration: v } }), side)} />
          <input className="field" disabled={disabled} aria-label={words[`${side}Hint`]} placeholder={words[`${side}Hint`]} value={bar[side].instruction}
            onChange={(e) => edit((b) => ({ ...b, [side]: { ...b[side], instruction: e.target.value } }), `${side}Note`)} />
        </div>
      ))}
      <h3>{bar.type === 'instruction' ? words.toRange : words.toBar}</h3>
      <Instructions owner={bar} instructions={bar.instructions} history={bar.history} disabled={disabled} />
      {!disabled && <button className="remove" onClick={() => editor.removeBars([bar.id])}>{words.remove}</button>}
    </>
  );
}

interface NumberProps {
  label: string;
  value: number;
  old?: number | undefined;
  max?: number;
  disabled: boolean;
  onChange: (value: number) => void;
}

/** Type a number, press the arrow keys, or drag the label sideways. */
function NumberField({ label, value, old, max = Infinity, disabled, onChange }: NumberProps) {
  const { words } = useApp();
  const [typed, setTyped] = useState<string | null>(null);
  const drag = useRef<{ x: number; value: number } | null>(null);
  const set = (next: number) => {
    const clean = roundTime(Math.min(max, Math.max(0, next)));
    if (Number.isFinite(clean) && clean !== value) onChange(clean);
  };
  const finish = () => {
    if (typed !== null && typed.trim() !== '') set(Number(typed.replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))));
    setTyped(null);
  };
  return (
    <div className="number">
      <div className={`scrub ${disabled ? 'off' : ''}`} title={disabled ? undefined : words.dragHint}
        onPointerDown={(e) => {
          if (disabled || e.button !== 0) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, value };
        }}
        onPointerMove={(e) => {
          if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId) || !e.buttons) return;
          // Step from the last position, so that pressing Shift midway does not make the value jump.
          const next = drag.current.value + (e.clientX - drag.current.x) * (e.shiftKey ? 0.01 : 0.05);
          drag.current = { x: e.clientX, value: Math.min(max, Math.max(0, next)) };
          set(next);
        }}
        onLostPointerCapture={() => (drag.current = null)}>
        <span>{label}</span>{old !== undefined && <del>{old.toFixed(2)}</del>}
      </div>
      <input className="field" inputMode="decimal" aria-label={label} disabled={disabled} value={typed ?? value.toFixed(2)}
        onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value)} onBlur={finish}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            setTyped(null);
            set(value + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 0.01 : 0.1));
          }
        }} />
    </div>
  );
}

interface InstructionsProps {
  /** null: the whole video. */
  owner: Bar | null;
  instructions: Instruction[];
  history: HistoryEntry[];
  disabled: boolean;
}

function Instructions({ owner, instructions, history, disabled }: InstructionsProps) {
  const { editor, words } = useApp();
  const { pending, pendingPlot } = useEditorState();
  const [text, setText] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const handed = new Map(
    (pendingPlot ? [pendingPlot, ...pendingPlot.bars] : []).flatMap((item) => item.instructions.map((i) => [i.id, i.text] as const)),
  );
  const isNew = owner?.type === 'instruction' && instructions.length + history.length === 0;
  useEffect(() => {
    if (isNew) input.current?.focus();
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

  return (
    <>
      {!owner && <p className="note">{words.allNote}</p>}
      {instructions.map((item) => (
        <div className="item" key={item.id}>
          <Icon name="instruction" />
          <div>
            <textarea className="field" rows={1} disabled={disabled} aria-label={words.instructionBar} value={item.text}
              onChange={(e) => change((list) => list.map((i) => (i.id === item.id ? { ...i, text: e.target.value } : i)), `i:${item.id}`)} />
            {item.blocked && <small className="blocked">{words.blocked(item.blocked.version)}: {item.blocked.reason}</small>}
            {pending !== null && handed.get(item.id) === item.text && <small>{words.inProgress(pending)}</small>}
          </div>
          {!disabled && <button className="tool" aria-label={words.remove} title={words.remove} onClick={() => change((list) => list.filter((i) => i.id !== item.id))}><Icon name="close" size={13} /></button>}
        </div>
      ))}
      {!disabled && (
        <textarea ref={input} className="field" rows={1} placeholder={owner ? words.write : words.writeAll} aria-label={owner ? words.write : words.writeAll} value={text}
          onChange={(e) => setText(e.target.value)} onBlur={add}
          onKeyDown={(e) => {
            // Enter also ends Japanese conversion; that one must not submit.
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            add();
          }} />
      )}
      {history.length > 0 && <h3>{words.done}</h3>}
      {[...history].reverse().map((entry) => (
        <div className="item past" key={`${entry.id}:${entry.version}`}>
          <Icon name={entry.kind === 'proposal' ? 'instruction' : 'check'} />
          <div>{entry.text}<small>v{entry.version} {entry.kind === 'proposal' ? words.proposal : entry.response}</small></div>
        </div>
      ))}
    </>
  );
}
