import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';
import * as vscode from 'vscode';
import { commands } from './commands';
import { cargo } from './cargo';
import { goals } from './goals';
import { language } from './language';
import { real } from './real';
import { started } from './standin';
import { views } from './views';
import { activate, extensionDir, open, sent, serving } from './wait';

const settle = 3000;

const scenarios: Readonly<Record<string, (folder: vscode.WorkspaceFolder) => Promise<void>>> = {
  main: async (folder) => {
    await serving();
    await language(await open(folder, 'src/lib.rt'));
    await views();
    await goals();
    await commands(folder);
  },
  real,
  cargo,
  packaged: async (folder) => {
    await open(folder, 'src/lib.rt');
    await serving();
  },
  bare: async (folder) => {
    await open(folder, 'lib.rt');
    await serving();
    await sent('initialize');
    await vscode.commands.executeCommand('rattlery.project.focus');
    await sent('rattlery/view', '"id":"project"');
  },
  untrusted: async (folder) => {
    assert.equal(vscode.workspace.isTrusted, false);
    await open(folder, 'src/lib.rt');
    await vscode.commands.executeCommand('rattlery.project.focus');
    await setTimeout(settle);
    assert.ok(!started(extensionDir()), 'rtly ran in an untrusted folder');
  },
  telemetryOff: async (folder) => {
    await open(folder, 'src/lib.rt');
    await serving();
    await sent('started', '"params":"1"');
  },
  neighbour: async (folder) => {
    await open(folder, 'src/lib.rt');
    await serving();
    await sent('initialize', 'example.other-rattle');
  },
};

export const run = async (): Promise<void> => {
  const scenario = scenarios[process.env['E2E_SCENARIO'] ?? ''];
  assert.ok(scenario);
  await scenario(await activate());
};
