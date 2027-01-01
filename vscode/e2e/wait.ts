import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';
import * as vscode from 'vscode';
import { logged } from './standin';

const attempts = 300;
const pause = 100;

export const until = async (
  what: string,
  met: () => Promise<boolean> | boolean,
  tries = attempts,
): Promise<void> => {
  for (let tried = 0; tried < tries; tried += 1) {
    if (await met()) {
      return;
    }
    await setTimeout(pause);
  }
  assert.fail(`timed out waiting for ${what}`);
};

export const extensionDir = (): string => process.env['E2E_EXTENSION'] ?? '';

// Waits for a line of the stand-in's log with the method and, in it, the text.
export const sent = async (method: string, text = ''): Promise<void> =>
  until(`${method} ${text}`, () =>
    logged(extensionDir())
      .split('\n')
      .some((line) => line.includes(`"method":"${method}"`) && line.includes(text)),
  );

export const activate = async (): Promise<vscode.WorkspaceFolder> => {
  const extension = vscode.extensions.getExtension('rattlery.rattlery');
  assert.ok(extension);
  await extension.activate();
  const [folder] = vscode.workspace.workspaceFolders ?? [];
  assert.ok(folder);
  return folder;
};

export const open = async (
  folder: vscode.WorkspaceFolder,
  file: string,
): Promise<vscode.TextDocument> => {
  const document = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(folder.uri, file));
  await vscode.window.showTextDocument(document);
  return document;
};

export const serving = async (): Promise<void> =>
  until('the bundled rtly', async () =>
    (await vscode.commands.getCommands(true)).includes('rattlery.server.search'),
  );
