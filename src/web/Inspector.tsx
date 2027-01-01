import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { roundTime, type Bar, type Plot } from '../core/schema.ts';
import { draftSizes, frameFor, RATIOS, ratioOf, reshape, resizeFrame } from '../core/frame.ts';
import { endOf, fitFades, resizeBar, settleLanes, POINT_SPAN } from '../core/timeline.ts';
import { openQuestions, useApp, useEditorState } from './context.ts';
import { HOLD_MS } from './Timeline.tsx';
import { Icon } from './icons.tsx';
import { Instructions } from './Instructions.tsx';
import { Questions } from './Questions.tsx';
import { TextField } from './TextField.tsx';

export type Tab = 'bar' | 'all' | 'ask';

export function Inspector({ tab, onTab }: { tab: Tab; onTab: (tab: Tab) => void }) {
  const { editor, words } = useApp();
  const { selection, viewing, draft, error } = useEditorState();
  const plot = viewing ?? draft;
  const selected = plot.bars.filter((bar) => selection.includes(bar.id));
  const bar = selected.length === 1 ? selected[0] : undefined;
  /** Set when everything selected is of one kind. */
  const kind = selected.every((item) => item.type === selected[0]?.type) ? selected[0]?.type : undefined;
  const open = openQuestions(draft);
  const locked = selected.length > 0 && selected.every((item) => item.locked);

  const tabs = useRef<HTMLDivElement>(null);
  const slider = useRef<HTMLElement>(null);
  const place = () => {
    const on = tabs.current?.querySelector<HTMLElement>('.on');
    if (!on || !slider.current) return;
    slider.current.style.left = `${on.offsetLeft}px`;
    slider.current.style.width = `${on.offsetWidth}px`;
  };
  // After every render, as the names of the tabs change width too.
  useLayoutEffect(place);
  useEffect(() => {
    const observer = new ResizeObserver(place);
    observer.observe(tabs.current!);
    return () => observer.disconnect();
  }, []);

  return (
    <section className="input">
      <div className="tabs" ref={tabs}>
        <button className={tab === 'bar' ? 'on' : ''} aria-pressed={tab === 'bar'} onClick={() => onTab('bar')}>{kind ? <span className={`of-kind ${kind}`}><Icon name={kind} size={13} />{words.tabBar}</span> : words.tabBar}</button>
        <button className={tab === 'all' ? 'on' : ''} aria-pressed={tab === 'all'} onClick={() => onTab('all')}>{words.tabAll}</button>
        <button className={tab === 'ask' ? 'on' : ''} aria-pressed={tab === 'ask'} onClick={() => onTab('ask')}>{words.tabAsk}{open > 0 && <b className="count">{open}</b>}</button>
        <i className={`slider ${tab === 'bar' ? kind ?? '' : ''}`} ref={slider} />
        <LockButton locked={locked} disabled={selected.length === 0 || viewing !== null} onChange={(next) => editor.setLocked(selection, next)} />
      </div>
      <div className="body">
        {error && <p className="problem">{error}</p>}
        {viewing && <p className="note">{words.readOnly}</p>}
        {tab === 'ask' ? (
          <Questions plot={plot} disabled={viewing !== null} />
        ) : tab === 'all' ? (
          <>
            <Requirements plot={plot} disabled={viewing !== null} />
            <Rules plot={plot} disabled={viewing !== null} />
            <h3>{words.instructionBar}</h3>
            <Instructions key="all" owner={null} instructions={plot.instructions} history={plot.history} disabled={viewing !== null} />
          </>
        ) : bar ? (
          <BarForm key={bar.id} bar={bar} disabled={viewing !== null || bar.locked} />
        ) : (
          <p className="note">{selected.length > 1 ? words.many(selected.length) : words.nothing}</p>
        )}
      </div>
    </section>
  );
}

/** What holds for every version, in free words. */
function Rules({ plot, disabled }: { plot: Plot; disabled: boolean }) {
  const { editor, words } = useApp();
  const field = (name: 'font' | 'colors' | 'rules') => ({
    className: 'field', disabled, value: plot[name], placeholder: words.ruleHints[name], 'aria-label': words.fields[name],
    onText: (text: string) => editor.edit((p) => ({ ...p, [name]: text }), `plot:${name}`),
  });
  return (
    <div className="rules">
      <h3>{words.fields.rules}</h3>
      <label className="line-field"><span>{words.fields.font}</span><TextField {...field('font')} /></label>
      <label className="line-field"><span>{words.fields.colors}</span><TextField {...field('colors')} /></label>
      <TextField {...field('rules')} className="field two" />
    </div>
  );
}

const FREE = 'free';

