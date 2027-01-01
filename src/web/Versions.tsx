import { useEffect, useRef, useState } from 'react';
import { useApp, useEditorState } from './context.ts';
import { Icon } from './icons.tsx';

/** The version on screen. Clicking it unfolds all of them, the newest first. */
export function Versions({ onView }: { onView: (version: number | null) => void }) {
  const { words } = useApp();
  const { draft, viewing } = useEditorState();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const shown = viewing?.version ?? draft.version;
  const earlier = [...draft.renders].sort((a, b) => b.version - a.version);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (!['Escape', 'ArrowUp', 'ArrowDown', 'Backspace', 'Delete'].includes(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'Escape') setOpen(false);
      if (!e.key.startsWith('Arrow')) return;
      const rows = [...(root.current?.querySelectorAll<HTMLButtonElement>('.row') ?? [])];
      const at = rows.indexOf(document.activeElement as HTMLButtonElement);
      rows[e.key === 'ArrowDown' ? (at + 1) % rows.length : (at <= 0 ? rows.length : at) - 1]?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    addEventListener('keydown', onKey, true);
    addEventListener('pointerdown', onPointer);
    return () => {
      removeEventListener('keydown', onKey, true);
      removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  const row = (version: number, note: string, target: number | null) => (
    <button key={version} className="row" role="menuitemradio" aria-checked={version === shown} onClick={() => { setOpen(false); onView(target); }}>
      <span className="tick">{version === shown && <Icon name="check" size={12} />}</span>
      <span>V{version}{target !== null && <em> View only</em>}</span>
      <small>{note}</small>
    </button>
  );
  return (
    <div className="versions" ref={root}>
      <button className={open ? 'version on' : 'version'} aria-haspopup="true" aria-expanded={open} title={words.chooseVersion} onClick={() => setOpen(!open)}>
        V{shown}{viewing && <em> View only</em>}<Icon name="down" size={10} />
      </button>
      {open && (
        <div className="popover" role="menu" aria-label={words.chooseVersion}>
          {row(draft.version, '', null)}
          {earlier.map((render) => row(render.version, render.note, render.version))}
        </div>
      )}
    </div>
  );
}
