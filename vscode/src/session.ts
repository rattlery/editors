import { spawn } from 'node:child_process';
import * as vscode from 'vscode';
import { LanguageClient } from 'vscode-languageclient/node';
import { type CommandArgs, type Reply, serverCommand, settingsSection } from './contract';
import { type Rtly, findRtly } from './find';
import { missingLine } from './missing';
import { commandName, sayDone } from './said';

export interface Settings {
  readonly path: string;
  readonly offline: boolean;
}

export const settings = (): Settings => {
  const read = vscode.workspace.getConfiguration(settingsSection);
  return { path: read.get('path', ''), offline: read.get('offline', false) };
};

export const environment = (): Record<string, string> =>
  settings().offline ? { RTLY_OFFLINE: '1' } : {};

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
    await vscode.window.showErrorMessage(reply.error.message);
  } else if (args.dryRun !== true) {
    await sayDone(output, { command, args, reply });
  }
};

interface Sent {
  readonly command: string;
  readonly args: unknown[];
}

// The client library words a refused request itself, so the server's message is said here.
const relay = async (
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
    Promise.resolve(vscode.window.showErrorMessage(message)).catch(log);
    return undefined;
  }
};

const languageClient = (rtly: Rtly, output: vscode.LogOutputChannel): LanguageClient =>
  new LanguageClient(
    'rattlery',
    'Rattlery',
    async () => Promise.resolve(spawn(rtly.path, [serverCommand], { windowsHide: true })),
    {
      documentSelector: [
        { scheme: 'file', pattern: '**/rtly.toml' },
        { scheme: 'file', pattern: '**/rtly.lock' },
        { scheme: 'file', language: 'rattle' },
      ],
      initializationOptions: { offline: settings().offline, trusted: vscode.workspace.isTrusted },
      diagnosticCollectionName: 'rtly',
      outputChannel: output,
      middleware: {
        executeCommand: async (command, args: unknown[], next): Promise<unknown> =>
          relay(output, { command, args }, next),
      },
    },
  );

export class Session {
  public rtly: Rtly | undefined;
  public notice: string | undefined;
  private client: LanguageClient | undefined;
  private queue: Promise<void> = Promise.resolve();
  private readonly extensionDir: string;
  private readonly output: vscode.LogOutputChannel;

  public constructor(extensionDir: string, output: vscode.LogOutputChannel) {
    this.extensionDir = extensionDir;
    this.output = output;
  }

  public get server(): LanguageClient | undefined {
    return this.client;
  }

  public async restart(): Promise<void> {
    return this.next(async () => {
      await this.halt();
      await this.start();
    });
  }

  public async stop(): Promise<void> {
    return this.next(async () => this.halt());
  }

  public async sendSettings(): Promise<void> {
    await this.client?.sendNotification('workspace/didChangeConfiguration', {
      settings: { [settingsSection]: { offline: settings().offline } },
    });
  }

  private async next(step: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(step).catch((error: unknown) => {
      this.notice = `rtly did not start: ${String(error)}`;
      this.output.appendLine(this.notice);
    });
    return this.queue;
  }

  private async start(): Promise<void> {
    const search = await findRtly({
      setting: settings().path,
      searchPath: process.env['PATH'] ?? '',
      windows: process.platform === 'win32',
      extensionDir: this.extensionDir,
    });
    if ('reason' in search) {
      this.say(search.reason);
      return;
    }
    await this.serve(search.rtly);
  }

  private async serve(rtly: Rtly): Promise<void> {
    this.rtly = rtly;
    this.output.appendLine(`Using rtly ${rtly.version} at ${rtly.path} (${rtly.source}).`);
    const client = await this.connect(rtly);
    const missing = missingLine(rtly, client.initializeResult?.capabilities ?? {});
    if (missing !== undefined) {
      this.say(missing);
    }
  }

  private async connect(rtly: Rtly): Promise<LanguageClient> {
    const client = languageClient(rtly, this.output);
    this.client = client;
    try {
      await client.start();
    } catch (error) {
      this.client = undefined;
      throw error;
    }
    return client;
  }

  private say(line: string): void {
    this.notice = line;
    this.output.appendLine(line);
  }

  private async halt(): Promise<void> {
    const { client } = this;
    this.client = undefined;
    this.rtly = undefined;
    this.notice = undefined;
    try {
      await client?.stop();
    } catch (error) {
      this.output.appendLine(`rtly did not stop cleanly: ${String(error)}`);
    }
  }
}
