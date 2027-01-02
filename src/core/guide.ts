import { frameFor } from './frame.ts';
import { newestVideo, type Plot, type Report } from './schema.ts';

/** A report with every instruction of this version in it, to be filled in. */
export function reportExample(handed: Plot): Omit<Report, 'plot'> {
  return {
    version: handed.version,
    ...(handed.quality !== 'plot' && { video: `renders/v${handed.version}.mp4` }),
    note: 'What you did, summed up',
    responses: [handed, ...handed.bars].flatMap((owner) => owner.instructions).map(({ id }) => ({ id, status: 'done' as const, response: 'What you did' })),
    questions: [{ text: 'What was unclear?', options: ['This', 'That'], assumed: 'This' }],
  };
}

const NOTE = 'note: heads the release notes, in two short lines (at most 60 characters in Japanese, 120 in English), in the language of the plot. Name the main things you changed or made, not that the work is finished.';

const DOWNLOADS = 'Download nothing (music, sounds, fonts, footage) without the permission of the human: go on without it, and ask for it in questions.';

const QUESTIONS = 'questions: never stop to ask. Go on with an answer you assume and ask here, with "bar": "<id>" or "at": <seconds> if it is about one place. [] if nothing was unclear.';

/**
 * All the AI has to know to do what the handed-over version asks for. It comes with the diff, so that any
 * session can take over with nothing but the one command from the prompt.
 */
export function formatGuide(handed: Plot, command: (args: string) => string): string {
  const { version } = handed;
  const before = newestVideo(handed);
  if (handed.quality === 'plot') {
    return `What to do
1. Make no video. Read the whole plot, save it as .plot/edited.json in the project folder, and revise it there: ${command(`show v${version}`)}
2. Work every instruction and answer above into the bars, so that the bars alone say what to make. Only changes to bars count.
3. Write .plot/report.json like this:
${JSON.stringify(reportExample(handed))}
   - ${NOTE}
   - status: "done", "later" for what only the video can show (it stays open until then), or "blocked" with the reason as response.
   - ${QUESTIONS}
4. Run this in the background: ${command('done .plot/report.json --plot .plot/edited.json')}
   It delivers the plot, then waits, and ends when the next version is handed over.`;
  }
  const { width } = frameFor(handed, handed.quality);
  const sizes = width === handed.width ? '' : `\n   - Sizes in the plot, such as 64px, are for the final ${handed.width}x${handed.height}. In this draft, multiply them by ${Number((width / handed.width).toFixed(3))}.`;
  return `What to do
1. ${before ? `Apply only the above to ${before.video}. The whole plot, if you need it` : 'Read the whole plot'}: ${command(`show v${version}`)}
2. Make renders/v${version}.mp4 in the project folder. If it was begun already, go on from there.${sizes}
   - ${DOWNLOADS}
3. Write .plot/report.json like this:
${JSON.stringify(reportExample(handed))}
   - ${NOTE}
   - status: "done", or "blocked" with the reason as response.
   - ${QUESTIONS}
   - Only if you changed the plot itself: save the output of show with your edits, and add --plot <file> below.
4. Run this in the background: ${command('done .plot/report.json')}
   It delivers the video, then waits, and ends when the next version is handed over.`;
}
