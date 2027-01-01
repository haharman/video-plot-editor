import { useLayoutEffect, useRef, type ReactNode } from 'react';

/** From the entry to the outer edge of its menu: the padding and the border. */
const INSET = 5;
const MARGIN = 4;

/** The second level of a menu, beside the entry it belongs to. On narrow screens it lies below the entry, over the menu. */
export function Flyout({ label, children }: { label: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  // After every render, as its content can grow.
  useLayoutEffect(() => {
    const box = root.current!;
    const entry = box.parentElement!.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = box;
    let left = entry.right + INSET;
    let top = entry.top - INSET;
    if (left + width > innerWidth - MARGIN) left = entry.left - INSET - width;
    if (left < MARGIN) [left, top] = [Math.max(MARGIN, innerWidth - width - MARGIN), entry.bottom + 2];
    box.style.left = `${left}px`;
    box.style.top = `${Math.max(MARGIN, Math.min(top, innerHeight - height - MARGIN))}px`;
  });
  return <div ref={root} className="popover flyout" role="menu" aria-label={label}>{children}</div>;
}
