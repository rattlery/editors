import * as vscode from 'vscode';
import { sent, until } from './wait';

const ids = [
  'project',
  'packages',
  'contracts',
  'goals',
  'promises',
  'modules',
  'record',
  'publish',
];

const opened = (): boolean =>
  vscode.window.tabGroups.all
    .flatMap((group) => group.tabs)
    .some((tab) => tab.label === 'github.com/rattlery/hex');

export const views = async (): Promise<void> => {
  for (const id of ids) {
    await vscode.commands.executeCommand(`rattlery.${id}.focus`);
    await sent('rattlery/view', `"id":"${id}"`);
  }
  await vscode.commands.executeCommand('rattlery.openPage', { id: 'page' });
  await until('the package page', opened);
};
