import * as vscode from 'vscode';
import { sayError } from '../compiler';
import type { Act } from '../contract';
import type { Session } from '../session';

// A notification draws [text](command:id) as a link, and a title may name code of strangers.
const plain = (text: string): string => text.replaceAll('](', '] (');

// The command the language client registers by itself cannot be stopped, so this one asks itself.
export const plant = async (session: Session, { title, command, args }: Act): Promise<void> => {
  const client = session.server;
  if (client === undefined) {
    await sayError(session.notice ?? 'rtly is not running.');
    return;
  }
  const failed = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: plain(title),
      cancellable: true,
    },
    async (_progress, token): Promise<string | undefined> => {
      try {
        await client.sendRequest(
          'workspace/executeCommand',
          { command, arguments: args === undefined ? [] : [args] },
          token,
        );
        return undefined;
      } catch (error) {
        if (token.isCancellationRequested) {
          return undefined;
        }
        return error instanceof Error ? error.message : String(error);
      }
    },
  );
  if (failed !== undefined) {
    await sayError(failed);
  }
};
