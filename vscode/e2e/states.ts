import type { Locator, Page } from 'playwright-core';
import { command, drag, press, settle, source, type, views, widen } from './drive';

export type Shot = (page: Page) => Promise<void>;

export interface Window {
  readonly folder: string;
  // A project that is ready on disk, opened where it is.
  readonly at?: string;
  readonly opens?: string;
  readonly beside?: boolean;
  readonly trust?: boolean;
  readonly size?: { readonly width: number; readonly height: number };
  readonly settings?: Readonly<Record<string, unknown>>;
  readonly shots: Readonly<Record<string, Shot>>;
}

const packagePage = async (page: Page): Promise<void> => {
  await views(page, ['packages']);
  await page.locator('.sidebar .monaco-list-row', { hasText: 'rattlery/hex' }).first().click();
  await settle();
  // The row offers its acts in a list, and the page is the first.
  await press(page, 'Enter');
};

const main: Window = {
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
      await views(page, ['publish']);
    },
    viewsRecord: async (page) => {
      await source(page);
      await views(page, ['record']);
      await page.locator('.sidebar .monaco-list-row', { hasText: 'Reviewed state' }).click();
      await page.locator('.sidebar .monaco-list-row', { hasText: 'Protected files' }).click();
      await page.locator('.sidebar .monaco-list-row', { hasText: 'Planted mistakes' }).click();
      await settle();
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
      await packagePage(page);
    },
    packageActions: async (page) => {
      await packagePage(page);
      await command(page, 'Rattlery: Package actions');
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
    updateTicks: async (page) => {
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

// Larger type in a tighter window, to stay readable as a small picture.
const store = {
  size: { width: 1150, height: 760 },
  settings: { 'editor.fontSize': 17, 'editor.minimap.enabled': false },
};

// A check by the real compiler, which the goals view reports as it goes.
const checkedOnSave = async (page: Page): Promise<void> => {
  await press(page, 'End');
  await page.keyboard.type(' ');
  await press(page, 'Backspace');
  await press(page, 'Control+s');
  const checking = page.locator('.sidebar', { hasText: 'Checking.' });
  // A warm check can end before it is seen.
  await checking.waitFor().catch(() => undefined);
  await checking.waitFor({ state: 'hidden', timeout: 900_000 });
  await page.locator('.sidebar', { hasText: 'Last checked' }).waitFor();
  await settle();
};

// The server reads a proof state after the first hover asks for it.
const readHover = async (page: Page, tries = 10): Promise<void> => {
  await command(page, 'Show or Focus Hover');
  if (
    tries > 0 &&
    (await page.locator('.monaco-hover', { hasText: 'Reading the proof' }).isVisible())
  ) {
    await press(page, 'Escape');
    await readHover(page, tries - 1);
  }
};

// The goals of a check live in the window, so a picture that shows them runs its own.
const checked = async (page: Page): Promise<void> => {
  await source(page);
  await views(page, ['goals']);
  // Typed on a focused view header, a space folds it.
  await source(page);
  // The first check warms the caches, so the time shown is the usual one.
  await checkedOnSave(page);
  await checkedOnSave(page);
};

// A hover stops at a quarter of the editor's height until its edge is dragged.
const cut = async (hover: Locator): Promise<number> =>
  hover.evaluate(
    (node) => (node.querySelector('.monaco-hover-content')?.scrollHeight ?? 0) - node.clientHeight,
  );

const heighten = async (page: Page, hover: Locator, by: number): Promise<void> => {
  const edge = await hover.locator('> .monaco-sash.horizontal').first().boundingBox();
  if (edge === null) {
    return;
  }
  const middle = edge.x + edge.width / 2;
  const top = edge.y + edge.height / 2;
  await drag(page, [middle, top], [middle, top - by]);
  await settle();
};

const wholeHover = async (page: Page): Promise<void> => {
  const hover = page.locator('.monaco-resizable-hover').first();
  const hidden = await cut(hover);
  if (hidden <= 0) {
    return;
  }
  await heighten(page, hover, hidden + 10);
  const left = await cut(hover);
  if (left > 0) {
    throw new Error(`the hover still hides ${String(left)} of ${String(hidden)} pixels`);
  }
};

export const real = (at: string): Window => ({
  ...store,
  folder: 'colours',
  at,
  shots: {
    realHover: async (page: Page): Promise<void> => {
      await page.setViewportSize({ width: 1500, height: 1100 });
      await checked(page);
      await press(page, 'Control+b');
      await source(page, '29:8');
      await readHover(page);
      await wholeHover(page);
    },
    realGoals: async (page: Page): Promise<void> => {
      await source(page);
      await views(page, ['project', 'packages', 'contracts', 'goals']);
      await widen(page, 480);
      // Typed on a focused view header, a space folds it.
      await source(page);
      // The first check warms the caches, so the time shown is the usual one.
      await checkedOnSave(page);
      await checkedOnSave(page);
    },
    realPackage: async (page: Page): Promise<void> => {
      await page.setViewportSize({ width: 1900, height: 900 });
      await checked(page);
      await source(page, '29:8');
      await packagePage(page);
      // The page waits for the hub.
      await page.locator('.tab', { hasText: 'hex' }).waitFor();
      await settle();
      await command(page, 'View: Move Editor into Next Group');
      await press(page, 'Control+b');
    },
  },
});

export const windows: readonly Window[] = [
  main,
  {
    folder: 'bare',
    // Without rtly.toml the extension wakes only for a Rattle file.
    opens: 'lib.rt',
    shots: {
      noManifest: async (page: Page): Promise<void> => {
        await views(page, ['project', 'packages']);
      },
    },
  },
  {
    folder: 'hex',
    trust: true,
    shots: {
      untrusted: async (page: Page): Promise<void> => {
        await source(page);
        await views(page, ['project', 'packages']);
      },
    },
  },
  {
    folder: 'hex',
    beside: true,
    shots: {
      secondExtension: async (page: Page): Promise<void> => {
        await source(page);
        await settle();
      },
    },
  },
  {
    ...store,
    folder: 'hex',
    shots: {
      storeHover: async (page: Page): Promise<void> => {
        await source(page, '44:18');
        await command(page, 'Show or Focus Hover');
      },
      storeGoals: async (page: Page): Promise<void> => {
        await source(page, '29:5');
        await views(page, ['goals']);
        await command(page, 'Rattlery: Show goals');
        await widen(page, 480);
      },
      storePackages: async (page: Page): Promise<void> => {
        await packagePage(page);
      },
    },
  },
];
