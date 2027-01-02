import { roundTime, type Bar, type BarType } from './schema.ts';

/** Room, in seconds, that a point takes up on its lane. */
export const POINT_SPAN = 0.3;

export const endOf = (bar: Bar): number => roundTime(bar.start + bar.duration);

export const totalDuration = (bars: Bar[]): number => bars.reduce((max, bar) => Math.max(max, endOf(bar)), 0);

/** How long a new bar lasts when none of its kind is there yet. */
const NEW_LENGTH = 2;

/**
 * How long a new bar lasts: as long as the others of its kind do on average, leaving out those that are
 * less than half or more than twice as long as the one in the middle. Instructions start out as points.
 */
export function usualLength(bars: Bar[], type: BarType): number {
  if (type === 'instruction') return 0;
  const lengths = bars.filter((bar) => bar.type === type && bar.duration > 0).map((bar) => bar.duration).sort((a, b) => a - b);
  const middle = lengths[Math.floor((lengths.length - 1) / 2)];
  if (middle === undefined) return NEW_LENGTH;
  const usual = lengths.filter((length) => length >= middle / 2 && length <= middle * 2);
  return Math.max(0.1, Math.round((usual.reduce((sum, length) => sum + length, 0) / usual.length) * 10) / 10);
}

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

/** Adds `added`, which keep their distances, so that the first of them starts at `at`. */
export function insertBars(bars: Bar[], added: Bar[], at: number): Bar[] {
  const from = Math.min(...added.map((bar) => bar.start));
  const placed = added.map((bar) => ({ ...bar, start: roundTime(bar.start + at - from) }));
  return settleLanes([...bars, ...placed], placed.map((bar) => bar.id), POINT_SPAN);
}

/**
 * Puts `copies` of the bars `ids` right after them. With `push`, whatever starts after those bars
 * moves back to make room, locked or not, as it does when they are dragged with Shift.
 */
