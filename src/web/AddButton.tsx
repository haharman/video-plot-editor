import { useEffect, useRef, type ReactNode } from 'react';
import { roundTime, type BarType } from '../core/schema.ts';
import { useApp } from './context.ts';
import type { Mark } from './Timeline.tsx';

/** A longer press marks a range. */
const TAP_MS = 200;
const SHORTEST = 0.1;

interface Props {
  type: BarType;
  className?: string;
  role?: string;
  disabled?: boolean;
  /** Where the bar goes. Without it, to the playhead. */
  spot?: { start: number; lane: number };
  /** Without a duration, the bar gets the usual one. */
  onAdd: (type: BarType, start: number, lane: number, duration?: number) => void;
  onMark: (mark: Mark | null) => void;
  onPointerEnter?: () => void;
  children: ReactNode;
}

/** A tap adds a bar. Held, it plays from where the bar goes until it is let go, and adds what was played. */
export function AddButton({ type, spot, onAdd, onMark, children, ...button }: Props) {
  const { player, words } = useApp();
  const press = useRef<{ start: number; wasPlaying: boolean; held: boolean; timer: number } | null>(null);
  const lane = spot?.lane ?? 0;
  const end = (add: boolean) => {
    const current = press.current;
    if (!current) return;
    press.current = null;
    clearTimeout(current.timer);
    // Pausing first settles where the video really is.
    player.closeEnd(current.wasPlaying);
    onMark(null);
    if (add) onAdd(type, current.start, lane, current.held ? roundTime(Math.max(SHORTEST, player.time - current.start)) : undefined);
  };
  useEffect(() => () => end(false), []);
  return (
    <button {...button} title={`${words.add[type]}\n${words.addHint}`} aria-label={words.add[type]}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const start = spot?.start ?? roundTime(player.time);
        const timer = window.setTimeout(() => {
          press.current!.held = true;
          if (spot) player.seek(start);
          onMark({ type, start, lane });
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
      onClick={(e) => { if (e.detail === 0) onAdd(type, spot?.start ?? roundTime(player.time), lane); }}>
      {children}
    </button>
  );
}
