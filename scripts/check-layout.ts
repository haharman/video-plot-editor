/**
 * Opens the editor in a real browser, in every theme, several sizes and every panel, and looks for text that lies
 * on other text or leaves its pane. Builds into a folder of its own, so an editor that is open is not touched.
 *
 *   npm run check:layout          (set BROWSER to use another Chromium)
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { PlotSchema, ReportSchema } from '../src/core/schema.ts';
import { createPlotServer } from '../src/server/server.ts';
import { Store } from '../src/server/store.ts';

const THEMES = ['mono', 'ink', 'yours', 'glass'];
const SIZES = [[1600, 900], [1100, 700], [700, 800], [405, 860]] as const;
const LANGUAGES = ['ja', 'en'];
const BROWSERS = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
];

/** The strip above the timeline drops what does not fit, so it is looked at in many widths, with the short timeline where there is one. */
const STRIP = { from: 160, to: 1200, step: 20, height: 700 };

/** What is being looked at, for the case that the browser does not survive it. */
let where = 'before anything was opened';

/** What a fresh profile would otherwise set up at the start. Edge sometimes ended by itself over it. */
const BARE = ['--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-component-extensions-with-background-pages', '--disable-background-networking', '--disable-component-update', '--disable-sync'];

const ATTEMPTS = 3;

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Runs in the page. What is in the strip above the timeline has to be there as a whole, or not at all. */
function findStripFaults(): string[] {
  const faults: string[] = [];
  const strip = document.querySelector('.deck')!.getBoundingClientRect();
  let end = strip.left;
  for (const part of document.querySelectorAll('.deck :is(button, .clock, .rate)')) {
    const box = part.getBoundingClientRect();
    if (!box.width) continue;
    const name = part.getAttribute('aria-label') ?? part.className;
    if (box.left < end - 0.5) faults.push(`"${name}" lies on what is left of it`);
    if (box.right > strip.right + 0.5 || part.scrollWidth > part.clientWidth) faults.push(`"${name}" is cut off`);
    end = box.right;
  }
  return faults;
}

/** Runs in the page. Leaves out the timeline and the preview, where things are meant to lie on each other. */
function findFaults(): string[] {
  const faults: string[] = [];
  const texts: { text: string; box: DOMRect }[] = [];
  const walker = document.createTreeWalker(document.querySelector('.app')!, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent!.trim().slice(0, 30);
    const parent = node.parentElement!;
    if (!text || parent.closest('.tl, .stage') || !parent.checkVisibility({ visibilityProperty: true })) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    const pane = parent.closest('.pane')?.getBoundingClientRect();
    if (pane && box.width && (box.left < pane.left - 1 || box.right > pane.right + 1)) faults.push(`"${text}" leaves its pane`);
    // Only what is really to be seen counts.
    let { left, top, right, bottom } = box;
    for (let around: Element | null = parent; around; around = around.parentElement) {
      if (getComputedStyle(around).overflow === 'visible') continue;
      const clip = around.getBoundingClientRect();
      [left, top, right, bottom] = [Math.max(left, clip.left), Math.max(top, clip.top), Math.min(right, clip.right), Math.min(bottom, clip.bottom)];
    }
    if (right > left && bottom > top) texts.push({ text, box: new DOMRect(left, top, right - left, bottom - top) });
  }
  texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => {
    const wide = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
    const high = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
    if (wide > 2 && high > 4) faults.push(`"${a.text}" lies on "${b.text}"`);
  }));
  faults.push(...findStripFaults());
  if (document.documentElement.scrollWidth > innerWidth) faults.push('the page scrolls sideways');
  return faults;
}