export function duplicateBars(bars: Bar[], ids: string[], copies: Bar[], push = false): Bar[] {
  const group = bars.filter((bar) => ids.includes(bar.id));
  if (!group.length) return bars;
  const end = Math.max(...group.map(endOf));
  const span = roundTime(end - Math.min(...group.map((bar) => bar.start))) || POINT_SPAN;
  const others = push ? bars.map((bar) => (bar.start >= end && !ids.includes(bar.id) ? { ...bar, start: roundTime(bar.start + span) } : bar)) : bars;
  return insertBars(others, copies, Math.min(...group.map((bar) => bar.start)) + span);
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

/** The shortest a bar gets while several are resized, so that none of them turns into a point. */
const SHORTEST = 0.1;

/**
 * Resizes several bars by dragging one edge of `id`, which is one of them, to time `t`.
 *
 * Normally every bar stays where it is and its own edge moves by the same amount, up to the point
 * where the shortest would vanish. With `scale` the whole group is stretched like a change of
 * speed: starts, lengths and fades alike, with the far side of the group staying put.
 * `ripple` carries along the other bars that start at or after the end of the group.
 */
export function resizeBars(bars: Bar[], ids: Iterable<string>, id: string, edge: 'start' | 'end', t: number, { scale = false, ripple = false } = {}): Bar[] {
  const picked = new Set(ids).add(id);
  const group = bars.filter((bar) => picked.has(bar.id));
  const target = group.find((bar) => bar.id === id);
  if (!target) return bars;
  const from = Math.min(...group.map((bar) => bar.start));
  const to = Math.max(...group.map(endOf));
  const grabbed = edge === 'start' ? target.start : endOf(target);
  const fixed = edge === 'start' ? to : from;

  let resize: (bar: Bar) => Bar;
  if (scale && grabbed !== fixed) {
    // The group must not pass its fixed side, nor the start of the video.
    const factor = Math.min(Math.max(0.01, (t - fixed) / (grabbed - fixed)), edge === 'start' && from < fixed ? fixed / (fixed - from) : Infinity);
    const at = (time: number) => roundTime(fixed + (time - fixed) * factor);
    resize = (bar) => {
      const start = at(bar.start);
      const duration = bar.duration === 0 ? 0 : Math.max(0.01, roundTime(at(endOf(bar)) - start));
      const fade = (side: 'in' | 'out') => ({ ...bar[side], duration: roundTime(bar[side].duration * factor) });
      return fitFades({ ...bar, start, duration, in: fade('in'), out: fade('out') });
    };
  } else {
    const lengths = group.filter((bar) => bar.duration > 0).map((bar) => bar.duration);
    const spare = Math.max(0, Math.min(...lengths) - SHORTEST);
    const grow = Math.max(-spare, edge === 'start' ? Math.min(from, grabbed - t) : t - grabbed);
    resize = (bar) => {
      const duration = roundTime(Math.max(0, bar.duration + grow));
      return fitFades({ ...bar, duration, start: edge === 'start' ? roundTime(endOf(bar) - duration) : bar.start });
    };
  }
  const resized = new Map(group.map((bar) => [bar.id, resize(bar)]));
  const shift = Math.max(...[...resized.values()].map(endOf)) - to;
  return bars.map((bar) => resized.get(bar.id) ?? (ripple && bar.start >= to ? { ...bar, start: roundTime(bar.start + shift) } : bar));
}

/**
 * Gives each of `ids` the first free lane at or below its own, adding a lane when none is free,
 * then drops lanes that ended up empty. `minSpan` is the room a point needs to stay clickable.
 */
export function settleLanes(bars: Bar[], ids: Iterable<string>, minSpan = 0.01): Bar[] {
  const moving = new Set(ids);
  const placed = bars.filter((bar) => !moving.has(bar.id));
  // Rounded, or a bar that ends at 6.5600000000000005 would overlap the next one at 6.56.
  const spanEnd = (bar: Bar) => roundTime(bar.start + Math.max(bar.duration, minSpan));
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

const TYPE_ORDER: BarType[] = ['video', 'subtitle', 'audio', 'instruction'];

/** The bars that can share one lane and together fill the most time. `list` is sorted by start. */
function fullestLane(list: Bar[], endAt: (bar: Bar) => number): Set<Bar> {
  const byEnd = [...list].sort((a, b) => endAt(a) - endAt(b));
  const best = [0];
  const before = byEnd.map((bar) => byEnd.filter((other) => endAt(other) <= bar.start).length);
  byEnd.forEach((bar, i) => best.push(Math.max(best[i]!, best[before[i]!]! + endAt(bar) - bar.start)));
  const chosen = new Set<Bar>();
  for (let i = byEnd.length; i > 0; ) {
    if (best[i] === best[i - 1]) i--;
    else {
      chosen.add(byEnd[i - 1]!);
      i = before[i - 1]!;
    }
  }
  return chosen;
}

/**
 * Gives every type a lane of its own, in the order the types are already arranged in. Times do not change.
 *
 * A type counts as being where most of its time is. Of equal lanes the upper one counts, because
 * bars only ever drop down by themselves. Its own lane then takes the bars that fill it best. Those
 * left over share as few lanes as possible: right below the own lane when they are all of one type,
 * at the bottom when types are mixed. Tidying twice changes nothing.
 */
export function tidyLanes(bars: Bar[], minSpan = 0.01): Bar[] {
  // Hundredths of a second, so that sums compare exactly.
  const unit = (t: number) => Math.round(t * 100);
  const timed = bars
    .map((bar) => ({ ...bar, start: unit(bar.start), duration: unit(Math.max(bar.duration, minSpan)) }))
    .sort((a, b) => a.start - b.start || b.duration - a.duration);
  const endAt = (bar: Bar) => bar.start + bar.duration;

  const homes = TYPE_ORDER.flatMap((type, rank) => {
    const own = timed.filter((bar) => bar.type === type);
    if (own.length === 0) return [];
    const time = new Map<number, number>();
    for (const bar of own) time.set(bar.lane, (time.get(bar.lane) ?? 0) + bar.duration);
    const [lane] = [...time].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]!;
    return [{ type, own, lane, share: time.get(lane)!, rank }];
  }).sort((a, b) => a.lane - b.lane || b.share - a.share || a.rank - b.rank);

  const main = new Map(homes.map(({ type, own }) => [type, fullestLane(own, endAt)]));
  const extra: Bar[][] = [];
  for (const bar of timed) {
    if (main.get(bar.type)!.has(bar)) continue;
    const free = extra.filter((lane) => endAt(lane.at(-1)!) <= bar.start);
    const lane = free.find((list) => list.every((other) => other.type === bar.type)) ?? free[0];
    if (lane) lane.push(bar);
    else extra.push([bar]);
  }
  const isMixed = (lane: Bar[]) => new Set(lane.map((bar) => bar.type)).size > 1;
  const lanes = [
    ...homes.flatMap(({ type }) => [[...main.get(type)!], ...extra.filter((lane) => !isMixed(lane) && lane[0]!.type === type)]),
    ...extra.filter(isMixed),
  ];
  const laneOf = new Map(lanes.flatMap((lane, i) => lane.map((bar) => [bar.id, i] as const)));
  return bars.every((bar) => laneOf.get(bar.id) === bar.lane) ? bars : bars.map((bar) => ({ ...bar, lane: laneOf.get(bar.id)! }));
}

/** The second of another version whose sound goes with `t`. Through a new scene, or a longer one, the sound just runs on from the scene before. */
export function soundTime(from: Bar[], to: Bar[], t: number): number {
  let best: { start: number; shift: number } | undefined;
  for (const scene of from) {
    if (scene.type !== 'video' || scene.start > t || (best && scene.start < best.start)) continue;
    const match = to.find((bar) => bar.id === scene.id);
    if (match) best = { start: scene.start, shift: match.start - scene.start };
  }
  return t + (best?.shift ?? 0);
}

/** Where the scene shown at `t` in one version sits in another. Falls back to the same second. */
export function sameScene(from: Bar[], to: Bar[], t: number): number {
  const scene = activeBars(from, 'video', t).at(-1);
  const match = scene && to.find((bar) => bar.id === scene.id);
  if (!scene || !match) return Math.min(t, totalDuration(to));
  return roundTime(match.start + Math.min(t - scene.start, Math.max(0, match.duration - 0.01)));
}
