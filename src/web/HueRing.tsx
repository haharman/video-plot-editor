/** The ring's colours, all equally bright, starting at the top. */
const RING = `conic-gradient(${Array.from({ length: 25 }, (_, i) => `oklch(.68 .13 ${i * 15})`).join(', ')})`;
const STEP = 5;

interface Props {
  label: string;
  /** Degrees, clockwise from the top. */
  hue: number;
  onHue: (hue: number) => void;
}

/** A colour wheel reduced to what there is to choose: the hue. */
export function HueRing({ label, hue, onHue }: Props) {
  const point = (e: React.PointerEvent) => {
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    const angle = (Math.atan2(e.clientX - left - width / 2, top + height / 2 - e.clientY) * 180) / Math.PI;
    onHue(Math.round(angle + 360) % 360);
  };
  return (
    <div className="hue-ring" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={359} aria-valuenow={hue}
      style={{ '--angle': `${hue}deg` } as React.CSSProperties}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        point(e);
      }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) point(e); }}
      onKeyDown={(e) => {
        const by = { ArrowRight: STEP, ArrowUp: STEP, ArrowLeft: -STEP, ArrowDown: -STEP }[e.key];
        if (!by) return;
        e.preventDefault();
        onHue((hue + by + 360) % 360);
      }}>
      <i className="hues" style={{ background: RING }} />
      <i className="handle" />
    </div>
  );
}
