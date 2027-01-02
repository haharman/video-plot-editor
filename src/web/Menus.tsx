import { useEffect, useRef, useState } from 'react';
import { homepage, version } from '../../package.json';
import { PlotSchema } from '../core/schema.ts';
import { POINT_SPAN, tidyLanes } from '../core/timeline.ts';
import { useApp, useEditorState } from './context.ts';
import { baseName, downloadName } from './filename.ts';
import { Flyout } from './Flyout.tsx';
import { HueRing } from './HueRing.tsx';
import type { Controls as ControlList } from './i18n.ts';
import { Icon } from './icons.tsx';
import type { Tab } from './panels.ts';
import { TYPES } from './Timeline.tsx';
import { BAR_COLORS, THEMES, type Colors, type Settings, type Theme } from './settings.ts';

type Name = 'file' | 'edit' | 'view' | 'help';
/** In order, with the key that opens each one together with Alt. */
const MENUS: [Name, string][] = [['file', 'F'], ['edit', 'E'], ['view', 'V'], ['help', 'H']];

/** The entries with a second level. */
type Branch = 'theme' | 'colors' | 'keys';
/** So that the pointer can cut across other entries on its way to the second level. */
const CROSSING_MS = 150;
/** What the arrow keys reach first in the second level. */
const INSIDE = '.flyout :is(button, a, input)';

/** Keys look like keys; what is done with the mouse is plain text. */
const KEY = /^(Ctrl|Shift|Alt|Space|Tab|Backspace|.)$/;

const Controls = ({ list }: { list: ControlList }) => (
  <div className="controls">
    {list.map(([category, controls]) => (
      <section key={category}>
        <h3>{category}</h3>
        <dl>{controls.map(([what, ...how]) => <div key={what}><dt>{what}</dt><dd>{how.map((part) => (KEY.test(part) ? <kbd key={part} className="key">{part}</kbd> : <span key={part}>{part}</span>))}</dd></div>)}</dl>
      </section>
    ))}
  </div>
);

/** What the view menu switches besides the settings. Null where there is nothing to choose. */
export interface OnScreen {
  /** Whether the video is shown instead of the placeholders. */
  output: boolean | null;
  /** As in core/layout.ts. */
  short: boolean | null;
}

interface Props {
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  screen: OnScreen;
  onOutput: (output: boolean) => void;
  onOpen: (tab: Tab) => void;
}

