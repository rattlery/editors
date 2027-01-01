import type * as vscode from 'vscode';
import type { CommandArgs, Reply } from './contract';
import { sayError } from './compiler';
import { commandName, sayDone } from './said';

const indent = 2;

// A quick fix runs a server command past our own commands, so its answer is said here.
const isArgs = (value: unknown): value is CommandArgs =>
  typeof value === 'object' && value !== null && 'folder' in value;

const isReply = (value: unknown): value is Reply => typeof value === 'object' && value !== null;

const answered = async (
  output: vscode.LogOutputChannel,
  { id, args, reply }: { readonly id: string; readonly args: unknown; readonly reply: unknown },
): Promise<void> => {
  const command = commandName(id);
  if (command === undefined || !isArgs(args) || !isReply(reply)) {
    return;
  }
  output.appendLine(`rtly ${command}: ${JSON.stringify(reply, undefined, indent)}`);
  if (reply.error !== undefined) {
    await sayError(reply.error.message);
  } else if (args.dryRun !== true) {
    await sayDone(output, { command, args, reply });
  }
};

export interface Sent {
  readonly command: string;
  readonly args: unknown[];
}

// The client library words a refused request itself, so the server's message is said here.
export const relay = async (
  output: vscode.LogOutputChannel,
  { command, args }: Sent,
  next: (command: string, args: unknown[]) => unknown,
): Promise<unknown> => {
  const log = (error: unknown): void => {
    output.appendLine(String(error));
  };
  try {
    const reply: unknown = await next(command, args);
    answered(output, { id: command, args: args[0], reply }).catch(log);
    return reply;
  } catch (error) {
    log(error);
    const message = error instanceof Error ? error.message : String(error);
    sayError(message).catch(log);
    return undefined;
  }
};
