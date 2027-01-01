import type { ChildProcess } from 'node:child_process';
import {
  type CancellationToken,
  type MessageConnection,
  StreamMessageReader,
  StreamMessageWriter,
  createMessageConnection,
} from 'vscode-jsonrpc/node';
import type { ProgressType } from 'vscode-languageserver-protocol';
import { commands } from './vscode';

interface Options {
  initializationOptions: unknown;
  connectionOptions?: object;
  documentSelector: unknown[];
  middleware: {
    executeCommand: (
      command: string,
      args: unknown[],
      next: (command: string, args: unknown[]) => Promise<unknown>,
    ) => Promise<unknown>;
  };
}

interface Offered {
  executeCommandProvider?: { commands: string[] };
}

export { WorkDoneProgress } from 'vscode-languageserver-protocol';

export const State = { Stopped: 1, Running: 2, Starting: 3 } as const;

type Changed = (change: { newState: number }) => void;

export class LanguageClient {
  public static latest: LanguageClient | undefined;
  public static failStart = false;
  public initializeResult: { capabilities: Offered } | undefined;
  private startFailed = false;
  private connection: MessageConnection | undefined;
  private child: ChildProcess | undefined;
  private readonly changed: Changed[] = [];

  public constructor(
    public readonly id: string,
    public readonly name: string,
    private readonly serverOptions: () => Promise<ChildProcess>,
    public readonly clientOptions: Options,
  ) {
    LanguageClient.latest = this;
  }

  public async start(): Promise<void> {
    this.failIfAsked();
    const child = await this.serverOptions();
    if (child.stdout === null || child.stdin === null) {
      throw new Error('the server has no pipes');
    }
    this.child = child;
    this.connection = createMessageConnection(
      new StreamMessageReader(child.stdout),
      new StreamMessageWriter(child.stdin),
      undefined,
      this.clientOptions.connectionOptions,
    );
    this.connection.listen();
    this.initializeResult = await this.connection.sendRequest('initialize', {
      initializationOptions: this.clientOptions.initializationOptions,
      capabilities: {},
    });
    await this.connection.sendNotification('initialized', {});
    this.register();
  }

  public onDidChangeState(listener: Changed): void {
    this.changed.push(listener);
  }

  // As the library does after a crash: a new process, the first options again, then "running".
  public async crash(): Promise<void> {
    this.child?.kill();
    this.connection?.dispose();
    await this.start();
    for (const listener of this.changed) {
      listener({ newState: State.Running });
    }
  }

  public async sendRequest<T>(
    method: string,
    params: object,
    token?: CancellationToken,
  ): Promise<T> {
    if (this.connection === undefined) {
      throw new Error('not started');
    }
    return token === undefined
      ? this.connection.sendRequest<T>(method, params)
      : this.connection.sendRequest<T>(method, params, token);
  }

  public onProgress<P>(
    type: ProgressType<P>,
    token: string,
    handler: (value: P) => void,
  ): { dispose: () => void } {
    if (this.connection === undefined) {
      throw new Error('not started');
    }
    return this.connection.onProgress(type, token, handler);
  }

  public onNotification(method: string, handler: (params: unknown) => void): void {
    this.connection?.onNotification(method, handler);
  }

  public async sendNotification(method: string, params: object): Promise<void> {
    await this.connection?.sendNotification(method, params);
  }

  public async stop(): Promise<void> {
    if (this.startFailed) {
      throw new Error("Client is not running and can't be stopped.");
    }
    const { child } = this;
    if (child === undefined) {
      return;
    }
    const gone = new Promise((resolve) => {
      child.once('close', resolve);
    });
    await this.connection?.sendRequest('shutdown');
    await this.connection?.sendNotification('exit');
    await gone;
    this.connection?.dispose();
  }

  private register(): void {
    const send = async (command: string, args: unknown[]): Promise<unknown> =>
      this.sendRequest('workspace/executeCommand', { command, arguments: args });
    for (const id of this.initializeResult?.capabilities.executeCommandProvider?.commands ?? []) {
      commands.registerCommand(id, async (...args) =>
        this.clientOptions.middleware.executeCommand(id, args, send),
      );
    }
  }

  private failIfAsked(): void {
    this.startFailed = LanguageClient.failStart;
    if (this.startFailed) {
      throw new Error('the server did not come up');
    }
  }
}
