import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';
import * as vscode from 'vscode';

const attempts = 300;
const pause = 100;

const opened = (): boolean =>
  vscode.window.tabGroups.all
    .flatMap((group) => group.tabs)
    .some((tab) => tab.label === 'github.com/rattlery/hex');

export const views = async (): Promise<void> => {
  await vscode.commands.executeCommand('rattlery.packages.focus');
  await vscode.commands.executeCommand('rattlery.openPage', { id: 'page' });
  for (let tried = 0; tried < attempts && !opened(); tried += 1) {
    await setTimeout(pause);
  }
  assert.ok(opened(), 'the page did not open');
};
