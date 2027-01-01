import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { downloadAndUnzipVSCode } from '@vscode/test-electron';
import { type ElectronApplication, type Page, _electron } from 'playwright-core';
import { command, press, settle, type } from './drive';
import { logged, project, userData, withStandin } from './standin';

const patience = 60_000;
const link = '[Update now](command:workbench.action.showCommands)';
const warning = `github.com/rattlery/hex 1.2.0 is deprecated: ${link}`;
const added = [{ name: 'github.com/rattlery/hex', version: '1.2.0' }];
const inert = link.replace('](', ']\u{200B}(');

const bundled = (): string => {
  const extension = withStandin();
  const answers = {
    'reply.add.dry.json': { added, warnings: [warning] },
    'reply.add.json': { added, warnings: [warning] },
    'shown.json': [{ type: 2, message: warning }],
    'ask.json': { type: 2, message: warning, actions: [{ title: link }] },
  };
  for (const [name, answer] of Object.entries(answers)) {
    writeFileSync(path.join(extension, 'bin', name), JSON.stringify(answer));
  }
  return extension;
};

const opened = async (extension: string): Promise<ElectronApplication> => {
  const folder = project('hex');
  const user = userData({ 'window.dialogStyle': 'custom', 'chat.disableAIFeatures': true });
  return _electron.launch({
    executablePath: await downloadAndUnzipVSCode(),
    args: [
      `--extensionDevelopmentPath=${extension}`,
      `--user-data-dir=${user}`,
      '--disable-extensions',
      '--disable-workspace-trust',
      '--skip-welcome',
      '--skip-release-notes',
      '--no-sandbox',
      folder,
      path.join(folder, 'src', 'lib.rt'),
    ],
  });
};

const serving = async (page: Page, extension: string): Promise<void> => {
  page.setDefaultTimeout(patience);
  await page.locator('.monaco-editor .view-lines').first().waitFor();
  const end = Date.now() + patience;
  while (!logged(extension).includes('"method":"initialized"')) {
    assert.ok(Date.now() < end, 'rtly did not start');
    await settle();
  }
  await settle();
};

const adding = async (page: Page): Promise<void> => {
  await command(page, 'Rattlery: Add package');
  await type(page, 'hex');
  await page.locator('.quick-input-list .monaco-list-row').filter({ hasText: 'hex' }).waitFor();
  await press(page, 'Enter');
  const dialog = page.locator('.monaco-dialog-box');
  await dialog.waitFor();
  assert.ok((await dialog.innerText()).includes(link), 'a modal shows the text as sent');
  assert.equal(await dialog.locator('.dialog-message-container a').count(), 0);
  await dialog.locator('.monaco-button').filter({ hasText: /^Add$/u }).click();
  await settle();
};

const listed = async (page: Page): Promise<void> => {
  await command(page, 'Notifications: Show Notifications');
  const center = page.locator('.notifications-center');
  const messages = center.locator('.notification-list-item-message');
  await messages.filter({ hasText: 'Added github.com/rattlery/hex' }).waitFor();
  const shown = (await messages.allTextContents()).filter((text) => text.includes('Update now'));
  assert.equal(shown.length, 3, 'the result of add and both messages of the server');
  assert.deepEqual(
    shown.filter((text) => !text.includes(inert)),
    [],
    'no link formed',
  );
  assert.equal(await messages.locator('a').count(), 0);
  const button = center.locator('.monaco-button').filter({ hasText: 'Update now' });
  assert.equal(await button.textContent(), link, 'a button title is a label and no link');
};

// What a real window draws of text that looks like a link to a command.
export const links = async (): Promise<void> => {
  const extension = bundled();
  const app = await opened(extension);
  try {
    const page = await app.firstWindow();
    await serving(page, extension);
    await adding(page);
    await listed(page);
  } finally {
    await app.close();
  }
};
