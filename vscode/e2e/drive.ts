import { setTimeout } from 'node:timers/promises';
import type { Page } from 'playwright-core';

const pause = 1500;

export const settle = async (): Promise<void> => setTimeout(pause);

export const press = async (page: Page, key: string): Promise<void> => {
  await page.keyboard.press(key);
  await settle();
};

export const command = async (page: Page, title: string): Promise<void> => {
  await page.keyboard.press('F1');
  const input = page.locator('.quick-input-widget input');
  await input.fill(`>${title}`);
  await page.locator('.quick-input-list .monaco-list-row').first().waitFor();
  await press(page, 'Enter');
};

export const file = async (page: Page, name: string): Promise<void> => {
  await page.keyboard.press('Control+p');
  await page.locator('.quick-input-widget input').fill(name);
  await page.locator('.quick-input-list .monaco-list-row').first().waitFor();
  await press(page, 'Enter');
};

export const line = async (page: Page, place: string): Promise<void> => {
  await page.keyboard.press('Control+g');
  await page.locator('.quick-input-widget input').fill(`:${place}`);
  await press(page, 'Enter');
};

export const type = async (page: Page, text: string): Promise<void> => {
  await page.locator('.quick-input-widget input').fill(text);
  await press(page, 'Enter');
};

export const views = async (page: Page, open: readonly string[]): Promise<void> => {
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

export type Point = readonly [across: number, down: number];

export const drag = async (page: Page, from: Point, to: Point): Promise<void> => {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to);
  await page.mouse.up();
};

// Drags the sidebar's edge, so that a row shows to its end.
export const widen = async (page: Page, to: number): Promise<void> => {
  const box = await page.locator('.part.sidebar').boundingBox();
  if (box === null) {
    return;
  }
  const middle = box.y + box.height / 2;
  await drag(page, [box.x + box.width + 1, middle], [to, middle]);
  await page.mouse.move(0, 0);
  await settle();
};

export const source = async (page: Page, place = '1:1'): Promise<void> => {
  await file(page, 'lib.rt');
  await line(page, place);
};
