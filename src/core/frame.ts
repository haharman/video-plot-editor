import type { Quality } from './schema.ts';

/** The usual shapes of a video, as width : height. */
export const RATIOS = ['16:9', '9:16', '1:1', '4:5', '4:3', '21:9'];

const parts = (ratio: string) => ratio.split(':').map(Number) as [number, number];
/** Video encoders want even sizes. */
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

const DRAFT_SIZES = [1080, 720, 540, 360, 240];

interface Framed { width: number; height: number; draftSize: number }

/** The size to render at. A draft is never larger than the finished video. */
export function frameFor({ width, height, draftSize }: Framed, quality: Quality = 'final'): { width: number; height: number } {
  const factor = draftSize / Math.min(width, height);
  return quality === 'final' || factor >= 1 ? { width, height } : { width: even(width * factor), height: even(height * factor) };
}

/** Draft sizes to choose from, largest first, with the present one among them. */
export const draftSizes = ({ width, height, draftSize }: Framed): number[] =>
  [...new Set([...DRAFT_SIZES.filter((size) => size < Math.min(width, height)), draftSize])].sort((a, b) => b - a);

/** The shape of a frame, when it is one of the usual ones. */
export const ratioOf = (width: number, height: number): string | undefined =>
  RATIOS.find((ratio) => {
    const [w, h] = parts(ratio);
    return Math.abs(even((height * w) / h) - width) < 1 || Math.abs(even((width * h) / w) - height) < 1;
  });

/** The frame in another shape. The shorter side stays, so 1080p stays 1080p. */
export function reshape(width: number, height: number, ratio: string): { width: number; height: number } {
  const [w, h] = parts(ratio);
  const short = Math.min(width, height);
  return w > h ? { width: even((short * w) / h), height: short } : { width: short, height: even((short * h) / w) };
}

/** Changes one side and lets the other follow `ratio`, or stay when there is none. */
export function resizeFrame(frame: { width: number; height: number }, side: 'width' | 'height', size: number, ratio?: string): { width: number; height: number } {
  if (!ratio) return { width: frame.width, height: frame.height, [side]: size };
  const [w, h] = parts(ratio);
  return side === 'width' ? { width: size, height: even((size * h) / w) } : { width: even((size * w) / h), height: size };
}
