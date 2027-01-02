import { useEffect, useState } from 'react';
import { useApp, useEditorState } from './context.ts';
import { Dropdown } from './Dropdown.tsx';

/** After this long without a change in the files, that is said instead of the time the AI has had. */
const STILL_MINUTES = 10;

/** What is known about the version that was handed over: whether the AI has begun, since when, and when its files last changed. */
export function AiPanel({ copied, onCopy }: { copied: boolean | null; onCopy: (version: number) => void }) {
  const { editor, words } = useApp();
  const { ai, pending } = useEditorState();
  const now = useNow();
  if (pending === null) return ai.waiting ? <span className="ai-state waiting" title={words.aiReady}><span><i className="dot" /><b>{words.aiWaiting}</b></span></span> : null;

  const state = ai.read ? 'read' : 'unread';
  const since = ai.read ?? ai.handed;
  const minutes = (from: string) => Math.max(0, Math.floor((now - Date.parse(from)) / 60_000));
  const active = ai.read && ai.active && ai.active > ai.read ? ai.active : null;
  const quiet = active ?? (ai.read && ai.watched && (ai.watched > ai.read ? ai.watched : ai.read));
  const idle = quiet ? minutes(quiet) : 0;
  const text = copied === null ? `V${pending} ${words[state]}` : copied ? words.copied : words.copyFailed;
  const time = copied !== null || !since ? '' : idle >= STILL_MINUTES ? words.still(words.elapsed(idle)) : words.elapsed(minutes(since));
  return (
    <Dropdown className="ai" button={`ai-state ${state}`} label={text} title={words[`${state}Hint`]}
      // The key lets every change come in with its own little motion.
      face={<span key={text}><i className="dot" /><b role="status">{copied === null ? <>V{pending}<span className="long"> {words[state]}</span></> : text}</b>{time && <small>{time}</small>}</span>}>
      {(close) => (
        <>
          {active && <p className="note">{words.lastChange} {words.ago(minutes(active))}</p>}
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
