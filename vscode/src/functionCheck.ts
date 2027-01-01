import * as vscode from 'vscode';
import { type LanguageClient, WorkDoneProgress } from 'vscode-languageclient/node';
import { plain } from './plain';

const cancelled = -32_800;
const replaced = 'The check of this function was stopped.';

const isStopped = (reply: unknown): boolean =>
  typeof reply === 'object' && reply !== null && 'stopped' in reply && reply.stopped === true;

const isCancel = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === cancelled;

export interface Asked {
  readonly command: string;
  readonly args: unknown[];
}

interface Run {
  readonly client: LanguageClient;
  readonly asked: Asked;
  readonly progress: vscode.Progress<{ message?: string }>;
  readonly token: vscode.CancellationToken;
}

interface Ended {
  readonly reply: unknown;
  readonly why: string | undefined;
}

let runs = 0;

// The server reports on the token sent with the command, so only this notice shows it.
const followed = async ({ client, asked, progress, token }: Run): Promise<Ended> => {
  runs += 1;
  const workDoneToken = `rattlery-function-${String(runs)}`;
  let why: string | undefined;
  const heard = client.onProgress(WorkDoneProgress.type, workDoneToken, (value) => {
    if (value.kind === 'end') {
      why = value.message;
    } else if (value.message !== undefined) {
      progress.report({ message: value.message });
    }
  });
  try {
    const reply: unknown = await client.sendRequest(
      'workspace/executeCommand',
      { command: asked.command, arguments: asked.args, workDoneToken },
      token,
    );
    return { reply, why };
  } finally {
    heard.dispose();
  }
};

// The command the client library registers sends no progress token and cannot be cancelled.
export const watched = async (client: LanguageClient, asked: Asked): Promise<unknown> => {
  try {
    const { reply, why } = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: 'Checking this function.',
        cancellable: true,
      },
      async (progress, token) => followed({ client, asked, progress, token }),
    );
    if (isStopped(reply)) {
      await vscode.window.showInformationMessage(plain(why ?? replaced));
    }
    return reply;
  } catch (error) {
    if (isCancel(error)) {
      return undefined;
    }
    throw error;
  }
};
