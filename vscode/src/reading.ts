import * as vscode from 'vscode';
import { sayError } from './compiler';
import { type CommandArgs, type Page, type Reply, outdatedCommand, whyCommand } from './contract';
import { listed } from './list';
import { projectFolder } from './packages';
import { plain } from './plain';
import type { Session } from './session';

const answered = async (
  session: Session,
  command: string,
  args: CommandArgs,
): Promise<(Page & Reply) | undefined> => {
  const client = session.server;
  if (client === undefined) {
    await vscode.window.showWarningMessage(session.notice ?? 'rtly is not running.');
    return undefined;
  }
  try {
    return await client.sendRequest<Page & Reply>('workspace/executeCommand', {
      command,
      arguments: [args],
    });
  } catch (error) {
    await sayError(`rtly failed: ${String(error)}`);
    return undefined;
  }
};

// The words are the server's own, so the list says what this rtly knows.
const show = async ({ title, markdown, nodes = [] }: Page): Promise<void> => {
  if (nodes.length === 0) {
    await vscode.window.showInformationMessage(plain(markdown ?? 'Nothing found.'));
    return;
  }
  const rows = nodes.map((one) => ({
    label: plain(one.label),
    description: plain(one.detail ?? ''),
  }));
  const warned =
    markdown !== undefined && markdown !== ''
      ? vscode.window.showWarningMessage(plain(markdown))
      : undefined;
  await Promise.all([warned, vscode.window.showQuickPick(rows, { title: plain(title) })]);
};

const read = async (session: Session, command: string, args: CommandArgs): Promise<void> => {
  const page = await answered(session, command, args);
  if (page === undefined) {
    return;
  }
  await (page.error === undefined ? show(page) : sayError(page.error.message));
};

const pickPackage = async (session: Session, folder: string): Promise<string | undefined> => {
  const all = await listed(session, folder);
  if (all === undefined) {
    return undefined;
  }
  if (all.length === 0) {
    await vscode.window.showInformationMessage('This project has no packages.');
    return undefined;
  }
  const rows = all.map((one) => ({
    label: plain(one.name),
    description: plain(one.version),
    name: one.name,
  }));
  const options = { title: 'Why is this package here', placeHolder: 'Pick a package' };
  return (await vscode.window.showQuickPick(rows, options))?.name;
};

export const whyHere = async (session: Session): Promise<void> => {
  const folder = await projectFolder();
  if (folder === undefined) {
    return;
  }
  const name = await pickPackage(session, folder);
  if (name !== undefined) {
    await read(session, whyCommand, { folder, packages: [name] });
  }
};

export const showOutdated = async (session: Session): Promise<void> => {
  const folder = await projectFolder();
  if (folder !== undefined) {
    await read(session, outdatedCommand, { folder });
  }
};
