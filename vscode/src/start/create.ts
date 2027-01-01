import os from 'node:os';
import path from 'node:path';
import * as vscode from 'vscode';
import type { Session } from '../session';
import { plain } from '../plain';
import { ask } from './ask';

interface Template {
  readonly label: string;
  readonly detail?: string;
  readonly args: { readonly bin?: boolean; readonly example?: boolean };
}

const templates: readonly Template[] = [
  { label: 'Library', detail: 'Code for other projects to use', args: { bin: false } },
  { label: 'Program', detail: 'Code you run, with a main function', args: { bin: true } },
  {
    label: 'Example',
    detail: "A small program, kept in rtly's own folder",
    args: { example: true },
  },
];

const pickPlace = async (): Promise<vscode.Uri | undefined> => {
  const picked = await vscode.window.showOpenDialog({
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    title: 'Where should the new project go?',
    openLabel: 'Create it here',
  });
  return picked?.[0];
};

// A command runs only in a folder the server knows as open, so a picked one is added for the call.
const within = async <T>(
  session: Session,
  place: vscode.Uri,
  run: () => Promise<T>,
): Promise<T> => {
  const open = vscode.workspace.workspaceFolders ?? [];
  const known = open.length === 0 || vscode.workspace.getWorkspaceFolder(place) !== undefined;
  const tell = async (added: boolean): Promise<void> => {
    const folder = [{ uri: place.toString(), name: path.basename(place.fsPath) }];
    await session.server?.sendNotification('workspace/didChangeWorkspaceFolders', {
      event: { added: added ? folder : [], removed: added ? [] : folder },
    });
  };
  if (known) {
    return run();
  }
  await tell(true);
  try {
    return await run();
  } finally {
    await tell(false);
  }
};

interface Wanted {
  readonly place: vscode.Uri;
  readonly args: object;
}

// The example goes to rtly's own folder, so it needs no folder and no name from the user.
const wanted = async ({ label, args }: Template): Promise<Wanted | undefined> => {
  if (args.example === true) {
    const open = vscode.workspace.workspaceFolders?.[0]?.uri;
    return { place: open ?? vscode.Uri.file(os.homedir()), args };
  }
  const place = await pickPlace();
  if (place === undefined) {
    return undefined;
  }
  const name = await vscode.window.showInputBox({
    title: plain(`New ${label.toLowerCase()} in ${place.fsPath}`),
    prompt: 'Name of the project, empty for hello',
  });
  if (name === undefined) {
    return undefined;
  }
  return { place, args: { ...args, ...(name === '' ? {} : { name }) } };
};

export const newProject = async (session: Session): Promise<void> => {
  const template = await vscode.window.showQuickPick(templates, { title: 'New project' });
  const made = template === undefined ? undefined : await wanted(template);
  if (made === undefined) {
    return;
  }
  const { place, args } = made;
  const reply = await within(session, place, async () =>
    ask<{ readonly folder: string }>(session, 'newProject', { folder: place.toString(), ...args }),
  );
  if (reply !== undefined) {
    await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.parse(reply.folder), {
      forceNewWindow: (vscode.workspace.workspaceFolders ?? []).length > 0,
    });
  }
};
