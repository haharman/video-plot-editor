import { useApp, useEditorState } from './context.ts';
import { Icon } from './icons.tsx';

/** One line below the header, while the AI works on another version than the one to edit. */
export function Strip({ onEdit }: { onEdit: () => void }) {
  const { editor, words } = useApp();
  const { held, apart, draft, viewing } = useEditorState();
  if (held) {
    return <div className="strip" role="status"><Icon name="lock" size={13} /><span>{words.rewriting}</span><button className="go" onClick={onEdit}>{words.editNow(draft.version)}</button></div>;
  }
  if (apart === null || viewing) return null;
  return <div className="strip over" role="status"><Icon name="warning" size={13} /><span>{words.apart(draft.version, apart)}</span><button className="tool" aria-label={words.dismiss} title={words.dismiss} onClick={editor.dismiss}><Icon name="close" size={12} /></button></div>;
}
