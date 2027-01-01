/** A colour being written in a text, from its `#` to `end`. */
export interface ColorToken {
  start: number;
  end: number;
  /** The digits so far, in half-width. */
  digits: string;
}

const HEX = '0-9a-fA-F０-９ａ-ｆＡ-Ｆ';
const BEFORE = new RegExp(`(?:^|\\s)[#＃]([${HEX}]{0,6})$`);
const AFTER = new RegExp(`^[${HEX}]*`);

/** The colour at the caret. It begins with a `#` at the start of the text or after a space; anything else is an ordinary `#`. */
export function colorAt(text: string, caret: number): ColorToken | null {
  const before = BEFORE.exec(text.slice(0, caret));
  if (!before) return null;
  const typed = before[1]! + AFTER.exec(text.slice(caret))![0];
  if (typed.length > 6) return null;
  const start = caret - before[1]!.length - 1;
  return { start, end: start + 1 + typed.length, digits: typed.normalize('NFKC') };
}

/** Three or six digits as a colour, or null while there are too few. */
export function toColor(digits: string): string | null {
  if (digits.length === 3) return `#${[...digits].map((c) => c + c).join('')}`.toLowerCase();
  return digits.length === 6 ? `#${digits}`.toLowerCase() : null;
}

/** Hue 0-360, saturation and brightness 0-1. */
export interface Hsv { h: number; s: number; v: number }

export function toHsv(color: string): Hsv {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  const sector = range === 0 ? 0 : max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return { h: sector * 60, s: max === 0 ? 0 : range / max, v: max };
}

export function fromHsv({ h, s, v }: Hsv): string {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0');
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}
