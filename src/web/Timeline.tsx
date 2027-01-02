import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { newlyAsked } from '../core/diff.ts';
import { roundTime, type Bar, type BarType, type Plot } from '../core/schema.ts';
import { endOf, moveBars, overlappingSubtitles, POINT_SPAN, resizeBar, resizeBars, settleLanes, totalDuration, usualLength } from '../core/timeline.ts';
import { fitLabel, FOOT, gridFor, LANE_GAP, laneCount, laneHeight, MIN_BAR_HEIGHT, RULER, scrollStep, snapDelta, snapTargets, zoomAt } from '../core/view.ts';
import { AddButton } from './AddButton.tsx';
import { BarMenu } from './BarMenu.tsx';
import { barLabel, barText, useApp, useEditorState, usePlayer } from './context.ts';
import { Icon } from './icons.tsx';

const PAD = 10;
const MAX_SCALE = 400;
const SNAP_PIXELS = 8;
const DOUBLE_CLICK_MS = 400;
/** How long a lock has to be held to open. The stylesheet fills the bar in the same time. */
export const HOLD_MS = 500;
/** Room for the horizontal scrollbar. */
const MIN_LANE = MIN_BAR_HEIGHT + LANE_GAP;
export const TYPES: BarType[] = ['video', 'subtitle', 'audio', 'instruction'];

