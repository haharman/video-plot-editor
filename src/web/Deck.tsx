import { useRef, type ComponentProps } from 'react';
import { AddButton } from './AddButton.tsx';
import { isOffLength, useApp, useEditorState, usePlayer } from './context.ts';
import { Icon } from './icons.tsx';
import { RATES } from './player.ts';
import type { Settings } from './settings.ts';
import { TYPES } from './Timeline.tsx';

interface Props extends Pick<ComponentProps<typeof AddButton>, 'onAdd' | 'onMark'> {
  settings: Settings;
  /** As in core/layout.ts: null where the width of the timeline cannot be chosen. */
  short: boolean | null;
  onSettings: (change: Partial<Settings>) => void;
}

/** The strip between the preview and the timeline: playback on the left, new bars in the middle, the width of the timeline on the right. */
export function Deck({ settings: { loop, muted }, short, onSettings, onAdd, onMark }: Props) {
  const { player, words } = useApp();
  const { viewing, draft } = useEditorState();
  const playing = usePlayer((p) => p.playing);
  const time = usePlayer((p) => p.time.toFixed(2));
  const duration = usePlayer((p) => p.duration.toFixed(2));
  const total = usePlayer((p) => p.duration);
  const offLength = isOffLength(draft, total);
  const label = playing ? words.pause : words.play;
  const sound = muted ? words.unmute : words.mute;
  const stretch = short ? words.widen : words.shorten;
  return (
    <div className="deck">
      <div className="transport">
        <button className="tool" aria-label={label} title={label} onClick={player.toggle}><Icon name={playing ? 'pause' : 'play'} size={15} /></button>
        {/* As wide as the longest time, so that nothing beside it moves during playback. */}
        <div className="clock"><b style={{ minWidth: `${duration.length}ch` }}>{time}</b><span className={offLength ? 'off-length' : ''} title={offLength ? words.offLength(draft.minLength, draft.maxLength) : undefined}>/ {duration}</span></div>
        <button className={`tool sound ${muted ? 'off' : ''}`} aria-label={sound} title={sound} onClick={() => onSettings({ muted: !muted })}><Icon name={muted ? 'muted' : 'sound'} size={15} /></button>
        <button className="tool loop" aria-label={words.loop} title={words.loop} aria-pressed={loop} onClick={() => onSettings({ loop: !loop })}><Icon name={loop ? 'loop' : 'loopOff'} size={14} /></button>
        <Rate />
      </div>
      <div className="adds">
        {TYPES.map((type) => (
          <AddButton key={type} className="tool add" type={type} disabled={viewing !== null} onAdd={onAdd} onMark={onMark}>
            <i className={`kind ${type}`}><Icon name="plus" size={9} /><Icon name={type} size={14} /></i><span>{words.type[type]}</span>
          </AddButton>
        ))}
      </div>
      {short !== null && <button className="tool stretch" aria-label={stretch} title={stretch} onClick={() => onSettings({ wide: short })}><Icon name="width" size={15} /></button>}
    </div>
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
