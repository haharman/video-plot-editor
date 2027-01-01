import type { Bar } from './schema.ts';
import { endOf } from './timeline.ts';

/** Space between two lanes, and the thinnest a bar may get, in pixels. */
/** How far a wheel or trackpad movement scrolls. One direction at a time, so that a swipe does not drift. */
export const scrollStep = (deltaX: number, deltaY: number, shift: boolean): { x: number; y: number } => {
  const sideways = Math.abs(deltaX) > Math.abs(deltaY);
  if (shift) return { x: sideways ? deltaX : deltaY, y: 0 };
  return sideways ? { x: deltaX, y: 0 } : { x: 0, y: deltaY };
};

export const LANE_GAP = 3;
export const MIN_BAR_HEIGHT = 41;

export const laneCount = (bars: Bar[]): number => bars.reduce((max, bar) => Math.max(max, bar.lane + 1), 0);

/** Lanes in use plus one empty lane fill the height exactly, until they would get too thin and scroll instead. */
export const laneHeight = (available: number, lanes: number): number =>
  Math.max(MIN_BAR_HEIGHT + LANE_GAP, available / (lanes + 1));

/** Adjusts `delta` so that one of `edges` lands on a nearby target. */
export function snapDelta(edges: number[], delta: number, targets: number[], threshold: number): number {
  let best = delta;
  let distance = threshold;
  for (const edge of edges) {
    for (const target of targets) {
      const off = Math.abs(edge + delta - target);
      if (off < distance) {
        distance = off;
        best = target - edge;
      }
    }
  }
  return best;
}

export const snapTargets = (bars: Bar[], moving: Set<string>, extra: number[]): number[] => [
  0,
  ...extra,
  ...bars.filter((bar) => !moving.has(bar.id)).flatMap((bar) => [bar.start, endOf(bar)]),
];

export interface Zoom {
  /** Pixels per second. */
  scale: number;
  scroll: number;
}

/** Changes the scale while the time under the pointer stays under the pointer. */
export function zoomAt(zoom: Zoom, factor: number, pointer: number, min: number, max: number): Zoom {
  const scale = Math.min(max, Math.max(min, zoom.scale * factor));
  const time = (zoom.scroll + pointer) / zoom.scale;
  return { scale, scroll: Math.max(0, time * scale - pointer) };
}

/** Thin and thick line intervals in seconds. Every thick line falls on a thin one. */
const GRIDS: [number, number][] = [
  [0.1, 1], [0.2, 1], [0.5, 5], [1, 5], [2, 10], [5, 30], [10, 60], [30, 120], [60, 300], [120, 600], [300, 1800], [600, 3600],
];
export const MAX_LINES = 24;

/** The finest grid that puts no more than MAX_LINES lines on a screen `width` pixels wide. */
export function gridFor(scale: number, width: number): { thin: number; thick: number } {
  const seconds = width / scale;
  const [thin, thick] = GRIDS.find(([step]) => seconds / step <= MAX_LINES) ?? [3600, 21600];
  return { thin, thick };
}
