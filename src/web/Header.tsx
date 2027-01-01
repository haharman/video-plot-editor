import { useEffect, useState } from 'react';
import { copyText } from './clipboard.ts';
import { openQuestions, useApp, useEditorState } from './context.ts';
import { baseName, jsonName } from './filename.ts';
import { AppIcon, Icon } from './icons.tsx';
import { Menus } from './Menus.tsx';
import type { Quality } from '../core/schema.ts';
import type { Tab } from './panels.ts';
import type { Settings } from './settings.ts';
import { AiPanel } from './AiPanel.tsx';
import { HandOver } from './HandOver.tsx';
import { Versions } from './Versions.tsx';

/** How long the button is busy at least, and the motion `take` in styles.css. */
const BUSY_MS = 300;
const TAKE_MS = 320;
const COPIED_MS = 2000;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

interface Props {
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  onView: (version: number | null) => void;
  onRestore: () => void;
  onOpen: (tab: Tab) => void;
}

export function Header({ settings, onSettings, onView, onRestore, onOpen }: Props) {
  const { editor, words } = useApp();
  const { draft, viewing, pending, pendingPlot, base, ai, unsaved } = useEditorState();
  const open = openQuestions(draft);
  const [sending, setSending] = useState<'busy' | 'leaving' | null>(null);
  /** Set for a moment after the prompt was copied: whether it worked. */
  const [copied, setCopied] = useState<boolean | null>(null);
  useEffect(() => {
    if (copied === null) return;
    const timer = setTimeout(() => setCopied(null), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const copyPrompt = (version: number, quality?: Quality) => copyText(words.prompt(version, quality === 'plot', `${ai.command} diff v${version} --dir "${ai.dir}"`));

  const send = async (quality: Quality) => {
    setSending('busy');
    // Browsers let a page copy only right after the click, so this does not wait for the version.
    const [worked] = await Promise.all([copyPrompt(draft.version, quality), editor.handOff(quality), pause(BUSY_MS)]);
    if (editor.getState().pending !== null) {
      setCopied(worked);
      setSending('leaving');
      await pause(TAKE_MS);
    }
    setSending(null);
  };

  return (
    <header>
      <div className="side">
        <AppIcon />
        <Menus settings={settings} onSettings={onSettings} onOpen={onOpen} />
      </div>
      <div className="document">
        <FileName />
        {/* With autosave it would only flash up. */}
        {unsaved && !settings.autosave && <i className="unsaved" role="img" aria-label={words.unsaved} title={words.unsaved} />}
        <Versions onView={onView} />
        {(viewing ? draft.renders.some((render) => render.version === viewing.version) : base) && <button className="tool notes" aria-label={words.notes} title={words.notes} onClick={() => onOpen('notes')}><Icon name="notes" size={14} /></button>}
      </div>
      <div className="side end">
      {open > 0 && !viewing && <button className="tool bell" aria-label={words.questions(open)} title={words.questions(open)} onClick={() => onOpen('ask')}><Icon name="bell" size={16} /><b className="count">{open}</b></button>}
      {viewing ? (
        <button className="send" title={words.restoreHint(viewing.version, draft.version)} onClick={onRestore}><Icon name="rewind" size={13} />{words.restore}</button>
      ) : (
        <>
          <AiPanel copied={copied} onCopy={(version) => void copyPrompt(version, pendingPlot?.quality).then(setCopied)} />
          {(pending === null || sending) && <HandOver sending={sending} onSend={(quality) => void send(quality)} />}
        </>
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
