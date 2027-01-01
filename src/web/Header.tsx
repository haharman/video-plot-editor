import { useState } from 'react';
import { useApp, useEditorState } from './context.ts';
import { baseName, jsonName } from './filename.ts';
import icon from './icon.svg';
import { Menus } from './Menus.tsx';
import type { Settings } from './settings.ts';

const SHOWN_VERSIONS = 3;

interface Props {
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  onView: (version: number | null) => void;
  onRestore: () => void;
}

export function Header({ settings, onSettings, onView, onRestore }: Props) {
  const { editor, words } = useApp();
  const { draft, viewing, pending } = useEditorState();
  const finished = draft.renders.map((render) => render.version).sort((a, b) => a - b);
  const older = finished.slice(0, -SHOWN_VERSIONS);

  return (
    <header>
      <div className="side">
        <img className="app-icon" src={icon} alt="" />
        <Menus settings={settings} onSettings={onSettings} />
      </div>
      <FileName />
      <div className="side end">
      <div className="seg versions">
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
      {viewing ? (
        <button className="send" onClick={onRestore}>{words.restore}</button>
      ) : pending !== null ? (
        <div className="working"><span>{words.working(pending)}</span><button className="send quiet" onClick={() => void editor.recall()}>{words.recall}</button></div>
      ) : (
        <button className="send" disabled={draft.bars.length + draft.instructions.length === 0} onClick={() => void editor.handOff()}>{words.send}</button>
      )}
      </div>
    </header>
  );
}

/** The document's name, always shown as a .json file. While typing it stays as typed. */
function FileName() {
  const { editor, words } = useApp();
  const { draft, viewing } = useEditorState();
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input className="title" aria-label={words.fileName} title={words.fileName} placeholder={words.untitled} spellCheck={false} disabled={viewing !== null}
      value={typed ?? jsonName(draft.title)}
      onFocus={(e) => {
        const shown = jsonName(draft.title);
        setTyped(shown);
        // Like Explorer: the name is selected, the extension is not.
        const field = e.currentTarget;
        requestAnimationFrame(() => field.setSelectionRange(0, baseName(shown).length));
      }}
      onChange={(e) => {
        const text = e.target.value;
        setTyped(text);
        editor.edit((plot) => ({ ...plot, title: baseName(text) }), 'title');
      }}
      onBlur={() => setTyped(null)}
      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === 'Escape') && !e.nativeEvent.isComposing) e.currentTarget.blur(); }} />
  );
}
