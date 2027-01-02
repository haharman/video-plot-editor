import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { arrange } from '../core/layout.ts';
import type { Range } from '../core/notes.ts';
import type { BarType } from '../core/schema.ts';
import { moveBars, POINT_SPAN, sameScene, settleLanes, totalDuration } from '../core/timeline.ts';
import { AppContext, useApp, useEditorState } from './context.ts';
import { Deck } from './Deck.tsx';
import type { Editor } from './editor.ts';
import { jsonName } from './filename.ts';
import { Glass } from './Glass.tsx';
import { Header } from './Header.tsx';
import { WORDS } from './i18n.ts';
import { Inspector } from './Inspector.tsx';
import { Notes, useNoted } from './Notes.tsx';
import { fitsTwo, leftWidth, PANEL_MIN, panesFor, TABS, type Tab } from './panels.ts';
import { RATES, type Player } from './player.ts';
import { Preview } from './Preview.tsx';
import { colorVars, useSettings, type Settings } from './settings.ts';
import { Timeline, type Mark } from './Timeline.tsx';

export function App({ editor, player }: { editor: Editor; player: Player }) {
  const [settings, setSettings] = useSettings();
  const words = WORDS[settings.lang];
  const app = useMemo(() => ({ editor, player, words }), [editor, player, words]);
  useEffect(() => editor.start(), [editor]);
  useEffect(() => editor.setAutosave(settings.autosave), [editor, settings.autosave]);
  useEffect(() => {
    // The browser asks before it throws changes away.
    const onLeave = (e: BeforeUnloadEvent) => { if (!settings.autosave && editor.getState().unsaved) e.preventDefault(); };
    addEventListener('beforeunload', onLeave);
    return () => removeEventListener('beforeunload', onLeave);
  }, [editor, settings.autosave]);
  useEffect(() => void (document.documentElement.lang = settings.lang), [settings.lang]);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.style.setProperty('--your-hue', String(settings.hue));
  }, [settings.theme, settings.hue]);
  return (
    <AppContext value={app}>
      <Workspace settings={settings} onSettings={setSettings} />
    </AppContext>
  );
}

const onResize = (listener: () => void) => {
  addEventListener('resize', listener);
  return () => removeEventListener('resize', listener);
};
/** Below this width the menus take a second row. Keep it in step with styles.css. */
const headerHeight = (width: number) => (width < 760 ? 55 : 32);
/** The line below the header that says why nothing can be edited, as in styles.css. */
const STRIP = 30;

const typing = (target: EventTarget | null) => target instanceof HTMLElement && target.matches('input, textarea, select');

