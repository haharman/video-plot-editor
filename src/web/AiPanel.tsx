import { useEffect, useState } from 'react';
import { useApp, useEditorState } from './context.ts';
import { Dropdown } from './Dropdown.tsx';

/** What is known about the version that was handed over: read or not, and since when. It does not guess whether the AI is at work. */
export function AiPanel({ copied, onCopy }: { copied: boolean | null; onCopy: (version: number) => void }) {
  const { editor, words } = useApp();
  const { ai, pending } = useEditorState();
  const now = useNow();
  if (pending === null) return ai.waiting ? <span className="ai-state waiting" title={words.aiReady}><span><i className="dot" /><b>{words.aiWaiting}</b></span></span> : null;

  const state = ai.read ? 'read' : 'unread';
  const since = ai.read ?? ai.handed;
  const text = copied === null ? words[state](pending) : copied ? words.copied : words.copyFailed;
  const ago = copied === null && since ? words.ago(Math.floor((now - Date.parse(since)) / 60_000)) : '';
  return (
    <Dropdown className="ai" button={`ai-state ${state}`} label={text} title={words[`${state}Hint`]}
      // The key lets every change come in with its own little motion.
      face={<span key={text}><i className="dot" /><b role="status">{text}</b>{ago && <small>{ago}</small>}</span>}>
      {(close) => (
        <>
          <button className="row" role="menuitem" onClick={() => { close(); onCopy(pending); }}>{words.copy}</button>
          <button className="row" role="menuitem" onClick={() => { close(); void editor.recall(); }}>{words.recall}</button>
        </>
      )}
    </Dropdown>
  );
}

function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
