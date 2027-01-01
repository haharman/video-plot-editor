/** What is known for sure about the AI, from the commands it runs. Whether it is still at work is not. */
export interface AiStatus {
  /** A command is waiting right now, and ends as soon as a version is handed over. */
  waiting: boolean;
  /** When the pending version was handed over, and when its diff was first read. */
  handed: string | null;
  read: string | null;
  /** How to call `plot` here, and the project folder: what Claude Code has to be told. */
  command: string;
  dir: string;
}
