import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import type { ExtensionContext } from 'vscode';
import { activate, deactivate } from '../src/extension';
import type { Tree } from '../src/views/tree';
import { LanguageClient } from './fake/client';
import { Uri, commands, fake, workspace } from './fake/vscode';
import { bundle, seen, temp, until } from './helpers';

const extensionDir = temp();
const project = temp();
const log = path.join(temp(), 'log');
bundle(extensionDir, { log });
process.env['PATH'] = '';
workspace.workspaceFolders = [{ uri: Uri.file(project), name: 'basic' }];

const answers = (file: string, page: object): void => {
  writeFileSync(path.join(extensionDir, 'bin', file), JSON.stringify(page));
};

const at = { line: 2, character: 0 };
const row = {
  id: 'unfinished a.antt 4',
  label: 'add_zero unfinished',
  detail: 'a.antt:3',
  icon: 'circle-large-outline',
  open: { uri: 'file:///a.antt', range: { start: at, end: at } },
};

const tree = (): Tree => fake.views.get('rattlery.goals')?.provider as Tree;

const context = (key: string): unknown =>
  fake.ran.filter(([id, name]) => id === 'setContext' && name === `rattlery.${key}`).at(-1)?.[2];

const answered = (): number =>
  fake.ran.filter(([, name]) => name === 'rattlery.canShowUnfinished').length;

const asked = (node: string | undefined): number =>
  seen(log).filter((one) => {
    const ask = one.params as { id?: string; node?: string } | undefined;
    return one.method === 'rattlery/view' && ask?.id === 'goals' && ask.node === node;
  }).length;

const labels = async (): Promise<string[]> => {
  const nodes = await tree().getChildren();
  return nodes.map((node) => node.label);
};

const start = async (): Promise<unknown> =>
  activate({
    extensionPath: extensionDir,
    subscriptions: [],
    extension: {},
  } as unknown as ExtensionContext);

// Fails the filtered page alone and hands back what to restore.
const failing = (client: LanguageClient): LanguageClient['sendRequest'] => {
  const usual = client.sendRequest.bind(client);
  client.sendRequest = async <T>(method: string, params: object): Promise<T> =>
    'node' in params ? Promise.reject<T>(new Error('busy')) : usual<T>(method, params);
  return usual;
};

const offeredAfter = async (count: number): Promise<void> => {
  await labels();
  await until(() => answered() > count);
};

const offered = async (): Promise<void> => {
  await labels();
  await until(() => context('canShowUnfinished') !== undefined);
};

after(deactivate);

test('a server without the filter shows no button for it', async () => {
  await start();
  await until(() => fake.views.has('rattlery.goals'));
  await offered();
  assert.equal(context('canShowUnfinished'), false);
});

test('the same page under another count is no filter', async () => {
  answers('view.goals.json', { title: 'Goals (3)', nodes: [] });
  answers('view.goals.unfinished.json', { title: 'Goals (4)', nodes: [] });
  await commands.executeCommand('rattlery.restartServer');
  const count = answered();
  await labels();
  await until(() => answered() > count);
  assert.equal(context('canShowUnfinished'), false);
});

test('a server with the filter offers it, asked once', async () => {
  answers('view.goals.unfinished.json', { title: 'Unfinished proofs (1)', nodes: [row] });
  await commands.executeCommand('rattlery.restartServer');
  await labels();
  await until(() => context('canShowUnfinished') === true);
  const count = asked('unfinished');
  await labels();
  assert.equal(asked('unfinished'), count);
});

test('a request that fails once is asked again', async () => {
  await commands.executeCommand('rattlery.restartServer');
  const client = LanguageClient.latest;
  assert.ok(client);
  const usual = failing(client);
  const count = answered();
  await offeredAfter(count);
  assert.equal(context('canShowUnfinished'), false);
  client.sendRequest = usual;
  await labels();
  await until(() => context('canShowUnfinished') === true);
});

test('the button swaps the goals for the unfinished proofs and back', async () => {
  const goals = await labels();
  await commands.executeCommand('rattlery.showUnfinished');
  assert.equal(context('unfinishedOnly'), true);
  const [only] = await tree().getChildren();
  assert.equal(only?.label, 'add_zero unfinished');
  assert.equal(tree().getTreeItem(only).description, 'a.antt:3');
  assert.deepEqual(fake.views.get('rattlery.goals'), {
    ...fake.views.get('rattlery.goals'),
    description: 'Unfinished proofs (1)',
  });
  await commands.executeCommand('rattlery.showAllGoals');
  assert.equal(context('unfinishedOnly'), false);
  assert.deepEqual(await labels(), goals);
});

test('no unfinished proof is said in the words of the server', async () => {
  const none = 'No unfinished proof is marked in the .antt files.';
  answers('view.goals.unfinished.json', { title: 'Unfinished proofs (0)', markdown: none });
  await commands.executeCommand('rattlery.showUnfinished');
  assert.deepEqual(await labels(), []);
  assert.equal(fake.views.get('rattlery.goals')?.message, none);
});
