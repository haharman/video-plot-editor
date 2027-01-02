import { useEffect, useState } from 'react';
import type { Chosen } from '../core/layout.ts';
import type { BarType } from '../core/schema.ts';
import { DEFAULT_SIDES, type Sides } from './panels.ts';

/** One colour for each kind of bar. */
export type Colors = Record<BarType, string>;

/** The app itself stays neutral, so that only the bars are coloured. */
const ACCENT = '#bebebe';

/** All of them dark: the same greys, brighter, darker, or with a tint of the hue chosen. See the top of styles.css. */
export const THEMES = { mono: 'Mono Dark', ink: 'Ink Black', yours: 'Your Colour', glass: 'Liquid Glass' };
export type Theme = keyof typeof THEMES;

export interface Settings extends Chosen {
  theme: Theme;
  /** Of the theme `yours`, in degrees. */
  hue: number;
  lang: 'ja' | 'en';
  colors: Colors;
  autosave: boolean;
  /** Whether playback starts over at the end. */
  loop: boolean;
  muted: boolean;
  /** Where each panel goes while there is room for two, and the left one's share of the width. */
  sides: Sides;
  panels: number | null;
}

export const DEFAULT_COLORS: Colors = { video: '#4a78ad', subtitle: '#8460a8', audio: '#357a5a', instruction: '#96692a' };

const KEY = 'video-plot-editor';
const defaults = (): Settings => ({
  lang: navigator.language.startsWith('ja') ? 'ja' : 'en',
  theme: 'mono',
  hue: 268,
  colors: DEFAULT_COLORS,
  autosave: true,
  loop: false,
  muted: false,
  sides: DEFAULT_SIDES,
  panels: null,
  top: null,
  left: null,
  preview: null,
  timeline: null,
});

/** Middle tones, which leave room for the lighter and the darker shade. */
export const BAR_COLORS = ['#4a78ad', '#8460a8', '#357a5a', '#96692a', '#a34f4f', '#666666'];

/** Themes that were once fixed, as the hue they had. */
const FORMER: Record<string, number> = { midnight: 268, pine: 172, espresso: 58, plum: 345 };

export function useSettings(): [Settings, (change: Partial<Settings>) => void] {
  const [settings, setSettings] = useState<Settings>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
      // 0.58 was once the fixed share of the upper half, saved without anyone having chosen it.
      return { ...defaults(), ...saved, ...(saved.top === 0.58 && { top: null }), ...(saved.theme in FORMER && { theme: 'yours', hue: FORMER[saved.theme] }) };
    } catch {
      return defaults();
    }
  });
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(settings)), [settings]);
  return [settings, (change) => setSettings((old) => ({ ...old, ...change }))];
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** Mixes `hex` with white (positive amount) or black (negative), 0 to 1. */
export function shade(hex: string, amount: number): string {
  const to = amount > 0 ? 255 : 0;
  return `#${channels(hex).map((c) => Math.round(c + (to - c) * Math.abs(amount)).toString(16).padStart(2, '0')).join('')}`;
}

/** Lighter but still vivid: raises the brightness first, so that little white is needed. */
function brighten(hex: string): string {
  const rgb = channels(hex);
  const factor = Math.max(1, 225 / Math.max(1, ...rgb));
  return shade(`#${rgb.map((c) => Math.round(c * factor).toString(16).padStart(2, '0')).join('')}`, 0.25);
}

/** Dark or light text, whichever reads better on `hex`. */
export function textOn(hex: string): string {
  const [r, g, b] = channels(hex).map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? '#1b1b1b' : '#ffffff';
}

/** A lighter shade of a bar's own colour for words and signs on the dark ground, and a darker one for what is locked. */
const SHADES: Record<string, (hex: string) => string> = { '': (hex) => hex, '-light': brighten, '-locked': (hex) => shade(hex, -0.45) };

export function colorVars(colors: Colors): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [name, color] of Object.entries({ ...colors, accent: ACCENT })) {
    for (const [suffix, change] of Object.entries(SHADES)) {
      const shaded = change(color);
      vars[`--${name}${suffix}`] = shaded;
      vars[`--on-${name}${suffix}`] = textOn(shaded);
    }
  }
  return vars;
}
