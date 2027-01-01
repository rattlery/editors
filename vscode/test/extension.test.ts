import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import type { ExtensionContext } from 'vscode';
import { activate, deactivate } from '../src/extension';
import { type Page, type TestsReply, methods } from '../src/contract';
import { LanguageClient } from './fake/client';
import { Uri, commands, fake, window, workspace } from './fake/vscode';
import { bundle, seen, temp, until } from './helpers';

const extensionDir = temp();
const project = temp();
const log = path.join(temp(), 'log');
// An rtly from before it checked code itself.
bundle(extensionDir, { log, commands: ['search', 'add', 'remove', 'update', 'audit'] });
process.env['PATH'] = '';
const folder = { uri: Uri.file(project), name: 'basic' };
workspace.workspaceFolders = [folder];
workspace.isTrusted = false;

const run = async (name: string): Promise<void> => {
  await fake.commands.get(`rattlery.${name}`)?.();
};

const executed = (): { command: string; arguments: Record<string, unknown>[] }[] =>
  seen(log)
    .filter((one) => one.method === 'workspace/executeCommand')
    .map((one) => one.params as { command: string; arguments: Record<string, unknown>[] });

const nth =
  (index: number) =>
  (items: unknown): unknown =>
    (items as unknown[])[index];
const [first, third] = [nth(0), nth(2)];

const onPlatform = async (
  platform: string,
  arch: string,
  step: () => Promise<void>,
): Promise<void> => {
  const real = { platform: process.platform, arch: process.arch };
  Object.defineProperties(process, { platform: { value: platform }, arch: { value: arch } });
  try {
    await step();
  } finally {
    Object.defineProperties(process, {
      platform: { value: real.platform },
      arch: { value: real.arch },
    });
  }
};

const execution = { task: { definition: { type: 'rtly', command: 'check' }, scope: folder } };

const started = async (): Promise<void> => fake.taskStarted.fire({ execution });

const ended = async (exitCode: number): Promise<void> =>
  fake.taskEnded.fire({ exitCode, execution });

after(deactivate);

test('an untrusted folder starts no program', async () => {
  const packageJSON: unknown = JSON.parse(readFileSync('package.json', 'utf8'));
  await activate({
    extensionPath: extensionDir,
    subscriptions: [],
    extension: { packageJSON },
  } as unknown as ExtensionContext);
  for (const name of ['showGoals', 'run', 'refreshView', 'stopCheck']) {
    await run(name);
    assert.match(String(fake.asked.at(-1)?.[0]), /Trust this folder/u);
  }
  await run('checkProofs');
  assert.equal(LanguageClient.latest, undefined);
  assert.deepEqual(seen(log), []);
  assert.equal(existsSync(path.join(extensionDir, 'bin', 'runs')), false);
  assert.match(String(fake.asked.at(-1)?.[0]), /Trust this folder/u);
});

test('trusting the folder starts the server for our files only', async () => {
  workspace.isTrusted = true;
  await fake.trust.fire(undefined);
  await until(() => seen(log).length > 2);
  assert.deepEqual(
    seen(log).map((one) => one.method),
    ['started', 'initialize', 'initialized'],
  );
  assert.deepEqual(LanguageClient.latest?.clientOptions.documentSelector, [
    { scheme: 'file', pattern: '**/rtly.toml' },
    { scheme: 'file', pattern: '**/rtly.lock' },
    { scheme: 'file', language: 'rattle' },
    { scheme: 'file', language: 'antt' },
  ]);
  assert.deepEqual(LanguageClient.latest.clientOptions.initializationOptions, {
    offline: false,
    language: 'auto',
    check: { on: 'save', timeout: 0, threads: 0, arguments: [] },
    hints: true,
    lint: true,
    lintRules: {},
    prereleases: false,
    trusted: true,
    others: [],
    ownSnippets: true,
    extension: '0.2.0',
  });
});

