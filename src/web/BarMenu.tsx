import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Bar } from '../core/schema.ts';
import { useApp, useEditorState } from './context.ts';
import { stepFocus } from './Dropdown.tsx';
import { Icon, type IconName } from './icons.tsx';

const MARGIN = 4;

interface Props {
  /** The bar that was clicked, which is one of the selected. */
  bar: Bar;
  x: number;
  y: number;
  onClose: () => void;
}

/** What can be done with the selected bars, at the pointer. The keys shown in it work while it is open, too. */
export function BarMenu({ bar, x, y, onClose }: Props) {
  const { editor, words } = useApp();
  const { draft, selection, viewing } = useEditorState();
  const root = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const box = root.current!;
    const { offsetWidth: width, offsetHeight: height } = box;
    const flip = (at: number, size: number, room: number) => Math.max(MARGIN, at + size > room - MARGIN ? at - size : at);
    box.style.left = `${flip(x, width, innerWidth)}px`;
    box.style.top = `${flip(y, height, innerHeight)}px`;
  }, [x, y]);
  useEffect(() => {
    const before = document.activeElement;
    root.current!.focus();
    const onKey = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'Escape'].includes(e.key)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.key !== 'Escape') return stepFocus(root.current, e.key);
        close.current();
        if (before instanceof HTMLElement) before.focus();
      } else if ([' ', 'Enter'].includes(e.key) && document.activeElement?.closest('.bar-menu .row')) {
        // The focused entry takes it.
        e.stopImmediatePropagation();
      } else close.current();
    };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, []);

  const fixed = viewing !== null;
  const allLocked = !draft.bars.some((other) => selection.includes(other.id) && !other.locked);
  const item = (icon: IconName, label: string, keys: string, off: boolean, run: () => void) => (
    <button className="row" role="menuitem" disabled={off} onClick={() => { onClose(); run(); }}><Icon name={icon} size={14} /><span>{label}</span>{keys && <kbd>{keys}</kbd>}</button>
  );
  return (
    <div className="popover bar-menu" role="menu" aria-label={words.barMenu.name} tabIndex={-1} ref={root} onContextMenu={(e) => e.preventDefault()}>
      {item('duplicate', words.barMenu.duplicate, 'D', fixed, () => editor.duplicate(selection))}
      {item('copy', words.barMenu.copy, 'Ctrl+C', false, () => editor.copy(selection))}
      {item('cut', words.barMenu.cut, 'Ctrl+X', fixed || allLocked, () => editor.cut(selection))}
      <hr />
      {bar.locked
        ? item('unlock', words.barMenu.unlock, '', fixed, () => editor.setLocked(selection, false))
        : item('lock', words.barMenu.lock, '', fixed, () => editor.setLocked(selection, true))}
      <hr />
      {item('remove', words.remove, 'Backspace', fixed || allLocked, () => editor.removeBars(selection))}
    </div>
  );
}