/** What the finished video has to be: shape, size, frame rate and length. */
function Requirements({ plot, disabled }: { plot: Plot; disabled: boolean }) {
  const { editor, words } = useApp();
  const known = ratioOf(plot.width, plot.height);
  const [free, setFree] = useState(!known);
  const ratio = free ? undefined : known;
  const set = (change: Partial<Plot>, key: string) => editor.edit((p) => ({ ...p, ...change }), `plot:${key}`);
  const size = (side: 'width' | 'height') => (
    <NumberField label={words.fields[side]!} value={plot[side]} unit="px" min={2} max={16384} digits={0} step={10} disabled={disabled}
      onChange={(v) => set(resizeFrame(plot, side, v, ratio), 'size')} />
  );
  return (
    <>
      <div className="nums">
        <label className="number"><span className="label-text">{words.ratio}</span>
          <select className="field" disabled={disabled} value={ratio ?? FREE}
            onChange={(e) => {
              setFree(e.target.value === FREE);
              if (e.target.value !== FREE) set(reshape(plot.width, plot.height, e.target.value), 'ratio');
            }}>
            {RATIOS.map((item) => <option key={item}>{item}</option>)}
            <option value={FREE}>{words.freeRatio}</option>
          </select>
        </label>
        {size('width')}
        {size('height')}
      </div>
      <div className="nums">
        <NumberField label={words.fields.fps!} value={plot.fps} min={1} max={240} digits={2} step={1} disabled={disabled} onChange={(v) => set({ fps: v }, 'fps')} />
        <NumberField label={words.fields.minLength!} value={plot.minLength} unit="s" digits={2} step={1} none={words.noLimit} disabled={disabled}
          onChange={(v) => set({ minLength: v, maxLength: plot.maxLength && Math.max(plot.maxLength, v) }, 'length')} />
        <NumberField label={words.fields.maxLength!} value={plot.maxLength} unit="s" digits={2} step={1} none={words.noLimit} disabled={disabled}
          onChange={(v) => set({ maxLength: v, minLength: v ? Math.min(plot.minLength, v) : plot.minLength }, 'length')} />
      </div>
      <div className="nums">
        <label className="number" title={words.draftHint}><span className="label-text">{words.quality.draft}</span>
          <select className="field" disabled={disabled} value={plot.draftSize} onChange={(e) => set({ draftSize: Number(e.target.value) }, 'draftSize')}>
            {draftSizes(plot).map((draftSize) => {
              const { width, height } = frameFor({ ...plot, draftSize }, 'draft');
              return <option key={draftSize} value={draftSize}>{width} × {height} px</option>;
            })}
          </select>
        </label>
      </div>
    </>
  );
}

/** One click locks. Unlocking takes a long press, as on the bar, so that it does not happen by accident. */
function LockButton({ locked, disabled, onChange }: { locked: boolean; disabled: boolean; onChange: (locked: boolean) => void }) {
  const { words } = useApp();
  const [holding, setHolding] = useState(false);
  const timer = useRef(0);
  /** Set until the pointer is released: letting go also clicks, and that must not lock again. */
  const opened = useRef(false);
  const stop = () => {
    clearTimeout(timer.current);
    setHolding(false);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div className="lock">
      {locked && !disabled && <span>{words.holdToUnlock}</span>}
      <button className={holding ? 'holding' : ''} aria-pressed={locked} aria-label={locked ? words.unlock : words.lock} title={locked ? undefined : words.lock} disabled={disabled}
        onPointerDown={(e) => {
          opened.current = false;
          if (!locked || e.button !== 0) return;
          setHolding(true);
          timer.current = window.setTimeout(() => {
            stop();
            opened.current = true;
            onChange(false);
          }, HOLD_MS);
        }}
        onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => {
          // A click without a pointer comes from the keyboard, which has no long press.
          if (!locked && !opened.current) onChange(true);
          else if (locked && e.detail === 0) onChange(false);
          opened.current = false;
        }}>
        <Icon name={locked ? 'lock' : 'unlock'} size={14} />
      </button>
    </div>
  );
}

