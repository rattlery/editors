import { execFile } from 'node:child_process';
import { statSync } from 'node:fs';
import path from 'node:path';
import * as vscode from 'vscode';
import type { LanguageClient } from 'vscode-languageclient/node';
import {
  type CommandArgs,
  type Found,
  type ListReply,
  type Reply,
  type SearchReply,
  serverCommands,
} from './contract';
import { sayDone } from './said';
import { environment, type Session } from './session';

export const projectFolder = async (): Promise<string | undefined> => {
  const open = vscode.window.activeTextEditor?.document.uri;
  if (open?.scheme === 'file' && vscode.workspace.getWorkspaceFolder(open) !== undefined) {
    return open.toString();
  }
  const folders = vscode.workspace.workspaceFolders ?? [];
  if (folders.length > 1) {
    return (await vscode.window.showWorkspaceFolderPick())?.uri.toString();
  }
  return folders[0]?.uri.toString();
};

const indent = 2;

const listTimeout = 30_000;

const isListReply = (value: unknown): value is ListReply =>
  typeof value === 'object' && value !== null;

// The server has no command that lists, so rtly runs as a program in the project folder.
const list = async (program: string, folder: string): Promise<ListReply> => {
  const chosen = vscode.Uri.parse(folder).fsPath;
  const directory = statSync(chosen).isDirectory() ? chosen : path.dirname(chosen);
  return new Promise((resolve, reject) => {
    execFile(
      program,
      ['list', '--json'],
      {
        cwd: directory,
        env: { ...process.env, ...environment() },
        windowsHide: true,
        timeout: listTimeout,
      },
      (error, stdout) => {
        try {
          const reply: unknown = JSON.parse(stdout);
          if (isListReply(reply)) {
            resolve(reply);
          } else {
            reject(error ?? new Error('rtly list gave no answer'));
          }
        } catch {
          reject(error ?? new Error('rtly list gave no answer'));
        }
      },
    );
  });
};

const prompt = async (
  options: vscode.InputBoxOptions,
): Promise<{ readonly folder: string; readonly text: string } | undefined> => {
  const folder = await projectFolder();
  if (folder === undefined) {
    return undefined;
  }
  const text = await vscode.window.showInputBox(options);
  return text === undefined ? undefined : { folder, text };
};

interface Call {
  readonly command: keyof typeof serverCommands;
  readonly args: CommandArgs;
}

type Outcome<T> = { readonly reply: T } | { readonly failure: string } | undefined;

const settle = async <T>(outcome: Outcome<T>): Promise<T | undefined> => {
  if (outcome === undefined) {
    return undefined;
  }
  if ('failure' in outcome) {
    await vscode.window.showErrorMessage(outcome.failure);
    return undefined;
  }
  return outcome.reply;
};

export class Packages {
  private readonly session: Session;
  private readonly output: vscode.OutputChannel;

  public constructor(session: Session, output: vscode.OutputChannel) {
    this.session = session;
    this.output = output;
  }

  public async add(): Promise<void> {
    const found = await this.find('Add package');
    if (found !== undefined) {
      await this.confirmAdd(found.folder, found.package);
    }
  }

  public async search(): Promise<void> {
    const found = await this.find('Search packages');
    if (found !== undefined) {
      await this.confirmAdd(found.folder, found.package);
    }
  }

  public async searchContracts(): Promise<void> {
    const asked = await prompt({ title: 'Search by contract' });
    if (asked !== undefined && asked.text !== '') {
      await this.show('searchContracts', { folder: asked.folder, query: asked.text });
    }
  }

  public async remove(): Promise<void> {
    const folder = await projectFolder();
    if (folder === undefined) {
      return;
    }
    const picked = await this.pickOwn(folder);
    if (picked !== undefined) {
      await this.show('remove', { folder, packages: [picked] });
    }
  }

  public async update(): Promise<void> {
    const asked = await prompt({
      title: 'Update packages',
      placeHolder: 'Names separated by spaces, empty for all',
    });
    if (asked !== undefined) {
      const { folder, text } = asked;
      const packages = text.split(/\s+/u).filter((name) => name !== '');
      await this.show('update', { folder, ...(packages.length > 0 ? { packages } : {}) });
    }
  }

