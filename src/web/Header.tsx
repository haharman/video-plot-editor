import { useEffect, useRef, useState } from 'react';
import { PlotSchema, type BarType } from '../core/schema.ts';
import { useApp, useEditorState, usePlayer } from './context.ts';
import { Icon } from './icons.tsx';
import { RATES } from './player.ts';
import { SWATCHES, type Settings } from './settings.ts';

const SHOWN_VERSIONS = 3;
const TYPES: BarType[] = ['video', 'subtitle', 'instruction'];

interface Props {
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  output: boolean;
  outputVersion: number | null;
  onOutput: (output: boolean) => void;
  onView: (version: number | null) => void;
  onAdd: (type: BarType) => void;
  onRestore: () => void;
}

export function Header({ settings, onSettings, output, outputVersion, onOutput, onView, onAdd, onRestore }: Props) {
  const { editor, words } = useApp();
  const { draft, viewing, pending, canUndo, canRedo } = useEditorState();
  const finished = draft.renders.map((render) => render.version).sort((a, b) => a - b);
  const older = finished.slice(0, -SHOWN_VERSIONS);

  return (
    <header>
      <input className="title" aria-label={words.untitled} placeholder={words.untitled} value={draft.title} disabled={viewing !== null}
        onChange={(e) => editor.edit((plot) => ({ ...plot, title: e.target.value }), 'title')} />
      <div className="seg">
        {older.length > 0 && (
          <select aria-label={words.older} className={viewing && older.includes(viewing.version) ? 'on' : ''}
            value={viewing && older.includes(viewing.version) ? viewing.version : ''} onChange={(e) => onView(Number(e.target.value))}>
            <option value="" disabled hidden>{words.older}</option>
            {older.map((version) => <option key={version} value={version}>v{version}</option>)}
          </select>
        )}
        {finished.slice(-SHOWN_VERSIONS).map((version) => (
          <button key={version} className={viewing?.version === version ? 'on' : ''} aria-pressed={viewing?.version === version} onClick={() => onView(version)}>
            v{version}
          </button>
        ))}
        <button className={viewing ? '' : 'on'} aria-pressed={!viewing} onClick={() => onView(null)}>v{draft.version} {words.draft}</button>
      </div>
      <Transport />
      <div className="seg">
        <button className={output ? '' : 'on'} aria-pressed={!output} onClick={() => onOutput(false)}>{words.mock}</button>
        <button className={output ? 'on' : ''} aria-pressed={output} disabled={outputVersion === null}
          title={outputVersion === null ? words.noVideo : undefined} onClick={() => onOutput(true)}>
          {outputVersion === null ? words.noVideo : words.videoOf(outputVersion)}
        </button>
      </div>
      <div className="tools">
        {TYPES.map((type) => (
          <button key={type} className="tool add" title={words.add[type]} aria-label={words.add[type]} disabled={viewing !== null} onClick={() => onAdd(type)}>
            <Icon name="plus" size={11} /><Icon name={type} size={17} />
          </button>
        ))}
      </div>
      <div className="tools end">
        <button className="tool" title={words.undo} aria-label={words.undo} disabled={!canUndo || viewing !== null} onClick={editor.undo}><Icon name="undo" size={17} /></button>
        <button className="tool" title={words.redo} aria-label={words.redo} disabled={!canRedo || viewing !== null} onClick={editor.redo}><Icon name="redo" size={17} /></button>
        <Menu settings={settings} onSettings={onSettings} />
      </div>
      {viewing ? (
        <button className="send" onClick={onRestore}>{words.restore}</button>
      ) : pending !== null ? (
        <div className="working"><span>{words.working(pending)}</span><button className="send quiet" onClick={() => void editor.recall()}>{words.recall}</button></div>
      ) : (
        <button className="send" disabled={draft.bars.length + draft.instructions.length === 0} onClick={() => void editor.handOff()}>{words.send}</button>
      )}
    </header>
  );
}

