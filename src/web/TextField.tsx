import { useLayoutEffect, useRef, useState, type ComponentProps, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { colorAt, fromHsv, toColor, toHsv, type ColorToken, type Hsv } from './color.ts';
import { useEditorState } from './context.ts';

interface Props extends Omit<ComponentProps<'textarea'>, 'value' | 'onChange'> {
  value: string;
  onText: (text: string) => void;
}

/**
 * A text for the AI. A `#` after a space starts a colour: type the digits, or pick one from the panel
 * that appears. The sixth digit closes it.
 */
export function TextField({ value, onText, onKeyDown, onBlur, ...rest }: Props) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [token, setToken] = useState<ColorToken | null>(null);
  /** Where the caret goes once the new text is shown. */
  const caret = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (caret.current === null) return;
    field.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });

  const put = (text: string, { start, end }: ColorToken, color: string) => {
    caret.current = start + color.length;
    onText(text.slice(0, start) + color + text.slice(end));
  };
  const follow = (text: string, at: number) => {
    const found = colorAt(text, at);
    setToken(found && found.digits.length < 6 ? found : null);
    // A Japanese keyboard may have given full-width characters.
    if (found && text.slice(found.start, found.end) !== `#${found.digits}`) put(text, found, `#${found.digits}`);
    else onText(text);
  };
  const pick = (color: string) => {
    if (!token) return;
    put(value, token, color);
    setToken({ start: token.start, end: token.start + color.length, digits: color.slice(1) });
  };

  return (
    <>
      <textarea ref={field} rows={1} {...rest} value={value}
        onChange={(e) => {
          if ((e.nativeEvent as InputEvent).isComposing) onText(e.target.value);
          else follow(e.target.value, e.target.selectionStart);
        }}
        onCompositionEnd={(e) => follow(e.currentTarget.value, e.currentTarget.selectionStart)}
        onKeyDown={(e) => {
          if (token && (e.key === 'Enter' || e.key === 'Escape') && !e.nativeEvent.isComposing) {
            e.preventDefault();
            setToken(null);
          } else onKeyDown?.(e);
        }}
        onBlur={(e) => {
          setToken(null);
          onBlur?.(e);
        }} />
      {token && field.current && <ColorPanel field={field.current} digits={token.digits} onPick={pick} onClose={() => setToken(null)} />}
    </>
  );
}

const SIZE = { width: 212, height: 190 };

function ColorPanel({ field, digits, onPick, onClose }: { field: HTMLElement; digits: string; onPick: (color: string) => void; onClose: () => void }) {
  const { draft } = useEditorState();
  /** The colours this video already uses. */
  const [used] = useState(() => [...new Set((JSON.stringify(draft).match(/#[0-9a-f]{6}\b/gi) ?? []).map((color) => color.toLowerCase()))].slice(0, 8));
  const [hsv, setHsv] = useState<Hsv>(() => toHsv(used[0] ?? '#4a78ad'));
  const [place, setPlace] = useState({ left: 0, top: 0 });
  const typed = toColor(digits);
  // Going through a colour loses the hue of a grey, so what was picked here stays as it is.
  const now = typed && typed !== fromHsv(hsv) ? toHsv(typed) : hsv;

  useLayoutEffect(() => {
    const follow = () => {
      const box = field.getBoundingClientRect();
      const below = box.bottom + 4;
      setPlace({
        left: Math.max(4, Math.min(box.left, innerWidth - SIZE.width - 8)),
        top: below + SIZE.height < innerHeight ? below : Math.max(4, box.top - SIZE.height - 4),
      });
    };
    follow();
    addEventListener('scroll', follow, true);
    addEventListener('resize', follow);
    return () => {
      removeEventListener('scroll', follow, true);
      removeEventListener('resize', follow);
    };
  }, [field, digits]);

  const change = (next: Hsv) => {
    setHsv(next);
    onPick(fromHsv(next));
  };
  return createPortal(
    // The text keeps the focus, so that typing can go on.
    <div className="color-panel" style={{ ...place, width: SIZE.width }} onMouseDown={(e) => e.preventDefault()}>
      <Pad className="shade" x={now.s} y={1 - now.v} style={{ '--hue': `hsl(${now.h} 100% 50%)` }} onMove={(x, y) => change({ h: now.h, s: x, v: 1 - y })} />
      <Pad className="hue" x={now.h / 360} y={0.5} onMove={(x) => change({ h: Math.min(359.9, x * 360), s: now.s || 1, v: now.v || 1 })} />
      <div className="used">
        <i className="swatch" style={{ background: fromHsv(now) }} /><span>#{digits}</span>
        {used.map((color) => (
          <button key={color} className="swatch" aria-label={color} title={color} style={{ background: color }}
            onClick={() => {
              onPick(color);
              onClose();
            }} />
        ))}
      </div>
    </div>,
    document.querySelector('.app') ?? document.body,
  );
}

/** A surface to drag a point on, from 0 to 1 both ways. */
function Pad({ className, x, y, style, onMove }: { className: string; x: number; y: number; style?: object; onMove: (x: number, y: number) => void }) {
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const share = (at: number, from: number, size: number) => Math.min(1, Math.max(0, (at - from) / size));
    onMove(share(e.clientX, box.left, box.width), share(e.clientY, box.top, box.height));
  };
  return (
    <div className={`pad ${className}`} style={style}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={(e) => { if (e.buttons && e.currentTarget.hasPointerCapture(e.pointerId)) move(e); }}>
      <i style={{ left: `${x * 100}%`, top: `${y * 100}%` }} />
    </div>
  );
}