/** One project with nothing in the panels, one with something in each, and two the AI is working on: a video, and the plot. */
function projects(root: string): Store[] {
  return ['empty', 'full', 'video', 'plot'].map((name) => {
    const dir = join(root, name);
    mkdirSync(join(dir, 'renders'), { recursive: true });
    const store = Store.init(dir, name);
    for (const [key, value] of [['user.name', 'Check'], ['user.email', 'check@example.com']]) execFileSync('git', ['config', key!, value!], { cwd: dir });
    const bars = [
      { id: 'a', type: 'video', text: 'Title\nThe name of the tool', start: 0, duration: 4, in: { duration: 1 }, out: { duration: 1 } },
      { id: 'b', type: 'subtitle', text: '直すのは、間と言葉だけ', start: 5, duration: 4, instructions: [{ id: 'i1', text: 'もう少し短く、急がないで、見ている人が追いつけるようにする' }] },
      { id: 'c', type: 'audio', text: 'Coin', start: 2, duration: 1 },
      { id: 'd', type: 'instruction', text: 'Faster here', start: 6, duration: 0 },
    ];
    store.import(PlotSchema.parse({ title: name, bars }));
    if (name === 'empty') return store;
    store.handOff('draft');
    writeFileSync(join(dir, 'renders/v1.mp4'), 'not a video');
    const handed = store.handedPlot(1);
    store.finish(ReportSchema.parse({
      version: 1, video: 'renders/v1.mp4', note: 'Everything is a little shorter',
      responses: [...handed.instructions, ...handed.bars.flatMap((bar) => bar.instructions)].map(({ id }) => ({ id, status: 'done', response: 'そのとおりにしました' })),
      questions: [{ text: 'ここで画面を一瞬止めますか？', assumed: '止めない', options: ['止める', '止めない'], at: 3 }],
      plot: { ...handed, bars: handed.bars.map((bar) => (bar.id === 'a' ? { ...bar, duration: 5 } : bar)) },
    }));
    if (name === 'full') return store;
    store.handOff(name === 'plot' ? 'plot' : 'draft');
    store.markRead(2);
    return store;
  });
}

async function openBrowser(profile: string) {
  const program = BROWSERS.find((path) => path && existsSync(path));
  if (!program) throw new Error('No Chromium browser found. Set BROWSER to the path of one.');
  const child = spawn(program, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, ...BARE, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let said = '';
  const address = await new Promise<string>((done, fail) => {
    child.stderr.on('data', (data) => {
      const found = /ws:\/\/[^/]+/.exec((said += data));
      if (found) done(found[0].replace('ws:', 'http:'));
    });
    child.once('exit', () => fail(new Error('The browser did not start.')));
  });
  const pages = await (await fetch(`${address}/json`)).json() as { type: string; webSocketDebuggerUrl: string }[];
  const socket = new WebSocket(pages.find((page) => page.type === 'page')!.webSocketDebuggerUrl);
  await new Promise((done) => socket.addEventListener('open', done, { once: true }));
  const calls = new Map<number, (message: any) => void>();
  socket.addEventListener('message', (e) => {
    const message = JSON.parse(String(e.data));
    calls.get(message.id)?.(message);
  });
  let closing = false;
  socket.addEventListener('close', () => {
    if (closing) return;
    console.error(`The browser ended by itself, ${where}.\n${said.slice(-1500)}`);
    // Happens now and then at any point, for a reason not known. Everything is checked again, not only the rest.
    const attempt = Number(process.env.LAYOUT_ATTEMPT ?? 1);
    if (attempt === ATTEMPTS) process.exit(2);
    console.error('Starting again.');
    process.exit(spawnSync(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, LAYOUT_ATTEMPT: String(attempt + 1) } }).status ?? 2);
  });
  let last = 0;
  const send = (method: string, params = {}) => new Promise<any>((done, fail) => {
    calls.set(++last, ({ result, error }) => (error ? fail(new Error(error.message)) : done(result)));
    socket.send(JSON.stringify({ id: last, method, params }));
  });
  const run = async (expression: string): Promise<any> => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const close = async () => {
    closing = true;
    const gone = new Promise((done) => child.once('exit', done));
    await send('Browser.close').catch(() => child.kill());
    await gone;
  };
  return { send, run, close };
}

/** A browser can hang. Then this ends with an error instead of waiting for ever. */
const LONGEST_MS = 90_000;

