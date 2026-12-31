import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import type { ExtensionContext, WorkspaceFolder } from 'vscode';
import { CancellationTokenSource } from 'vscode-jsonrpc/node';
import { activate, deactivate } from '../src/extension';
import { affectsProofs, afterEdit, afterRun, canProve, fileWords, words } from '../src/proofs';
import type { Session } from '../src/session';
import { makeTask } from '../src/tasks';
import { Uri, editor, editors, fake, testing, tasks, window, workspace } from './fake/vscode';
import { bundle, seen, temp, until } from './helpers';

const extensionDir = temp();
const project = temp();
const log = path.join(temp(), 'log');
bundle(extensionDir, { log });
process.env['PATH'] = '';
workspace.workspaceFolders = [{ uri: Uri.file(project), name: 'basic' }];

const run = async (name: string): Promise<void> => {
  await fake.commands.get(`rattlery.${name}`)?.();
};

const sent = (method: string): boolean => seen(log).some((one) => one.method === method);

const commanded = (command: string): boolean =>
  seen(log).some(
    (one) =>
      one.method === 'workspace/executeCommand' &&
      (one.params as { command: string }).command === command,
  );

const onLinux = async (step: () => Promise<void>): Promise<void> => {
  const real = { platform: process.platform, arch: process.arch };
  Object.defineProperties(process, { platform: { value: 'linux' }, arch: { value: 'x64' } });
  try {
    await step();
  } finally {
    Object.defineProperties(process, {
      platform: { value: real.platform },
      arch: { value: real.arch },
    });
  }
};

const runTests = async (token = new CancellationTokenSource().token): Promise<unknown[][]> => {
  testing.results = [];
  await testing.run?.({}, token);
  return testing.results;
};

after(deactivate);

test('a check run and a later edit word the status bar', () => {
  const at = new Date(2026, 0, 1, 14, 2);
  const passed = afterRun(0, at);
  assert.ok(passed);
  assert.equal(words(passed), 'all proofs checked, 14:02');
  assert.equal(words(afterEdit(passed)), 'changed since');
  assert.equal(words(afterRun(1, at) ?? { state: 'unknown' }), 'check failed, see terminal');
  assert.equal(afterRun(undefined, at), undefined);
  assert.equal(words(afterEdit({ state: 'unknown' })), '');
});

test('a file is checked only when every mark is a tick', () => {
  const said = (...marks: (string | undefined)[]): string | undefined => fileWords(marks)?.text;
  assert.equal(said('pass', 'pass'), 'this file checked');
  assert.equal(said('error', 'circle-large-outline', 'pass'), '1 failed, 1 open in this file');
  assert.equal(said('circle-large-outline'), '1 open in this file');
  assert.equal(said('pass', 'history'), 'changed since the check');
  assert.equal(said('pass', undefined), undefined);
  assert.equal(said('pass', ''), undefined);
});

test('only files a proof reads count as a change', () => {
  assert.ok(['/a/lib.rt', '/a/x.antt', '/a/rtly.toml', '/a/BUILD'].every(affectsProofs));
  assert.ok(!['/a/README.md', '/a/rtly-proofs/x.json'].some(affectsProofs));
});

test('proofs run on x86-64 Linux only', () => {
  assert.ok(canProve('linux', 'x64'));
  assert.ok(
    ![
      ['linux', 'arm64'],
      ['win32', 'x64'],
      ['darwin', 'arm64'],
    ].some(([os = '', arch = '']) => canProve(os, arch)),
  );
});

test('the test view lists a target with its tests and shows each result', async () => {
  await activate({
    extensionPath: extensionDir,
    subscriptions: [],
    extension: {},
  } as unknown as ExtensionContext);
  await testing.resolve?.(undefined);
  const names: string[] = [];
  testing.items.forEach((target) => {
    names.push(target.label);
    target.children.forEach((one) => {
      names.push(one.label);
    });
  });
  assert.deepEqual(names, ['//:unit', 'round_trip']);
  assert.deepEqual(await runTests(), [
    ['started', 'round_trip'],
    ['passed', 'round_trip', 12],
    ['end'],
  ]);
});

test('cancel in the test view tells rtly to stop the run', async () => {
  writeFileSync(
    path.join(extensionDir, 'bin', 'standin.json'),
    JSON.stringify({ version: '0.19.0', log, hold: true }),
  );
  writeFileSync(path.join(extensionDir, 'bin', 'events.json'), '[]');
  await run('restartServer');
  const source = new CancellationTokenSource();
  const results = runTests(source.token);
  await until(() => sent('rattlery/runTests') && testing.results.length > 0);
  source.cancel();
  assert.deepEqual(await results, [['started', 'round_trip'], ['skipped', 'round_trip'], ['end']]);
  await until(() => sent('$/cancelRequest'));
});

const builtBin = (): unknown => {
  const session = { rtly: { path: 'rtly' } } as unknown as Session;
  const folder = { uri: Uri.file(project) } as unknown as WorkspaceFolder;
  const made = makeTask(session, folder, { job: 'build', target: '//cmd:app' });
  return (made?.execution as { args?: string[] } | undefined)?.args;
};

test('build and run are rtly tasks whose errors are clickable', async () => {
  let args: unknown;
  await onLinux(async () => {
    await run('build');
    await run('run');
    args = builtBin();
  });
  assert.deepEqual(
    fake.tasks.map((task) => [task.execution.args, task.problemMatchers]),
    [
      [['build'], '$rtly'],
      [['run'], '$rtly'],
    ],
  );
  assert.deepEqual(args, ['build', '--bin', 'app']);
});

test('the menu names no neighbour when rtly checks itself', async () => {
  workspace.textDocuments = [{ languageId: 'rattle' }];
  fake.answers = [undefined];
  await run('showMenu');
  workspace.textDocuments = [];
  assert.doesNotMatch(JSON.stringify(fake.asked.at(-1)?.[0]), /Goals and errors/u);
});

test('a lens runs the target it names from its project folder', async () => {
  const nested = path.join(project, 'nested');
  const aimed = { folder: Uri.file(nested).toString(), target: '//:hex_test' };
  await onLinux(async () => {
    await fake.commands.get('rattlery.runTests')?.(aimed);
  });
  const made = fake.tasks.at(-1);
  assert.deepEqual(made?.execution.args, ['test', '--', '//:hex_test']);
  assert.equal(made.execution.options.cwd, Uri.file(nested).fsPath);
});

test('with checks on demand the server checks and no task starts', async () => {
  const before = fake.tasks.length;
  fake.settings.set('rattlery.check.on', 'demand');
  await onLinux(async () => run('checkProofs'));
  fake.settings.delete('rattlery.check.on');
  await until(() => commanded('rattlery.server.check'));
  assert.equal(fake.tasks.length, before);
});

test('a picked symbol replaces the selection, and fold asks the editor', async () => {
  window.activeTextEditor = editor(Uri.file(path.join(project, 'lib.rt')));
  fake.answers = [(items: unknown): unknown => (items as unknown[])[0]];
  await run('insertSymbol');
  assert.deepEqual(editors.replaced, ['∀']);
  await run('foldContracts');
  assert.deepEqual(fake.ran.at(-1), ['editor.foldAllMarkerRegions']);
});

test('stop check ends the check and leaves the tests running', async () => {
  const ended: string[] = [];
  tasks.taskExecutions = ['check', 'test'].map((command) => ({
    task: { definition: { type: 'rtly', command } },
    terminate: (): void => {
      ended.push(command);
    },
  }));
  await run('stopCheck');
  assert.deepEqual(ended, ['check']);
  await until(() => commanded('rattlery.server.stopCheck'));
});
