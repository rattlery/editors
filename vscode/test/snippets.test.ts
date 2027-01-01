import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

interface Snippet {
  readonly prefix: string;
  readonly description: string;
  readonly body: readonly string[];
}

interface Manifest {
  readonly contributes: {
    readonly snippets: readonly { readonly language: string; readonly path: string }[];
  };
}

const read = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8')) as unknown;

const { contributes } = read('package.json') as Manifest;

// A tab stop may hold another, so the innermost is filled in first.
const filled = (text: string): string => {
  const next = text.replaceAll(/\$\{\d+:(?<value>[^{}$]*)\}|\$\{\d+\}|\$\d+/gu, '$<value>');
  return next === text ? text : filled(next);
};

const closers: Readonly<Record<string, string>> = { ')': '(', ']': '[', '}': '{', '⦄': '⦃' };
const openers = new Set(Object.values(closers));

const unmatched = (text: string): string[] => {
  const open: string[] = [];
  for (const char of text) {
    if (openers.has(char)) {
      open.push(char);
    } else if (char in closers && open.pop() !== closers[char]) {
      return [char];
    }
  }
  return open;
};

// The server leaves these out for an editor with its own, so a copy here would never be offered.
const serverOnly = [
  'requires {',
  'total_if {',
  'panics_only_if {',
  'while {',
  'for &',
  'pub ruleset',
  'abbrev pub function',
];

test('no snippet repeats one the server still offers', () => {
  for (const { path } of contributes.snippets) {
    for (const { prefix, body } of Object.values(read(path) as Record<string, Snippet>)) {
      const text = filled(body.join('\n'));
      assert.ok(!serverOnly.some((start) => text.startsWith(start)), prefix);
    }
  }
});

test('each language has snippets that fill in to text with matched brackets', () => {
  assert.deepEqual(
    contributes.snippets.map((one) => one.language),
    ['rattle', 'antt'],
  );
  for (const { path } of contributes.snippets) {
    const snippets = Object.values(read(path) as Record<string, Snippet>);
    assert.equal(new Set(snippets.map((one) => one.prefix)).size, snippets.length);
    for (const { prefix, description, body } of snippets) {
      const text = filled(body.join('\n'));
      assert.ok(prefix !== '' && description !== '', prefix);
      assert.ok(!text.includes('$'), prefix);
      assert.deepEqual(unmatched(text), [], prefix);
    }
  }
});
