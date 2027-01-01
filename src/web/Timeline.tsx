import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PlotDiff } from '../core/diff.ts';
import type { Bar, Plot } from '../core/schema.ts';
import { endOf, moveBars, overlappingSubtitles, POINT_SPAN, resizeBar, settleLanes, totalDuration } from '../core/timeline.ts';
import { LANE_GAP, laneCount, laneHeight, rulerStep, snapDelta, snapTargets, zoomAt } from '../core/view.ts';
import { barLabel, useApp, useEditorState } from './context.ts';
import { Icon } from './icons.tsx';

const RULER = 36;
const PAD = 14;
const MAX_SCALE = 400;
const SNAP_PIXELS = 8;

type Grip = 'move' | 'start' | 'end' | 'in' | 'out';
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
}
interface Marquee {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface Props {
  plot: Plot;
  diff: PlotDiff | null;
  onCreate: (start: number, lane: number) => void;
  onSelectBar: () => void;
}

export function Timeline({ plot, diff, onCreate, onSelectBar }: Props) {
  const { editor, player, words } = useApp();
  const { selection, viewing } = useEditorState();
  const scroller = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [scale, setScale] = useState<number | null>(null);
  const scrollTo = useRef<number | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [marquee, setMarquee] = useState<Marquee | null>(null);
  const live = useRef<Drag | null>(null);

  const bars = plot.bars;
  const total = totalDuration(bars);
  const fit = Math.max(1, size.width - PAD * 2) / Math.max(10, total * 1.04);
  const px = scale ?? fit;
  // Lanes keep their height while dragging, or the bars would move under the pointer.
  const lanes = drag ? drag.lanes : laneCount(bars);
  const lane = laneHeight(size.height - RULER, lanes);
  const width = Math.max(size.width, total * px + PAD * 2 + (scale === null ? 0 : size.width * 0.4));

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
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
      const amount = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      // A pinch on a trackpad arrives as a wheel event with ctrlKey set.
      if (e.ctrlKey || e.shiftKey) {
        e.preventDefault();
        const unit = e.deltaMode === 1 ? 30 : 1;
        const factor = Math.exp(-Math.max(-150, Math.min(150, amount * unit)) * (e.ctrlKey && Math.abs(amount) < 50 ? 0.01 : 0.002));
        const pointer = e.clientX - element.getBoundingClientRect().left - PAD;
        const next = zoomAt({ scale: zoomState.current.px, scroll: scrollTo.current ?? element.scrollLeft }, factor, pointer, zoomState.current.fit / 2, MAX_SCALE);
        zoomState.current.px = next.scale;
        scrollTo.current = next.scroll;
        setScale(next.scale);
      } else if (e.deltaX === 0 && element.scrollHeight <= element.clientHeight) {
        element.scrollLeft += e.deltaY;
      }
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

  const changed = useMemo(
    () => new Set(diff && diff.base !== null ? [...diff.added.map((bar) => bar.id), ...diff.changed.map((item) => item.bar.id)] : []),
    [diff],
  );
  const overlapping = useMemo(() => overlappingSubtitles(bars), [bars]);
  const step = rulerStep(px);
  const marks = Array.from({ length: Math.floor((width - PAD) / (step * px)) + 1 }, (_, i) => i * step);

  const local = (e: React.PointerEvent | React.MouseEvent) => {
    const box = scroller.current!.getBoundingClientRect();
    return { x: e.clientX - box.left + scroller.current!.scrollLeft - PAD, y: e.clientY - box.top + scroller.current!.scrollTop - RULER };
  };

  function startDrag(e: React.PointerEvent, bar: Bar) {
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelectBar();
    if (e.ctrlKey || e.metaKey) {
      editor.select(selection.includes(bar.id) ? selection.filter((id) => id !== bar.id) : [...selection, bar.id]);
      return;
    }
    const kept = selection.includes(bar.id);
    const grip = ((e.target as HTMLElement).closest<HTMLElement>('[data-grip]')?.dataset.grip ?? 'move') as Grip;
    const ids = kept && grip === 'move' ? selection : [bar.id];
    if (!kept) editor.select([bar.id]);
    if (viewing || bar.locked) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const movable = ids.filter((id) => !bars.find((b) => b.id === id)?.locked);
    live.current = { grip, bar, ids: movable, origin: bars, ...local(e), lanes: laneCount(bars), key: `drag:${Date.now()}`, moved: false, narrow: kept && selection.length > 1 };
  }

  function moveDrag(e: React.PointerEvent) {
    const d = live.current;
    if (!d || !e.buttons || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const at = local(e);
    const dx = at.x - d.x;
    const dy = at.y - d.y;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < 4) return;
      d.moved = true;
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
      const moving = new Set([bar.id, ...(ripple ? d.origin.filter((b) => b.start >= endOf(bar)).map((b) => b.id) : [])]);
      next = resizeBar(d.origin, bar.id, d.grip, edge + snap([edge], moving), ripple);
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
    const d = live.current;
    live.current = null;
    setDrag(null);
    if (!d) return;
    if (!d.moved) {
      if (d.narrow) editor.select([d.bar.id]);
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

  function seek(e: React.PointerEvent) {
    player.seek(local(e).x / px);
  }

  function endMarquee() {
    if (!marquee) return;
    const [left, right] = [marquee.x0, marquee.x1].sort((a, b) => a - b).map((x) => x / px) as [number, number];
    const [top, bottom] = [marquee.y0, marquee.y1].sort((a, b) => a - b).map((y) => y / lane) as [number, number];
    const dragged = Math.hypot(marquee.x1 - marquee.x0, marquee.y1 - marquee.y0) > 4;
    editor.select(dragged ? bars.filter((b) => b.start < right && endOf(b) >= left && b.lane < bottom && b.lane + 1 > top).map((b) => b.id) : []);
    setMarquee(null);
  }

  const classes = (bar: Bar) =>
    [
      bar.type,
      !viewing && (changed.has(bar.id) || bar.instructions.length > 0) && 'changed',
      bar.locked && 'locked',
      selection.includes(bar.id) && 'selected',
      drag?.moved && drag.ids.includes(bar.id) && 'dragging',
    ].filter(Boolean).join(' ');
  const handlers = (bar: Bar) => ({
    onPointerDown: (e: React.PointerEvent) => startDrag(e, bar),
    onPointerMove: moveDrag,
    onPointerUp: endDrag,
    onLostPointerCapture: endDrag,
    onDoubleClick: (e: React.MouseEvent) => e.stopPropagation(),
    onFocus: (e: React.FocusEvent) => { if (e.target.matches(':focus-visible') && !selection.includes(bar.id)) editor.select([bar.id]); },
  });
  const points = bars.filter((bar) => bar.duration === 0);

  return (
    <section className="tl" aria-label={words.timeline}>
      <div className="scroller" ref={scroller} style={{ overflowX: scale === null ? 'hidden' : 'auto' }}>
        <div className="canvas" style={{ width, height: RULER + lane * (lanes + 1) }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            const { x, y } = local(e);
            e.currentTarget.setPointerCapture(e.pointerId);
            setMarquee({ x0: x, y0: y, x1: x, y1: y });
          }}
          onPointerMove={(e) => {
            if (!marquee || !e.buttons) return;
            const { x, y } = local(e);
            setMarquee({ ...marquee, x1: x, y1: y });
          }}
          onPointerUp={endMarquee}
          onDoubleClick={(e) => {
            const { x, y } = local(e);
            if (!viewing && y > 0) onCreate(Math.max(0, x / px), Math.min(lanes, Math.floor(y / lane)));
          }}>
          <div className="ruler" onDoubleClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              seek(e);
            }}
            onPointerMove={(e) => { if (e.buttons && e.currentTarget.hasPointerCapture(e.pointerId)) seek(e); }}>
            {marks.map((t) => <span key={t} style={{ left: PAD + t * px }}>{Number(t.toFixed(1))}</span>)}
            {points.map((bar) => (
              <div key={bar.id} className={`pin-head ${classes(bar)}`} style={{ left: PAD + bar.start * px }} {...handlers(bar)}>
                <span><Icon name={bar.locked ? 'lock' : bar.type} /></span>
              </div>
            ))}
          </div>
          {points.map((bar) => (
            <div key={bar.id} className={`pin ${classes(bar)}`} style={{ left: PAD + bar.start * px, top: RULER, height: (bar.lane + 1) * lane - LANE_GAP / 2 }}>
              <button className="pin-label" style={{ height: lane - LANE_GAP }} {...handlers(bar)}>{barLabel(bar, words)}</button>
            </div>
          ))}
          {bars.filter((bar) => bar.duration > 0).map((bar) => {
            const w = bar.duration * px - 2;
            return (
              <button key={bar.id} className={`bar ${classes(bar)}`} {...handlers(bar)} title={overlapping.has(bar.id) ? words.overlap : undefined}
                style={{ left: PAD + bar.start * px, width: Math.max(4, w), top: RULER + bar.lane * lane + LANE_GAP / 2, height: lane - LANE_GAP }}>
                {bar.in.duration > 0 && <i className="fin" style={{ width: bar.in.duration * px }} />}
                {bar.out.duration > 0 && <i className="fout" style={{ width: bar.out.duration * px }} />}
                <span className="label" style={{ paddingLeft: Math.min(bar.in.duration * px * 0.6, w / 3) }}>
                  <Icon name={bar.type} />
                  <b>{barLabel(bar, words)}</b>
                  {overlapping.has(bar.id) && <Icon name="warning" />}
                  {bar.locked && <Icon name="lock" />}
                </span>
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
          {marquee && (
            <div className="marquee" style={{ left: PAD + Math.min(marquee.x0, marquee.x1), top: RULER + Math.min(marquee.y0, marquee.y1), width: Math.abs(marquee.x1 - marquee.x0), height: Math.abs(marquee.y1 - marquee.y0) }} />
          )}
          <div className="playhead" ref={head}><i /></div>
        </div>
      </div>
    </section>
  );
}
