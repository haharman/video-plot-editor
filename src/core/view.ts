import type { Bar } from './schema.ts';
import { endOf } from './timeline.ts';

/** Space between two lanes, and the thinnest a bar may get, in pixels. */
/** How far a wheel or trackpad movement scrolls. One direction at a time, so that a swipe does not drift. */
export const scrollStep = (deltaX: number, deltaY: number, shift: boolean): { x: number; y: number } => {
  const sideways = Math.abs(deltaX) > Math.abs(deltaY);
  if (shift) return { x: sideways ? deltaX : deltaY, y: 0 };
  return sideways ? { x: deltaX, y: 0 } : { x: 0, y: deltaY };
};

/** Heights of the seconds above and below the lanes. */
export const RULER = 24;
export const FOOT = 20;
export const LANE_GAP = 3;
export const MIN_BAR_HEIGHT = 41;

/** Text on a bar: the width of a full-width character, the height of a line, and what the icon and the padding take. */
const CHAR = 12;
export const LINE = 13;
const ICON = 16;
const PADDING = 12;
const LOCK = 12;
const MAX_LINES_ON_BAR = 3;

const textWidth = (text: string) => [...text].reduce((sum, c) => sum + (c.codePointAt(0)! > 0x2e7f ? CHAR : CHAR * 0.56), 0);

export interface LabelFit {
  /** 0 when there is no room for a single character. */
  lines: number;
  left: number;
  right: number;
}

/**
 * How to set `text` on a bar: in as few lines as it needs, up to three. More lines reach further up into the
 * slanted corners of a fade, so that they have to be shorter; when nothing fits all of it, the most text wins.
 */
export function fitLabel(text: string, bar: { width: number; height: number; fadeIn: number; fadeOut: number; locked: boolean }): LabelFit {
  let best: LabelFit = { lines: 0, left: 0, right: 0 };
  let most = 0;
  const limit = Math.max(1, Math.min(MAX_LINES_ON_BAR, Math.floor((bar.height - 1) / LINE)));
  for (let lines = 1; lines <= limit; lines++) {
    // The share of a fade's width that is cut off at the height of the first line.
    const cut = Math.min(1, 1 - (bar.height - lines * LINE) / 2 / bar.height);
    const left = bar.fadeIn * cut;
    const right = Math.max(bar.fadeOut * cut, lines > 1 && bar.locked ? LOCK : 0);
    const perLine = Math.floor((bar.width - PADDING - ICON - left - right) / CHAR);
    if (perLine < 1) continue;
    const needed = text.split('\n').reduce((sum, part) => sum + Math.max(1, Math.ceil(textWidth(part) / (perLine * CHAR))), 0);
    if (needed <= lines) return { lines, left, right };
    if (perLine * lines > most) {
      most = perLine * lines;
      best = { lines, left, right };
    }
  }
  return best;
}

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
