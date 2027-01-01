import { useEffect, useState } from 'react';
import { useApp, useEditorState } from './context.ts';
import { Dropdown } from './Dropdown.tsx';

/** Whether the AI is there and what it is doing. Unfolds to what the human can do about it. */
export function AiPanel() {
  const { editor, words } = useApp();
  const { ai, pending } = useEditorState();
  const working = pending !== null && ai.received?.version === pending;
  const [state, text] = working ? ['working', words.working(pending)]
    : pending !== null ? ['queued', words.aiQueued(pending)]
    : ai.waiting ? ['waiting', words.aiWaiting] : ['away', words.aiAway];

  return (
    // The key lets every change of state come in with its own little motion.
    <Dropdown className="ai" button={`ai-state ${state}`} label={text} title={text} face={<span key={state}><i className="dot" /><b>{text}</b></span>}>
      {() => (
        <div className="ai-panel">
          <p className="ai-head"><i className={`dot ${state}`} />{text}</p>
          {working ? <Taken at={ai.received!.at} /> : ai.waiting ? <p className="note">{words.aiReady}</p> : <Call text={words.aiPrompt(ai.command, ai.dir)} />}
          {pending !== null && <button className="send quiet" onClick={() => void editor.recall()}>{words.recall}</button>}
        </div>
      )}
    </Dropdown>
  );
}

function Taken({ at }: { at: string }) {
  const { words } = useApp();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, []);
  return <><p>{words.aiTaken(Math.max(0, Math.floor((now - Date.parse(at)) / 60_000)))}</p><p className="note">{words.aiTakenHint}</p></>;
}

/** Nobody is waiting: what to tell Claude Code so that somebody is. */
function Call({ text }: { text: string }) {
  const { words } = useApp();
  const [copied, setCopied] = useState(false);
  return (
    <>
      <p className="note">{words.aiCall}</p>
      <p className="prompt">{text}</p>
      <button className="send" onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}>{copied ? words.copied : words.copy}</button>
    </>
  );
}
