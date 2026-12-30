import * as vscode from 'vscode';
import type { Session } from '../session';

// Kept apart from the package commands, so an older rtly warns about these only when one is used.
export const ask = async <T>(
  session: Session,
  name: string,
  args: object,
): Promise<T | undefined> => {
  const { server, notice } = session;
  if (server === undefined) {
    await vscode.window.showWarningMessage(notice ?? 'rtly is not running.');
    return undefined;
  }
  const id = `rattlery.server.${name}`;
  if (
    server.initializeResult?.capabilities.executeCommandProvider?.commands.includes(id) !== true
  ) {
    await vscode.window.showWarningMessage('This rtly is too old for that. Update it first.');
    return undefined;
  }
  return vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: `rtly ${name}` },
    async () => vscode.commands.executeCommand<T | undefined>(id, args),
  );
};
