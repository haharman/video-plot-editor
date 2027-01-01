/** In the order of their tabs. */
export const TABS = ['bar', 'all', 'ask', 'notes'] as const;
export type Tab = (typeof TABS)[number];
export type Side = 'left' | 'right';
export type Sides = Record<Tab, Side>;

/** The release notes have a side of their own, so that what they lead to opens next to them. */
export const DEFAULT_SIDES: Sides = { bar: 'left', all: 'left', ask: 'left', notes: 'right' };
/** The narrowest a panel can be and still be easy to use. */
export const PANEL_MIN = 280;

export interface Pane {
  side: Side;
  tabs: Tab[];
  open: Tab;
}

export const fitsTwo = (width: number): boolean => width >= PANEL_MIN * 2;

/** Two panes where there is room for them, otherwise one with everything. `recent` lists the panels last opened, the newest first. */
export function panesFor(width: number, sides: Sides, recent: Tab[]): Pane[] {
  const pane = (side: Side, tabs: Tab[]): Pane => ({ side, tabs, open: recent.find((tab) => tabs.includes(tab)) ?? tabs[0]! });
  if (!fitsTwo(width)) return [pane('left', [...TABS])];
  return (['left', 'right'] as const)
    .map((side) => [side, TABS.filter((tab) => sides[tab] === side)] as const)
    .filter(([, tabs]) => tabs.length > 0)
    .map(([side, tabs]) => pane(side, tabs));
}

/** Width of the left pane. `share` is what was set by dragging the border between the two. */
export const leftWidth = (width: number, share: number | null): number =>
  Math.round(Math.min(width - PANEL_MIN, Math.max(PANEL_MIN, width * (share ?? 0.5))));
