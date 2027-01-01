import { useEffect, useState } from 'react';
import type { BarType } from '../core/schema.ts';

/** The app's accent, and one colour for each kind of bar. */
export type Colors = Record<'accent' | BarType, string>;

export interface Settings {
  lang: 'ja' | 'en';
  colors: Colors;
  /** Share of the height given to the upper half. */
  top: number;
  /** Share of the width given to the preview; null fits it to the video. */
  left: number | null;
  /** Heights in pixels on a narrow screen, where the page scrolls; null picks a fitting one. */
  preview: number | null;
  timeline: number | null;
}

export const DEFAULT_COLORS: Colors = { accent: '#8fc1ee', video: '#4a78ad', subtitle: '#8460a8', audio: '#357a5a', instruction: '#96692a' };

const KEY = 'video-plot-editor';
const defaults = (): Settings => ({
  lang: navigator.language.startsWith('ja') ? 'ja' : 'en',
  colors: DEFAULT_COLORS,
  top: 0.58,
  left: null,
  preview: null,
  timeline: null,
});

const ACCENTS = ['#8fc1ee', '#86ccaa', '#f2b35c', '#ff9a86', '#e6a5bf', '#f3e3c3'];
/** Middle tones, which leave room for the lighter and the darker shade. */
const BAR_COLORS = ['#4a78ad', '#8460a8', '#357a5a', '#96692a', '#a34f4f', '#666666'];
export const swatches = (name: keyof Colors): string[] => (name === 'accent' ? ACCENTS : BAR_COLORS);

export function useSettings(): [Settings, (change: Partial<Settings>) => void] {
  const [settings, setSettings] = useState<Settings>(() => {
    try {
      return { ...defaults(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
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

/** What changed is a lighter shade of a bar's own colour, and what is locked a darker one. */
const SHADES: Record<string, (hex: string) => string> = { '': (hex) => hex, '-changed': brighten, '-locked': (hex) => shade(hex, -0.45) };

export function colorVars(colors: Colors): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [name, color] of Object.entries(colors)) {
    for (const [suffix, change] of Object.entries(SHADES)) {
      const shaded = change(color);
      vars[`--${name}${suffix}`] = shaded;
      vars[`--on-${name}${suffix}`] = textOn(shaded);
    }
  }
  return vars;
}
