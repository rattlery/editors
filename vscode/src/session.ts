import { spawn } from 'node:child_process';
import * as vscode from 'vscode';
import { LanguageClient, State } from 'vscode-languageclient/node';
import {
  type ServerSettings,
  type ViewChanged,
  checkFunctionCommand,
  methods,
  outdatedCommand,
  serverCommand,
  settingsSection,
  whyCommand,
} from './contract';
import { type Rtly, findRtly } from './find';
import { missingLine } from './missing';
import { guard, plain } from './plain';
import { relay } from './relay';
import { watched } from './functionCheck';
import type { CheckTime } from './took';

export interface Settings extends ServerSettings {
  readonly path: string;
}

// A server from before "typing" would check on nothing at all, so it is told "save".
export const serverSettings = (typing = true): ServerSettings => {
  const read = vscode.workspace.getConfiguration(settingsSection);
  const on = read.get<ServerSettings['check']['on']>('check.on', 'save');
  return {
    offline: read.get('offline', false),
    language: read.get('codeSupport', 'auto'),
    check: {
      on: on === 'typing' && !typing ? 'save' : on,
      timeout: read.get('check.timeout', 0),
      threads: read.get('check.threads', 0),
      arguments: read.get('check.arguments', []),
    },
    hints: read.get('hints', true),
    lint: read.get('lint', true),
    lintRules: read.get('lintRules', {}),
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

// The server names the editor and this version in its request line, unless telemetry is off.
const own = (version: string | undefined): { extension?: string } =>
  vscode.env.isTelemetryEnabled && version !== undefined ? { extension: version } : {};

interface Served {
  readonly version: string | undefined;
  readonly rtly: Rtly;
  readonly output: vscode.LogOutputChannel;
  readonly others: readonly string[];
}

const languageClient = ({ rtly, output, others, version }: Served): LanguageClient => {
  const client: LanguageClient = new LanguageClient(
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
        // A server that cannot check while typing must never be told to: sent once it is known to.
        ...serverSettings(false),
        trusted: vscode.workspace.isTrusted,
        others,
        ownSnippets: true,
        ...own(version),
      },
      connectionOptions: { messageStrategy: guard },
      diagnosticCollectionName: 'rtly',
      outputChannel: output,
      middleware: {
        executeCommand: async (command, args: unknown[], next): Promise<unknown> =>
          relay(
            output,
            { command, args },
            command === checkFunctionCommand
              ? async (id, given): Promise<unknown> => watched(client, { command: id, args: given })
              : next,
          ),
      },
    },
  );
  return client;
};

export class Session {
  public rtly: Rtly | undefined;
  public notice: string | undefined;
  public others: readonly string[] = [];
  // The marks of each file in view, as the gutter last drew them.
  public readonly marks = new Map<string, readonly (string | undefined)[]>();
  public readonly took = new Map<string, CheckTime>();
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

  public mark(uri: string, icons: readonly (string | undefined)[], took?: CheckTime): void {
    this.marks.set(uri, icons);
    if (took !== undefined) {
      this.took.set(uri, took);
    }
    this.drawn.fire(undefined);
  }

  public offers(command: string): boolean {
    const offered = this.client?.initializeResult?.capabilities.executeCommandProvider;
    return offered?.commands.includes(command) === true;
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
      settings: { [settingsSection]: serverSettings(this.offers(checkFunctionCommand)) },
    });
  }

  // The server that checks one function is the one that checks while you type.
  private async fit(): Promise<void> {
    const offered = this.offers(checkFunctionCommand);
    await vscode.commands.executeCommand('setContext', 'rattlery.canCheckFunction', offered);
    await vscode.commands.executeCommand('setContext', 'rattlery.canWhy', this.offers(whyCommand));
    const outdated = this.offers(outdatedCommand);
    await vscode.commands.executeCommand('setContext', 'rattlery.canOutdated', outdated);
    if (offered && settings().check.on === 'typing') {
      await this.sendSettings();
    }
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
      this.follow(client);
      await this.fit();
      this.announce(client);
    } catch (error) {
      this.client = undefined;
      throw error;
    }
    return client;
  }

  // The library restarts a crashed server by itself, with the first options again.
  private follow(client: LanguageClient): void {
    client.onNotification(methods.viewChanged, ({ id }: ViewChanged) => {
      this.redraw(id);
    });
    client.onDidChangeState(({ newState }) => {
      if (newState === State.Running) {
        this.fit().catch((error: unknown) => {
          this.output.appendLine(`rtly was not told the settings: ${String(error)}`);
        });
      }
    });
  }

  private announce(client: LanguageClient): void {
    this.started.fire(client);
    this.redraw();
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
    await Promise.all(
      ['canCheckFunction', 'canWhy', 'canOutdated'].map(async (key) =>
        vscode.commands.executeCommand('setContext', `rattlery.${key}`, false),
      ),
    );
    try {
      await client?.stop();
    } catch (error) {
      this.output.appendLine(`rtly did not stop cleanly: ${String(error)}`);
    }
  }
}
