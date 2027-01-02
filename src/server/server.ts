import { createReadStream, existsSync, readFileSync, statSync, watch } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { z } from 'zod';
import { PlotSchema, QualitySchema, ReportSchema } from '../core/schema.ts';
import type { AiStatus } from '../core/status.ts';
import { StaleError, StoreError, type Store } from './store.ts';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
};
const MEDIA = new Set(['.mp4', '.webm', '.mov']);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const ACTIVE_STEP = 10_000;
const MAX_BODY = 16 * 1024 * 1024;

const SaveBody = z.strictObject({ plot: PlotSchema, revision: z.string() });
const HandOffBody = z.strictObject({ revision: z.string(), quality: QualitySchema });

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Keeps other websites out: they can reach localhost, but not with our Host and Origin. */
function checkCaller(req: IncomingMessage): void {
  const host = req.headers.host ?? '';
  if (!LOCAL_HOSTS.has(host.replace(/:\d+$/, ''))) throw new HttpError(403, 'Unexpected host.');
  const origin = req.headers.origin;
  if (origin !== undefined && origin !== `http://${host}`) throw new HttpError(403, 'Unexpected origin.');
}

async function body<T>(req: IncomingMessage, schema: z.ZodType<T>): Promise<T> {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new HttpError(415, 'Send JSON.');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, 'Too large.');
    chunks.push(chunk);
  }
  let data: unknown;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Not valid JSON.');
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new HttpError(400, z.prettifyError(parsed.error));
  return parsed.data;
}

const json = (res: ServerResponse, status: number, data: unknown): void => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(data));
};

/** Sends a file, honouring Range so that the browser can seek in videos. */
function sendFile(req: IncomingMessage, res: ServerResponse, path: string): void {
  const { size } = statSync(path);
  const headers = {
    'content-type': TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream',
    'accept-ranges': 'bytes',
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff',
  };
  const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  let start = 0;
  let end = size - 1;
  if (match && (match[1] || match[2])) {
    if (match[1]) {
      start = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    } else {
      start = Math.max(0, size - Number(match[2]));
    }
    if (start > end) {
      res.writeHead(416, { 'content-range': `bytes */${size}` }).end();
      return;
    }
    res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
  } else {
    res.writeHead(200, { ...headers, 'content-length': size });
  }
  if (req.method === 'HEAD' || size === 0) {
    res.end();
    return;
  }
  const stream = createReadStream(path, { start, end });
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

/** `command` is how `plot` is called here. The editor shows it to the human, for telling Claude Code. */
export function createPlotServer(store: Store, webRoot: string, command = 'plot'): Server {
  const listeners = new Set<ServerResponse>();
  let touched = '';
  let active: string | null = null;
  const watched = new Date().toISOString();
  // What the AI writes is the only sign that it is still there. Reading a file is an event as well, so its date decides.
  const traces = watch(store.dir, { recursive: true }, (_, name) => {
    // Of .plot only what the AI writes by hand: the rest is also touched by every save.
    if (name && !/^(\.git|plot\.json|\.plot(?!.*\.json$))/.test(name)) touched = name;
  });
  traces.on('error', () => traces.close());
  const lastChange = () => {
    const changed = touched && statSync(join(store.dir, touched), { throwIfNoEntry: false })?.mtimeMs;
    // In steps, or every frame of a video would be news.
    const at = changed ? new Date(Math.floor(changed / ACTIVE_STEP) * ACTIVE_STEP).toISOString() : null;
    if (at && (!active || at > active)) active = at;
    return active;
  };
  const aiEvent = () => `event: ai\ndata: ${JSON.stringify({ ...store.aiStatus(), active: lastChange(), watched, command, dir: store.dir } satisfies AiStatus)}\n\n`;
  let lastAi = '';
  // The AI leaves its traces in files that are touched all the time, so only real changes are passed on.
  const observer = setInterval(() => {
    if (!listeners.size) return;
    const now = aiEvent();
    if (now !== lastAi) listeners.forEach((res) => res.write(now));
    lastAi = now;
  }, 500);
  let timer: NodeJS.Timeout | undefined;
  // Covers saves by this server, the command line, and edits by hand alike.
  const watcher = watch(store.dir, (_, name) => {
    if (name !== 'plot.json') return;
    clearTimeout(timer);
    timer = setTimeout(() => listeners.forEach((res) => res.write('event: change\ndata: {}\n\n')), 60);
  });

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    checkCaller(req);
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    const route = `${req.method} ${path}`;
    const version = /^GET \/api\/versions\/(\d+)(\/handed)?$/.exec(route);

    if (route === 'GET /api/state') return json(res, 200, store.state());
    if (route === 'PUT /api/plot') {
      const { plot, revision } = await body(req, SaveBody);
      return json(res, 200, store.save(plot, revision));
    }
    if (route === 'POST /api/handoff') {
      const { quality, revision } = await body(req, HandOffBody);
      return json(res, 200, store.handOff(quality, revision));
    }
    if (route === 'POST /api/recall') {
      await body(req, z.strictObject({}));
      return json(res, 200, store.recall());
    }
    if (route === 'POST /api/finish') return json(res, 200, store.finish(await body(req, ReportSchema)));
    if (version) return json(res, 200, version[2] ? store.handedPlot(Number(version[1])) : store.version(Number(version[1])));
    if (route === 'GET /api/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }).write(`: connected\n\n${aiEvent()}`);
      listeners.add(res);
      res.on('close', () => listeners.delete(res));
      return;
    }
    if (path.startsWith('/api/')) throw new HttpError(404, 'No such endpoint.');
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed.');

    if (path.startsWith('/media/')) {
      if (!MEDIA.has(extname(path).toLowerCase())) throw new HttpError(404, 'Not a video.');
      return sendFile(req, res, store.media(path.slice('/media/'.length)));
    }
    const root = resolve(webRoot);
    const file = resolve(join(root, path === '/' ? 'index.html' : path));
    if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) throw new HttpError(404, 'Not found.');
    if (extname(file) === '.html') {
      res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-cache' }).end(readFileSync(file));
      return;
    }
    sendFile(req, res, file);
  };

  const server = createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      const status =
        error instanceof HttpError ? error.status : error instanceof StaleError ? 409 : error instanceof StoreError ? 422 : 500;
      if (status === 500) console.error(error);
      if (res.headersSent) res.destroy();
      else json(res, status, { error: (error as Error).message });
    });
  });
  server.on('close', () => {
    watcher.close();
    traces.close();
    clearTimeout(timer);
    clearInterval(observer);
  });
  return server;
}
