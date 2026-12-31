import assert from 'node:assert/strict';
import path from 'node:path';
import { after, test } from 'node:test';
import type { ExtensionContext } from 'vscode';
import { activate, deactivate } from '../src/extension';
import { Uri, fake, workspace } from './fake/vscode';
import { bundle, seen, temp, until } from './helpers';

const extensionDir = temp();
const log = path.join(temp(), 'log');
bundle(extensionDir, { log, commands: ['update'] });
process.env['PATH'] = '';
workspace.workspaceFolders = [{ uri: Uri.file(temp()), name: 'basic' }];

after(deactivate);

test('update with nothing ticked does nothing', async () => {
  await activate({
    extensionPath: extensionDir,
    subscriptions: [],
    extension: {},
  } as unknown as ExtensionContext);
  await until(() => seen(log).some((one) => one.method === 'initialized'));
  fake.answers = [[]];
  await fake.commands.get('rattlery.updatePackages')?.();
  assert.equal(
    seen(log).some((one) => one.method === 'workspace/executeCommand'),
    false,
  );
});
