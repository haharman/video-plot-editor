import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { activeBars, opacityAt } from '../core/timeline.ts';
import type { Plot } from '../core/schema.ts';
import { useApp } from './context.ts';
import { COPY, flow, FLOW_MS, Liquid, type Box } from './liquid.ts';

/** How much of a new picture is taken over with every frame, and after how many frames it is all there. */
const BLEND = 0.2;
const SETTLED = 24;
const PICTURE_EVENTS = ['play', 'playing', 'pause', 'seeked', 'loadeddata', 'emptied'] as const;

/** The theme of that name: what is in the preview shines through the panels, and faintly through the header and the timeline. */
export function Glass() {
  const { editor, player } = useApp();
  const canvas = useRef<HTMLCanvasElement>(null);
  const wake = useRef<() => void>(() => undefined);
  const [failed, setFailed] = useState(false);
  /** Counts up when the browser took the graphics away and gave them back. */
  const [round, setRound] = useState(0);

  useEffect(() => {
    const glass = canvas.current;
    const input = glass?.parentElement?.querySelector<HTMLElement>('.input');
    if (!glass || !input) return;
    const header = glass.parentElement!.querySelector('header');
    let liquid: Liquid;
    try {
      liquid = new Liquid(glass);
    } catch {
      setFailed(true);
      return;
    }
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const copy = document.createElement('canvas');
    const paint = copy.getContext('2d', { alpha: false })!;
    let frame = 0;
    let left = SETTLED;
    const light = { x: 0, y: 0, glow: 0 };
    let pointer: { x: number; y: number } | null = null;
    let from: Box[] = [];
    let rest: Box[] = [];
    let parted = -Infinity;

    const draw = (now: number) => {
      frame = 0;
      const origin = glass.getBoundingClientRect();
      const box = (element: Element): Box => {
        const { left: x, top: y, width, height } = element.getBoundingClientRect();
        return { x: x - origin.left, y: y - origin.top, width, height };
      };
      const shown = document.querySelector('.frame');
      if (!shown) return;
      const picture = box(shown);
      const room = box(input);
      const head = header ? box(header).height : 0;
      const sheets = [...input.querySelectorAll('.pane')].map(box);
      if (rest.length && sheets.length !== rest.length && !still) [from, parted] = [rest, now];
      rest = sheets;

      const video = shown.querySelector<HTMLVideoElement>('video.clip.on') ?? shown.querySelector<HTMLVideoElement>('video:not(.clip)');
      const height = Math.max(1, Math.round((COPY * picture.height) / Math.max(1, picture.width)));
      if (copy.width !== COPY || copy.height !== height) {
        [copy.width, copy.height] = [COPY, height];
        left = SETTLED;
        paint.globalAlpha = 1;
      } else paint.globalAlpha = still ? 1 : BLEND;
      if (!video) paintCards(paint, editor.shown, player.time, getComputedStyle(shown));
      else if (video.readyState >= 2) paint.drawImage(video, 0, 0, COPY, height);

      const ease = still ? 1 : 0.16;
      // It lights up where the pointer came in, and does not fly there.
      if (pointer && light.glow < 0.02) [light.x, light.y] = [pointer.x, pointer.y];
      if (pointer) {
        light.x += (pointer.x - origin.left - light.x) * ease;
        light.y += (pointer.y - origin.top - light.y) * ease;
      }
      const glow = pointer ? 1 : 0;
      light.glow += (glow - light.glow) * ease * 0.7;
      const t = (now - parted) / FLOW_MS;
      liquid.draw(copy, { picture, room, head, ...flow(from, sheets, t), light });

      const follows = pointer !== null && Math.hypot(pointer.x - origin.left - light.x, pointer.y - origin.top - light.y) > 0.5;
      left--;
      if (left > 0 || t < 1 || follows || Math.abs(glow - light.glow) > 0.01 || (video && !video.paused && !video.ended)) again();
    };
    // Nothing is drawn while nothing moves.
    const again = () => { frame ||= requestAnimationFrame(draw); };
    const change = () => {
      left = SETTLED;
      again();
    };
    wake.current = change;

    const onPointer = (e: PointerEvent) => {
      const next = e.type !== 'pointerleave' && e.pointerType !== 'touch' ? { x: e.clientX, y: e.clientY } : null;
      if (next && !pointer) {
        const origin = glass.getBoundingClientRect();
        if (light.glow < 0.02) Object.assign(light, { x: next.x - origin.left, y: next.y - origin.top });
      }
      pointer = next;
      again();
    };
    const onPicture = (e: Event) => { if (e.target instanceof HTMLVideoElement) change(); };
    const onLost = (e: Event) => e.preventDefault();
    const onBack = () => setRound((n) => n + 1);
    const sizes = new ResizeObserver(change);
    sizes.observe(glass);
    sizes.observe(input);
    const shown = document.querySelector('.frame');
    if (shown) sizes.observe(shown);
    const stops = [player.subscribe(change), editor.subscribe(change)];
    input.addEventListener('pointermove', onPointer);
    input.addEventListener('pointerleave', onPointer);
    glass.addEventListener('webglcontextlost', onLost);
    glass.addEventListener('webglcontextrestored', onBack);
    // These do not bubble, but can be caught on their way down.
    PICTURE_EVENTS.forEach((name) => document.addEventListener(name, onPicture, true));
    change();
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      stops.forEach((stop) => stop());
      input.removeEventListener('pointermove', onPointer);
      input.removeEventListener('pointerleave', onPointer);
      glass.removeEventListener('webglcontextlost', onLost);
      glass.removeEventListener('webglcontextrestored', onBack);
      PICTURE_EVENTS.forEach((name) => document.removeEventListener(name, onPicture, true));
      wake.current = () => undefined;
    };
  }, [editor, player, round]);
  // The panes may have moved with any render.
  useLayoutEffect(() => wake.current());

  return failed ? null : <canvas className="glass" ref={canvas} aria-hidden="true" />;
}

/** Without a video there are only words on a dark card, so the bars being played lend their colours. */
function paintCards(paint: CanvasRenderingContext2D, plot: Plot, time: number, style: CSSStyleDeclaration): void {
  const { width, height } = paint.canvas;
  const alpha = paint.globalAlpha;
  paint.fillStyle = '#191919';
  paint.fillRect(0, 0, width, height);
  const places = { video: [0.72, 0.3], subtitle: [0.5, 0.95], audio: [0.95, 0.75], instruction: [0.9, 0.05] } as const;
  for (const type of ['video', 'audio', 'instruction', 'subtitle'] as const) {
    for (const bar of activeBars(plot.bars, type, time)) {
      const [x, y] = places[type];
      // Drifts a little while the bar is played.
      const along = (time - bar.start) / bar.duration - 0.5;
      const [cx, cy] = [(x + along * 0.16) * width, (y - along * 0.1) * height];
      const spot = paint.createRadialGradient(cx, cy, 0, cx, cy, width * 0.55);
      const color = style.getPropertyValue(`--${type}`).trim() || '#666666';
      spot.addColorStop(0, color);
      spot.addColorStop(1, `${color}00`);
      paint.globalAlpha = alpha * opacityAt(bar, time);
      paint.fillStyle = spot;
      paint.fillRect(0, 0, width, height);
    }
  }
  paint.globalAlpha = alpha;
}
