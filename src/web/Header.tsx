import { useState } from 'react';
import { useApp, useEditorState } from './context.ts';
import { baseName, jsonName } from './filename.ts';
import { AppIcon, Icon } from './icons.tsx';
import { Menus } from './Menus.tsx';
import type { Settings } from './settings.ts';
import { Dropdown } from './Dropdown.tsx';
import { frameFor } from '../core/frame.ts';
import { Versions } from './Versions.tsx';

interface Props {
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  onView: (version: number | null) => void;
  onRestore: () => void;
}

const QUALITIES = ['draft', 'final'] as const;

export function Header({ settings, onSettings, onView, onRestore }: Props) {
  const { editor, words } = useApp();
  const { draft, viewing, pending } = useEditorState();

  return (
    <header>
      <div className="side">
        <AppIcon />
        <Menus settings={settings} onSettings={onSettings} />
      </div>
      <div className="document">
        <FileName />
        <Versions onView={onView} />
      </div>
      <div className="side end">
      {viewing ? (
        <button className="send" title={words.restoreHint(viewing.version, draft.version)} onClick={onRestore}><Icon name="rewind" size={13} />{words.restore}</button>
      ) : pending !== null ? (
        <div className="working"><span>{words.working(pending)}</span><button className="send quiet" onClick={() => void editor.recall()}>{words.recall}</button></div>
      ) : (
        <Dropdown className="hand-over" button="send" label={words.send} disabled={draft.bars.length + draft.instructions.length === 0}
          face={<><Icon name="robot" size={14} />{words.send}</>}>
          {(close) => QUALITIES.map((quality) => {
            const { width, height } = frameFor(draft, quality);
            return (
              <button key={quality} className="row" role="menuitem" onClick={() => { close(); void editor.handOff(quality); }}>
                <span>{words.quality[quality]}</span><small>{width} × {height}</small>
              </button>
            );
          })}
        </Dropdown>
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
