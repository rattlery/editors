import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type { ExtensionContext } from 'vscode';
import { part } from '../src/agents';
import type { Session } from '../src/session';
import { Uri, fake, workspace } from './fake/vscode';
import { temp } from './helpers';

const user = temp();
const folder = temp();
process.env['COPILOT_HOME'] = temp();
workspace.workspaceFolders = [{ uri: Uri.file(folder), name: 'basic' }];

const session = { onClient: () => undefined } as unknown as Session & { rtly?: object };

part.start(
  {
    subscriptions: [],
    globalStorageUri: Uri.file(path.join(user, 'globalStorage', 'rattlery.rattlery')),
  } as unknown as ExtensionContext,
  session,
);

const offered = async (): Promise<object[]> =>
  (await fake.providers.get('rattlery.mcp')?.provideMcpServerDefinitions()) ?? [];

const theirs = JSON.stringify({ servers: { theirs: { command: 'tools\\rtly.exe' } } });

test('rtly is offered to agents once it is there', async () => {
  assert.deepEqual(await offered(), []);
  Object.assign(session, { rtly: { path: '/bin/rtly', version: '0.23.0' } });
  const [made] = (await offered()) as { command: string; args: string[] }[];
  assert.deepEqual([made?.command, made?.args], ['/bin/rtly', ['mcp']]);
});

test('an entry of the user, in any place VS Code reads, keeps ours away', async () => {
  const files = [
    path.join(user, 'mcp.json'),
    path.join(process.env['COPILOT_HOME'] ?? '', 'mcp-config.json'),
    path.join(folder, '.vscode', 'mcp.json'),
  ];
  mkdirSync(path.join(folder, '.vscode'));
  for (const file of files) {
    writeFileSync(file, '{"servers":{"other":{"command":"rtlyx"}}}');
    assert.equal((await offered()).length, 1);
    writeFileSync(file, theirs);
    assert.deepEqual(await offered(), []);
    writeFileSync(file, '{}');
  }
});
