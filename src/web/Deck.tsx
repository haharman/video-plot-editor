import type { BarType } from '../core/schema.ts';
import { useApp, useEditorState, usePlayer } from './context.ts';
import { Icon } from './icons.tsx';
import { RATES } from './player.ts';
import { TYPES } from './Timeline.tsx';

/** The strip between the preview and the timeline: playback on the left, new bars on the right. */
export function Deck({ onAdd }: { onAdd: (type: BarType) => void }) {
  const { player, words } = useApp();
  const { viewing } = useEditorState();
  const playing = usePlayer((p) => p.playing);
  const time = usePlayer((p) => p.time.toFixed(2));
  const duration = usePlayer((p) => p.duration.toFixed(2));
  const rate = usePlayer((p) => p.rate);
  const at = RATES.indexOf(rate);
  const label = playing ? words.pause : words.play;
  return (
    <div className="deck">
      <button className="tool" aria-label={label} title={label} onClick={player.toggle}><Icon name={playing ? 'pause' : 'play'} size={15} /></button>
      <div className="clock"><b>{time}</b> <span>/ {duration}</span></div>
      <div className="rate" role="group" aria-label={words.speed}>
        <button className="tool" aria-label={words.slower} disabled={at <= 0} onClick={() => player.setRate(RATES[at - 1] ?? rate)}><Icon name="minus" size={10} /></button>
        <button className="value" title={words.speed} onClick={() => player.setRate(1)}>{{ 0.25: '1/4', 0.5: '1/2', 0.75: '3/4' }[rate] ?? rate}×</button>
        <button className="tool" aria-label={words.faster} disabled={at >= RATES.length - 1} onClick={() => player.setRate(RATES[at + 1] ?? rate)}><Icon name="plus" size={10} /></button>
      </div>
      <div className="adds">
        {TYPES.map((type) => (
          <button key={type} className="tool add" title={words.add[type]} aria-label={words.add[type]} disabled={viewing !== null} onClick={() => onAdd(type)}>
            <Icon name="plus" size={9} /><i className={`kind ${type}`}><Icon name={type} size={14} /></i><span>{words.type[type]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
