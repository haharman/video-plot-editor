import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { diffPlots } from '../core/diff.ts';
import type { BarType } from '../core/schema.ts';
import { moveBars, POINT_SPAN, sameScene, settleLanes, totalDuration } from '../core/timeline.ts';
import { AppContext, useApp, useEditorState } from './context.ts';
import { Deck } from './Deck.tsx';
import type { Editor } from './editor.ts';
import { jsonName } from './filename.ts';
import { Header } from './Header.tsx';
import { WORDS } from './i18n.ts';
import { Inspector, type Tab } from './Inspector.tsx';
import { RATES, type Player } from './player.ts';
import { Preview } from './Preview.tsx';
import { Report } from './Report.tsx';
import { colorVars, useSettings, type Settings } from './settings.ts';
import { Timeline } from './Timeline.tsx';

export function App({ editor, player }: { editor: Editor; player: Player }) {
  const [settings, setSettings] = useSettings();
  const words = WORDS[settings.lang];
  const app = useMemo(() => ({ editor, player, words }), [editor, player, words]);
  useEffect(() => editor.start(), [editor]);
  useEffect(() => void (document.documentElement.lang = settings.lang), [settings.lang]);
  return (
    <AppContext value={app}>
      <Workspace settings={settings} onSettings={setSettings} />
    </AppContext>
  );
}

/** Narrow is the normal layout: one column, and the page scrolls. Keep the width in step with styles.css. */
const WIDE = matchMedia('(min-width: 1000px)');
const onWide = (listener: () => void) => {
  WIDE.addEventListener('change', listener);
  return () => WIDE.removeEventListener('change', listener);
};
const HEADER = 32;

const typing = (target: EventTarget | null) => target instanceof HTMLElement && target.matches('input, textarea, select');

