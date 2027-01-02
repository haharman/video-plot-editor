import type { Plot, Question } from '../core/schema.ts';
import { barLabel, useApp } from './context.ts';
import { Icon } from './icons.tsx';
import { Press } from './Press.tsx';
import { TextField } from './TextField.tsx';

/** What the AI was unsure about. It went on with the marked answer; another one is for the next version. */
export function Questions({ plot, disabled }: { plot: Plot; disabled: boolean }) {
  const { words } = useApp();
  if (!plot.questions.length) return <div className="nothing"><Icon name="robot" size={44} /><p>{words.noQuestions}</p></div>;
  return plot.questions.map((question) => <Card key={question.id} plot={plot} question={question} disabled={disabled} />);
}

function Card({ plot, question, disabled }: { plot: Plot; question: Question; disabled: boolean }) {
  const { editor, player, words } = useApp();
  const bar = plot.bars.find((item) => item.id === question.bar);
  const at = bar?.start ?? question.at;
  const options = question.options.includes(question.assumed) ? question.options : [question.assumed, ...question.options];
  const { answer } = question;
  const other = answer !== undefined && !options.includes(answer) ? answer : '';
  const set = (next: string | undefined, key?: string) =>
    editor.edit((p) => ({
      ...p,
      questions: p.questions.map((item) => (item.id === question.id ? { ...item, answer: next } : item)),
    }), key);

  return (
    <div className={`question ${answer === undefined ? '' : 'answered'} ${disabled ? 'off' : ''}`}>
      <Press className={`about ${bar?.type ?? ''}`} disabled={at === undefined}
        onPress={() => {
          if (bar) editor.select([bar.id]);
          if (at !== undefined) player.seek(at);
        }}>
        {bar ? <><Icon name={bar.type} size={13} />{barLabel(bar, words)}</> : at === undefined ? words.tabAll : `${at.toFixed(2)} s`}
      </Press>
      <p>{question.text}</p>
      <div className="options">
        {options.map((option) => (
          <Press key={option} className="option" aria-pressed={option === answer} disabled={disabled} title={option === question.assumed ? words.assumedHint : undefined}
            onPress={() => set(option === answer ? undefined : option)}>
            {option}{option === question.assumed && <small>{words.assumed}</small>}
          </Press>
        ))}
      </div>
      <TextField className="field" disabled={disabled} placeholder={words.otherAnswer} aria-label={words.otherAnswer} value={other} onText={(text) => set(text || undefined, `q:${question.id}`)} />
    </div>
  );
}