type Grip = 'move' | 'start' | 'end' | 'in' | 'out';
const CURSORS: Record<Grip, string> = { move: 'grabbing', start: 'ew-resize', end: 'ew-resize', in: 'col-resize', out: 'col-resize' };
interface Drag {
  grip: Grip;
  bar: Bar;
  ids: string[];
  origin: Bar[];
  x: number;
  y: number;
  lanes: number;
  key: string;
  moved: boolean;
  /** Clicking one of several selected bars narrows the selection, unless it turns into a drag. */
  narrow: boolean;
  /** Pressed with Ctrl or Shift: without a drag this takes the bar into the selection, or out of it. */
  toggle: boolean;
}
interface Marquee {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** An empty spot that was clicked, waiting for the kind of bar to put there. */
interface Spot {
  start: number;
  lane: number;
  left: number;
  top: number;
}

export interface Mark {
  type: BarType;
  start: number;
  lane: number;
}

interface Props {
  plot: Plot;
  /** Set while an add button is held: the bar that grows with the playhead. */
  mark: Mark | null;
  onMark: (mark: Mark | null) => void;
  /** Told how many lanes are in use, except while a bar is dragged: the layout makes room for them. */
  onLanes: (lanes: number) => void;
  onCreate: (type: BarType, start: number, lane: number, duration?: number) => void;
  onSelectBar: () => void;
}

/** Drawn on its own, as it changes with every frame. It already takes the lane it will get. */
function Growing({ mark, bars, place }: { mark: Mark; bars: Bar[]; place: (bar: Bar) => React.CSSProperties }) {
  const time = usePlayer((player) => player.time);
  const bar: Bar = {
    id: '', type: mark.type, start: mark.start, duration: Math.max(0.01, time - mark.start), lane: mark.lane, text: '', material: '', locked: false,
    in: { duration: 0, instruction: '' }, out: { duration: 0, instruction: '' }, instructions: [], history: [],
  };
  return <div className={`bar growing ${mark.type}`} style={place(settleLanes([...bars, bar], [''], POINT_SPAN).at(-1)!)}><i className="shape" /></div>;
}

/** A bar slopes up to its full height over its fade-in, and down over its fade-out. Long fades meet below the top. */
function outline({ duration, in: { duration: rise }, out: { duration: fall } }: Bar): string | undefined {
  if (!rise && !fall) return undefined;
  const from = (rise / duration) * 100, to = 100 - (fall / duration) * 100;
  if (from <= to) return `polygon(0 100%, ${from}% 0, ${to}% 0, 100% 100%)`;
  return `polygon(0 100%, ${(rise / (rise + fall)) * 100}% ${100 - (duration / (rise + fall)) * 100}%, 100% 100%)`;
}

export function Timeline({ plot, mark, onMark, onLanes, onCreate, onSelectBar }: Props) {
  const { editor, player, words } = useApp();
  const { selection, viewing, base, pendingPlot } = useEditorState();
  const scroller = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [scale, setScale] = useState<number | null>(null);
  const scrollTo = useRef<number | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [marquee, setMarquee] = useState<Marquee | null>(null);
  const live = useRef<Drag | null>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  /** The bar whose menu is open, and where. */
  const [menu, setMenu] = useState<{ bar: Bar; x: number; y: number } | null>(null);
  /** The kind of bar the pointer is on in the menu of that spot. */
  const [aim, setAim] = useState<BarType>('video');
  const dismissed = useRef(false);
  /** The last press on a bar, to notice a double click: with the pointer captured, the bar gets no such event. */
  const pressed = useRef({ id: '', at: 0, x: 0, y: 0 });
  const [holding, setHolding] = useState<string | null>(null);
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  /** Which screenful is showing, so that only the lines near it are drawn. */
  const [screen, setScreen] = useState(0);

  const bars = plot.bars;
  // While a range is marked past the end, the timeline grows in steps.
  const reach = usePlayer((p) => (p.openEnded && p.time > p.duration ? Math.ceil(p.time / 5) * 5 : 0));
  const total = Math.max(totalDuration(bars), reach);
  const fit = Math.max(1, size.width - PAD * 2) / Math.max(10, total * 1.04);
  const px = scale ?? fit;
  // Lanes keep their height while dragging, or the bars would move under the pointer.
  const lanes = drag ? drag.lanes : laneCount(bars);
  useLayoutEffect(() => onLanes(lanes), [onLanes, lanes]);
  const lane = laneHeight(size.height - RULER - FOOT, lanes);
  // Left to the browser, the scrollbar would flash while the height is dragged: the lanes follow one frame later.
  const scrolls = RULER + MIN_LANE * (lanes + 1) + FOOT > size.height;
  const width = Math.max(size.width, total * px + PAD * 2 + (scale === null ? 0 : size.width * 0.4));

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    setSize({ width: element.clientWidth, height: element.clientHeight });
    const observer = new ResizeObserver(() => setSize({ width: element.clientWidth, height: element.clientHeight }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (scrollTo.current !== null && scroller.current) scroller.current.scrollLeft = scrollTo.current;
    scrollTo.current = null;
  }, [px, width]);

  // React attaches wheel listeners as passive, which cannot stop the browser's own zoom.
  const zoomState = useRef({ px, fit });
  zoomState.current = { px, fit };
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const onWheel = (e: WheelEvent) => {
      const unit = e.deltaMode === 1 ? 30 : 1;
      // A pinch on a trackpad arrives as a wheel event with ctrlKey set.
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const amount = e.deltaY * unit;
        const factor = Math.exp(-Math.max(-150, Math.min(150, amount)) * (Math.abs(amount) < 50 ? 0.01 : 0.002));
        const pointer = e.clientX - element.getBoundingClientRect().left - PAD;
        const next = zoomAt({ scale: zoomState.current.px, scroll: scrollTo.current ?? element.scrollLeft }, factor, pointer, zoomState.current.fit / 2, MAX_SCALE);
        zoomState.current.px = next.scale;
        scrollTo.current = next.scroll;
        setScale(next.scale);
        return;
      }
      const step = scrollStep(e.deltaX, e.deltaY, e.shiftKey);
      // A plain vertical scroll stays with the browser, unless there is nothing to scroll.
      if (step.x === 0 && e.deltaX === 0 && !e.shiftKey && element.scrollHeight > element.clientHeight) return;
      e.preventDefault();
      element.scrollLeft += step.x * unit;
      element.scrollTop += step.y * unit;
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  // The playhead moves every frame, so it skips React.
  useEffect(() => {
    const place = () => {
      if (head.current) head.current.style.transform = `translateX(${PAD + player.time * px}px)`;
      const element = scroller.current;
      if (!element || !player.playing) return;
      const x = PAD + player.time * px - element.scrollLeft;
      if (x < 0 || x > element.clientWidth - 24) element.scrollLeft += x - 80;
    };
    place();
    return player.subscribe(place);
  }, [player, px]);

  const asked = useMemo(() => newlyAsked(bars, [base, pendingPlot]), [bars, base, pendingPlot]);
  const overlapping = useMemo(() => overlappingSubtitles(bars), [bars]);
  const { thin, thick } = gridFor(px, Math.max(1, size.width));
  const perScreen = size.width / px / thin;
  const firstLine = Math.max(0, Math.floor((screen - 1) * perScreen));
  const lastLine = Math.min((width - PAD) / px / thin, (screen + 2) * perScreen);
  const lines = Array.from({ length: Math.max(0, Math.floor(lastLine) - firstLine + 1) }, (_, i) => {
    const t = (firstLine + i) * thin;
    const turns = t / thick;
    return { t, x: PAD + t * px, thick: Math.abs(turns - Math.round(turns)) < 1e-6 };
  });
  const labelsAll = thin * px >= 28;
  useEffect(() => () => clearTimeout(hold.current?.timer), []);
  useEffect(() => {
    if (!spot && !menu) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key !== 'Escape' : e.target instanceof Element && e.target.closest('.add-menu, .bar-menu')) return;
      // A finger that slips on the trackpad must not end the marking.
      if (e.type === 'wheel' && player.openEnded) return;
      if (e.type === 'pointerdown') {
        dismissed.current = true;
        addEventListener('pointerup', () => setTimeout(() => (dismissed.current = false)), { once: true });
      }
      setSpot(null);
      setMenu(null);
    };
    addEventListener('pointerdown', close, true);
    addEventListener('keydown', close);
    addEventListener('wheel', close, { passive: true });
    return () => {
      removeEventListener('pointerdown', close, true);
      removeEventListener('keydown', close);
      removeEventListener('wheel', close);
    };
  }, [spot, menu]);

  const local = (e: React.PointerEvent | React.MouseEvent) => {
    const box = scroller.current!.getBoundingClientRect();
    return { x: e.clientX - box.left + scroller.current!.scrollLeft - PAD, y: e.clientY - box.top + scroller.current!.scrollTop - RULER };
  };

  const flip = (id: string) => editor.select(selection.includes(id) ? selection.filter((other) => other !== id) : [...selection, id]);

  function startDrag(e: React.PointerEvent, bar: Bar) {
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelectBar();
    const grip = ((e.target as HTMLElement).closest<HTMLElement>('[data-grip]')?.dataset.grip ?? 'move') as Grip;
    const isEdge = grip === 'start' || grip === 'end';
    // On an edge of a selected bar, Ctrl may be the beginning of scaling the selection.
    const toggle = e.ctrlKey || e.metaKey;
    // Shift may be the beginning of moving what follows, too, so the selection waits for the release.
    const fixed = viewing !== null || bar.locked;
    if (toggle ? fixed || !isEdge || !selection.includes(bar.id) : e.shiftKey && fixed) return flip(bar.id);
    const last = pressed.current;
    pressed.current = { id: toggle || e.shiftKey ? '' : bar.id, at: e.timeStamp, x: e.clientX, y: e.clientY };
    if (last.id === bar.id && e.timeStamp - last.at < DOUBLE_CLICK_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 5) player.seek(bar.start);
    const kept = selection.includes(bar.id);
    const ids = kept && (isEdge || grip === 'move') ? selection : [bar.id];
    if (!kept && !e.shiftKey) editor.select([bar.id]);
    if (viewing) return;
    // Not the bar itself: a bar turns into a pin and back while its length changes.
    canvas.current!.setPointerCapture(e.pointerId);
    if (bar.locked) {
      setHolding(bar.id);
      const timer = window.setTimeout(() => {
        stopHold();
        editor.setLocked([bar.id], false);
      }, HOLD_MS);
      hold.current = { timer, x: e.clientX, y: e.clientY };
      return;
    }
    const movable = ids.filter((id) => !bars.find((b) => b.id === id)?.locked);
    live.current = { grip, bar, ids: movable, origin: bars, ...local(e), lanes: laneCount(bars), key: `drag:${Date.now()}`, moved: false, narrow: kept && selection.length > 1, toggle: toggle || e.shiftKey };
  }

  function stopHold() {
    clearTimeout(hold.current?.timer);
    hold.current = null;
    setHolding(null);
  }

  function moveDrag(e: React.PointerEvent) {
    if (hold.current && Math.hypot(e.clientX - hold.current.x, e.clientY - hold.current.y) > 8) stopHold();
    const d = live.current;
    if (!d || !e.buttons || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const at = local(e);
    const dx = at.x - d.x;
    const dy = at.y - d.y;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < 4) return;
      d.moved = true;
      pressed.current.id = '';
      if (!selection.includes(d.bar.id)) editor.select([d.bar.id]);
      setDrag(d);
    }
    const delta = dx / px;
    const ripple = e.shiftKey;
    const snap = (edges: number[], moving: Set<string>) =>
      e.altKey ? delta : snapDelta(edges, delta, snapTargets(d.origin, moving, [player.time]), SNAP_PIXELS / px);
    const { bar } = d;
    let next: Bar[];
    if (d.grip === 'move') {
      const moving = new Set(d.ids);
      const from = Math.min(...d.origin.filter((b) => moving.has(b.id)).map((b) => b.start));
      if (ripple) d.origin.forEach((b) => b.start >= from && moving.add(b.id));
      const edges = bar.duration ? [bar.start, endOf(bar)] : [bar.start];
      const top = Math.min(...d.origin.filter((b) => d.ids.includes(b.id)).map((b) => b.lane));
      const laneDelta = Math.max(-top, Math.min(d.lanes - bar.lane, Math.round(dy / lane)));
      next = moveBars(d.origin, d.ids, snap(edges, moving), ripple).map((b) => (d.ids.includes(b.id) ? { ...b, lane: b.lane + laneDelta } : b));
    } else if (d.grip === 'start' || d.grip === 'end') {
      const edge = d.grip === 'start' ? bar.start : endOf(bar);
      const scale = e.ctrlKey || e.metaKey;
      const end = Math.max(...d.origin.filter((b) => d.ids.includes(b.id)).map(endOf));
      const moving = new Set([...d.ids, ...(ripple ? d.origin.filter((b) => b.start >= end).map((b) => b.id) : [])]);
      const to = edge + snap([edge], moving);
      next = scale || d.ids.length > 1 ? resizeBars(d.origin, d.ids, bar.id, d.grip, to, { scale, ripple }) : resizeBar(d.origin, bar.id, d.grip, to, ripple);
    } else {
      const side = d.grip;
      const other = bar[side === 'in' ? 'out' : 'in'].duration;
      const wanted = bar[side].duration + (side === 'in' ? delta : -delta);
      const duration = Math.round(Math.min(bar.duration - other, Math.max(0, wanted)) * 20) / 20;
      next = d.origin.map((b) => (b.id === bar.id ? { ...b, [side]: { ...b[side], duration: Math.min(duration, bar.duration - other) } } : b));
    }
    editor.edit((p) => ({ ...p, bars: next }), d.key);
  }

  function endDrag() {
    if (hold.current) stopHold();
    const d = live.current;
    live.current = null;
    setDrag(null);
    if (!d) return;
    if (!d.moved) {
      if (d.toggle) flip(d.bar.id);
      else if (d.narrow) editor.select([d.bar.id]);
      return;
    }
    const before = new Map(d.origin.map((b) => [b.id, b]));
    editor.edit((p) => {
      const touched = p.bars.filter((b) => {
        const old = before.get(b.id);
        return !old || old.start !== b.start || old.duration !== b.duration || old.lane !== b.lane;
      });
      return { ...p, bars: settleLanes(p.bars, touched.map((b) => b.id), POINT_SPAN) };
    }, d.key);
  }

  /** With Shift, the playhead catches on where bars start and end. */
  function seek(e: React.PointerEvent) {
    const at = local(e).x / px;
    player.seek(at + (e.shiftKey ? snapDelta([at], 0, snapTargets(bars, new Set(), []), SNAP_PIXELS / px) : 0));
  }

  function endMarquee() {
    if (!marquee) return;
    const [left, right] = [marquee.x0, marquee.x1].sort((a, b) => a - b).map((x) => x / px) as [number, number];
    const [top, bottom] = [marquee.y0, marquee.y1].sort((a, b) => a - b).map((y) => y / lane) as [number, number];
    const dragged = Math.hypot(marquee.x1 - marquee.x0, marquee.y1 - marquee.y0) > 4;
    editor.select(dragged ? bars.filter((b) => b.start < right && endOf(b) >= left && b.lane < bottom && b.lane + 1 > top).map((b) => b.id) : []);
    setMarquee(null);
    // The click that closes the menu must not open it again.
    if (dragged || viewing || dismissed.current || marquee.y0 < 0) return;
    const raw = Math.max(0, marquee.x0 / px);
    const snapped = raw + snapDelta([raw], 0, snapTargets(bars, new Set(), [player.time]), SNAP_PIXELS / px);
    const start = snapped === raw ? Math.round(raw * 10) / 10 : roundTime(snapped);
    const element = scroller.current!;
    setAim('video');
    setSpot({
      start,
      lane: Math.min(lanes, Math.floor(marquee.y0 / lane)),
      left: marquee.x0 + PAD - element.scrollLeft,
      top: marquee.y0 + RULER - element.scrollTop,
    });
  }

  const classes = (bar: Bar) =>
    [
      bar.type,
      !viewing && asked.has(bar.id) && 'asked',
      bar.locked && 'locked',
      selection.includes(bar.id) && 'selected',
      holding === bar.id && 'holding',
      drag?.moved && drag.ids.includes(bar.id) && 'dragging',
    ].filter(Boolean).join(' ');
  const handlers = (bar: Bar) => ({
    onPointerDown: (e: React.PointerEvent) => startDrag(e, bar),
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      // A finger held on a bar ends up here as well, but that drags or unlocks.
      if (live.current || hold.current) return;
      if (!selection.includes(bar.id)) editor.select([bar.id]);
      setMenu({ bar, x: e.clientX, y: e.clientY });
    },
    onFocus: (e: React.FocusEvent) => { if (e.target.matches(':focus-visible') && !selection.includes(bar.id)) editor.select([bar.id]); },
  });
  const points = bars.filter((bar) => bar.duration === 0);
  const labels = lines.filter((line) => line.thick || labelsAll).map(({ t, x, thick: major }) => <span key={t} className={major ? 'major' : ''} style={{ left: x }}>{Number(t.toFixed(1))}</span>);
  /** Pressing or dragging on the seconds moves the playhead. */
  const seconds = {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      seek(e);
    },
    onPointerMove: (e: React.PointerEvent) => { if (e.buttons && e.currentTarget.hasPointerCapture(e.pointerId)) seek(e); },
  };

  return (
    <section className="tl" aria-label={words.timeline}>
      <div className="scroller" ref={scroller} style={{ overflowX: scale === null ? 'hidden' : 'auto', overflowY: scrolls ? 'auto' : 'hidden' }}
        onScroll={(e) => setScreen(Math.floor(e.currentTarget.scrollLeft / Math.max(1, size.width)))}>
        <div className="canvas" ref={canvas} style={{ width, height: RULER + lane * (lanes + 1) + FOOT, cursor: drag ? CURSORS[drag.grip] : undefined }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            const { x, y } = local(e);
            e.currentTarget.setPointerCapture(e.pointerId);
            setMarquee({ x0: x, y0: y, x1: x, y1: y });
          }}
          onPointerMove={(e) => {
            if (live.current || hold.current) return moveDrag(e);
            if (!marquee || !e.buttons) return;
            const { x, y } = local(e);
            setMarquee({ ...marquee, x1: x, y1: y });
          }}
          onPointerUp={() => (live.current || hold.current ? endDrag() : endMarquee())}
          onLostPointerCapture={endDrag}>
          {lines.map((line) => <i key={line.t} className={line.thick ? 'line thick' : 'line'} style={{ left: line.x }} />)}
          <div className="ruler" {...seconds}>
            {labels}
            {points.map((bar) => (
              <div key={bar.id} className={`pin-head ${classes(bar)}`} style={{ left: PAD + bar.start * px }} {...handlers(bar)}>
                <span><Icon name={bar.locked ? 'lock' : bar.type} size={11} /></span>
              </div>
            ))}
          </div>
          <div className="ruler foot" {...seconds}>{labels}</div>
          {points.map((bar) => (
            <div key={bar.id} className={`pin ${classes(bar)}`} style={{ left: PAD + bar.start * px, top: RULER, height: (bar.lane + 1) * lane - LANE_GAP / 2 }}>
              <button className="pin-label" style={{ height: lane - LANE_GAP }} {...handlers(bar)}>{barLabel(bar, words)}</button>
              {!viewing && !bar.locked && <i className="grip" data-grip="end" {...handlers(bar)} />}
            </div>
          ))}
          {bars.filter((bar) => bar.duration > 0).map((bar) => {
            const w = bar.duration * px - 2;
            const text = barText(bar, words);
            const [first, ...more] = text.split('\n');
            const fit = fitLabel(text, { width: w, height: lane - LANE_GAP, fadeIn: bar.in.duration * px, fadeOut: bar.out.duration * px, locked: bar.locked });
            return (
              <button key={bar.id} className={`bar ${classes(bar)}`} {...handlers(bar)} title={overlapping.has(bar.id) ? words.overlap : bar.locked ? words.holdToUnlock : undefined}
                style={{ left: PAD + bar.start * px, width: Math.max(4, w), top: RULER + bar.lane * lane + LANE_GAP / 2, height: lane - LANE_GAP, ...(w < 30 && { paddingInline: Math.max(0, (w - 12) / 2) }) }}>
                <i className="shape" style={{ clipPath: outline(bar) }} />
                <span className={fit.lines ? 'label' : 'label bare'} style={{ paddingLeft: fit.left, paddingRight: fit.right }}>
                  <Icon name={bar.type} size={12} />
                  {fit.lines > 0 && <span className="words" style={{ WebkitLineClamp: fit.lines }}>{first}{more.length > 0 && <small>{`\n${more.join('\n')}`}</small>}</span>}
                  {overlapping.has(bar.id) && <Icon name="warning" />}
                </span>
                {bar.locked && <span className="locked-mark"><Icon name="lock" size={11} /></span>}
                {!viewing && !bar.locked && (
                  <>
                    <i className="grip start" data-grip="start" />
                    <i className="grip end" data-grip="end" />
                    {bar.type !== 'instruction' && w > 60 && (
                      <>
                        <i className="fade" data-grip="in" style={{ left: Math.max(10, bar.in.duration * px) }} />
                        <i className="fade" data-grip="out" style={{ left: Math.min(w - 10, w - bar.out.duration * px) }} />
                      </>
                    )}
                  </>
                )}
              </button>
            );
          })}
          {bars.length === 0 && !viewing && <p className="empty">{words.empty}</p>}
          {mark && <Growing mark={mark} bars={bars} place={(bar) => ({ left: PAD + bar.start * px, width: Math.max(4, bar.duration * px - 2), top: RULER + bar.lane * lane + LANE_GAP / 2, height: lane - LANE_GAP })} />}
          {spot && !mark && <div className="ghost" style={{ left: PAD + spot.start * px, width: Math.max(2, usualLength(bars, aim) * px - 2), top: RULER + spot.lane * lane + LANE_GAP / 2, height: lane - LANE_GAP }} />}
          {marquee && (
            <div className="marquee" style={{ left: PAD + Math.min(marquee.x0, marquee.x1), top: RULER + Math.min(marquee.y0, marquee.y1), width: Math.abs(marquee.x1 - marquee.x0), height: Math.abs(marquee.y1 - marquee.y0) }} />
          )}
          <div className="playhead" ref={head}><i /></div>
        </div>
      </div>
      {spot && (
        <div className={mark ? 'add-menu marking' : 'add-menu'} role="menu" style={{ left: `clamp(8px, ${spot.left}px, calc(100% - 200px))`, top: `min(${spot.top + 8}px, calc(100% - 36px))` }}>
          {TYPES.map((type) => (
            <AddButton key={type} role="menuitem" type={type} spot={spot} onMark={onMark} onPointerEnter={() => setAim(type)}
              onAdd={(...bar) => { setSpot(null); onCreate(...bar); }}>
              <i className={`kind ${type}`}><Icon name={type} size={16} /></i>{words.type[type]}
            </AddButton>
          ))}
        </div>
      )}
      {menu && <BarMenu key={menu.bar.id} {...menu} onClose={() => setMenu(null)} />}
    </section>
  );
}
