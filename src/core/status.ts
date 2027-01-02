/** What is known for sure about the AI, from the commands it runs. Whether it is still at work is not. */
export interface AiStatus {
  /** A command is waiting right now, and ends as soon as a version is handed over. */
  waiting: boolean;
  /** When the pending version was handed over, and when its diff was first read. */
  handed: string | null;
  read: string | null;
  /** When a file of the project last changed, apart from the plot itself. Null while nothing was seen to change. */
  active: string | null;
  /** Since when the files are watched. Nothing is known about the time before. */
  watched: string | null;
  /** How to call `plot` here, and the project folder: what Claude Code has to be told. */
  command: string;
  dir: string;
}
