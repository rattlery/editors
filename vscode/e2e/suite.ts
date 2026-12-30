import assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { goals } from './goals';
import { views } from './views';

const hoverOf = async (uri: vscode.Uri): Promise<vscode.Hover[]> =>
  vscode.commands.executeCommand<vscode.Hover[]>(
    'vscode.executeHoverProvider',
    uri,
    new vscode.Position(0, 1),
  );

const openProject = async (): Promise<vscode.WorkspaceFolder> => {
  const extension = vscode.extensions.getExtension('rattlery.rattlery');
  assert.ok(extension);
  await extension.activate();
  const [folder] = vscode.workspace.workspaceFolders ?? [];
  assert.ok(folder);
  return folder;
};

export const run = async (): Promise<void> => {
  const folder = await openProject();
  const manifest = vscode.Uri.joinPath(folder.uri, 'rtly.toml');
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(manifest));
  await hoverOf(manifest);
  const commands = await vscode.commands.getCommands(true);
  assert.ok(commands.includes('rattlery.server.search'), 'the bundled rtly did not start');
  const source = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(folder.uri, 'lib.rt'));
  assert.equal(source.languageId, 'rattle');
  await views();
  await goals();
};
