/// <reference lib="dom" />
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { downloadAndUnzipVSCode } from '@vscode/test-electron';
import { type ElectronApplication, type Page, _electron } from 'playwright-core';
import { neighbour, project, temporary, userData, withStandin } from './standin';

const root = path.resolve(__dirname, '..', '..');
const out = path.join(root, 'out', 'shots');
const size = { width: 1600, height: 1000 };
const pause = 1500;
const patience = 20_000;

const themes = { light: 'Default Light Modern', dark: 'Default Dark Modern' } as const;

type Shot = (page: Page) => Promise<void>;

interface Window {
  readonly folder: string;
  readonly opens?: string;
  readonly beside?: readonly string[];
  readonly trust?: boolean;
  readonly shots: Readonly<Record<string, Shot>>;
}

const settle = async (): Promise<void> => setTimeout(pause);

const press = async (page: Page, key: string): Promise<void> => {
  await page.keyboard.press(key);
  await settle();
};

const command = async (page: Page, title: string): Promise<void> => {
  await page.keyboard.press('F1');
  const input = page.locator('.quick-input-widget input');
  await input.fill(`>${title}`);
  await page.locator('.quick-input-list .monaco-list-row').first().waitFor();
  await press(page, 'Enter');
};

const file = async (page: Page, name: string): Promise<void> => {
  await page.keyboard.press('Control+p');
  await page.locator('.quick-input-widget input').fill(name);
  await page.locator('.quick-input-list .monaco-list-row').first().waitFor();
  await press(page, 'Enter');
};

const line = async (page: Page, place: string): Promise<void> => {
  await page.keyboard.press('Control+g');
  await page.locator('.quick-input-widget input').fill(`:${place}`);
  await press(page, 'Enter');
};

const type = async (page: Page, text: string): Promise<void> => {
  await page.locator('.quick-input-widget input').fill(text);
  await press(page, 'Enter');
};

const views = async (page: Page, open: readonly string[]): Promise<void> => {
  await command(page, 'View: Show Rattlery');
  const headers = page.locator('.sidebar .pane-header');
  for (const header of await headers.all()) {
    const title = (await header.locator('.title').textContent()) ?? '';
    const wanted = open.some((one) => title.trim().toLowerCase().startsWith(one));
    if (wanted !== ((await header.getAttribute('aria-expanded')) === 'true')) {
      await header.click();
    }
  }
  await settle();
};

const source = async (page: Page, place = '1:1'): Promise<void> => {
  await file(page, 'lib.rt');
  await line(page, place);
};

const hex: Window = {
  folder: 'hex',
  shots: {
    viewsProject: async (page) => {
      await source(page);
      await views(page, ['project', 'packages', 'contracts']);
    },
    viewsProofs: async (page) => {
      await source(page);
      await views(page, ['goals', 'promises', 'modules']);
    },
    viewsPublish: async (page) => {
      await source(page);
      await views(page, ['publish', 'record']);
    },
    codeGoals: async (page) => {
      await source(page, '17:5');
      await views(page, ['contracts']);
      await command(page, 'Rattlery: Show goals');
    },
    hover: async (page) => {
      await source(page, '21:9');
      await command(page, 'Show or Focus Hover');
    },
    completion: async (page) => {
      await source(page, '43:17');
      await press(page, 'Control+Space');
    },
    outlineFolds: async (page) => {
      await source(page);
      await command(page, 'Rattlery: Fold all contracts and proofs');
      await command(page, 'Explorer: Focus on Outline View');
    },
    packagePage: async (page) => {
      await views(page, ['packages']);
      await page.locator('.sidebar .monaco-list-row', { hasText: 'rattlery/hex' }).first().click();
      await settle();
    },
    search: async (page) => {
      await source(page);
      await command(page, 'Rattlery: Search packages');
      await type(page, 'hex');
    },
    addConfirm: async (page) => {
      await source(page);
      await command(page, 'Rattlery: Add package');
      await type(page, 'hex');
      await press(page, 'Enter');
    },
    tests: async (page) => {
      await source(page);
      await command(page, 'Test: Run All Tests');
      await command(page, 'Testing: Focus on Test Explorer View');
      await page
        .locator('.sidebar .monaco-list-row', { hasText: '//:letters_test' })
        .first()
        .click();
      await settle();
    },
    statusMenu: async (page) => {
      await source(page);
      await command(page, 'Rattlery: Check proofs');
      await settle();
      await page.locator('.statusbar-item', { hasText: 'Rattlery' }).click();
      await settle();
    },
    newProject: async (page) => {
      await command(page, 'Rattlery: New project');
    },
    updateInput: async (page) => {
      await source(page);
      await command(page, 'Rattlery: Update packages');
    },
    dryRun: async (page) => {
      await source(page);
      await command(page, 'Rattlery: Dry run of a publish');
      await views(page, ['publish']);
    },
    ciWorkflow: async (page) => {
      await source(page);
      await command(page, 'Rattlery: Set up publishing from CI');
    },
    settingsOffline: async (page) => {
      await command(page, 'Preferences: Open Settings (UI)');
      await page.keyboard.type('rattlery');
      await settle();
    },
    walkthrough: async (page) => {
      await command(page, 'Rattlery: First steps');
    },
  },
};

const windows: readonly Window[] = [
  hex,
  {
    folder: 'bare',
    // Without rtly.toml the extension wakes only for a Rattle file.
    opens: 'lib.rt',
    shots: {
      noManifest: async (page): Promise<void> => {
        await views(page, ['project', 'packages']);
      },
    },
  },
  {
    folder: 'hex',
    trust: true,
    shots: {
      untrusted: async (page): Promise<void> => {
        await source(page);
        await views(page, ['project', 'packages']);
      },
    },
  },
  {
    folder: 'hex',
    beside: [neighbour()],
    shots: {
      secondExtension: async (page): Promise<void> => {
        await source(page);
        await settle();
      },
    },
  },
];

const start = async (
  executablePath: string,
  { folder, beside = [], trust = false }: Window,
  theme: string,
): Promise<ElectronApplication> => {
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
  };
  return _electron.launch({
    executablePath,
    args: [
      ...[withStandin(), ...beside].map((dir) => `--extensionDevelopmentPath=${dir}`),
      `--user-data-dir=${userData(settings)}`,
      `--extensions-dir=${temporary('extensions')}`,
      '--disable-updates',
      '--skip-welcome',
      '--skip-release-notes',
      '--no-sandbox',
      '--disable-gpu-sandbox',
      ...(trust ? [] : ['--disable-workspace-trust']),
      project(folder),
    ],
  });
};

const kebab = (name: string): string =>
  name.replaceAll(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`);

// A state that fails to show is still pictured, since the picture tells why.
const picture = async (page: Page, name: string, shot: Shot): Promise<void> => {
  try {
    await shot(page);
  } catch (error) {
    process.exitCode = 1;
    process.stderr.write(`${name}: ${String(error)}\n`);
  }
  await page.screenshot({ path: path.join(out, `${name}.png`) });
};

const take = async (
  executablePath: string,
  window: Window,
  { name, shot, theme }: { name: string; shot: Shot; theme: keyof typeof themes },
): Promise<void> => {
  const app = await start(executablePath, window, themes[theme]);
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(patience);
    await page.setViewportSize(size);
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
  for (const theme of ['light', 'dark'] as const) {
    for (const window of windows) {
      for (const [name, shot] of Object.entries(window.shots)) {
        await take(executablePath, window, { name, shot, theme });
      }
    }
  }
};

main().catch((error: unknown) => {
  process.exitCode = 1;
  process.stderr.write(`${String(error)}\n`);
});
