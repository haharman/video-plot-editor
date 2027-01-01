import { useEffect, useState } from 'react';

export interface Settings {
  lang: 'ja' | 'en';
  /** Colour of what changed since the last video. */
  changeColor: string;
  lockColor: string;
  /** Share of the height given to the upper half. */
  top: number;
  /** Share of the width given to the preview; null fits it to the video. */
  left: number | null;
  /** Heights in pixels on a narrow screen, where the page scrolls; null picks a fitting one. */
  preview: number | null;
  timeline: number | null;
}

const KEY = 'video-plot-editor';
const defaults = (): Settings => ({
  lang: navigator.language.startsWith('ja') ? 'ja' : 'en',
  changeColor: '#8fc1ee',
  lockColor: '#f3e3c3',
  top: 0.58,
  left: null,
  preview: null,
  timeline: null,
});

export const SWATCHES = ['#8fc1ee', '#86ccaa', '#f2b35c', '#ff9a86', '#e6a5bf', '#f3e3c3'];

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

/** Dark or light text, whichever reads better on `hex`. */
export function textOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? '#1b1b1b' : '#ffffff';
}
