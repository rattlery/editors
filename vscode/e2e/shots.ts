/// <reference lib="dom" />
import { mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { downloadAndUnzipVSCode } from '@vscode/test-electron';
import { type ElectronApplication, type Page, _electron } from 'playwright-core';
import { file, settle } from './drive';
import { installed, packed } from './installed';
import { project, userData } from './standin';
import { type Window, real, windows } from './states';

const root = path.resolve(__dirname, '..', '..');
const out = path.join(root, 'out', 'shots');
const usual = { width: 1600, height: 1000 };
const patience = 20_000;
// Set to picture a real rtly in a real project in place of the stand-in.
const { RATTLERY_RTLY: rtly, RATTLERY_PROJECT: ready = '' } = process.env;
// Folders whose path says nothing of a test, since a window may show it.
const projects = path.join(os.homedir(), 'code');
const names: Readonly<Record<string, string>> = { hex: 'example' };

const themes = { light: 'Default Light Modern', dark: 'Default Dark Modern' } as const;

interface Installs {
  readonly executablePath: string;
  readonly plain: string;
  readonly beside: string;
}

const start = async (
  { executablePath, plain, beside }: Installs,
  window: Window,
  theme: string,
): Promise<ElectronApplication> => {
  const { folder, trust = false } = window;
  const settings = {
    'workbench.colorTheme': theme,
    'window.dialogStyle': 'custom',
    'files.simpleDialog.enable': true,
    'workbench.startupEditor': 'none',
    'workbench.tips.enabled': false,
    'workbench.secondarySideBar.defaultVisibility': 'hidden',
    'security.workspace.trust.startupPrompt': 'never',
    'security.workspace.trust.banner': 'always',
    'chat.disableAIFeatures': true,
    ...window.settings,
  };
  return _electron.launch({
    executablePath,
    args: [
      `--user-data-dir=${userData(settings)}`,
      `--extensions-dir=${window.beside === true ? beside : plain}`,
      '--disable-updates',
      '--skip-welcome',
      '--skip-release-notes',
      '--no-sandbox',
      '--disable-gpu-sandbox',
      ...(trust ? [] : ['--disable-workspace-trust']),
      window.at ?? project(folder, path.join(projects, names[folder] ?? folder)),
    ],
  });
};

const kebab = (name: string): string =>
  name.replaceAll(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`);

// A state that fails to show is still pictured, since the picture tells why.
const picture = async (page: Page, name: string, shot: Window['shots'][string]): Promise<void> => {
  try {
    await shot(page);
  } catch (error) {
    process.exitCode = 1;
    process.stderr.write(`${name}: ${String(error)}\n`);
  }
  await page.screenshot({ path: path.join(out, `${name}.png`) });
};

const take = async (
  installs: Installs,
  window: Window,
  {
    name,
    shot,
    theme,
  }: { name: string; shot: Window['shots'][string]; theme: keyof typeof themes },
): Promise<void> => {
  const app = await start(installs, window, themes[theme]);
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(patience);
    await page.setViewportSize(window.size ?? usual);
    await picture(page, `${theme}-${kebab(name)}`, async () => {
      if (window.opens !== undefined) {
        await page.locator('.statusbar-item').first().waitFor();
        await settle();
        await file(page, window.opens);
      }
      await page.locator('.statusbar-item', { hasText: 'Rattlery' }).waitFor();
      await settle();
      await shot(page);
    });
  } finally {
    await app.close();
  }
};

const main = async (): Promise<void> => {
  mkdirSync(out, { recursive: true });
  const executablePath = await downloadAndUnzipVSCode();
  const vsix = packed(rtly);
  const installs = {
    executablePath,
    plain: installed(executablePath, vsix, { beside: false }),
    beside: installed(executablePath, vsix, { beside: true }),
  };
  for (const theme of ['light', 'dark'] as const) {
    for (const window of rtly === undefined ? windows : [real(ready)]) {
      for (const [name, shot] of Object.entries(window.shots)) {
        await take(installs, window, { name, shot, theme });
      }
    }
  }
};

main().catch((error: unknown) => {
  process.exitCode = 1;
  process.stderr.write(`${String(error)}\n`);
});
