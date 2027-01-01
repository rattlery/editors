import * as vscode from 'vscode';
import type { LanguageClient } from 'vscode-languageclient/node';

const stoppedSentence = 'The check of this function was stopped.';

const isStopped = (reply: unknown): boolean =>
  typeof reply === 'object' && reply !== null && 'stopped' in reply && reply.stopped === true;

export interface Asked {
  readonly command: string;
  readonly args: unknown[];
}

// The server sends no progress for this, and the command the client library registers cannot be stopped.
export const watched = async (
  client: LanguageClient,
  { command, args }: Asked,
): Promise<unknown> => {
  const reply = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'Checking this function.',
      cancellable: true,
    },
    async (_progress, token): Promise<unknown> => {
      try {
        return await client.sendRequest(
          'workspace/executeCommand',
          { command, arguments: args },
          token,
        );
      } catch (error) {
        if (token.isCancellationRequested) {
          return { stopped: true };
        }
        throw error;
      }
    },
  );
  if (isStopped(reply)) {
    await vscode.window.showInformationMessage(stoppedSentence);
  }
  return reply;
};
