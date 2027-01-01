import { PlotSchema, type Bar, type Plot } from '../src/core/schema.ts';

export const plot = (input: object): Plot => PlotSchema.parse(input);
export const bars = (...inputs: object[]): Bar[] =>
  plot({ bars: inputs.map((input) => ({ type: 'video', start: 0, duration: 1, ...input })) }).bars;
export const byId = (list: Bar[], id: string): Bar => {
  const bar = list.find((item) => item.id === id);
  if (!bar) throw new Error(`no bar ${id}`);
  return bar;
};
