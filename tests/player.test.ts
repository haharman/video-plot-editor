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

test('an empty project can be marked too', () => {
  const player = at(0, 0);
  player.play();
  expect(player.playing).toBe(false);
  player.openEnded = true;
  player.play();
  vi.advanceTimersByTime(500);
  expect(player.time).toBeCloseTo(0.5, 1);
});