function Workspace({ settings, onSettings }: { settings: Settings; onSettings: (change: Partial<Settings>) => void }) {
  const { editor, player, words } = useApp();
  const { ready, draft, viewing, held, filmed, error, arrived } = useEditorState();
  const [output, setOutput] = useState(false);
  /** The panels last opened, the newest first. */
  const [recent, setRecent] = useState<Tab[]>([...TABS]);
  const open = (tab: Tab) => setRecent((tabs) => [tab, ...tabs.filter((other) => other !== tab)]);
  /** The part of the video that was clicked in the release notes. */
  const [range, setRange] = useState<Range | null>(null);
  const noted = useNoted();
  const width = useSyncExternalStore(onResize, () => innerWidth);
  const height = useSyncExternalStore(onResize, () => innerHeight);
  const [lanes, setLanes] = useState(0);
  /** The range being marked while an add button is held. */
  const [mark, setMark] = useState<Mark | null>(null);
  const arranged = useRef<boolean>(undefined);

  const plot = viewing ?? draft;
  const videoPlot = viewing ?? filmed;
  const video = videoPlot && draft.renders.find((item) => item.version === videoPlot.version)?.video;
  const total = totalDuration(plot.bars);
  useEffect(() => player.setDuration(total), [player, total]);
  useEffect(() => void (player.loop = settings.loop), [player, settings.loop]);
  useEffect(() => player.setMuted(settings.muted), [player, settings.muted]);
  useEffect(() => void (document.title = draft.title ? `${jsonName(draft.title)} - video-plot-editor` : 'video-plot-editor'), [draft.title]);

  // The player and the part take turns: using one ends the other.
  useEffect(() => {
    if (!range) return;
    player.pause();
    const { time } = player;
    return player.subscribe(() => { if (player.playing || player.time !== time) setRange(null); });
  }, [player, range]);

  async function view(version: number | null) {
    const from = editor.shown.bars;
    const time = player.time;
    await editor.view(version);
    const to = editor.shown.bars;
    player.setDuration(totalDuration(to));
    player.seek(sameScene(from, to, time));
  }

  function create(type: BarType, start: number, lane: number, duration?: number) {
    open('bar');
    editor.addBar(type, start, lane, words.newName[type], duration);
  }

  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      return editor.save();
    }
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
    // Text that is marked somewhere is what the browser copies.
    if (control && !e.altKey && !e.shiftKey && getSelection()?.isCollapsed !== false) {
      const key = e.key.toLowerCase();
      if (key === 'c' && selection.length) return act(() => editor.copy(selection));
      if (key === 'x' && selection.length) return act(() => editor.cut(selection));
      if (key === 'v') return act(() => editor.paste(player.time));
    }
    if (control || e.altKey) return;
    const onControl = e.target instanceof HTMLElement && e.target.closest('header, .deck, .input, .split, .add-menu') !== null;
    switch (e.key) {
      case ' ':
        // A focused button keeps its own Space.
        if (!onControl) act(player.toggle);
        break;
      case 'Tab':
        // Shift+Tab and Tab inside the panels still move the focus.
        if (!onControl && !e.shiftKey && video) act(() => setOutput(!output));
        break;
      case 'Delete':
      case 'Backspace':
        act(() => editor.removeBars(selection));
        break;
      case 'd':
      case 'D':
        // Held down, it would fill the timeline.
        if (!e.repeat) act(() => editor.duplicate(selection, e.shiftKey));
        break;
      case 'Escape':
        setRange(null);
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
      case 'm':
      case 'M':
        if (!e.repeat) act(() => onSettings({ muted: !settings.muted }));
        break;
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
  // The notes of a new version open by themselves, but never take a field away from someone typing in it.
  useEffect(() => {
    if (arrived !== null && !typing(document.activeElement)) open('notes');
  }, [arrived]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keys.current(e);
    // Clicking a button must not leave the focus there, or Space and Tab would act on it.
    const keepFocus = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest('button') && !typing(document.activeElement)) e.preventDefault();
    };
    addEventListener('keydown', onKey);
    // Marked text would otherwise stay marked, and be what Ctrl+C copies, while a bar is clicked.
    const unmark = (e: PointerEvent) => {
      if (getSelection()?.isCollapsed === false && !(e.target instanceof Element && e.target.closest('.notes-list, .question, input, textarea'))) getSelection()?.removeAllRanges();
    };
    addEventListener('mousedown', keepFocus);
    addEventListener('pointerdown', unmark);
    return () => {
      removeEventListener('keydown', onKey);
      removeEventListener('mousedown', keepFocus);
      removeEventListener('pointerdown', unmark);
    };
  }, []);

  if (!ready) return <p className="loading">{error}</p>;
  const ratio = plot.width / plot.height;
  const header = headerHeight(width) + (held ? STRIP : 0);
  const { beside, short, preview, timeline } = arrange({ width, height, header, ratio, lanes }, settings, arranged.current);
  arranged.current = beside;
  /** Each form of the timeline keeps its own borders. */
  const drag = (change: Partial<Settings['short']>) => onSettings(short ? { short: { ...settings.short, ...change } } : change);
  const room = beside ? width - preview.width : width;
  const showsNotes = panesFor(room, settings.sides, recent).some((pane) => pane.open === 'notes');
  const notedVideo = noted && draft.renders.find((item) => item.version === noted.version)?.video;
  const first = leftWidth(room, settings.panels);
  const style = {
    ...colorVars(settings.colors),
    '--ratio': ratio, '--header': `${header}px`, '--top': `${preview.height}px`, '--left': `${preview.width}px`, '--timeline': `${timeline}px`, '--first': `${first}px`,
  } as React.CSSProperties;

  return (
    <div className={`app ${beside ? 'beside' : 'stacked'} ${short ? 'short' : ''}`} style={style}>
      {settings.theme === 'glass' && <Glass />}
      <Header settings={settings} onSettings={onSettings} onOpen={open} onView={(version) => void view(version)}
        screen={{ output: video ? output : null, short }} onOutput={setOutput}
        onRestore={() => { if (viewing) void view(null).then(() => editor.rewind(viewing)); }} />
      <Preview plot={plot} onClick={() => open('all')} showsOutput={output} output={video && videoPlot ? { video: editor.backend.mediaUrl(video), plot: videoPlot } : null}
        clip={showsNotes && notedVideo ? { video: editor.backend.mediaUrl(notedVideo), range } : null} />
      {beside ? (
        <>
          <Split name="top" label={words.splitRow} onReset={() => drag({ top: null })}
            size={preview.height} onSize={(top) => drag({ top: clamp(top / (height - header), 0.1, 0.9) })} />
          <Split name="left" label={words.splitColumn} onReset={() => drag({ left: null })}
            size={preview.width} onSize={(left) => drag({ left: clamp(left / width, 0.2, 0.8) })} />
        </>
      ) : (
        <>
          <Split name="top" label={words.splitRow} onReset={() => onSettings({ preview: null })} size={preview.height} onSize={(size) => onSettings({ preview: Math.max(0, size) })} />
          <Split name="timeline" label={words.splitTimeline} onReset={() => onSettings({ timeline: null })} size={timeline} onSize={(size) => onSettings({ timeline: Math.max(0, size) })} />
        </>
      )}
      <Deck settings={settings} short={short} onSettings={onSettings} onMark={setMark} onAdd={create} />
      <Timeline plot={plot} mark={mark} onMark={setMark} onLanes={setLanes} onCreate={create} onSelectBar={() => open('bar')} />
      <Inspector width={room} sides={settings.sides} recent={recent} onOpen={open}
        onMove={(tab, side) => { onSettings({ sides: { ...settings.sides, [tab]: side } }); open(tab); }}
        notes={<Notes arrived={arrived} onSeen={editor.seen} playing={range !== null} onPlay={setRange} onOpen={open}
          opensBeside={(tab) => fitsTwo(room) && settings.sides[tab] !== settings.sides.notes} />}
        border={<Split name="panels" label={words.splitPanels} onReset={() => onSettings({ panels: null })}
          size={first} onSize={(size) => onSettings({ panels: clamp(size, PANEL_MIN, room - PANEL_MIN) / room })} />} />
    </div>
  );
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

interface SplitProps {
  name: 'top' | 'left' | 'timeline' | 'panels';
  label: string;
  /** Pixels of the part before the border. */
  size: number;
  onSize: (size: number) => void;
  onReset: () => void;
}

/** A border to drag. Arrow keys move it too, and a double click puts it back. */
function Split({ name, label, size, onSize, onReset }: SplitProps) {
  const sideways = name === 'left' || name === 'panels';
  const [back, forward] = sideways ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
  const grab = useRef(0);
  const at = (e: React.PointerEvent) => (sideways ? e.clientX : e.clientY);
  return (
    <div className={`split ${name}`} role="separator" tabIndex={0} aria-label={label} aria-orientation={sideways ? 'vertical' : 'horizontal'}
      onDoubleClick={onReset}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        grab.current = at(e) - size;
      }}
      onPointerMove={(e) => { if (e.buttons && e.currentTarget.hasPointerCapture(e.pointerId)) onSize(at(e) - grab.current); }}
      onKeyDown={(e) => {
        if (e.key !== back && e.key !== forward) return;
        e.preventDefault();
        onSize(size + (e.key === back ? -16 : 16));
      }} />
  );
}