test('add package searches, dry runs, asks and adds', async () => {
  fake.answers = ['hex', first, 'Add'];
  await run('addPackage');
  const uri = folder.uri.toString();
  const packages = ['github.com/rattlery/hex'];
  assert.deepEqual(executed(), [
    { command: 'rattlery.server.search', arguments: [{ folder: uri, query: 'hex' }] },
    { command: 'rattlery.server.add', arguments: [{ folder: uri, packages, dryRun: true }] },
    { command: 'rattlery.server.add', arguments: [{ folder: uri, packages }] },
  ]);
  const confirm = fake.asked.at(-2);
  assert.deepEqual(confirm?.[1], { modal: true, detail: 'hex is disputed' });
});

test('saying no adds nothing, and a failure is shown in the server words', async () => {
  const before = executed().length;
  fake.answers = ['hex', first, undefined];
  await run('addPackage');
  assert.equal(executed().length, before + 2);
  fake.answers = ['broken'];
  await run('addPackage');
  assert.equal(fake.asked.at(-1)?.[0], 'the registry did not answer');
});

const lastSaid = (): string => String(fake.asked.at(-1)?.[0]);

test('a command that worked says so in one sentence', async () => {
  await run('audit');
  assert.equal(lastSaid(), 'No problems found in 3 packages.');
  fake.answers = [(all: unknown): unknown => all];
  await run('updatePackages');
  await until(() => lastSaid().startsWith('Updated'));
  assert.equal(lastSaid(), 'Updated github.com/rattlery/hex to 0.1.1.');
});

test('remove package picks from the packages of the project', async () => {
  fake.answers = [first];
  await run('removePackage');
  assert.deepEqual(fake.asked.at(-2)?.[0], [
    { label: 'github.com/rattlery/hex', description: '0.1.0' },
  ]);
  assert.deepEqual(executed().at(-1), {
    command: 'rattlery.server.remove',
    arguments: [{ folder: folder.uri.toString(), packages: ['github.com/rattlery/hex'] }],
  });
  assert.equal(lastSaid(), 'Removed github.com/rattlery/hex.');
});

test('a quick fix shows why it failed, or that it worked', async () => {
  const fix = async (name: string): Promise<unknown> =>
    commands.executeCommand('rattlery.server.update', {
      folder: folder.uri.toString(),
      packages: [name],
    });
  await fix('broken');
  await until(() => lastSaid() === 'the registry did not answer');
  await fix('github.com/rattlery/hex');
  await until(() => lastSaid() === 'Updated github.com/rattlery/hex to 0.1.1.');
});

test('a quick fix the server refuses shows its error message', async () => {
  await commands.executeCommand('rattlery.server.update', {
    folder: folder.uri.toString(),
    packages: ['refused'],
  });
  await until(() => lastSaid() === 'nothing was run: refused');
});

test('an add shows the warnings of its reply', async () => {
  fake.answers = ['hex', first, 'Add'];
  await run('addPackage');
  await until(() => lastSaid().startsWith('Added'));
  assert.equal(lastSaid(), 'Added github.com/rattlery/hex 1.2.0. this folder has no MODULE.bazel.');
});

test('check proofs is an rtly task on x86-64 Linux', async () => {
  await onPlatform('linux', 'x64', async () => run('checkProofs'));
  const [task] = fake.tasks;
  assert.deepEqual(task?.definition, { type: 'rtly', command: 'check' });
  assert.deepEqual(task.execution.args, ['check']);
  assert.equal(task.execution.options.cwd, project);
  assert.deepEqual(task.execution.options.env, {});
});

test('elsewhere the same entry opens ways on and starts no task', async () => {
  const before = fake.tasks.length;
  fake.answers = [third];
  await onPlatform('win32', 'x64', async () => run('checkProofs'));
  assert.equal(fake.tasks.length, before);
  assert.deepEqual(fake.typed, [['rtly init --ci', false]]);
});

test('the status bar says when proofs were checked and when files changed since', async () => {
  await ended(0);
  assert.match(fake.status.text, /all proofs checked, \d\d:\d\d$/u);
  await fake.changed.fire(Uri.file(path.join(project, 'README.md')));
  assert.match(fake.status.text, /all proofs checked/u);
  await fake.changed.fire(Uri.file(path.join(project, 'lib.rt')));
  assert.match(fake.status.text, /changed since$/u);
  await ended(1);
  assert.match(fake.status.text, /check failed, see terminal$/u);
});

