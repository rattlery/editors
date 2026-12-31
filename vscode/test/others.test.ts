import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import type { ExtensionContext } from 'vscode';
import { activate, deactivate } from '../src/extension';
import { LanguageClient } from './fake/client';
import { Uri, fake, workspace } from './fake/vscode';
import { bundle, temp, until } from './helpers';

process.env['PATH'] = '';
workspace.workspaceFolders = [{ uri: Uri.file(temp()), name: 'basic' }];

const extensionDir = temp();
bundle(extensionDir);

const other = (id: string, language: string, main?: string): object => ({
  id,
  extensionPath: temp(),
  packageJSON: {
    displayName: `Name of ${id}`,
    contributes: { languages: [{ id: language }] },
    ...(main !== undefined && { main }),
  },
});

fake.others.push(
  other('some.rattle', 'rattle', './main.js'),
  other('some.colours', 'antt'),
  other('some.go', 'go', './main.js'),
  {
    id: 'rattlery.rattlery',
    // VS Code on Windows spells this path unlike the context's.
    extensionPath: extensionDir.toUpperCase(),
    packageJSON: { main: './x', contributes: { languages: [{ id: 'rattle' }] } },
  },
);

const state = new Map<string, unknown>();
const context = {
  extensionPath: extensionDir,
  subscriptions: [],
  extension: { id: 'rattlery.rattlery' },
  globalStorageUri: Uri.file(temp()),
  workspaceState: {
    get: (key: string) => state.get(key),
    update: async (key: string, value: unknown) => {
      state.set(key, value);
      return Promise.resolve();
    },
  },
} as unknown as ExtensionContext;

after(deactivate);

const notices = (): unknown[][] => fake.asked.filter((one) => one.includes('Fine'));

const options = (): { others?: string[]; language?: string } =>
  LanguageClient.latest?.clientOptions.initializationOptions as {
    others?: string[];
    language?: string;
  };

test('the server hears of the extensions that answer for Rattle, and nothing is said at start', async () => {
  await activate(context);
  assert.deepEqual(options().others, ['some.rattle']);
  assert.equal(options().language, 'auto');
  assert.deepEqual(notices(), []);
});

test('the first Rattle file brings one notice, and one click takes the jobs back', async () => {
  await fake.openedDocument.fire({ languageId: 'go' });
  fake.answers.push('Use Rattlery for all');
  await fake.openedDocument.fire({ languageId: 'antt' });
  await fake.openedDocument.fire({ languageId: 'rattle' });
  await setImmediate();
  assert.equal(notices().length, 1);
  assert.equal(
    notices()[0]?.[0],
    'Name of some.rattle also answers for Rattle files. Rattlery leaves the code to it: errors, proof marks, hover, completion, navigation and the Run and Test lines. Packages stay with Rattlery. Fine keeps it that way and changes nothing.',
  );
  assert.deepEqual(fake.updated, [['rattlery.codeSupport', 'on', 2]]);
});

test('the running server is started again with the jobs taken back', async () => {
  const before = LanguageClient.latest;
  await fake.configured.fire({
    affectsConfiguration: (key) => 'rattlery.codeSupport'.startsWith(key),
  });
  await until(() => LanguageClient.latest !== before);
  assert.equal(options().language, 'on');
});
