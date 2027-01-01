import type { AiStatus } from '../core/status.ts';
import type { Plot, Quality } from '../core/schema.ts';

export interface RemoteState {
  plot: Plot;
  revision: string;
  pending: number | null;
}

/** Saving lost a race: the plot changed elsewhere. */
export class StaleSave extends Error {}

/** Where the plot lives. The local server is one; the online demo will be another. */
export interface Backend {
  load(): Promise<RemoteState>;
  save(plot: Plot, revision: string): Promise<RemoteState>;
  handOff(revision: string, quality: Quality): Promise<RemoteState>;
  recall(): Promise<RemoteState>;
  version(version: number): Promise<Plot>;
  /** The plot as the AI got it, before it changed anything. */
  handed(version: number): Promise<Plot>;
  /** Calls back whenever the plot may have changed elsewhere, and with every change of what the AI is doing. Returns the way to stop. */
  subscribe(onChange: () => void, onAi: (status: AiStatus) => void): () => void;
  mediaUrl(path: string): string;
}

async function call<T>(method: string, path: string, data?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    ...(data === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }),
  });
  const result = await response.json();
  if (response.status === 409) throw new StaleSave(result.error);
  if (!response.ok) throw new Error(result.error);
  return result as T;
}

export const localServer: Backend = {
  load: () => call('GET', '/api/state'),
  save: (plot, revision) => call('PUT', '/api/plot', { plot, revision }),
  handOff: (revision, quality) => call('POST', '/api/handoff', { revision, quality }),
  recall: () => call('POST', '/api/recall', {}),
  version: (version) => call('GET', `/api/versions/${version}`),
  handed: (version) => call('GET', `/api/versions/${version}/handed`),
  subscribe(onChange, onAi) {
    const events = new EventSource('/api/events');
    events.addEventListener('change', onChange);
    events.addEventListener('ai', (e) => onAi(JSON.parse((e as MessageEvent<string>).data)));
    // Also after a dropped connection: something may have happened in between.
    events.addEventListener('open', onChange);
    return () => events.close();
  },
  mediaUrl: (path) => `/media/${path.split('/').map(encodeURIComponent).join('/')}`,
};
