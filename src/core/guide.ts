import type { Plot, Report } from './schema.ts';

/** A report with every instruction of this version in it, to be filled in. */
export function reportExample(handed: Plot): Omit<Report, 'plot'> {
  return {
    version: handed.version,
    video: `renders/v${handed.version}.mp4`,
    note: 'One sentence on the result',
    responses: [handed, ...handed.bars].flatMap((owner) => owner.instructions).map(({ id }) => ({ id, status: 'done' as const, response: 'What you did' })),
    questions: [{ text: 'What was unclear?', options: ['This', 'That'], assumed: 'This' }],
  };
}

/**
 * All the AI has to know to turn the handed-over version into a video. It comes with the diff, so that any
 * session can take over with nothing but the one command from the prompt.
 */
export function formatGuide(handed: Plot, command: (args: string) => string): string {
  const { version } = handed;
  const before = handed.renders.at(-1);
  return `What to do
1. ${before ? `Apply only the above to ${before.video}. The whole plot, if you need it` : 'Read the whole plot'}: ${command(`show v${version}`)}
2. Make renders/v${version}.mp4 in the project folder. If it was begun already, go on from there.
3. Write .plot/report.json like this:
${JSON.stringify(reportExample(handed))}
   - status: "done", or "blocked" with the reason as response.
   - questions: never stop to ask. Go on with an answer you assume and ask here, with "bar": "<id>" or "at": <seconds> if it is about one place. [] if nothing was unclear.
   - Only if you changed the plot itself: save the output of show with your edits, and add --plot <file> below.
4. Run this in the background: ${command('done .plot/report.json')}
   It delivers the video, then waits, and ends when the next version is handed over.`;
}