const root = mkdtempSync(join(tmpdir(), 'plot-layout-'));
const web = join(root, 'web');
await build({ logLevel: 'error', build: { outDir: web } });
const { send, run, close } = await openBrowser(join(root, 'profile'));
setTimeout(() => {
  console.error('The browser does not answer.');
  void close().finally(() => process.exit(2));
}, LONGEST_MS).unref();
const faults = new Map<string, string[]>();
let looks = 0;
/** Two frames, so that everything is in its place. */
const settle = () => run('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');

for (const store of projects(root)) {
  const server = createPlotServer(store, web);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const url = `http://localhost:${(server.address() as AddressInfo).port}/`;
  const open = async () => {
    await send('Page.navigate', { url });
    for (let i = 0; !(await run(`location.href === '${url}' && !!document.querySelector('.bar')`).catch(() => false)); i++) {
      if (i > 100) throw new Error('The editor did not open.');
      await wait(50);
    }
  };
  await open();
  for (const theme of THEMES) for (const lang of LANGUAGES) {
    await run(`localStorage.setItem('video-plot-editor', JSON.stringify({ theme: '${theme}', lang: '${lang}' }))`);
    // Leaving the page would save the settings it has.
    await open();
    let size = '';
    const resize = async (width: number, height: number) => {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await settle();
      size = `${width}x${height}`;
    };
    const look = async (what: string, check = findFaults) => {
      await settle();
      looks++;
      where = `${store.dir.slice(root.length + 1)} ${theme} ${lang} ${size} ${what}`;
      for (const fault of await run(`(() => { ${findStripFaults} return (${check})(); })()`)) faults.set(fault, [...(faults.get(fault) ?? []), where]);
    };
    const key = (init: string) => run(`dispatchEvent(new KeyboardEvent('keydown', { ${init}, bubbles: true }))`);
    /** Makes the timeline short, or wide again. False where there is no choice. */
    const stretch = (): Promise<boolean> => run(`(() => { const button = document.querySelector('.stretch'); button?.click(); return button !== null; })()`);
    const busy = store.pending() !== null;
    if (busy && theme !== THEMES[0]) break;
    for (const [width, height] of busy ? [...SIZES, [330, 700]] as const : SIZES) {
      await resize(width, height);
      if (busy) {
        await key(`key: 'd', code: 'KeyD'`);
        await look('the AI at work');
        await key(`key: 'a', code: 'KeyA', ctrlKey: true`);
        await key(`key: 'd', code: 'KeyD'`);
        await look('the AI at work, edited');
        await run(`document.querySelector('.strip button')?.click()`);
        continue;
      }
      const lookAtTabs = async (what: string) => {
        const tabs: number = await run(`document.querySelectorAll('.tabs button').length`);
        for (let tab = 0; tab < tabs; tab++) {
          const name = await run(`(() => { const tab = document.querySelectorAll('.tabs button')[${tab}]; tab.click(); return tab.textContent; })()`);
          await look(`${name}, ${what}`);
        }
      };
      await lookAtTabs('nothing selected');
      await key(`key: 'a', code: 'KeyA', ctrlKey: true`);
      await lookAtTabs('everything selected');
      if (await stretch()) {
        await settle();
        await lookAtTabs('everything selected, short timeline');
        await stretch();
      }
      await key(`key: 'Escape'`);
    }
    if (theme !== THEMES[0] || busy) continue;
    await resize(STRIP.to, STRIP.height);
    if (!(await stretch())) throw new Error('The timeline cannot be made short.');
    for (let width = STRIP.to; width >= STRIP.from; width -= STRIP.step) {
      await resize(width, STRIP.height);
      await look('strip', findStripFaults);
    }
  }
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
}
await close();
rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });

for (const [fault, places] of faults) console.log(`${fault}\n  ${places.length}x, first: ${places[0]}`);
console.log(`${looks} views checked, ${faults.size} faults`);
process.exit(faults.size ? 1 : 0);
