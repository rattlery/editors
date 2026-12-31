import * as vscode from 'vscode';
import type { LanguageClient } from 'vscode-languageclient/node';
import { needsCompiler, sayError } from '../compiler';
import { type RunTestsAsk, type Test, methods } from '../contract';

export type Listener = (test: Test) => void;

export interface Chosen {
  readonly item: vscode.TestItem;
  readonly target: string;
  readonly name: string;
}

const report = (run: vscode.TestRun, item: vscode.TestItem, test: Test): void => {
  const { state, output = '', took } = test;
  if (output !== '') {
    run.appendOutput(`${output.replaceAll('\n', '\r\n')}\r\n`, undefined, item);
  }
  if (state === 'checked') {
    run.passed(item, took);
  } else if (state === 'failed') {
    run.failed(item, new vscode.TestMessage(output === '' ? 'failed' : output), took);
  } else {
    run.skipped(item);
  }
};

export class Run {
  private readonly run: vscode.TestRun;
  private readonly listeners: Set<Listener>;
  private readonly token: vscode.CancellationToken;

  public constructor(
    run: vscode.TestRun,
    listeners: Set<Listener>,
    token: vscode.CancellationToken,
  ) {
    this.run = run;
    this.listeners = listeners;
    this.token = token;
  }

  // The request is answered when the run is over, and cancelling it stops the run.
  public async folder(
    client: LanguageClient | undefined,
    ask: RunTestsAsk,
    chosen: readonly Chosen[],
  ): Promise<void> {
    const waiting = new Map(chosen.map((one) => [`${one.target} ${one.name}`, one.item]));
    const listener: Listener = (test) => {
      const key = `${test.target} ${test.name}`;
      const item = waiting.get(key);
      if (item !== undefined) {
        waiting.delete(key);
        report(this.run, item, test);
      }
    };
    this.begin(waiting);
    this.listeners.add(listener);
    try {
      await this.send(client, ask);
    } catch (error) {
      this.broke(waiting, error);
    } finally {
      this.listeners.delete(listener);
      for (const item of waiting.values()) {
        this.run.skipped(item);
      }
    }
  }

  public end(): void {
    this.run.end();
  }

  private begin(waiting: ReadonlyMap<string, vscode.TestItem>): void {
    for (const item of waiting.values()) {
      this.run.started(item);
    }
  }

  private async send(client: LanguageClient | undefined, ask: RunTestsAsk): Promise<void> {
    if (client === undefined) {
      throw new Error('rtly is not running.');
    }
    if (!this.token.isCancellationRequested) {
      await client.sendRequest(methods.runTests, ask, this.token);
    }
  }

  private broke(waiting: Map<string, vscode.TestItem>, error: unknown): void {
    if (this.token.isCancellationRequested) {
      return;
    }
    const text = error instanceof Error ? error.message : String(error);
    if (needsCompiler(text)) {
      sayError(text).catch(() => undefined);
    }
    const message = new vscode.TestMessage(text);
    for (const item of waiting.values()) {
      this.run.errored(item, message);
    }
    waiting.clear();
  }
}