function BarForm({ bar, disabled }: { bar: Bar; disabled: boolean }) {
  const { editor, words } = useApp();
  const edit = (change: (bar: Bar) => Bar, key?: string) => editor.editBars([bar.id], change, key && `${key}:${bar.id}`);
  const time = (change: (bars: Bar[]) => Bar[], key: string) =>
    editor.edit((plot) => {
      const bars = change(plot.bars);
      return { ...plot, bars: settleLanes(bars, [bar.id], POINT_SPAN) };
    }, `${key}:${bar.id}`);

  return (
    <>
      {bar.type !== 'instruction' && (
        <label className="line-field"><span>{bar.type === 'subtitle' ? words.subtitle : words.content}</span>
          {bar.type === 'subtitle' ? (
            // These words appear on screen as they are, so a # is only a #.
            <textarea className="field two" disabled={disabled} value={bar.text} onChange={(e) => edit((b) => ({ ...b, text: e.target.value }), 'text')} />
          ) : (
            <TextField className="field two" placeholder={bar.type === 'audio' ? words.audioMemo : words.memo} disabled={disabled} value={bar.text}
              onText={(text) => edit((b) => ({ ...b, text }), 'text')} />
          )}
        </label>
      )}
      {(bar.type === 'video' || bar.type === 'audio') && (
        <label className="line-field"><span>{words.fields.material}</span>
          <TextField className="field" placeholder={words.materialHint} disabled={disabled} value={bar.material}
            onText={(material) => edit((b) => ({ ...b, material }), 'material')} />
        </label>
      )}
      <div className="nums">
        <NumberField label={words.start} value={bar.start} unit="s" disabled={disabled}
          onChange={(v) => time((bars) => bars.map((b) => (b.id === bar.id ? { ...b, start: v } : b)), 'start')} />
        <NumberField label={words.duration} value={bar.duration} unit="s" disabled={disabled}
          onChange={(v) => time((bars) => resizeBar(bars, bar.id, 'end', bar.start + v), 'end')} />
        <NumberField label={words.end} value={endOf(bar)} unit="s" disabled={disabled}
          onChange={(v) => time((bars) => resizeBar(bars, bar.id, 'end', v), 'end')} />
      </div>
      {bar.type !== 'instruction' && bar.duration > 0 && (['in', 'out'] as const).map((side) => (
        <div className="pair" key={side}>
          <NumberField label={words[side]} value={bar[side].duration} unit="s" disabled={disabled}
            max={roundTime(bar.duration - bar[side === 'in' ? 'out' : 'in'].duration)}
            onChange={(v) => edit((b) => fitFades({ ...b, [side]: { ...b[side], duration: v } }), side)} />
          <TextField className="field" disabled={disabled} aria-label={words[`${side}Hint`]} placeholder={words[`${side}Hint`]} value={bar[side].instruction}
            onText={(instruction) => edit((b) => ({ ...b, [side]: { ...b[side], instruction } }), `${side}Note`)} />
        </div>
      ))}
      <h3>{bar.type === 'instruction' ? words.toRange : words.toBar}</h3>
      <Instructions owner={bar} instructions={bar.instructions} history={bar.history} disabled={disabled} />
    </>
  );
}

interface NumberProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  /** Decimal places. */
  digits?: number;
  /** One press of an arrow key. */
  step?: number;
  /** Added behind the number, except while typing. */
  unit?: string;
  /** Shown instead of 0, for a value that may be left out. */
  none?: string;
  disabled: boolean;
  onChange: (value: number) => void;
}

/** Type a number, press the arrow keys, or drag the label sideways. */
function NumberField({ label, value, min = 0, max = Infinity, digits = 2, step = 0.1, unit, none, disabled, onChange }: NumberProps) {
  const { words } = useApp();
  const [typed, setTyped] = useState<string | null>(null);
  const drag = useRef<{ x: number; value: number } | null>(null);
  const set = (next: number) => {
    const clean = Number(Math.min(max, Math.max(min, next)).toFixed(digits));
    if (Number.isFinite(clean) && clean !== value) onChange(clean);
    return clean;
  };
  const show = (number: number) => (none !== undefined && number === 0 ? '' : digits === 2 && step === 1 ? String(number) : number.toFixed(digits));
  const finish = () => {
    if (typed?.trim() === '' && none !== undefined) set(0);
    else if (typed !== null && typed.trim() !== '') set(parseFloat(typed.normalize('NFKC')));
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
          const next = drag.current.value + (e.clientX - drag.current.x) * (step / 2) * (e.shiftKey ? 0.2 : 1);
          drag.current = { x: e.clientX, value: Math.min(max, Math.max(min, next)) };
          set(next);
        }}
        onLostPointerCapture={() => (drag.current = null)}>
        <span>{label}</span>
      </div>
      <input className="field" inputMode="decimal" aria-label={label} disabled={disabled} placeholder={none} value={typed ?? (show(value) && unit ? `${show(value)} ${unit}` : show(value))}
        onFocus={(e) => {
          const input = e.currentTarget;
          setTyped(show(value));
          requestAnimationFrame(() => input.select());
        }} onChange={(e) => setTyped(e.target.value)} onBlur={finish}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            setTyped(show(set(value + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? step / 10 : step))));
          }
        }} />
    </div>
  );
}
