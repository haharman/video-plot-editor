import { FOOT, LANE_GAP, MIN_BAR_HEIGHT, RULER } from './view.ts';

/** Height of the strip with the play button, in pixels. */
export const DECK = 28;
const LANE = MIN_BAR_HEIGHT + LANE_GAP;
const SCROLLBAR = 12;

/** Below these the input panel is hard to use, above those more room brings nothing. */
const INPUT_MIN = { width: 280, height: 120 };
const INPUT_FULL = { width: 480, height: 420 };
const PREVIEW_MIN = 80;
const TIMELINE_MIN = 140;
/** How much better the other arrangement has to be before the screen is rearranged. */
const MARGIN = 1.15;

export interface Screen {
  width: number;
  height: number;
  header: number;
  /** Width by height of the video. */
  ratio: number;
  /** Lanes in use. */
  lanes: number;
}

/** What was set by dragging a border; null leaves it to the layout. */
export interface Chosen {
  /** Beside: the preview's share of the height and of the width. */
  top: number | null;
  left: number | null;
  /** Stacked: heights in pixels. */
  preview: number | null;
  timeline: number | null;
}

export interface Layout {
  /** True: the input panel is beside the preview. False: everything is in one column. */
  beside: boolean;
  /** Size of the preview's place, which may be larger than the video in it. */
  preview: { width: number; height: number };
  timeline: number;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Room for the video times usable room for input: each counts, and neither can make up for the lack of the other. */
function worth({ ratio }: Screen, preview: { width: number; height: number }, input: { width: number; height: number }): number {
  const width = Math.min(preview.width, preview.height * ratio);
  return ((width * width) / ratio) * Math.min(input.width, INPUT_FULL.width) * Math.min(input.height, INPUT_FULL.height);
}

/** The best of evenly spaced sizes between two limits. */
function best(min: number, max: number, score: (size: number) => number): number {
  const sizes = Array.from({ length: 61 }, (_, i) => Math.round(min + ((Math.max(min, max) - min) * i) / 60));
  return sizes.reduce((a, b) => (score(b) > score(a) ? b : a));
}

interface Option { layout: Layout; score: number }

function beside(screen: Screen, room: number, wanted: number, { top, left }: Chosen): Option {
  const limit = room - PREVIEW_MIN;
  let height = top === null ? room - wanted : clamp(top * (screen.height - screen.header), PREVIEW_MIN, limit);
  const score = (width: number) => worth(screen, { width, height }, { width: screen.width - width, height });
  const width = left === null
    ? best(PREVIEW_MIN, Math.min(height * screen.ratio, screen.width - INPUT_MIN.width), score)
    : Math.round(clamp(left, 0.2, 0.8) * screen.width);
  // What neither the video nor the input can use goes to the timeline.
  if (top === null) height = Math.min(height, Math.max(Math.ceil(width / screen.ratio), INPUT_FULL.height));
  return { layout: { beside: true, preview: { width, height }, timeline: room - height }, score: score(width) };
}

function stacked(screen: Screen, room: number, wanted: number, chosen: Chosen): Option {
  const { width } = screen;
  const timeline = chosen.timeline === null ? wanted : clamp(chosen.timeline, TIMELINE_MIN, room - PREVIEW_MIN - INPUT_MIN.height);
  const left = room - timeline;
  const limit = Math.min(width / screen.ratio, left - INPUT_MIN.height);
  const score = (height: number) => worth(screen, { width, height }, { width, height: left - height });
  const height = Math.round(chosen.preview === null ? best(PREVIEW_MIN, limit, score) : clamp(chosen.preview, PREVIEW_MIN, limit));
  return { layout: { beside: false, preview: { width, height }, timeline }, score: score(height) };
}

const NOTHING: Chosen = { top: null, left: null, preview: null, timeline: null };

/** Arranges the screen so that the video and the input panel both get the most out of it. `present` is kept when the gain is small. */
export function arrange(screen: Screen, chosen: Chosen = NOTHING, present?: boolean): Layout {
  const room = screen.height - screen.header - DECK;
  const wanted = Math.round(clamp(RULER + LANE * Math.max(3, screen.lanes + 1) + FOOT + SCROLLBAR, TIMELINE_MIN, Math.max(TIMELINE_MIN, room * 0.42)));
  // Dragging a border must not turn the screen around, so the choice is made as if none had been.
  const [a, b] = [beside(screen, room, wanted, NOTHING).score, stacked(screen, room, wanted, NOTHING).score];
  const isBeside = a * (present === true ? MARGIN : 1) >= b * (present === false ? MARGIN : 1);
  return (isBeside ? beside : stacked)(screen, room, wanted, chosen).layout;
}
