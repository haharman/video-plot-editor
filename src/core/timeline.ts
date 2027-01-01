import { roundTime, type Bar, type BarType } from './schema.ts';

/** Room, in seconds, that a point takes up on its lane. */
export const POINT_SPAN = 0.3;

export const endOf = (bar: Bar): number => roundTime(bar.start + bar.duration);

export const totalDuration = (bars: Bar[]): number => bars.reduce((max, bar) => Math.max(max, endOf(bar)), 0);

/** Linear fade. 0 outside the bar. */
export function opacityAt(bar: Bar, t: number): number {
  const fromStart = t - bar.start;
  const toEnd = bar.start + bar.duration - t;
  if (fromStart < 0 || toEnd <= 0) return 0;
  const fadeIn = bar.in.duration > 0 ? fromStart / bar.in.duration : 1;
  const fadeOut = bar.out.duration > 0 ? toEnd / bar.out.duration : 1;
  return Math.min(1, fadeIn, fadeOut);
}

/** Bars of one type on screen at `t`, in drawing order: a later start is drawn on top. */
export function activeBars(bars: Bar[], type: BarType, t: number): Bar[] {
  return bars
    .filter((bar) => bar.type === type && bar.start <= t && t < bar.start + bar.duration)
    .sort((a, b) => a.start - b.start);
}

/** Subtitles that share the screen with another subtitle. Allowed, but worth a warning. */
export function overlappingSubtitles(bars: Bar[]): Set<string> {
  const subtitles = bars.filter((bar) => bar.type === 'subtitle' && bar.duration > 0);
  const found = new Set<string>();
  subtitles.forEach((a, i) => {
    for (const b of subtitles.slice(i + 1)) {
      if (a.start < endOf(b) && b.start < endOf(a)) found.add(a.id).add(b.id);
    }
  });
  return found;
}

/** Shrinks in/out in proportion when the bar became shorter than both together. */
export function fitFades(bar: Bar): Bar {
  const total = bar.in.duration + bar.out.duration;
  if (total <= bar.duration) return bar;
  const fadeIn = Math.floor(((bar.in.duration * bar.duration) / total) * 100) / 100;
  const fadeOut = Math.min(bar.out.duration, roundTime(bar.duration - fadeIn));
  return { ...bar, in: { ...bar.in, duration: fadeIn }, out: { ...bar.out, duration: fadeOut } };
}

/** Moves `ids` by `delta`. With `ripple`, everything starting at or after the earliest of them follows. */
export function moveBars(bars: Bar[], ids: Iterable<string>, delta: number, ripple = false): Bar[] {
  const picked = new Set(ids);
  const from = Math.min(...bars.filter((bar) => picked.has(bar.id)).map((bar) => bar.start));
  if (!Number.isFinite(from)) return bars;
  if (ripple) for (const bar of bars) if (bar.start >= from) picked.add(bar.id);
  const allowed = Math.max(delta, -from);
  return bars.map((bar) => (picked.has(bar.id) ? { ...bar, start: roundTime(bar.start + allowed) } : bar));
}

/** Moves one edge to time `t`. With `ripple`, dragging the end carries along everything after it. */
export function resizeBar(bars: Bar[], id: string, edge: 'start' | 'end', t: number, ripple = false): Bar[] {
  const target = bars.find((bar) => bar.id === id);
  if (!target) return bars;
  const oldEnd = endOf(target);
  if (edge === 'start') {
    const start = roundTime(Math.min(Math.max(0, t), oldEnd));
    const next = fitFades({ ...target, start, duration: roundTime(oldEnd - start) });
    return bars.map((bar) => (bar.id === id ? next : bar));
  }
  const duration = roundTime(Math.max(0, t - target.start));
  const next = fitFades({ ...target, duration });
  const delta = duration - target.duration;
  return bars.map((bar) => {
    if (bar.id === id) return next;
    return ripple && bar.start >= oldEnd ? { ...bar, start: roundTime(bar.start + delta) } : bar;
  });
}

/**
 * Gives each of `ids` the first free lane at or below its own, adding a lane when none is free,
 * then drops lanes that ended up empty. `minSpan` is the room a point needs to stay clickable.
 */
export function settleLanes(bars: Bar[], ids: Iterable<string>, minSpan = 0.01): Bar[] {
  const moving = new Set(ids);
  const placed = bars.filter((bar) => !moving.has(bar.id));
  const spanEnd = (bar: Bar) => bar.start + Math.max(bar.duration, minSpan);
  const collides = (a: Bar, b: Bar) => a.lane === b.lane && a.start < spanEnd(b) && b.start < spanEnd(a);
  for (const bar of bars.filter((b) => moving.has(b.id)).sort((a, b) => a.start - b.start)) {
    let candidate = bar;
    while (placed.some((other) => collides(candidate, other))) candidate = { ...candidate, lane: candidate.lane + 1 };
    placed.push(candidate);
  }
  const lanes = [...new Set(placed.map((bar) => bar.lane))].sort((a, b) => a - b);
  const laneOf = new Map(placed.map((bar) => [bar.id, lanes.indexOf(bar.lane)]));
  return bars.map((bar) => {
    const lane = laneOf.get(bar.id) ?? bar.lane;
    return lane === bar.lane ? bar : { ...bar, lane };
  });
}

/** Where the scene shown at `t` in one version sits in another. Falls back to the same second. */
export function sameScene(from: Bar[], to: Bar[], t: number): number {
  const scene = activeBars(from, 'video', t).at(-1);
  const match = scene && to.find((bar) => bar.id === scene.id);
  if (!scene || !match) return Math.min(t, totalDuration(to));
  return roundTime(match.start + Math.min(t - scene.start, Math.max(0, match.duration - 0.01)));
}