function Workspace({ settings, onSettings }: { settings: Settings; onSettings: (change: Partial<Settings>) => void }) {
  const { editor, player, words } = useApp();
  const { ready, draft, viewing, base, error } = useEditorState();
  const [output, setOutput] = useState(false);
  const [tab, setTab] = useState<Tab>('bar');
  const wide = useSyncExternalStore(onWide, () => WIDE.matches);

  const plot = viewing ?? draft;
  const videoPlot = viewing ?? base;
  const render = videoPlot && draft.renders.find((item) => item.version === videoPlot.version);
  const showsOutput = output && !!render;
  const diff = useMemo(() => (viewing ? null : diffPlots(base, draft)), [viewing, base, draft]);
  const total = totalDuration(plot.bars);
  useEffect(() => player.setDuration(total), [player, total]);
  useEffect(() => void (document.title = draft.title ? `${jsonName(draft.title)} - video-plot-editor` : 'video-plot-editor'), [draft.title]);

  async function view(version: number | null) {
    const from = editor.shown.bars;
    const time = player.time;
    await editor.view(version);
    const to = editor.shown.bars;
    player.setDuration(totalDuration(to));
    player.seek(sameScene(from, to, time));
  }

  function create(type: BarType, start: number, lane: number) {
    setTab('bar');
    editor.addBar(type, start, lane, words.newName[type]);
  }

  /** Opens the questions. On a narrow screen the panel may be below the fold. */
  function ask() {
    setTab('ask');
    requestAnimationFrame(() => document.querySelector('.input')?.scrollIntoView({ block: 'nearest' }));
  }

  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    if (typing(e.target)) return;
    const { selection } = editor.state;
    const control = e.ctrlKey || e.metaKey;
    const act = (action: () => void) => {
      e.preventDefault();
      action();
    };
    if (control && e.key.toLowerCase() === 'z') return act(e.shiftKey ? editor.redo : editor.undo);
    if (control && e.key.toLowerCase() === 'y') return act(editor.redo);
    if (control && e.key.toLowerCase() === 'a') return act(() => editor.select(plot.bars.map((bar) => bar.id)));
    if (control || e.altKey) return;
    const onControl = e.target instanceof HTMLElement && e.target.closest('header, .deck, .input, .split, .add-menu, .report') !== null;
    switch (e.key) {
      case ' ':
        // A focused button keeps its own Space.
        if (!onControl) act(player.toggle);
        break;
      case 'Tab':
        // Shift+Tab and Tab inside the panels still move the focus.
        if (!onControl && !e.shiftKey && render) act(() => setOutput(!output));
        break;
      case 'Delete':
      case 'Backspace':
        act(() => editor.removeBars(selection));
        break;
      case 'Escape':
        editor.select([]);
        break;
      case 'ArrowLeft':
      case 'ArrowRight': {
        if (onControl) break;
        const delta = (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 0.1);
        act(() => {
          if (!selection.length) return player.seek(player.time + delta);
          const ids = selection.filter((id) => !draft.bars.find((bar) => bar.id === id)?.locked);
          editor.edit((p) => ({ ...p, bars: settleLanes(moveBars(p.bars, ids, delta), ids, POINT_SPAN) }), `nudge:${ids.join()}`);
        });
        break;
      }
      case ',':
      case '.':
        act(() => player.seek(player.time + (e.key === ',' ? -1 : 1) / plot.fps));
        break;
      case '[':
      case ']':
        act(() => player.setRate(RATES[RATES.indexOf(player.rate) + (e.key === '[' ? -1 : 1)] ?? player.rate));
        break;
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keys.current(e);
    // Clicking a button must not leave the focus there, or Space and Tab would act on it.
    const keepFocus = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest('button') && !typing(document.activeElement)) e.preventDefault();
    };
    addEventListener('keydown', onKey);
    addEventListener('mousedown', keepFocus);
    return () => {
      removeEventListener('keydown', onKey);
      removeEventListener('mousedown', keepFocus);
    };
  }, []);

  if (!ready) return <p className="loading">{error}</p>;
  const style = {
    ...colorVars(settings.colors),
    '--ratio': plot.width / plot.height, '--top': settings.top,
    '--left': settings.left === null ? 'clamp(40vw, (100vh - 32px) * var(--top) * var(--ratio), 72vw)' : `${settings.left * 100}vw`,
    '--preview': settings.preview === null ? '45vh' : `${settings.preview}px`,
  } as React.CSSProperties;

  return (
    <div className="app" style={style}>
      <Header settings={settings} onSettings={onSettings} onAsk={ask} onView={(version) => void view(version)}
        onRestore={() => { if (viewing) void view(null).then(() => editor.rewind(viewing)); }} />
      <Preview plot={plot} output={showsOutput && videoPlot ? { video: editor.backend.mediaUrl(render.video), plot: videoPlot } : null} />
      {wide ? (
        <Split name="top" label={words.splitRow} onReset={() => onSettings({ top: 0.58 })}
          onMove={(e) => onSettings({ top: clamp((e.clientY - HEADER) / (innerHeight - HEADER), 0.2, 0.85) })}
          onNudge={(by) => onSettings({ top: clamp(settings.top + by / innerHeight, 0.2, 0.85) })} />
      ) : (
        <Split name="preview" label={words.splitRow} onReset={() => onSettings({ preview: null })}
          onMove={(e, grab) => onSettings({ preview: clamp(grab.height + e.clientY - grab.y, 80, innerWidth / (plot.width / plot.height)) })}
          onNudge={(by, split) => onSettings({ preview: clamp(above(split).height + by, 80, innerWidth / (plot.width / plot.height)) })} />
      )}
      <Deck onAdd={(type) => create(type, Math.round(player.time * 10) / 10, 0)} />
      <Timeline plot={plot} diff={diff} height={wide ? null : settings.timeline ?? 'auto'} onCreate={create} onSelectBar={() => setTab('bar')} />
      {wide ? (
        <Split name="left" label={words.splitColumn} onReset={() => onSettings({ left: null })}
          onMove={(e) => onSettings({ left: clamp(e.clientX / innerWidth, 0.2, 0.8) })}
          onNudge={(by, split) => onSettings({ left: clamp((split.getBoundingClientRect().left + by) / innerWidth, 0.2, 0.8) })} />
      ) : (
        <Split name="timeline" label={words.splitTimeline} onReset={() => onSettings({ timeline: null })}
          onMove={(e, grab) => onSettings({ timeline: clamp(grab.height + e.clientY - grab.y, 140, 2000) })}
          onNudge={(by, split) => onSettings({ timeline: clamp(above(split).height + by, 140, 2000) })} />
      )}
      <Inspector tab={tab} onTab={setTab} />
      <Report onAsk={() => { editor.closeReport(); ask(); }} onShow={(bar) => {
        editor.closeReport();
        if (!bar) return setTab('all');
        void (viewing ? view(null) : Promise.resolve()).then(() => {
          const current = editor.state.draft.bars.find((item) => item.id === bar.id);
          if (!current) return;
          editor.select([bar.id]);
          setTab('bar');
          player.seek(current.start);
        });
      }} />
    </div>
  );
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const above = (split: Element) => split.previousElementSibling!.getBoundingClientRect();

interface SplitProps {
  name: 'top' | 'left' | 'preview' | 'timeline';
  label: string;
  /** `grab`: where the drag began, and how high the part above was. Its position can shift when the page gets shorter. */
  onMove: (e: React.PointerEvent<HTMLDivElement>, grab: { y: number; height: number }) => void;
  onNudge: (pixels: number, split: HTMLDivElement) => void;
  onReset: () => void;
}

/** A border to drag. Arrow keys move it too, and a double click puts it back. */
function Split({ name, label, onMove, onNudge, onReset }: SplitProps) {
  const [back, forward] = name === 'left' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
  const grab = useRef({ y: 0, height: 0 });
  return (
    <div className={`split ${name}`} role="separator" tabIndex={0} aria-label={label} aria-orientation={name === 'left' ? 'vertical' : 'horizontal'}
      onDoubleClick={onReset}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        grab.current = { y: e.clientY, height: above(e.currentTarget).height };
      }}
      onPointerMove={(e) => { if (e.buttons && e.currentTarget.hasPointerCapture(e.pointerId)) onMove(e, grab.current); }}
      onKeyDown={(e) => {
        if (e.key !== back && e.key !== forward) return;
        e.preventDefault();
        onNudge(e.key === back ? -16 : 16, e.currentTarget);
      }} />
  );
}