const during = async (edit: () => Promise<void>): Promise<string> => {
  await started();
  await edit();
  await ended(0);
  return fake.status.text;
};

test('an edit made while a check runs never ends as checked', async () => {
  const uri = Uri.file(path.join(project, 'lib.rt'));
  const typed = async (): Promise<void> =>
    fake.typedText.fire({ document: { uri }, contentChanges: [{}] });
  assert.match(await during(async () => fake.changed.fire(uri)), /changed since, took \d\.\d s$/u);
  assert.match(await during(typed), /changed since, took \d\.\d s$/u);
  assert.match(await during(async () => Promise.resolve()), /all proofs checked/u);
});

test('what was saved before a check, or fetched by it, is not an edit', async () => {
  const saved = path.join(project, 'saved.rt');
  const fetched = path.join(project, '.rtly', 'pkgs', 'hex', 'lib.rt');
  writeFileSync(saved, '');
  await setTimeout(50);
  for (const file of [saved, fetched]) {
    const said = await during(async () => fake.changed.fire(Uri.file(file)));
    assert.match(said, /all proofs checked/u);
  }
});

test('the menu names a neighbour only while a Rattle file is open and none is installed', async () => {
  const labels = async (): Promise<string> => {
    fake.answers = [undefined];
    await run('showMenu');
    return JSON.stringify(fake.asked.at(-1)?.[0]);
  };
  assert.doesNotMatch(await labels(), /Goals and errors/u);
  workspace.textDocuments = [{ languageId: 'rattle' }];
  assert.match(await labels(), /Goals and errors/u);
  fake.installed.add('RattleFoundation.rattle');
  assert.doesNotMatch(await labels(), /Goals and errors/u);
});

test('the offline setting reaches the running server and tasks', async () => {
  fake.settings.set('rattlery.offline', true);
  await fake.configured.fire({
    affectsConfiguration: (key) => 'rattlery.offline'.startsWith(key),
  });
  await run('audit');
  const sent = seen(log).find((one) => one.method === 'workspace/didChangeConfiguration');
  const { settings } = sent?.params as { settings: { rattlery: { offline: boolean } } };
  assert.equal(settings.rattlery.offline, true);
  await onPlatform('linux', 'x64', async () => run('runTests'));
  assert.deepEqual(fake.tasks.at(-1)?.execution.options.env, { RTLY_OFFLINE: '1' });
  assert.equal(window.activeTextEditor, undefined);
});

test('restart works after a failed start', async () => {
  const starts = (): number => seen(log).filter((one) => one.method === 'initialize').length;
  LanguageClient.failStart = true;
  await run('restartServer');
  assert.match(fake.status.tooltip, /did not start/u);
  LanguageClient.failStart = false;
  const before = starts();
  await run('restartServer');
  assert.equal(starts(), before + 1);
  assert.equal(fake.status.tooltip, 'Rattle Language Support');
});

const asked = (): LanguageClient => {
  assert.ok(LanguageClient.latest);
  return LanguageClient.latest;
};

test('the stand-in answers a view and its lazy child', async () => {
  const page = await asked().sendRequest<Page>(methods.view, { id: 'packages' });
  assert.equal(page.nodes?.[0]?.more, true);
  const child = await asked().sendRequest<Page>(methods.view, { id: 'packages', node: 'hex' });
  assert.equal(child.nodes?.[0]?.id, 'json');
});
test('the stand-in lists tests and reports a run as events', async () => {
  const { tests } = await asked().sendRequest<TestsReply>(methods.tests, { uri: 'file:///x' });
  assert.equal(tests[0]?.state, 'notRun');
  const events: unknown[] = [];
  asked().onNotification(methods.testEvent, (event) => {
    events.push(event);
  });
  await asked().sendRequest(methods.runTests, { uri: 'file:///x' });
  assert.deepEqual(events, [{ target: '//:unit', name: 'round_trip', state: 'checked', took: 12 }]);
});
