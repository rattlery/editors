import { spawn } from 'node:child_process';
import * as vscode from 'vscode';
import { LanguageClient } from 'vscode-languageclient/node';
import {
  type CommandArgs,
  type Reply,
  type ServerSettings,
  type ViewChanged,
  methods,
  serverCommand,
  settingsSection,
} from './contract';
import { sayError } from './compiler';
import { type Rtly, findRtly } from './find';
import { missingLine } from './missing';
import { guard, plain } from './plain';
import { commandName, sayDone } from './said';

export interface Settings extends ServerSettings {
  readonly path: string;
}

export const serverSettings = (): ServerSettings => {
  const read = vscode.workspace.getConfiguration(settingsSection);
  return {
    offline: read.get('offline', false),
    language: read.get('codeSupport', 'auto'),
    check: {
      on: read.get('check.on', 'save'),
      timeout: read.get('check.timeout', 0),
      threads: read.get('check.threads', 0),
      arguments: read.get('check.arguments', []),
    },
    hints: read.get('hints', true),
    lint: read.get('lint', true),
    prereleases: read.get('prereleases', false),
  };
};

export const settings = (): Settings => ({
  path: vscode.workspace.getConfiguration(settingsSection).get('path', ''),
  ...serverSettings(),
});

export const quiet = (): Record<string, string> =>
  vscode.env.isTelemetryEnabled ? {} : { RTLY_NO_STATS: '1' };

export const environment = (): Record<string, string> => ({
  ...quiet(),
  ...(settings().offline ? { RTLY_OFFLINE: '1' } : {}),
});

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
    sayError(message).catch(log);
    return undefined;
  }
};

// The server names the editor and this version in its request line, unless telemetry is off.
const own = (version: string | undefined): { extension?: string } =>
  vscode.env.isTelemetryEnabled && version !== undefined ? { extension: version } : {};

interface Served {
  readonly version: string | undefined;
  readonly rtly: Rtly;
  readonly output: vscode.LogOutputChannel;
  readonly others: readonly string[];
}

const languageClient = ({ rtly, output, others, version }: Served): LanguageClient =>
  new LanguageClient(
    'rattlery',
    'Rattlery',
    async () =>
      Promise.resolve(
        spawn(rtly.path, [serverCommand], {
          env: { ...process.env, ...quiet() },
          windowsHide: true,
        }),
      ),
    {
      documentSelector: [
        { scheme: 'file', pattern: '**/rtly.toml' },
        { scheme: 'file', pattern: '**/rtly.lock' },
        { scheme: 'file', language: 'rattle' },
        { scheme: 'file', language: 'antt' },
      ],
      initializationOptions: {
        ...serverSettings(),
        trusted: vscode.workspace.isTrusted,
        others,
        ...own(version),
      },
      connectionOptions: { messageStrategy: guard },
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
  public others: readonly string[] = [];
  // The marks of each file in view, as the gutter last drew them.
  public readonly marks = new Map<string, readonly (string | undefined)[]>();
  private readonly drawn = new vscode.EventEmitter<undefined>();
  private readonly started = new vscode.EventEmitter<LanguageClient>();
  private readonly stale = new vscode.EventEmitter<string | undefined>();
  private client: LanguageClient | undefined;
  private queue: Promise<void> = Promise.resolve();
  private readonly extensionDir: string;
  private readonly output: vscode.LogOutputChannel;
  private readonly version: string | undefined;

  public constructor(extensionDir: string, output: vscode.LogOutputChannel, version?: string) {
    this.extensionDir = extensionDir;
    this.output = output;
    this.version = version;
  }

  public get server(): LanguageClient | undefined {
    return this.client;
  }

  public get onClient(): vscode.Event<LanguageClient> {
    return this.started.event;
  }

  // Fires with the id of a view to draw again, or nothing for all of them.
  public get onRedraw(): vscode.Event<string | undefined> {
    return this.stale.event;
  }

  public get onMarks(): vscode.Event<undefined> {
    return this.drawn.event;
  }

  public mark(uri: string, icons: readonly (string | undefined)[]): void {
    this.marks.set(uri, icons);
    this.drawn.fire(undefined);
  }

  public redraw(id?: string): void {
    this.stale.fire(id);
  }

  public show(lines: readonly string[]): void {
    for (const line of lines) {
      this.output.appendLine(line);
    }
    this.output.show(true);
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
      settings: { [settingsSection]: serverSettings() },
    });
  }

  private async next(step: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(step).catch((error: unknown) => {
      this.notice = plain(`rtly did not start: ${String(error)}`);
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
      env: quiet(),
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
    const client = languageClient({
      rtly,
      output: this.output,
      others: this.others,
      version: this.version,
    });
    this.client = client;
    try {
      await client.start();
      client.onNotification(methods.viewChanged, ({ id }: ViewChanged) => {
        this.redraw(id);
      });
      this.started.fire(client);
      this.redraw();
    } catch (error) {
      this.client = undefined;
      throw error;
    }
    return client;
  }

  private say(line: string): void {
    this.notice = plain(line);
    this.output.appendLine(line);
  }

  private async halt(): Promise<void> {
    const { client } = this;
    this.client = undefined;
    this.rtly = undefined;
    this.notice = undefined;
    this.marks.clear();
    try {
      await client?.stop();
    } catch (error) {
      this.output.appendLine(`rtly did not stop cleanly: ${String(error)}`);
    }
  }
}
