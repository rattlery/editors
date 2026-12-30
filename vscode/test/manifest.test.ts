import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { serverCommands } from '../src/contract';

interface Manifest {
  readonly displayName: string;
  readonly description: string;
  readonly keywords: readonly string[];
  readonly contributes: {
    readonly commands: readonly { readonly command: string }[];
    readonly grammars: readonly { readonly path: string; readonly scopeName: string }[];
    readonly languages: readonly { readonly id: string; readonly configuration: string }[];
  };
}

const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as Manifest;

test('the listing starts with Rattle and keeps to 30 keywords', () => {
  assert.match(manifest.displayName, /^Rattle /u);
  assert.match(manifest.description, /\bRattle\b/u);
  assert.ok(manifest.keywords.length <= 30);
});

test('no command of ours takes a name of the server or a neighbour', () => {
  const ids = manifest.contributes.commands.map((one) => one.command);
  assert.ok(ids.every((id) => id.startsWith('rattlery.')));
  assert.ok(Object.values(serverCommands).every((id) => !ids.includes(id)));
});

test('the grammar files are the copied ones under the agreed names', () => {
  const { grammars, languages } = manifest.contributes;
  assert.deepEqual(
    languages.map((one) => one.id),
    ['rattle', 'antt'],
  );
  for (const grammar of grammars) {
    const file = JSON.parse(readFileSync(`../${grammar.path}`, 'utf8')) as { scopeName: string };
    assert.equal(file.scopeName, grammar.scopeName);
  }
  assert.ok(languages.every((one) => existsSync(`../${one.configuration}`)));
});

const bullet = (start: string): string =>
  readFileSync('README.md', 'utf8')
    .split('\n')
    .find((line) => line.startsWith(`- ${start}`)) ?? '';

test('the notices name a package nested below another one', () => {
  execFileSync(process.execPath, ['build.mjs'], { stdio: 'pipe', windowsHide: true });
  assert.match(readFileSync('dist/THIRD-PARTY-NOTICES.txt', 'utf8'), /^minimatch .+BlueOak/mu);
});

test('the package page says only what rtly lsp does', () => {
  assert.doesNotMatch(bullet('`rtly.toml`'), /contract/iu);
  assert.match(bullet('`.rt` files'), /hover.*requires.*ensures/iu);
  assert.doesNotMatch(bullet('`.rt` files'), /warning|depend/iu);
  assert.doesNotMatch(manifest.description, /their contracts/u);
});
