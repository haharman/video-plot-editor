import { useEffect, useRef, useState, type ReactNode } from 'react';

interface Props {
  className: string;
  /** Class of the button; `on` is added while open. */
  button: string;
  label: string;
  title?: string;
  disabled?: boolean;
  face: ReactNode;
  /** The rows, with class `row`. `close` is to be called once one is chosen. */
  children: (close: () => void) => ReactNode;
}

/** Moves the focus to the next entry of a menu, round and round. */
export function stepFocus(menu: HTMLElement | null, key: string): void {
  const rows = [...(menu?.querySelectorAll<HTMLButtonElement>('.row:not(:disabled)') ?? [])];
  const at = rows.indexOf(document.activeElement as HTMLButtonElement);
  rows[key === 'ArrowDown' ? (at + 1) % rows.length : (at <= 0 ? rows.length : at) - 1]?.focus();
}

/** A button that unfolds a few choices. The first takes the focus, so that Enter picks it and arrows move on. */
export function Dropdown({ className, button, label, title, disabled, face, children }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLButtonElement>('.row')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (!['Escape', 'ArrowUp', 'ArrowDown', 'Backspace', 'Delete'].includes(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'Escape') {
        setOpen(false);
        root.current?.querySelector('button')?.focus();
      }
      if (e.key.startsWith('Arrow')) stepFocus(root.current, e.key);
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

  return (
    <div className={`dropdown ${className}`} ref={root}>
      <button className={open ? `${button} on` : button} aria-haspopup="true" aria-expanded={open} title={title} disabled={disabled} onClick={() => setOpen(!open)}>{face}</button>
      {open && <div className="popover" role="menu" aria-label={label}>{children(close)}</div>}
    </div>
  );
}
