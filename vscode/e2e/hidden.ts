import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { downloadAndUnzipVSCode } from '@vscode/test-electron';
import { type ElectronApplication, type Page, _electron } from 'playwright-core';
import { settle } from './drive';
import { logged, project, userData, withStandin } from './standin';

const title = 'Check this function';
const patience = 60_000;

const until = async (met: () => boolean): Promise<void> => {
  const end = Date.now() + patience;
  while (!met()) {
    assert.ok(Date.now() < end, 'rtly did not start');
    await settle();
  }
};

const inPalette = async (page: Page): Promise<number> => {
  await page.keyboard.press('F1');
  await page.locator('.quick-input-widget input').fill(`>Rattlery: ${title}`);
  const rows = page.locator('.quick-input-list .monaco-list-row');
  await rows.first().waitFor();
  await settle();
  const found = await rows.filter({ hasText: title }).count();
  await page.keyboard.press('Escape');
  return found;
};

const inMenu = async (page: Page): Promise<number> => {
  await page.locator('.monaco-editor .view-lines').first().click();
  await page.keyboard.press('Shift+F10');
  const items = page.locator('.context-view .monaco-menu .action-label');
  await items.filter({ hasText: 'Command Palette' }).waitFor();
  const found = await items.filter({ hasText: title }).count();
  await page.keyboard.press('Escape');
  return found;
};

const bundled = (commands: readonly string[] | undefined): string => {
  const extension = withStandin();
  const bin = path.join(extension, 'bin');
  const shape = { exit: 1, log: path.join(bin, 'log'), ...(commands && { commands }) };
  writeFileSync(path.join(bin, 'standin.json'), JSON.stringify(shape));
  return extension;
};

const opened = async (extension: string): Promise<ElectronApplication> => {
  const folder = project('hex');
  const user = userData({ 'window.menuStyle': 'custom', 'chat.disableAIFeatures': true });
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
  await until(() => logged(extension).includes('"method":"initialized"'));
  await settle();
};

// How often a real window offers the command, beside a bundled rtly with these server commands.
const offered = async (commands?: readonly string[]): Promise<number[]> => {
  const extension = bundled(commands);
  const app = await opened(extension);
  try {
    const page = await app.firstWindow();
    await serving(page, extension);
    return [await inPalette(page), await inMenu(page)];
  } finally {
    await app.close();
  }
};

export const hidden = async (): Promise<void> => {
  assert.deepEqual(await offered(['checkFunction']), [1, 1], 'a server that can is offered');
  assert.deepEqual(await offered(), [0, 0], 'the bundled server hides both');
};
