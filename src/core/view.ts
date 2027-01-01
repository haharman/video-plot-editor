import type { Bar } from './schema.ts';
import { endOf } from './timeline.ts';

/** Space between two lanes, and the thinnest a bar may get, in pixels. */
export const LANE_GAP = 8;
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

const STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
/** The smallest round interval that leaves room for its label. */
export const rulerStep = (scale: number, room = 64): number => STEPS.find((step) => step * scale >= room) ?? 1800;
