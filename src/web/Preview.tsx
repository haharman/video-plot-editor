import { useEffect, useRef, useState } from 'react';
import type { Range } from '../core/notes.ts';
import type { Plot } from '../core/schema.ts';
import { activeBars, opacityAt, sameScene, soundTime } from '../core/timeline.ts';
import { useApp, usePlayer } from './context.ts';

interface Props {
  plot: Plot;
  /** The AI's video. With the cards on screen, only its sound is played. */
  output: { video: string; plot: Plot } | null;
  /** Shows the video instead of the cards. */
  showsOutput: boolean;
  /** Set while the release notes are open: the video they are about, and the part of it to play over the rest. */
  clip: { video: string; range: Range | null } | null;
  /** The picture stands for the project as a whole, so clicking it opens the project's panel. */
  onClick: () => void;
}

export function Preview({ plot, output, showsOutput, clip, onClick }: Props) {
  return (
    <section className="stage">
      <div className="frame" onClick={onClick} style={{ '--ratio': plot.width / plot.height } as React.CSSProperties}>
        {output && showsOutput ? <Output plot={plot} output={output} /> : <Cards plot={plot} />}
        {output && !showsOutput && <Sound plot={plot} output={output} />}
        {clip && <Clip key={clip.video} {...clip} />}
      </div>
    </section>
  );
}

/** Plays one part of a video over and over, with its own clock: the playhead stays where it is. */
function Clip({ video, range }: { video: string; range: Range | null }) {
  const { player } = useApp();
  const element = useRef<HTMLVideoElement>(null);
  /** Hidden until the first picture of the part is there. */
  const [ready, setReady] = useState(false);
  const playing = usePlayer((p) => p.playing);
  const muted = usePlayer((p) => p.muted);
  const on = range !== null;
  useEffect(() => { if (element.current) element.current.muted = muted; }, [muted]);

  useEffect(() => {
    if (!on || !player.playing) return;
    player.pause();
    return () => { if (!player.playing) player.play(); };
  }, [on, player]);

  // From one part to the next, the old picture stays until the new one is there.
  useEffect(() => { if (!on || playing) setReady(false); }, [on, playing]);

  const from = range?.from, to = range?.to;
  useEffect(() => {
    const clip = element.current;
    if (!clip || from === undefined || to === undefined || playing) return;
    let frame = 0;
    const start = () => {
      clip.currentTime = from;
      clip.play().catch((error: unknown) => {
        // Browsers refuse sound until the page has been clicked.
        if (!(error instanceof DOMException) || error.name !== 'NotAllowedError') return;
        clip.muted = true;
        clip.play().catch(() => undefined);
      });
    };
    const watch = () => {
      if (!clip.seeking && (clip.ended || clip.currentTime >= to)) start();
      frame = requestAnimationFrame(watch);
    };
    const show = () => setReady(true);
    clip.playbackRate = player.rate;
    clip.muted = player.muted;
    clip.addEventListener('seeked', show);
    start();
    frame = requestAnimationFrame(watch);
    return () => {
      cancelAnimationFrame(frame);
      clip.removeEventListener('seeked', show);
      clip.pause();
    };
  }, [from, to, playing, player]);

  return <video ref={element} className={ready && on ? 'clip on' : 'clip'} src={video} preload="auto" playsInline />;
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

/** The sound of the video under the cards: where a scene was moved, its sound moves along. */
function Sound({ plot, output }: { plot: Plot; output: { video: string; plot: Plot } }) {
  const { player } = useApp();
  const element = useRef<HTMLAudioElement>(null);
  const bars = useRef({ shown: plot.bars, video: output.plot.bars });
  bars.current = { shown: plot.bars, video: output.plot.bars };

  useEffect(() => {
    const audio = element.current;
    if (!audio) return;
    return player.attachSound({ element: audio, toMedia: (time) => soundTime(bars.current.shown, bars.current.video, time) });
  }, [player, output.video]);

  return <audio ref={element} src={output.video} preload="auto" />;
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
