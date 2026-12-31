import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { ExtensionContext } from 'vscode';
import { activate, deactivate } from '../src/extension';
import { Uri, fake, workspace } from './fake/vscode';
import { temp } from './helpers';

process.env['PATH'] = '';
workspace.workspaceFolders = [{ uri: Uri.file(temp()), name: 'basic' }];

after(deactivate);

const warnings = (): unknown[][] => fake.asked.filter((one) => one[1] === 'Show output');

test('without a usable rtly one warning comes at start and the menu offers no command', async () => {
  await activate({
    extensionPath: temp(),
    subscriptions: [],
    extension: {},
  } as unknown as ExtensionContext);
  assert.equal(warnings().length, 1);
  assert.match(String(warnings()[0]?.[0]), /no rtly for your system/u);
  await fake.commands.get('rattlery.restartServer')?.();
  assert.equal(warnings().length, 1);
  await fake.commands.get('rattlery.showMenu')?.();
  const items = fake.asked.at(-1)?.[0] as { run?: string }[];
  assert.deepEqual(
    items.flatMap((one) => one.run ?? []),
    ['rattlery.showOutput', 'rattlery.restartServer', 'rattlery.showOutput'],
  );
});
