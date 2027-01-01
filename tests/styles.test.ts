import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

/*
 * All styles share one namespace. A rule for a class alone, such as `.body { … }`, holds wherever that name appears,
 * so two components that happen to pick the same name break each other.
 */

/** Meant to look the same everywhere. Any other name belongs to one component. */
const SHARED = ['count', 'field', 'kind', 'note', 'nothing', 'of-kind', 'popover', 'problem', 'row', 'swatch', 'tick', 'tool'];

const WEB = new URL('../src/web/', import.meta.url);
const read = (file: string) => readFileSync(new URL(file, WEB), 'utf8').replaceAll('\r\n', '\n');
const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');

/** The class names written in a component, also those inside conditions and templates. */
function classNames(source: string): Set<string> {
  const names = new Set<string>();
  for (const { 0: start, index } of source.matchAll(/className(?:=|: )/g)) {
    const from = index + start.length;
    let to = from + 1;
    if (source[from] === '{') for (let depth = 1; depth > 0; to++) depth += source[to] === '{' ? 1 : source[to] === '}' ? -1 : 0;
    else if (source[from] === '"') to = source.indexOf('"', to) + 1;
    else to = source.indexOf('\n', from);
    for (const [, text] of source.slice(from, to).matchAll(/['"`]([^'"`]*)['"`]/g)) {
      for (const name of text!.replace(/\$\{[^}]*\}?/g, ' ').split(/\s+/)) if (/^[a-z][\w-]*$/.test(name)) names.add(name);
    }
  }
  return names;
}

/** Classes with a rule that asks for nothing around them. */
const everywhere = new Set<string>();
for (const [, selectors] of css.matchAll(/(?:^|[{}])\s*([^{}@]+)\{/g)) {
  for (const selector of selectors!.split(/,(?![^(]*\))/)) {
    const alone = /^\.([\w-]+)(?:::?[\w-]+(?:\([^)]*\))?|\[[^\]]*\])*$/.exec(selector.trim());
    if (alone) everywhere.add(alone[1]!);
  }
}

test('a class name with a style of its own belongs to one component', () => {
  const owners = new Map<string, string[]>();
  for (const file of readdirSync(WEB).filter((name) => name.endsWith('.tsx'))) {
    for (const name of classNames(read(file))) owners.set(name, [...(owners.get(name) ?? []), file]);
  }
  // Would also be empty if nothing was found at all.
  expect(owners.get('pane')).toEqual(['Inspector.tsx']);
  expect(everywhere).toContain('pane');
  const clashes = [...owners].filter(([name, files]) => files.length > 1 && everywhere.has(name) && !SHARED.includes(name));
  expect(Object.fromEntries(clashes)).toEqual({});
});

test('no class is given its style twice', () => {
  const rules = [...css.matchAll(/^\.([\w-]+) \{/gm)].map(([, name]) => name!);
  expect(rules.length).toBeGreaterThan(50);
  expect(rules.filter((name, i) => rules.indexOf(name) !== i)).toEqual([]);
});