/** A Windows-style menu bar: click or Alt+letter opens a menu, then the pointer or the arrow keys move along. */
export function Menus({ settings, onSettings, screen: { output, short }, onOutput, onOpen }: Props) {
  const { editor, player, words } = useApp();
  const { base, viewing, selection, copied, canUndo, canRedo } = useEditorState();
  const [open, setOpen] = useState<Name | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [ring, setRing] = useState(false);
  const [branch, setBranch] = useState<Branch | null>(null);
  const crossing = useRef(0);
  /** Set when the arrow keys opened the second level: they also go on in there. */
  const entering = useRef(false);
  const show = (next: Branch | null) => {
    clearTimeout(crossing.current);
    setBranch(next);
  };
  const root = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const take = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const hit = MENUS.find(([, letter]) => e.code === `Key${letter}`);
        if (!hit) return;
        take();
        setOpen(open === hit[0] ? null : hit[0]);
        return;
      }
      if (!open) return;
      // The colour wheel has its own use for the arrow keys.
      if (e.key.startsWith('Arrow') && e.target instanceof Element && e.target.closest('[role=slider]')) return;
      const focused = document.activeElement;
      if (e.key === 'Escape') {
        take();
        setOpen(null);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        take();
        const row = focused?.closest('.colors');
        const swatches = [...(row?.querySelectorAll<HTMLElement>('button, input') ?? [])];
        const next = swatches[swatches.indexOf(focused as HTMLElement) + (e.key === 'ArrowLeft' ? -1 : 1)];
        if (next) return next.focus();
        const parent = focused?.closest<HTMLElement>('[data-branch]');
        if (e.key === 'ArrowLeft' && branch) {
          parent?.querySelector<HTMLElement>('.row')?.focus();
          return show(null);
        }
        if (e.key === 'ArrowRight') {
          if (focused?.closest('.flyout')) return;
          if (parent && branch !== parent.dataset.branch) {
            entering.current = true;
            return show(parent.dataset.branch as Branch);
          }
          const first = root.current?.querySelector<HTMLElement>(INSIDE);
          if (first) return first.focus();
        }
        const at = MENUS.findIndex(([name]) => name === open) + (e.key === 'ArrowLeft' ? -1 : 1);
        setOpen(MENUS[(at + MENUS.length) % MENUS.length]![0]);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        take();
        const level = focused?.closest('.popover') ?? root.current?.querySelector('.popover');
        // In the colours, up and down stay in the same column.
        const column = level?.matches('.flyout') ? [...(focused?.closest('.colors')?.children ?? [])].indexOf(focused!) : -1;
        const rows = [...(level?.querySelectorAll<HTMLElement>(column >= 0 ? `.colors > :nth-child(${column + 1})` : ':is(button, a).row:not(:disabled)') ?? [])].filter((row) => row.closest('.popover') === level);
        const at = rows.indexOf(focused as HTMLElement);
        rows[e.key === 'ArrowDown' ? (at + 1) % rows.length : (at <= 0 ? rows.length : at) - 1]?.focus();
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        // Not while a menu is open: the bars are out of mind.
        take();
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(null);
    };
    addEventListener('keydown', onKey, true);
    addEventListener('pointerdown', onPointer);
    return () => {
      removeEventListener('keydown', onKey, true);
      removeEventListener('pointerdown', onPointer);
    };
  }, [open, branch]);
  useEffect(() => {
    if (open !== 'file') setProblem(null);
    show(null);
    return () => clearTimeout(crossing.current);
  }, [open]);
  useEffect(() => {
    if (branch !== 'theme') setRing(false);
    if (entering.current) root.current?.querySelector<HTMLElement>(INSIDE)?.focus();
    entering.current = false;
  }, [branch]);

  async function read(chosen: File | undefined) {
    if (!chosen) return;
    try {
      const parsed = PlotSchema.safeParse(JSON.parse(await chosen.text()));
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new Error(issue ? [issue.path.join('.'), issue.message].filter(Boolean).join(': ') : '');
      }
      editor.import({ ...parsed.data, title: baseName(chosen.name) });
      setOpen(null);
    } catch (error) {
      setOpen('file');
      setProblem((error as Error).message);
    }
  }

  function exportFile() {
    const plot = editor.shown;
    const url = URL.createObjectURL(new Blob([`${JSON.stringify(plot, null, 2)}\n`], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = downloadName(plot.title);
    link.click();
    URL.revokeObjectURL(url);
  }

  const paint = (key: keyof Colors, color: string) => onSettings({ colors: { ...settings.colors, [key]: color } });
  const item = (label: string, run: () => void, { off = false, keys = '' } = {}) => (
    <button className="row" role="menuitem" disabled={off} onClick={() => { setOpen(null); run(); }}><span>{label}</span>{keys && <kbd>{keys}</kbd>}</button>
  );

  const check = (label: string, on: boolean, run: () => void, { off = false, keys = '' } = {}) => (
    <button className="row" role="menuitemcheckbox" aria-checked={on} disabled={off} onClick={run}>
      <span>{label}</span>{keys && <kbd>{keys}</kbd>}<span className="tick">{on && <Icon name="check" size={12} />}</span>
    </button>
  );
  const link = (label: string, href: string) => <a className="row" role="menuitem" href={href} target="_blank" rel="noreferrer" onClick={() => setOpen(null)}>{label}</a>;
  const more = (name: Branch, label: string, body: () => React.ReactNode) => (
    <div className="branch" data-branch={name}>
      <button className="row" role="menuitem" aria-haspopup="true" aria-expanded={branch === name} onClick={() => show(name)}><span>{label}</span><Icon name="right" size={11} /></button>
      {branch === name && <Flyout label={label}>{body()}</Flyout>}
    </div>
  );
  const onOver = (e: React.PointerEvent) => {
    const next = ((e.target as Element).closest<HTMLElement>('[data-branch]')?.dataset.branch ?? null) as Branch | null;
    clearTimeout(crossing.current);
    if (next !== branch) crossing.current = window.setTimeout(() => setBranch(next), CROSSING_MS);
  };

  const content: Record<Name, () => React.ReactNode> = {
    file: () => (
      <>
        {item(words.save, editor.save, { off: viewing !== null, keys: 'Ctrl+S' })}
        {check(words.autosave, settings.autosave, () => onSettings({ autosave: !settings.autosave }))}
        <hr />
        <button className="row" role="menuitem" disabled={viewing !== null} onClick={() => file.current?.click()}><span>{words.importJson}</span></button>
        {problem !== null && <p className="problem">{words.badFile}<br />{problem}</p>}
        {item(words.exportJson, exportFile)}
      </>
    ),
    edit: () => (
      <>
        {item(words.undo, editor.undo, { off: !canUndo || viewing !== null, keys: 'Ctrl+Z' })}
        {item(words.redo, editor.redo, { off: !canRedo || viewing !== null, keys: 'Ctrl+Y' })}
        <hr />
        {item(words.barMenu.duplicate, () => editor.duplicate(selection), { off: !selection.length || viewing !== null, keys: 'D' })}
        {item(words.barMenu.push, () => editor.duplicate(selection, true), { off: !selection.length || viewing !== null, keys: 'Shift+D' })}
        {item(words.barMenu.copy, () => editor.copy(selection), { off: !selection.length, keys: 'Ctrl+C' })}
        {item(words.barMenu.cut, () => editor.cut(selection), { off: !selection.length || viewing !== null, keys: 'Ctrl+X' })}
        {item(words.barMenu.paste, () => editor.paste(player.time), { off: !copied.length || viewing !== null, keys: 'Ctrl+V' })}
        {item(words.remove, () => editor.removeBars(selection), { off: !selection.length || viewing !== null, keys: 'Backspace' })}
        <hr />
        {item(words.selectAll, () => editor.select(editor.shown.bars.map((bar) => bar.id)), { keys: 'Ctrl+A' })}
        {item(words.tidy, () => editor.edit((plot) => { const bars = tidyLanes(plot.bars, POINT_SPAN); return bars === plot.bars ? plot : { ...plot, bars }; }), { off: viewing !== null })}
      </>
    ),
    view: () => (
      <>
        {item(words.notes, () => onOpen('notes'), { off: !base })}
        <hr />
        {check(words.showVideo, output === true, () => onOutput(!output), { off: output === null, keys: 'Tab' })}
        {check(words.loop, settings.loop, () => onSettings({ loop: !settings.loop }))}
        {check(words.wideTimeline, short !== true, () => onSettings({ wide: short === true }), { off: short === null })}
        <hr />
        {more('theme', words.theme, () => <>{(Object.keys(THEMES) as Theme[]).map((theme) => (
          <div key={theme} className="theme">
            <button className="row" role="menuitemradio" aria-checked={settings.theme === theme} onClick={() => onSettings({ theme })}>
              <i data-theme={theme} /><span>{THEMES[theme]}</span><span className="tick">{settings.theme === theme && <Icon name="check" size={12} />}</span>
            </button>
            {theme === 'yours' && <button className="hue" aria-label={words.hue} title={words.hue} aria-expanded={ring} onClick={() => { setRing(!ring); onSettings({ theme }); }} />}
          </div>
        ))}
        {ring && <HueRing label={words.hue} hue={settings.hue} onHue={(hue) => onSettings({ hue, theme: 'yours' })} />}</>)}
        {more('colors', words.barColors, () => TYPES.map((key) => (
          <div key={key} className="colors" role="group" aria-label={words.type[key]}>
            <span>{words.type[key]}</span>
            {BAR_COLORS.map((color) => (
              <button key={color} className="swatch" style={{ background: color }} aria-label={color} aria-pressed={settings.colors[key] === color} onClick={() => paint(key, color)} />
            ))}
            <input type="color" aria-label={words.otherColor} title={words.otherColor} value={settings.colors[key]} onChange={(e) => paint(key, e.target.value)} />
          </div>
        )))}
        <hr />
        <div className="colors"><span>{words.language}</span>
          <div className="seg">{(['ja', 'en'] as const).map((lang) => (
            <button key={lang} className={settings.lang === lang ? 'on' : ''} onClick={() => onSettings({ lang })}>{lang === 'ja' ? '日本語' : 'English'}</button>
          ))}</div>
        </div>
      </>
    ),
    help: () => (
      <>
        {more('keys', words.shortcuts, () => <Controls list={words.keys} />)}
        {link(words.howTo, `${homepage}/blob/main/${settings.lang === 'ja' ? 'README.ja.md' : 'README.md'}`)}
        <hr />
        {link(words.reportProblem, `${homepage}/issues/new`)}
        {link(words.repository, homepage)}
        <hr />
        <div className="row"><span>{words.appVersion}</span><kbd>{version}</kbd></div>
      </>
    ),
  };

  return (
    <nav className="menus" role="menubar" ref={root}>
      {MENUS.map(([name, letter]) => (
        <div className="menu" key={name}>
          <button className={open === name ? 'menu-name on' : 'menu-name'} role="menuitem" aria-haspopup="true" aria-expanded={open === name} aria-keyshortcuts={`Alt+${letter}`}
            onClick={() => setOpen(open === name ? null : name)} onPointerEnter={() => { if (open) setOpen(name); }}>
            {words.menus[name]}<span className="letter">({letter})</span>
          </button>
          {open === name && <div className="popover" role="menu" aria-label={words.menus[name]} onPointerOver={onOver}>{content[name]()}</div>}
        </div>
      ))}
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
    </nav>
  );
}
