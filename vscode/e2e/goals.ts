import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';
import * as vscode from 'vscode';

const attempts = 300;
const pause = 100;
const goal = '⊢ n + n ≤ 4294967295';

export const goals = async (): Promise<void> => {
  await vscode.env.clipboard.writeText('');
  await vscode.commands.executeCommand('rattlery.showGoals');
  for (let tried = 0; tried < attempts; tried += 1) {
    await vscode.commands.executeCommand('rattlery.copyGoal');
    if ((await vscode.env.clipboard.readText()) === goal) {
      break;
    }
    await setTimeout(pause);
  }
  assert.equal(await vscode.env.clipboard.readText(), goal, 'the panel showed no goal');
};
