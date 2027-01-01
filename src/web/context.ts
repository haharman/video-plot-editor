import { createContext, use, useSyncExternalStore } from 'react';
import type { Bar, Plot } from '../core/schema.ts';
import type { Editor, EditorState } from './editor.ts';
import type { Words } from './i18n.ts';
import type { Player } from './player.ts';

export interface App {
  editor: Editor;
  player: Player;
  words: Words;
}
export const AppContext = createContext<App | null>(null);

export function useApp(): App {
  const app = use(AppContext);
  if (!app) throw new Error('AppContext is missing');
  return app;
}
export const useEditorState = (): EditorState => {
  const { editor } = useApp();
  return useSyncExternalStore(editor.subscribe, editor.getState);
};
/** Re-renders only when the picked value changes, not on every frame. */
export function usePlayer<T extends string | number | boolean>(pick: (player: Player) => T): T {
  const { player } = useApp();
  return useSyncExternalStore(player.subscribe, () => pick(player));
}

export const openQuestions = (plot: Plot): number => plot.questions.filter((question) => question.answer === undefined).length;

export const isOffLength = ({ minLength, maxLength }: Plot, total: number): boolean => total > 0 && (total < minLength || (maxLength > 0 && total > maxLength));

/** Everything a bar says, for where there is room for more than its first line. */
export const barText = (bar: Bar, words: Words): string =>
  (bar.type === 'instruction' ? bar.instructions.map((item) => item.text || item.again?.text || '').join('\n') : bar.text).trim().replace(/\n+/g, '\n') || barLabel(bar, words);

export const barLabel = (bar: Bar, words: Words): string =>
  bar.text.trim().split('\n')[0] || bar.instructions[0]?.text || bar.history.at(-1)?.text || words.type[bar.type];
