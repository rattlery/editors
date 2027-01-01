import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import type { ExtensionContext } from 'vscode';
import { activate, deactivate } from '../src/extension';
import { Uri, fake, workspace } from './fake/vscode';
import { bundle, seen, temp, until } from './helpers';

const extensionDir = temp();
const log = path.join(temp(), 'log');
bundle(extensionDir, { log, commands: ['why', 'outdated'] });
process.env['PATH'] = '';
workspace.workspaceFolders = [{ uri: Uri.file(temp()), name: 'basic' }];

const write = (name: string, content: unknown): void => {
  writeFileSync(path.join(extensionDir, 'bin', name), JSON.stringify(content));
};

const context = (key: string): unknown =>
  fake.ran.filter(([id, name]) => id === 'setContext' && name === key).at(-1)?.[2];

const sent = (): unknown[] =>
  seen(log)
    .filter((one) => one.method === 'workspace/executeCommand')
    .map((one) => one.params);

const shown = (): unknown => fake.asked.at(-1)?.[0];

after(deactivate);

test('the server is asked why a pulled in package is here', async () => {
  write('reply.list.json', {
    packages: [{ name: 'github.com/acme/deep', version: '1.0.0', kind: 'transitive' }],
  });
  write('reply.why.json', {
    title: 'Why is this package here',
    nodes: [{ id: 'a', label: 'a -> b', detail: '[x](command:y)' }],
  });
  await activate({
    extensionPath: extensionDir,
    subscriptions: [],
    extension: { packageJSON: JSON.parse(readFileSync('package.json', 'utf8')) as unknown },
  } as unknown as ExtensionContext);
  await until(() => context('rattlery.canOutdated') === true);
  assert.equal(context('rattlery.canWhy'), true);

  fake.answers = [(items: readonly unknown[]): unknown => items[0]];
  await fake.commands.get('rattlery.whyHere')?.();
  assert.deepEqual(sent().at(-1), {
    command: 'rattlery.server.why',
    arguments: [
      {
        folder: workspace.workspaceFolders[0]?.uri.toString(),
        packages: ['github.com/acme/deep'],
      },
    ],
  });
  assert.deepEqual(shown(), [{ label: 'a -> b', description: '[x]\u{200B}(command:y)' }]);
});

test('with nothing outdated the words of the server are said', async () => {
  write('reply.outdated.json', { title: 'What is outdated', markdown: 'Up to date.' });
  await fake.commands.get('rattlery.showOutdated')?.();
  assert.equal(shown(), 'Up to date.');
});

test('a warning that comes with rows is said beside them', async () => {
  write('reply.outdated.json', {
    title: 'What is outdated',
    markdown: 'A page could not be read.',
    nodes: [{ id: 'a', label: 'a', detail: '1.0.0' }],
  });
  const before = fake.asked.length;
  await fake.commands.get('rattlery.showOutdated')?.();
  assert.deepEqual(
    fake.asked.slice(before).map((one) => one[0]),
    ['A page could not be read.', [{ label: 'a', description: '1.0.0' }]],
  );
});