function Transport() {
  const { player, words } = useApp();
  const playing = usePlayer((p) => p.playing);
  const time = usePlayer((p) => p.time.toFixed(2));
  const duration = usePlayer((p) => p.duration.toFixed(2));
  const rate = usePlayer((p) => p.rate);
  const at = RATES.indexOf(rate);
  const label = playing ? words.pause : words.play;
  return (
    <div className="transport">
      <button className="tool" aria-label={label} title={label} onClick={player.toggle}><Icon name={playing ? 'pause' : 'play'} size={18} /></button>
      <b>{time}</b><span>/ {duration}</span>
      <div className="rate" role="group" aria-label={words.speed}>
        <button className="tool" aria-label={words.slower} disabled={at <= 0} onClick={() => player.setRate(RATES[at - 1] ?? rate)}><Icon name="minus" size={12} /></button>
        <button className="value" title={words.speed} onClick={() => player.setRate(1)}>{{ 0.25: '1/4', 0.5: '1/2', 0.75: '3/4' }[rate] ?? rate}×</button>
        <button className="tool" aria-label={words.faster} disabled={at >= RATES.length - 1} onClick={() => player.setRate(RATES[at + 1] ?? rate)}><Icon name="plus" size={12} /></button>
      </div>
    </div>
  );
}

function Menu({ settings, onSettings }: Pick<Props, 'settings' | 'onSettings'>) {
  const { editor, words } = useApp();
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !root.current?.contains(e.target as Node)) setOpen(false);
    };
    addEventListener('pointerdown', close);
    addEventListener('keydown', close);
    return () => {
      removeEventListener('pointerdown', close);
      removeEventListener('keydown', close);
    };
  }, [open]);

  async function read(chosen: File | undefined) {
    if (!chosen) return;
    try {
      const parsed = PlotSchema.safeParse(JSON.parse(await chosen.text()));
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new Error(issue ? `${[issue.path.join('.'), issue.message].filter(Boolean).join(': ')}` : '');
      }
      editor.import(parsed.data);
      setProblem(null);
      setOpen(false);
    } catch (error) {
      setProblem((error as Error).message);
    }
  }

  function save() {
    const plot = editor.shown;
    const url = URL.createObjectURL(new Blob([`${JSON.stringify(plot, null, 2)}\n`], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(plot.title || 'plot').replace(/[\\/:*?"<>|]/g, '_')}-v${plot.version}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setOpen(false);
  }

  return (
    <div className="menu" ref={root}>
      <button className="tool" aria-label={words.menu} title={words.menu} aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="menu" size={17} /></button>
      {open && (
        <div className="popover">
          <button className="row" onClick={() => file.current?.click()}>{words.importJson}</button>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
          {problem !== null && <p className="problem">{words.badFile}<br />{problem}</p>}
          <button className="row" onClick={save}>{words.exportJson}</button>
          {(['changeColor', 'lockColor'] as const).map((key) => (
            <div key={key} className="colors" role="group" aria-label={words[key]}>
              <span>{words[key]}</span>
              {SWATCHES.map((color) => (
                <button key={color} className="swatch" style={{ background: color }} aria-label={color} aria-pressed={settings[key] === color} onClick={() => onSettings({ [key]: color })} />
              ))}
              <input type="color" aria-label={words.otherColor} title={words.otherColor} value={settings[key]} onChange={(e) => onSettings({ [key]: e.target.value })} />
            </div>
          ))}
          <div className="colors"><span>{words.language}</span>
            <div className="seg">{(['ja', 'en'] as const).map((lang) => (
              <button key={lang} className={settings.lang === lang ? 'on' : ''} onClick={() => onSettings({ lang })}>{lang === 'ja' ? '日本語' : 'English'}</button>
            ))}</div>
          </div>
          <h3>{words.shortcuts}</h3>
          <dl>{words.keys.map(([key, what]) => <div key={key}><dt>{key}</dt><dd>{what}</dd></div>)}</dl>
        </div>
      )}
    </div>
  );
}
