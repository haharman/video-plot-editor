#!/usr/bin/env node
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { formatDiff } from './core/diff.ts';
import { PlotSchema, ReportSchema } from './core/schema.ts';
import { createPlotServer } from './server/server.ts';
import { parsePlot, Store, StoreError } from './server/store.ts';

const HELP = `plot - adjust an AI-drafted video plot on a timeline

For people
  plot init [dir]           create a project folder (plot.json + Git)
  plot open [dir]           start the editor          [--port 5177]

For the AI
  plot schema [report]      print the JSON Schema of plot.json, or of the report for "done"
  plot import <file>        check a plot and make it the draft  [--force]
  plot wait                 block until a version is handed over, then exit
  plot diff [v3]            what changed and what is asked      [--json] [--lang en|ja]
  plot show <v3>            print that version's plot exactly as handed over
  plot done <report.json>   deliver the video, answers and questions [--plot edited.json]

Every command takes --dir <project> (default: the current folder).`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    dir: { type: 'string' },
    port: { type: 'string', default: '5177' },
    lang: { type: 'string', default: 'en' },
    plot: { type: 'string' },
    json: { type: 'boolean', default: false },
    force: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});
const [command, argument] = positionals;
const print = (data: unknown) => console.log(typeof data === 'string' ? data : JSON.stringify(data, null, 2));

function readText(path: string): string {
  if (!existsSync(path)) throw new StoreError(`No such file: ${path}`);
  return readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
}

function required(value: string | undefined, name: string): string {
  if (value === undefined) throw new StoreError(`Missing ${name}. See: plot --help`);
  return value;
}

function versionNumber(value: string): number {
  const match = /^v?(\d+)$/.exec(value);
  if (!match) throw new StoreError(`"${value}" is not a version. Write it like v3.`);
  return Number(match[1]);
}

const openStore = () => Store.open(values.dir ?? '.');

async function waitForHandoff(store: Store): Promise<number> {
  const leave = () => process.exit(130);
  process.once('SIGINT', leave).once('SIGTERM', leave).once('exit', () => store.setWaiting(false));
  for (let version = store.pending(); ; ) {
    if (version !== null) {
      store.receive(version);
      return version;
    }
    while (!existsSync(store.signal)) {
      store.setWaiting(true);
      await new Promise((done) => setTimeout(done, 1000));
    }
    version = store.pending();
    if (version === null) rmSync(store.signal, { force: true });
  }
}

async function serve(store: Store): Promise<void> {
  // Run from source, the built editor sits in dist; once built, right next to this file.
  const built = import.meta.url.endsWith('.ts') ? '../dist/web' : './web';
  const webRoot = fileURLToPath(new URL(built, import.meta.url));
  if (!existsSync(webRoot)) throw new StoreError('The editor is not built yet. Run: npm run build');
  const server = createPlotServer(store, webRoot, `node "${process.argv[1]}"`);
  const first = Number(values.port);
  for (let port = first; ; port++) {
    try {
      await new Promise<void>((done, fail) => {
        server.once('error', fail);
        server.listen(port, '127.0.0.1', () => {
          server.off('error', fail);
          done();
        });
      });
      print(`Editing ${store.dir}\nOpen http://localhost:${port}`);
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE' || port >= first + 20) throw error;
    }
  }
}

async function main(): Promise<void> {
  if (values.help || !command) return print(HELP);
  switch (command) {
    case 'init': {
      const store = Store.init(argument ?? values.dir ?? '.');
      return print(`Project ready: ${store.dir}\nNext: plot open ${argument ?? ''}`.trimEnd());
    }
    case 'open':
      return serve(Store.open(argument ?? values.dir ?? '.'));
    case 'schema':
      return print(z.toJSONSchema(argument === 'report' ? ReportSchema : PlotSchema, { io: 'input' }));
    case 'import': {
      const path = required(argument, 'a plot file');
      const { plot } = openStore().import(parsePlot(readText(path), path), values.force);
      return print(`Draft v${plot.version} now has ${plot.bars.length} bar(s).`);
    }
    case 'wait': {
      const version = await waitForHandoff(openStore());
      return print(`v${version} was handed over. Next: plot diff v${version}`);
    }
    case 'diff': {
      const store = openStore();
      const version = argument ? versionNumber(argument) : (store.pending() ?? undefined);
      const diff = store.diff(version);
      // Reading it is taking it, also without having waited.
      if (version !== undefined) store.receive(version);
      return print(values.json ? diff : formatDiff(diff, values.lang === 'ja' ? 'ja' : 'en'));
    }
    case 'show':
      return print(openStore().handedPlot(versionNumber(required(argument, 'a version'))));
    case 'done': {
      const path = resolve(required(argument, 'a report file'));
      let data: unknown;
      try {
        data = JSON.parse(readText(path));
      } catch (error) {
        if (error instanceof StoreError) throw error;
        throw new StoreError(`${path} is not valid JSON: ${(error as Error).message}`);
      }
      const report = ReportSchema.safeParse(data);
      if (!report.success) throw new StoreError(`${path} is not a valid report:\n${z.prettifyError(report.error)}`);
      const plot = values.plot ? parsePlot(readText(values.plot), values.plot) : report.data.plot;
      openStore().finish({ ...report.data, plot });
      return print(`v${report.data.version} delivered. Next: plot wait`);
    }
    default:
      throw new StoreError(`Unknown command "${command}". See: plot --help`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof StoreError ? error.message : error);
  process.exitCode = 1;
});
