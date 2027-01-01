import { useEffect, useMemo, useRef, useState } from 'react';
import { diffPlots } from '../core/diff.ts';
import type { BarType } from '../core/schema.ts';
import { moveBars, POINT_SPAN, sameScene, settleLanes, totalDuration } from '../core/timeline.ts';
import { AppContext, useApp, useEditorState } from './context.ts';
import type { Editor } from './editor.ts';
import { Header } from './Header.tsx';
import { WORDS } from './i18n.ts';
import { Inspector } from './Inspector.tsx';
import { RATES, type Player } from './player.ts';
import { Preview } from './Preview.tsx';
import { textOn, useSettings, type Settings } from './settings.ts';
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

const typing = (target: EventTarget | null) => target instanceof HTMLElement && target.matches('input, textarea, select');

function Workspace({ settings, onSettings }: { settings: Settings; onSettings: (change: Partial<Settings>) => void }) {
  const { editor, player, words } = useApp();
  const { ready, draft, viewing, base, error } = useEditorState();
  const [output, setOutput] = useState(false);
  const [tab, setTab] = useState<'bar' | 'all'>('bar');
  const lastType = useRef<BarType>('video');
  const root = useRef<HTMLDivElement>(null);

  const plot = viewing ?? draft;
  const videoPlot = viewing ?? base;
  const render = videoPlot && draft.renders.find((item) => item.version === videoPlot.version);
  const showsOutput = output && !!render;
  const diff = useMemo(() => (viewing ? null : diffPlots(base, draft)), [viewing, base, draft]);
  const total = totalDuration(plot.bars);
  useEffect(() => player.setDuration(total), [player, total]);
  useEffect(() => void (document.title = draft.title ? `${draft.title} - video-plot-editor` : 'video-plot-editor'), [draft.title]);

  async function view(version: number | null) {
    const from = editor.shown.bars;
    const time = player.time;
    await editor.view(version);
    const to = editor.shown.bars;
    player.setDuration(totalDuration(to));
    player.seek(sameScene(from, to, time));
  }

  function create(type: BarType, start: number, lane: number) {
    lastType.current = type;
    setTab('bar');
    editor.addBar(type, Math.round(start * 10) / 10, lane, words.newName[type]);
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
    const onControl = e.target instanceof HTMLElement && e.target.closest('header, .input, .split') !== null;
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
    '--change': settings.changeColor, '--on-change': textOn(settings.changeColor),
    '--lock': settings.lockColor, '--on-lock': textOn(settings.lockColor),
    '--top': settings.top,
    '--left': settings.left === null ? `clamp(40vw, (100vh - 44px) * ${settings.top * plot.width / plot.height}, 72vw)` : `${settings.left * 100}vw`,
  } as React.CSSProperties;

  return (
    <div className="app" style={style} ref={root}>
      <Header settings={settings} onSettings={onSettings} output={showsOutput} outputVersion={render?.version ?? null} onOutput={setOutput}
        onView={(version) => void view(version)} onAdd={(type) => create(type, player.time, 0)}
        onRestore={() => { if (viewing) void view(null).then(() => editor.import(viewing)); }} />
      <Preview plot={plot} output={showsOutput && videoPlot ? { video: editor.backend.mediaUrl(render.video), plot: videoPlot } : null} />
      <Split axis="left" label={words.splitColumn} root={root} value={settings.left ?? Math.min(0.72, Math.max(0.4, ((innerHeight - 44) * settings.top * plot.width) / plot.height / innerWidth))}
        onChange={(left) => onSettings({ left })} />
      <Inspector tab={tab} onTab={setTab} />
      <Split axis="top" label={words.splitRow} root={root} value={settings.top} onChange={(top) => onSettings({ top })} />
      <Timeline plot={plot} diff={diff} onCreate={(start, lane) => create(lastType.current, start, lane)} onSelectBar={() => setTab('bar')} />
    </div>
  );
}

interface SplitProps {
  axis: 'top' | 'left';
  label: string;
  root: React.RefObject<HTMLDivElement | null>;
  value: number;
  onChange: (value: number) => void;
}

function Split({ axis, label, root, value, onChange }: SplitProps) {
  const set = (next: number) => onChange(Math.min(0.85, Math.max(0.2, next)));
  return (
    <div className={`split ${axis}`} role="separator" tabIndex={0} aria-label={label} aria-orientation={axis === 'top' ? 'horizontal' : 'vertical'}
      aria-valuemin={20} aria-valuemax={85} aria-valuenow={Math.round(value * 100)}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!e.buttons || !e.currentTarget.hasPointerCapture(e.pointerId) || !root.current) return;
        const box = root.current.getBoundingClientRect();
        const header = root.current.querySelector('header')?.offsetHeight ?? 0;
        set(axis === 'left' ? (e.clientX - box.left) / box.width : (e.clientY - box.top - header) / (box.height - header));
      }}
      onKeyDown={(e) => {
        const back = axis === 'left' ? 'ArrowLeft' : 'ArrowUp';
        const forward = axis === 'left' ? 'ArrowRight' : 'ArrowDown';
        if (e.key !== back && e.key !== forward) return;
        e.preventDefault();
        set(value + (e.key === back ? -0.02 : 0.02));
      }} />
  );
}
