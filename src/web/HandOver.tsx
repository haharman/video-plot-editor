import { diffPlots, type PlotDiff } from '../core/diff.ts';
import { frameFor } from '../core/frame.ts';
import type { Bar, Quality } from '../core/schema.ts';
import { totalDuration } from '../core/timeline.ts';
import { barLabel, isOffLength, openQuestions, useApp, useEditorState } from './context.ts';
import { Dropdown } from './Dropdown.tsx';
import { Icon } from './icons.tsx';

const QUALITIES = ['plot', 'draft', 'final'] as const;

/** Hands the draft to the AI, after a look at what it will be told. */
export function HandOver({ sending, onSend }: { sending: 'busy' | 'leaving' | null; onSend: (quality: Quality) => void }) {
  const { words } = useApp();
  const { draft } = useEditorState();
  return (
    <Dropdown className="hand-over" button={`send hand ${sending ?? ''}`} label={words.send} title={words.sendHint} disabled={sending !== null || draft.bars.length + draft.instructions.length === 0}
      face={<><Icon name="robot" size={14} /><span>{words.send}</span></>}>
      {(close) => (
        <>
          <Summary />
          {QUALITIES.map((quality) => {
            const { width, height } = frameFor(draft, quality);
            return (
              <button key={quality} className="row" role="menuitem" onClick={() => { close(); onSend(quality); }}>
                <span>{words.quality[quality]}</span>{quality !== 'plot' && <small>{width} × {height} px</small>}
              </button>
            );
          })}
        </>
      )}
    </Dropdown>
  );
}

function Summary() {
  const { words } = useApp();
  const { draft, base } = useEditorState();
  const diff = diffPlots(base, draft);
  const open = openQuestions(draft);
  const total = totalDuration(draft.bars);
  const name = (bar: Bar) => <span className={`of-kind ${bar.type}`}><Icon name={bar.type} size={12} />{barLabel(bar, words)}</span>;
  const fields = (changes: PlotDiff['settings']) => <small>{changes.map(({ field }) => words.fields[field] ?? field).join(' ')}</small>;
  const answers = diff.questions.filter(({ question }) => question.answer !== undefined);

  const lines = [
    // Without an earlier video everything is new, and listing it all would say nothing.
    ...(base ? [
      ...(diff.settings.length ? [<li key="settings"><span>{words.tabAll}</span>{fields(diff.settings)}</li>] : []),
      ...diff.shifts.map(({ ids, delta }) => <li key={`shift${ids[0]}`}><span>{words.movedTogether(ids.length)}</span><small>{delta > 0 ? '+' : '−'}{Math.abs(delta).toFixed(2)} s</small></li>),
      ...diff.changed.map(({ bar, changes }) => <li key={bar.id}>{name(bar)}{fields(changes)}</li>),
      ...diff.added.map((bar) => <li key={bar.id}>{name(bar)}<small>{words.added}</small></li>),
      ...diff.removed.map((bar) => <li key={bar.id}>{name(bar)}<small>{words.removed}</small></li>),
    ] : [<li key="first"><span>{words.bars(draft.bars.length)}</span></li>]),
    ...diff.instructions.map(({ instruction: { id, text, again } }) => (
      <li key={id}><span className="of-kind instruction"><Icon name="instruction" size={12} /><i>{text || again?.text}</i></span>{again && <small>{words.again}</small>}</li>
    )),
    ...answers.map(({ question }) => <li key={question.id}><span className="of-kind"><Icon name="question" size={12} />{question.answer}</span><small>{words.answer}</small></li>),
  ];
  return (
    <div className="summary">
      {lines.length ? <ul>{lines}</ul> : <p className="note">{words.noEdits}</p>}
      {open > 0 && <p className="caution"><Icon name="warning" size={12} />{words.unanswered(open)}</p>}
      {isOffLength(draft, total) && <p className="caution"><Icon name="warning" size={12} />{total.toFixed(2)} s: {words.offLength(draft.minLength, draft.maxLength)}</p>}
    </div>
  );
}
