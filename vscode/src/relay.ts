import * as vscode from 'vscode';
import { type CommandArgs, type ContractArgs, type Reply, contractGapsCommand } from './contract';
import { sayError } from './compiler';
import { commandName, sayDone } from './said';
import { contractCommand } from './views/gaps';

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

const isContract = (value: unknown): value is ContractArgs =>
  typeof value === 'object' && value !== null && 'uri' in value && 'name' in value;

// The server only words its contract page, so a click on the lens asks for it here and draws it.
const passOn = (
  { command, args }: Sent,
  next: (command: string, args: unknown[]) => unknown,
): unknown =>
  command === contractGapsCommand && isContract(args[0])
    ? vscode.commands.executeCommand(contractCommand, args[0])
    : next(command, args);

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
    const reply: unknown = await passOn({ command, args }, next);
    answered(output, { id: command, args: args[0], reply }).catch(log);
    return reply;
  } catch (error) {
    log(error);
    const message = error instanceof Error ? error.message : String(error);
    sayError(message).catch(log);
    return undefined;
  }
};
