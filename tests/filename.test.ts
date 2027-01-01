import { expect, test } from 'vitest';
import { baseName, downloadName, jsonName } from '../src/web/filename.ts';

test('adds .json once, however the name was typed', () => {
  expect(['intro', 'intro.json', 'intro.JSON', ' intro ', 'v1.2', '.json', ''].map(jsonName)).toEqual(['intro.json', 'intro.json', 'intro.json', 'intro.json', 'v1.2.json', '', '']);
  expect(baseName('a.json.json')).toBe('a.json');
});

test('a download always gets a usable name', () => {
  expect(downloadName('a/b: c?.json')).toBe('a_b_ c_.json');
  expect(downloadName('')).toBe('plot.json');
});