  public async plain(command: 'audit' | 'fetch' | 'verify'): Promise<void> {
    const folder = await projectFolder();
    if (folder !== undefined) {
      await this.show(command, { folder });
    }
  }

  private async pickOwn(folder: string): Promise<string | undefined> {
    const own = await this.own(folder);
    if (own === undefined) {
      return undefined;
    }
    if (own.length === 0) {
      await vscode.window.showInformationMessage('This project has no packages to remove.');
      return undefined;
    }
    const picked = await vscode.window.showQuickPick(
      own.map((one) => ({ label: one.name, description: one.version })),
      { title: 'Remove package', placeHolder: 'Pick a package' },
    );
    return picked?.label;
  }

  private async own(folder: string): Promise<ListReply['packages']> {
    const { rtly, notice } = this.session;
    if (rtly === undefined) {
      await vscode.window.showWarningMessage(notice ?? 'rtly is not running.');
      return undefined;
    }
    const reply = await list(rtly.path, folder).catch((error: unknown) => ({
      packages: [],
      error: { message: `rtly list failed: ${String(error)}` },
    }));
    if (reply.error !== undefined) {
      await vscode.window.showErrorMessage(reply.error.message);
      return undefined;
    }
    return (reply.packages ?? []).filter((one) => one.kind !== 'transitive');
  }

  private async show(command: keyof typeof serverCommands, args: CommandArgs): Promise<void> {
    const reply = await this.ask<Reply>(command, args);
    if (reply !== undefined) {
      if (command === 'searchContracts') {
        this.output.show(true);
      }
      sayDone(this.output, { command, args, reply }).catch((error: unknown) => {
        this.output.appendLine(String(error));
      });
    }
  }

  private async find(
    title: string,
  ): Promise<{ readonly folder: string; readonly package: Found } | undefined> {
    const asked = await prompt({ title });
    if (asked === undefined || asked.text === '') {
      return undefined;
    }
    const { folder, text: query } = asked;
    const reply = await this.ask<SearchReply>('search', { folder, query });
    if (reply === undefined) {
      return undefined;
    }
    const picked = await vscode.window.showQuickPick(
      (reply.packages ?? []).map((one) => ({
        label: `${one.owner}/${one.name}`,
        description: one.latest,
        detail: [one.description, one.proof, one.trust, one.recheck].filter(Boolean).join(' · '),
        package: one,
      })),
      {
        title,
        placeHolder: (reply.packages ?? []).length > 0 ? 'Pick a package' : 'Nothing found',
      },
    );
    return picked === undefined ? undefined : { folder, package: picked.package };
  }

  private async confirmAdd(folder: string, found: Found): Promise<void> {
    const packages = [`${found.owner}/${found.name}`];
    const trial = await this.ask<Reply>('add', { folder, packages, dryRun: true });
    if (trial === undefined) {
      return;
    }
    const yes = 'Add';
    const answer = await vscode.window.showInformationMessage(
      `Add ${packages.join()} ${found.latest}?`,
      { modal: true, detail: (trial.warnings ?? []).join('\n') },
      yes,
    );
    if (answer === yes) {
      await this.show('add', { folder, packages });
    }
  }

  private async request<T extends Reply>(
    client: LanguageClient,
    { command, args }: Call,
    token: vscode.CancellationToken,
  ): Promise<Outcome<T>> {
    try {
      const reply = await client.sendRequest<T>(
        'workspace/executeCommand',
        { command: serverCommands[command], arguments: [args] },
        token,
      );
      this.output.appendLine(`rtly ${command}: ${JSON.stringify(reply, undefined, indent)}`);
      return reply.error === undefined ? { reply } : { failure: reply.error.message };
    } catch (error) {
      return token.isCancellationRequested
        ? undefined
        : { failure: `rtly ${command} failed: ${String(error)}` };
    }
  }

  private async ask<T extends Reply>(
    command: keyof typeof serverCommands,
    args: CommandArgs,
  ): Promise<T | undefined> {
    const client = this.session.server;
    if (client === undefined) {
      await vscode.window.showWarningMessage(this.session.notice ?? 'rtly is not running.');
      return undefined;
    }
    const outcome = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `rtly ${command}`,
        cancellable: true,
      },
      async (_progress, token) => this.request<T>(client, { command, args }, token),
    );
    return settle(outcome);
  }
}
