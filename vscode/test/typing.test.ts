import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import type { ExtensionContext } from 'vscode';
import { activate, deactivate } from '../src/extension';
import { LanguageClient } from './fake/client';
import { Uri, commands, editor, fake, window, workspace } from './fake/vscode';
import { bundle, seen, temp, until } from './helpers';

const extensionDir = temp();
const project = temp();
const log = path.join(temp(), 'log');
bundle(extensionDir, { log, commands: ['checkFunction'], hold: true });
process.env['PATH'] = '';
workspace.workspaceFolders = [{ uri: Uri.file(project), name: 'basic' }];
fake.settings.set('rattlery.check.on', 'typing');

const source = Uri.file(path.join(project, 'src', 'lib.rt'));

interface Settings {
  readonly check: { readonly on: string };
}

const params = (method: string): unknown[] =>
  seen(log)
    .filter((one) => one.method === method)
    .map((one) => one.params);

const context = (): unknown =>
  fake.ran
    .filter(([id, key]) => id === 'setContext' && key === 'rattlery.canCheckFunction')
    .at(-1)?.[2];

const initialised = (): unknown[] => {
  const [first] = params('initialize') as {
    initializationOptions: Settings & { ownSnippets?: boolean };
  }[];
  return [first?.initializationOptions.check.on, first?.initializationOptions.ownSnippets];
};

const told = (): string | undefined => {
  const last = params('workspace/didChangeConfiguration').at(-1) as
    { settings: { rattlery: Settings } } | undefined;
  return last?.settings.rattlery.check.on;
};

const restart = async (shape: readonly string[]): Promise<void> => {
  const conf = JSON.stringify({ version: '0.19.0', log, commands: shape });
  writeFileSync(path.join(extensionDir, 'bin', 'standin.json'), conf);
  await commands.executeCommand('rattlery.restartServer');
};

const check = async (): Promise<void> => {
  await commands.executeCommand('rattlery.checkFunction');
};

after(deactivate);

test('a server that can takes typing and one function around the cursor', async () => {
  await activate({
    extensionPath: extensionDir,
    subscriptions: [],
    extension: { packageJSON: JSON.parse(readFileSync('package.json', 'utf8')) as unknown },
  } as unknown as ExtensionContext);
  await until(() => params('initialize').length === 1);
  assert.deepEqual([...initialised(), context()], ['save', true, true]);
  await until(() => params('workspace/didChangeConfiguration').length === 1);
  assert.equal(told(), 'typing');

  window.activeTextEditor = editor(source, 4);
  const said = fake.asked.length;
  await check();
  assert.deepEqual(params('workspace/executeCommand').at(-1), {
    command: 'rattlery.server.checkFunction',
    arguments: [{ folder: source.toString(), query: '', limit: 5 }],
    workDoneToken: 'rattlery-function-1',
  });
  assert.equal(fake.asked.length, said);
});

test('a refusal is said in the words of the server, and other files ask nothing', async () => {
  window.activeTextEditor = editor({ toString: () => 'refused' }, 0);
  await check();
  await until(() => fake.asked.at(-1)?.[0] === 'nothing was run: refused');
  const count = params('workspace/executeCommand').length;
  window.activeTextEditor = editor(source, 0, 'antt');
  await check();
  assert.equal(params('workspace/executeCommand').length, count);
});

const noticed = {
  location: 15,
  title: 'Checking this function.',
  cancellable: true,
};

test('a run shows that it runs, and one the server stopped says so', async () => {
  window.activeTextEditor = editor(Uri.file(path.join(project, 'src', 'stopped.rt')), 0);
  const before = fake.progress.length;
  await check();
  assert.deepEqual(fake.progress.slice(before), [noticed]);
  assert.deepEqual(fake.reported.at(-1), { message: 'Trying the function.' });
  assert.equal(fake.asked.at(-1)?.[0], 'Stopped by a newer run or an edit.');
});

test('a run can be cancelled, from the lens too, and that is no error', async () => {
  const said = fake.asked.length;
  const count = params('$/cancelRequest').length;
  const run = commands.executeCommand('rattlery.server.checkFunction', {
    folder: 'slow',
    query: 'sub',
    limit: 1,
  });
  await until(() => JSON.stringify(params('workspace/executeCommand').at(-1)).includes('"slow"'));
  await fake.cancel.fire(undefined);
  await run;
  assert.equal(params('$/cancelRequest').length, count + 1);
  assert.equal(fake.asked.length, said);
});

test('a server that crashed is told typing again once it is back', async () => {
  const count = params('workspace/didChangeConfiguration').length;
  await LanguageClient.latest?.crash();
  await until(() => params('workspace/didChangeConfiguration').length > count);
  assert.deepEqual([initialised()[0], told()], ['save', 'typing']);
});

test('a server from before typing hides the command and hears only save', async () => {
  const before = params('workspace/didChangeConfiguration').length;
  await restart(['check']);
  assert.equal(context(), false);
  assert.equal(params('workspace/didChangeConfiguration').length, before);
  await LanguageClient.latest?.crash();
  assert.equal(params('workspace/didChangeConfiguration').length, before);
  const count = params('workspace/executeCommand').length;
  window.activeTextEditor = editor(source, 0);
  await check();
  assert.equal(params('workspace/executeCommand').length, count);
});

test('a changed lint rule reaches the server, and a cleared one as an empty list', async () => {
  const reached = async (rules?: object): Promise<unknown> => {
    const count = params('workspace/didChangeConfiguration').length;
    fake.settings.set('rattlery.lintRules', rules);
    await fake.configured.fire({
      affectsConfiguration: (key: string) => key === 'rattlery',
    });
    await until(() => params('workspace/didChangeConfiguration').length > count);
    const last = params('workspace/didChangeConfiguration').at(-1) as {
      settings: { rattlery: { lintRules: unknown } };
    };
    return last.settings.rattlery.lintRules;
  };
  assert.deepEqual(await reached({ axiom: 'off' }), { axiom: 'off' });
  assert.deepEqual(await reached(), {});
});
