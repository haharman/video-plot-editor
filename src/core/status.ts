/** What can be told about the AI from the commands it runs. */
export interface AiStatus {
  /** `plot wait` is running right now, so a version handed over is taken at once. */
  waiting: boolean;
  /** The version the AI has picked up, and when. null until it does. */
  received: { version: number; at: string } | null;
  /** How to call `plot` here, and the project folder: what Claude Code has to be told. */
  command: string;
  dir: string;
}
