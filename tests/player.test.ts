import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Player } from '../src/web/player.ts';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.stubGlobal('requestAnimationFrame', (draw: (now: number) => void) => setTimeout(() => draw(performance.now()), 16));
  vi.stubGlobal('cancelAnimationFrame', (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function at(time: number, duration: number, rate = 1): Player {
  const player = new Player();
  player.setDuration(duration);
  player.seek(time);
  player.setRate(rate);
  return player;
}

test('playback stops at the end, and starts over from there', () => {
  const player = at(3, 4);
  player.play();
  vi.advanceTimersByTime(2000);
  expect([player.time, player.playing]).toEqual([4, false]);
  player.play();
  expect(player.time).toBe(0);
});

test('on loop, playback starts over at the end', () => {
  const player = at(3, 4);
  player.loop = true;
  player.play();
  vi.advanceTimersByTime(2000);
  expect(player.playing).toBe(true);
  expect(player.time).toBeCloseTo(1, 1);
  // Nothing is left to play.
  player.setDuration(0);
  vi.advanceTimersByTime(50);
  expect(player.playing).toBe(false);
});

test('marking a range plays at the chosen speed and past the end', () => {
  const player = at(4, 4, 2);
  player.openEnded = true;
  player.play();
  expect(player.time).toBe(4);
  vi.advanceTimersByTime(1000);
  expect(player.time).toBeCloseTo(6, 1);
  player.closeEnd(false);
  expect([player.playing, player.openEnded]).toEqual([false, false]);
  expect(player.time).toBeCloseTo(6, 1);
});

test('marking during playback lets it go on, as far as there is something to play', () => {
  const player = at(0, 4);
  player.play();
  player.openEnded = true;
  vi.advanceTimersByTime(1000);
  player.closeEnd(true);
  expect(player.playing).toBe(true);
  player.openEnded = true;
  vi.advanceTimersByTime(4000);
  player.closeEnd(true);
  expect(player.playing).toBe(false);
});

test('a range can be marked where the video has nothing', () => {
  const player = at(0, 40);
  const element = { currentTime: 0, duration: 30, ended: false, seeking: false, playbackRate: 1, play: vi.fn(async () => undefined), pause: vi.fn() };
  const within = (time: number) => Math.min(time, 30);
  player.attach({ element: element as unknown as HTMLVideoElement, toMedia: within, toTimeline: within });
  player.openEnded = true;
  player.seek(50);
  player.play();
  vi.advanceTimersByTime(1000);
  expect(element.play).not.toHaveBeenCalled();
  expect(player.time).toBeCloseTo(51, 1);
  player.closeEnd(false);
  expect(player.time).toBeCloseTo(51, 1);

  // Where it has something, the video is the clock.
  player.openEnded = true;
  player.seek(10);
  player.play();
  expect(element.play).toHaveBeenCalledTimes(1);
  element.currentTime = 12;
  vi.advanceTimersByTime(50);
  expect(player.time).toBe(12);
});

test('an empty project can be marked too', () => {
  const player = at(0, 0);
  player.play();
  expect(player.playing).toBe(false);
  player.openEnded = true;
  player.play();
  vi.advanceTimersByTime(500);
  expect(player.time).toBeCloseTo(0.5, 1);
});

/** A sound that plays by the fake clock. */
function sound(duration: number) {
  let from = 0, since = 0;
  const element = {
    duration, paused: true, seeking: false, muted: false, playbackRate: 1, jumps: 0,
    get currentTime() { return element.paused ? from : from + ((performance.now() - since) / 1000) * element.playbackRate; },
    set currentTime(time: number) { from = time; since = performance.now(); element.jumps++; },
    play() { if (element.paused) since = performance.now(); element.paused = false; return Promise.resolve(); },
    pause() { from = element.currentTime; element.paused = true; },
  };
  return element;
}

test('the sound runs along with the playhead, without jumping', () => {
  const player = at(1, 10);
  const element = sound(10);
  player.setMuted(true);
  player.attachSound({ element: element as unknown as HTMLMediaElement, toMedia: (time) => time });
  expect([element.paused, element.muted]).toEqual([true, true]);
  player.play();
  vi.advanceTimersByTime(2000);
  expect(player.time).toBeCloseTo(3, 1);
  expect(element.currentTime).toBeCloseTo(player.time, 1);
  expect(element.jumps).toBe(1);
  player.seek(8);
  expect(element.currentTime).toBe(8);
  player.pause();
  expect(element.paused).toBe(true);
});

test('the sound jumps to where a scene was, and is silent once the video is over', () => {
  const player = at(0, 6);
  const element = sound(10);
  player.attachSound({ element: element as unknown as HTMLMediaElement, toMedia: (time) => (time < 2 ? time : time < 4 ? time + 20 : time + 3) });
  player.play();
  vi.advanceTimersByTime(3000);
  expect(player.time).toBeCloseTo(3, 1);
  expect(element.paused).toBe(true);
  vi.advanceTimersByTime(2000);
  expect(element.paused).toBe(false);
  expect(element.currentTime).toBeCloseTo(player.time + 3, 1);
  vi.advanceTimersByTime(2000);
  expect([player.time, player.playing, element.paused]).toEqual([6, false, true]);
});

test('a sound that is late holds the playhead, and one that is refused does not', async () => {
  const player = at(0, 6);
  const element = sound(10);
  player.attachSound({ element: element as unknown as HTMLMediaElement, toMedia: (time) => time });
  player.play();
  vi.advanceTimersByTime(1000);
  element.seeking = true;
  const held = player.time;
  vi.advanceTimersByTime(500);
  expect(player.time).toBe(held);
  player.pause();
  element.play = () => Promise.reject(new DOMException('', 'NotSupportedError'));
  player.play();
  await Promise.resolve();
  await Promise.resolve();
  vi.advanceTimersByTime(1000);
  expect(player.time).toBeCloseTo(held + 1, 1);
});
