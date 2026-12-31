import assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { sent, until } from './wait';

const server = async <T>(name: string, args: object): Promise<T> =>
  vscode.commands.executeCommand<T>(`rattlery.server.${name}`, args);

// Update lists the packages first, all ticked.
const update = async (): Promise<void> => {
  const done = vscode.commands.executeCommand('rattlery.updatePackages');
  let settled = false;
  const finished = Promise.resolve(done).finally(() => {
    settled = true;
  });
  await until('the update', async () => {
    await vscode.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem');
    return settled;
  });
  await finished;
  await sent('workspace/executeCommand', 'rattlery.server.update');
};

const check = async (uri: vscode.Uri): Promise<void> => {
  let exit: number | undefined;
  const ended = vscode.tasks.onDidEndTaskProcess((event) => {
    exit = event.exitCode;
  });
  await vscode.commands.executeCommand('rattlery.checkProofs');
  await until('the check', () => exit !== undefined);
  ended.dispose();
  assert.equal(exit, 1);
  const file = vscode.Uri.joinPath(uri, 'src', 'lib.rt');
  const marked = (severity: vscode.DiagnosticSeverity): number =>
    vscode.languages.getDiagnostics(file).filter((one) => one.severity === severity).length;
  await until('the error of the task', () => marked(vscode.DiagnosticSeverity.Error) === 1);
  assert.equal(marked(vscode.DiagnosticSeverity.Warning), 2, 'the task took the server errors');
};

const offline = async (): Promise<void> => {
  await vscode.workspace
    .getConfiguration('rattlery')
    .update('offline', true, vscode.ConfigurationTarget.Workspace);
  await sent('workspace/didChangeConfiguration', '"offline":true');
};

const project = async (uri: string): Promise<void> => {
  const made = await server<{ readonly folder: string }>('newProject', {
    folder: uri,
    name: 'hello',
  });
  assert.equal(made.folder, 'file:///made/hello');
  await server('add', { folder: uri, packages: ['rattlery/hex'] });
  await sent('workspace/executeCommand', 'rattlery.server.add');
  await update();
};

export const commands = async (folder: vscode.WorkspaceFolder): Promise<void> => {
  await project(folder.uri.toString());
  await vscode.commands.executeCommand('rattlery.dryRun');
  await sent('workspace/executeCommand', 'rattlery.server.dryRun');
  await vscode.commands.executeCommand('testing.runAll');
  await sent('rattlery/runTests');
  // Elsewhere the same command offers ways on and waits for a pick.
  if (process.platform === 'linux') {
    await check(folder.uri);
  }
  await offline();
};
