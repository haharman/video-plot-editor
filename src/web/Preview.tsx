import { useEffect, useRef } from 'react';
import type { Plot } from '../core/schema.ts';
import { activeBars, opacityAt, sameScene } from '../core/timeline.ts';
import { useApp, usePlayer } from './context.ts';

interface Props {
  plot: Plot;
  /** Set to show the AI's video instead of the cards. */
  output: { video: string; plot: Plot } | null;
  /** The picture stands for the project as a whole, so clicking it opens the project's panel. */
  onClick: () => void;
}

export function Preview({ plot, output, onClick }: Props) {
  return (
    <section className="stage">
      <div className="frame" onClick={onClick} style={{ '--ratio': plot.width / plot.height } as React.CSSProperties}>
        {output ? <Output plot={plot} output={output} /> : <Cards plot={plot} />}
      </div>
    </section>
  );
}

function Cards({ plot }: { plot: Plot }) {
  const time = usePlayer((player) => player.time);
  return (
    <>
      {activeBars(plot.bars, 'video', time).map((bar) => (
        <div key={bar.id} className="card" style={{ opacity: opacityAt(bar, time) }}><CardText text={bar.text} /></div>
      ))}
      <div className="subtitles">
        {activeBars(plot.bars, 'subtitle', time).map((bar) => (
          <p key={bar.id} style={{ opacity: opacityAt(bar, time) }}>{bar.text}</p>
        ))}
      </div>
    </>
  );
}

/** The first line stands out, and the rest is a note below it. */
function CardText({ text }: { text: string }) {
  const [first = '', ...rest] = text.trim().split('\n');
  return <div className={first.length > 24 ? 'long' : ''}>{first}{rest.length > 0 && <small>{rest.join('\n')}</small>}</div>;
}

function Output({ plot, output }: { plot: Plot; output: { video: string; plot: Plot } }) {
  const { player } = useApp();
  const element = useRef<HTMLVideoElement>(null);
  // Read through a ref: editing the draft must not restart the video.
  const bars = useRef({ shown: plot.bars, video: output.plot.bars });
  bars.current = { shown: plot.bars, video: output.plot.bars };

  useEffect(() => {
    const video = element.current;
    if (!video) return;
    const map = (from: 'shown' | 'video', to: 'shown' | 'video') => (time: number) =>
      bars.current[from] === bars.current[to] ? time : sameScene(bars.current[from], bars.current[to], time);
    return player.attach({ element: video, toMedia: map('shown', 'video'), toTimeline: map('video', 'shown') });
  }, [player, output.video]);

  return <video ref={element} src={output.video} preload="auto" playsInline />;
}
