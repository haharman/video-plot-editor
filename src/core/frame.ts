/** The usual shapes of a video, as width : height. */
export const RATIOS = ['16:9', '9:16', '1:1', '4:5', '4:3', '21:9'];

const parts = (ratio: string) => ratio.split(':').map(Number) as [number, number];
/** Video encoders want even sizes. */
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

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
