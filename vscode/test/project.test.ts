import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import type { ExtensionContext } from 'vscode';
import { activate, deactivate } from '../src/extension';
import { Uri, commands, fake, workspace } from './fake/vscode';
import { type Seen, bundle, seen, temp, until } from './helpers';

const extensionDir = temp();
const project = temp();
const elsewhere = temp();
const log = path.join(temp(), 'log');
bundle(extensionDir, { log });
process.env['PATH'] = '';
workspace.workspaceFolders = [{ uri: Uri.file(project), name: 'basic' }];

after(deactivate);

const run = async (name: string, ...answers: unknown[]): Promise<void> => {
  fake.answers = answers;
  await commands.executeCommand(`rattlery.${name}`);
};

const sent = (): string[] =>
  seen(log)
    .filter((one) => one.method === 'workspace/executeCommand')
    .map((one) => (one.params as { command: string }).command.replace('rattlery.server.', ''));

const first = (items: unknown): unknown => (items as unknown[])[0];

const made = (): Seen[] =>
  seen(log).filter((one) => /executeCommand|WorkspaceFolders/u.test(one.method));

test('a new project takes a template, a folder and a name, then opens', async () => {
  await activate({
    extensionPath: extensionDir,
    subscriptions: [],
    extension: {},
  } as unknown as ExtensionContext);
  await until(() => seen(log).some((one) => one.method === 'initialized'));
  await run('newProject', first, undefined);
  assert.deepEqual(sent(), []);
  await run('newProject', first, [Uri.file(elsewhere)], 'demo');
  await until(() => made().length === 3);
  const calls = made();
  assert.deepEqual(
    calls.map((one) => one.method.replace('workspace/', '')),
    ['didChangeWorkspaceFolders', 'executeCommand', 'didChangeWorkspaceFolders'],
  );
  assert.deepEqual((calls[1]?.params as { arguments: unknown[] }).arguments, [
    { folder: Uri.file(elsewhere).toString(), bin: false, name: 'demo' },
  ]);
  assert.equal(fake.ran.at(-1)?.[0], 'vscode.openFolder');
});

test('what writes or signs in asks first', async () => {
  const before = sent().length;
  for (const name of ['exportSbom', 'vendor', 'cleanCache', 'logIn', 'logOut']) {
    await run(name, undefined);
  }
  assert.equal(sent().length, before);
  await run('logIn', 'Log in', 'Open in the browser');
  await run('vendor', 'Copy');
  assert.deepEqual(sent().slice(before), ['login', 'loginOpen', 'vendor']);
  assert.ok(fake.written.includes('done rattlery.server.vendor'));
});

test('a dry run lists what would go out and sends nothing else', async () => {
  const before = sent().length;
  await run('dryRun');
  assert.ok(fake.written.includes('  src/lib.rt (3 bytes)'));
  assert.ok(fake.written.includes('Claims: none, this version claims no proofs.'));
  assert.deepEqual(sent().slice(before), ['dryRun']);
});

test('the workflow is shown before it is written', async () => {
  const before = sent().length;
  await run('setUpCi', undefined);
  assert.ok(fake.written.includes('publish.yml'));
  await run('setUpCi', 'Write');
  assert.deepEqual(sent().slice(before), ['ciPreview', 'ciPreview', 'ciWrite']);
});

const noCompiler = (message: string, compiler?: unknown): void => {
  writeFileSync(
    path.join(extensionDir, 'bin', 'reply.vendor.json'),
    JSON.stringify({ error: { message, compiler } }),
  );
};

const onPlatform = async (platform: string, step: () => Promise<void>): Promise<void> => {
  const real = { platform: process.platform, arch: process.arch };
  Object.defineProperties(process, { platform: { value: platform }, arch: { value: 'x64' } });
  try {
    await step();
  } finally {
    Object.defineProperties(process, {
      platform: { value: real.platform },
      arch: { value: real.arch },
    });
  }
};

const shown = (message: string): unknown[] | undefined =>
  fake.asked.find(([said]) => said === message);

test('where rtly has no compiler, one button installs it without asking again', async () => {
  noCompiler('nothing to build with', {});
  const before = sent().length;
  await onPlatform('linux', async () => {
    await run('vendor', 'Copy', 'Install compiler');
    await until(() =>
      fake.asked.some(([said]) => said === 'The compiler is installed. Run that again.'),
    );
  });
  assert.deepEqual(shown('nothing to build with'), ['nothing to build with', 'Install compiler']);
  assert.deepEqual(sent().slice(before), ['vendor', 'toolchainInstall']);
});

test('no button where the machine or the folder cannot take the compiler', async () => {
  const line = 'No Rattle toolchain yet: run `rtly toolchain install`.';
  noCompiler(line);
  const offered = async (platform: string): Promise<unknown[] | undefined> => {
    fake.asked.length = 0;
    await onPlatform(platform, async () => run('vendor', 'Copy'));
    return shown(line);
  };
  assert.deepEqual(await offered('linux'), [line, 'Install compiler']);
  assert.deepEqual(await offered('win32'), [line]);
  workspace.isTrusted = false;
  assert.deepEqual(await offered('linux'), [line]);
  workspace.isTrusted = true;
});

test('an rtly without these commands gets one plain sentence', async () => {
  writeFileSync(
    path.join(extensionDir, 'bin', 'standin.json'),
    JSON.stringify({ version: '0.19.0', log, commands: ['search'] }),
  );
  await commands.executeCommand('rattlery.restartServer');
  const before = sent().length;
  await run('runDoctor');
  assert.equal(fake.asked.at(-1)?.[0], 'This rtly is too old for that. Update it first.');
  assert.equal(sent().length, before);
});
