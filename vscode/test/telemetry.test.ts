import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, test } from 'node:test';
import type { ExtensionContext } from 'vscode';
import { activate, deactivate } from '../src/extension';
import { LanguageClient } from './fake/client';
import { Uri, env, fake, workspace } from './fake/vscode';
import { bundle, seen, temp, until } from './helpers';

const extensionDir = temp();
const log = path.join(temp(), 'log');
bundle(extensionDir, { log });
process.env['PATH'] = '';
delete process.env['RTLY_NO_STATS'];
workspace.workspaceFolders = [{ uri: Uri.file(temp()), name: 'basic' }];

const servers = (): unknown[] =>
  seen(log)
    .filter((one) => one.method === 'started')
    .map((one) => one.params);

const onPlatform = async (platform: string, arch: string, command: string): Promise<void> => {
  const real = { platform: process.platform, arch: process.arch };
  Object.defineProperties(process, { platform: { value: platform }, arch: { value: arch } });
  try {
    await fake.commands.get(`rattlery.${command}`)?.();
  } finally {
    Object.defineProperties(process, {
      platform: { value: real.platform },
      arch: { value: real.arch },
    });
  }
};

const startedWith = async (): Promise<unknown[]> => {
  await onPlatform('linux', 'x64', 'runTests');
  fake.answers = [(items: unknown): unknown => (items as unknown[])[2]];
  await onPlatform('darwin', 'arm64', 'runTests');
  const terminal = fake.terminals.at(-1) as { env: unknown };
  return [servers().at(-1), fake.tasks.at(-1)?.execution.options.env, terminal.env];
};

const switchTelemetry = async (on: boolean): Promise<void> => {
  env.isTelemetryEnabled = on;
  await fake.telemetry.fire(on);
};

before(async () => {
  await activate({
    extensionPath: extensionDir,
    subscriptions: [],
    extension: { packageJSON: { version: '9.8.7' } },
  } as unknown as ExtensionContext);
  await until(() => servers().length > 0);
});

after(deactivate);

test('a telemetry change restarts the server once', async () => {
  const count = servers().length;
  await switchTelemetry(false);
  assert.equal(servers().length, count + 1);
});

test('telemetry off starts rtly with the no-stats variable', async () => {
  await switchTelemetry(false);
  const off = { RTLY_NO_STATS: '1' };
  assert.deepEqual(await startedWith(), ['1', off, off]);
});

test('telemetry on leaves the no-stats variable out', async () => {
  await switchTelemetry(true);
  assert.deepEqual(await startedWith(), ['', {}, {}]);
});

test('the extension names its version only with telemetry on', async () => {
  const sent = (): unknown =>
    (LanguageClient.latest?.clientOptions.initializationOptions as { extension?: string })
      .extension;
  await switchTelemetry(false);
  assert.equal(sent(), undefined);
  await switchTelemetry(true);
  assert.equal(sent(), '9.8.7');
});

test('the offline setting reaches tasks and the terminal', async () => {
  fake.settings.set('rattlery.offline', true);
  const offline = { RTLY_OFFLINE: '1' };
  assert.deepEqual((await startedWith()).slice(1), [offline, offline]);
  fake.settings.delete('rattlery.offline');
});
