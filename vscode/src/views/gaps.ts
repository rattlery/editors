import * as vscode from 'vscode';
import { sayError } from '../compiler';
import {
  type ContractArgs,
  type ContractPage,
  type Parameter,
  contractGapsCommand,
  tryContractCommand,
} from '../contract';
import { plain } from '../plain';
import type { Session } from '../session';
import { pageHtml } from './page';
import { said } from './tree';

export const contractCommand = 'rattlery.openContract';

// The server answers "invalid params" for a value the user can correct. No value mends another refusal.
const invalidParams = -32_602;

const isRefused = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === invalidParams;

const isParameter = (value: unknown): value is Parameter =>
  typeof value === 'object' &&
  value !== null &&
  'name' in value &&
  typeof value.name === 'string' &&
  'type' in value &&
  typeof value.type === 'string';

const parametersOf = ({ params }: ContractPage): readonly Parameter[] | undefined =>
  Array.isArray(params) && params.every(isParameter) ? params : undefined;

// The server's words are drawn as text and Markdown, never as HTML.
const htmlOf = async ({ title, markdown = '' }: ContractPage): Promise<string> => {
  const text = (markdown === '' ? title : markdown).replaceAll('<', '&lt;');
  return pageHtml(await vscode.commands.executeCommand<string>('markdown.api.render', text));
};

const offerTry = async (offered: boolean): Promise<unknown> =>
  vscode.commands.executeCommand('setContext', 'rattlery.canTryInputs', offered);

interface Answers {
  readonly typed: readonly string[];
  readonly closed: boolean;
}

// One box per parameter, filled with what was typed before. A closed box keeps the rest as it was.
const askInputs = async (
  params: readonly Parameter[],
  typed: readonly string[],
  sentence: string | undefined,
): Promise<Answers> => {
  const [first, ...rest] = params;
  if (first === undefined) {
    return { typed: [], closed: false };
  }
  const value = await vscode.window.showInputBox({
    title: 'Try inputs',
    prompt: plain([sentence, `${first.name}: ${first.type}`].filter(Boolean).join(' ')),
    value: typed[0] ?? '',
    ignoreFocusOut: true,
  });
  if (value === undefined) {
    return { typed, closed: true };
  }
  const others = await askInputs(rest, typed.slice(1), sentence);
  return { ...others, typed: [value, ...others.typed] };
};

interface Shown {
  readonly args: ContractArgs;
  readonly params: readonly Parameter[] | undefined;
}

const same = (one: ContractArgs, other: ContractArgs | undefined): boolean =>
  one.uri === other?.uri && one.name === other.name && one.container === other.container;

export class Contracts implements vscode.Disposable {
  private readonly session: Session;
  private panel: vscode.WebviewPanel | undefined;
  private shown: Shown | undefined;
  private typed: readonly string[] = [];

  public constructor(session: Session) {
    this.session = session;
  }

  public async open(args: ContractArgs): Promise<void> {
    if (!same(args, this.shown?.args)) {
      this.typed = [];
    }
    try {
      await this.draw(contractGapsCommand, args);
    } catch (error) {
      await sayError(said(error));
    }
  }

  public async tryInputs(): Promise<void> {
    const { args, params } = this.shown ?? {};
    if (args !== undefined && params !== undefined) {
      await this.attempt(args, params);
    }
  }

  public dispose(): void {
    this.panel?.dispose();
  }

  // A refused value brings the boxes back with the server's sentence and what was typed.
  private async attempt(
    args: ContractArgs,
    params: readonly Parameter[],
    sentence?: string,
  ): Promise<void> {
    const { typed: inputs, closed } = await askInputs(params, this.typed, sentence);
    this.typed = inputs;
    if (closed) {
      return;
    }
    try {
      await this.draw(tryContractCommand, args, inputs);
    } catch (error) {
      await (isRefused(error) && params.length > 0
        ? this.attempt(args, params, said(error))
        : sayError(said(error)));
    }
  }

  private async draw(
    command: string,
    args: ContractArgs,
    inputs?: readonly string[],
  ): Promise<void> {
    const client = this.session.server;
    if (client === undefined) {
      throw new Error(this.session.notice ?? 'rtly is not running.');
    }
    const page = await client.sendRequest<ContractPage>('workspace/executeCommand', {
      command,
      arguments: [{ ...args, ...(inputs && { inputs }), draw: true }],
    });
    const html = await htmlOf(page);
    const before = same(args, this.shown?.args) ? this.shown?.params : undefined;
    this.shown = { args, params: parametersOf(page) ?? before };
    await offerTry(this.shown.params !== undefined);
    this.show(page.title, html);
  }

  private show(title: string, html: string): void {
    if (this.panel === undefined) {
      this.panel = vscode.window.createWebviewPanel(
        'rattlery.contract',
        title,
        vscode.ViewColumn.Beside,
        { enableScripts: false, enableCommandUris: false, localResourceRoots: [] },
      );
      this.panel.onDidDispose(() => {
        this.panel = undefined;
        this.shown = undefined;
      });
    }
    this.panel.title = title;
    this.panel.webview.html = html;
    this.panel.reveal();
  }
}
