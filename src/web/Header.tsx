import { useState } from 'react';
import { openQuestions, useApp, useEditorState } from './context.ts';
import { baseName, jsonName } from './filename.ts';
import { AppIcon, Icon } from './icons.tsx';
import { Menus } from './Menus.tsx';
import type { Settings } from './settings.ts';
import { HandOver } from './HandOver.tsx';
import { Versions } from './Versions.tsx';

interface Props {
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  onView: (version: number | null) => void;
  onRestore: () => void;
  onAsk: () => void;
}

export function Header({ settings, onSettings, onView, onRestore, onAsk }: Props) {
  const { editor, words } = useApp();
  const { draft, viewing, pending } = useEditorState();
  const open = openQuestions(draft);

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
      {open > 0 && !viewing && <button className="tool bell" aria-label={words.questions(open)} title={words.questions(open)} onClick={onAsk}><Icon name="bell" size={16} /><b className="count">{open}</b></button>}
      {viewing ? (
        <button className="send" title={words.restoreHint(viewing.version, draft.version)} onClick={onRestore}><Icon name="rewind" size={13} />{words.restore}</button>
      ) : pending !== null ? (
        <div className="working"><span>{words.working(pending)}</span><button className="send quiet" onClick={() => void editor.recall()}>{words.recall}</button></div>
      ) : (
        <HandOver />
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
