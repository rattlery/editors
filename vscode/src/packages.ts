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
import { sayError } from './compiler';
import { list } from './list';
import { sayDone } from './said';
import type { Session } from './session';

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

type Outcome<T> =
  { readonly reply: T } | { readonly failure: string; readonly compiler?: unknown } | undefined;

const settle = async <T>(outcome: Outcome<T>): Promise<T | undefined> => {
  if (outcome === undefined) {
    return undefined;
  }
  if ('failure' in outcome) {
    await sayError(outcome.failure, outcome.compiler);
    return undefined;
  }
  return outcome.reply;
};

// With all ticked no name is sent, so that what they pull in is updated too.
const pickUpdates = async (
  own: NonNullable<ListReply['packages']>,
): Promise<{ readonly packages?: string[] } | undefined> => {
  if (own.length === 0) {
    await vscode.window.showInformationMessage('This project has no packages to update.');
    return undefined;
  }
  const picked = await vscode.window.showQuickPick(
    own.map((one) => ({ label: one.name, description: one.version, picked: true })),
    { title: 'Update packages', placeHolder: 'Pick packages to update', canPickMany: true },
  );
  if (picked === undefined || picked.length === 0) {
    return undefined;
  }
  return picked.length < own.length ? { packages: picked.map(({ label }) => label) } : {};
};

const alsoAdded = ({ added = [] }: Reply, { owner, name }: Found): string[] => {
  const others = added
    .filter((one) => one.name !== name && one.name !== `${owner}/${name}`)
    .map((one) => `${one.name} ${one.version}`);
  return others.length === 0 ? [] : [`Also adds: ${others.join(', ')}`];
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
    const folder = await projectFolder();
    if (folder === undefined) {
      return;
    }
    const own = await this.own(folder);
    if (own === undefined) {
      return;
    }
    const chosen = await pickUpdates(own);
    if (chosen !== undefined) {
      await this.show('update', { folder, ...chosen });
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
        placeHolder: (reply.packages ?? []).length > 0 ? 'Pick a package to add' : 'Nothing found',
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
      { modal: true, detail: [...alsoAdded(trial, found), ...(trial.warnings ?? [])].join('\n') },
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
      if (reply.error === undefined) {
        return { reply };
      }
      return { failure: reply.error.message, compiler: reply.error.compiler };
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
