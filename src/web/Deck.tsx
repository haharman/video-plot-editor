import { useEffect, useRef } from 'react';
import { roundTime, type BarType } from '../core/schema.ts';
import { isOffLength, useApp, useEditorState, usePlayer } from './context.ts';
import { NEW_LENGTH } from './editor.ts';
import { Icon } from './icons.tsx';
import { RATES } from './player.ts';
import { TYPES, type Mark } from './Timeline.tsx';

/** A shorter press adds a bar of the usual length, a longer one what was played meanwhile. */
const TAP_MS = 200;
const SHORTEST = 0.1;
/** An instruction is about a moment until it is stretched. */
const tapped = (type: BarType) => (type === 'instruction' ? 0 : NEW_LENGTH);

interface AddProps {
  onAdd: (type: BarType, start: number, duration: number) => void;
  onMark: (mark: Mark | null) => void;
}

interface Props extends AddProps {
  loop: boolean;
  onLoop: (loop: boolean) => void;
}

/** The strip between the preview and the timeline: playback in the middle, new bars on the right. */
export function Deck({ loop, onLoop, onAdd, onMark }: Props) {
  const { player, words } = useApp();
  const { viewing, draft } = useEditorState();
  const playing = usePlayer((p) => p.playing);
  const time = usePlayer((p) => p.time.toFixed(2));
  const duration = usePlayer((p) => p.duration.toFixed(2));
  const total = usePlayer((p) => p.duration);
  const offLength = isOffLength(draft, total);
  const label = playing ? words.pause : words.play;
  return (
    <div className="deck">
      <div className="transport">
        <Rate />
        <button className="tool" aria-label={words.loop} title={words.loop} aria-pressed={loop} onClick={() => onLoop(!loop)}><Icon name="loop" size={14} /></button>
        <button className="tool" aria-label={label} title={label} onClick={player.toggle}><Icon name={playing ? 'pause' : 'play'} size={15} /></button>
        {/* As wide as the longest time, so that nothing beside it moves during playback. */}
        <div className="clock"><b style={{ minWidth: `${duration.length}ch` }}>{time}</b><span className={offLength ? 'off-length' : ''} title={offLength ? words.offLength(draft.minLength, draft.maxLength) : undefined}>/ {duration}</span></div>
      </div>
      <div className="adds">
        {TYPES.map((type) => <Add key={type} type={type} disabled={viewing !== null} onAdd={onAdd} onMark={onMark} />)}
      </div>
    </div>
  );
}

/** A tap adds a bar at the playhead. Held, it plays until it is let go, and adds what was played as a range. */
function Add({ type, disabled, onAdd, onMark }: AddProps & { type: BarType; disabled: boolean }) {
  const { player, words } = useApp();
  const press = useRef<{ start: number; wasPlaying: boolean; held: boolean; timer: number } | null>(null);
  const end = (add: boolean) => {
    const current = press.current;
    if (!current) return;
    press.current = null;
    clearTimeout(current.timer);
    // Pausing first settles where the video really is.
    player.closeEnd(current.wasPlaying);
    onMark(null);
    if (add) onAdd(type, current.start, current.held ? roundTime(Math.max(SHORTEST, player.time - current.start)) : tapped(type));
  };
  useEffect(() => () => end(false), []);
  return (
    <button className="tool add" title={`${words.add[type]}\n${words.addHint}`} aria-label={words.add[type]} disabled={disabled}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const start = roundTime(player.time);
        const timer = window.setTimeout(() => {
          press.current!.held = true;
          onMark({ type, start });
          if (!player.playing) player.play();
        }, TAP_MS);
        press.current = { start, wasPlaying: player.playing, held: false, timer };
        player.openEnded = true;
      }}
      onPointerCancel={() => end(false)}
      // Comes after every release, also when the window lost the pointer.
      onLostPointerCapture={() => end(true)}
      onContextMenu={(e) => e.preventDefault()}
      // The keyboard has no press to measure.
      onClick={(e) => { if (e.detail === 0) onAdd(type, roundTime(player.time), tapped(type)); }}>
      <i className={`kind ${type}`}><Icon name="plus" size={9} /><Icon name={type} size={14} /></i><span>{words.type[type]}</span>
    </button>
  );
}

const STEP_PIXELS = 16;

/** Drag sideways to change the speed. A double click goes back to normal speed. */
function Rate() {
  const { player, words } = useApp();
  const rate = usePlayer((p) => p.rate);
  const drag = useRef<{ x: number; at: number } | null>(null);
  const at = RATES.indexOf(rate);
  const set = (next: number) => player.setRate(RATES[Math.min(RATES.length - 1, Math.max(0, next))]!);
  const text = `${{ 0.25: '1/4', 0.5: '1/2', 0.75: '3/4' }[rate] ?? rate}×`;
  return (
    <div className="rate" role="slider" tabIndex={0} aria-label={words.speed} title={words.speedHint} aria-valuemin={RATES[0]} aria-valuemax={RATES.at(-1)} aria-valuenow={rate} aria-valuetext={text}
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, at };
      }}
      onPointerMove={(e) => {
        if (drag.current && e.buttons) set(drag.current.at + Math.round((e.clientX - drag.current.x) / STEP_PIXELS));
      }}
      onLostPointerCapture={() => (drag.current = null)}
      onDoubleClick={() => player.setRate(1)}
      onKeyDown={(e) => {
        const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        e.stopPropagation();
        set(at + step);
      }}>{text}</div>
  );
}
