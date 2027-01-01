import * as vscode from 'vscode';
import { settingsSection } from './contract';
import type { Part } from './parts';
import { plain } from './plain';
import { type Session, serverSettings } from './session';

const ours: readonly string[] = ['rattle', 'antt'];

const useAll = 'Use Rattlery for all';

const said = 'rattlery.othersSaid';

interface Manifest {
  readonly name?: string;
  readonly displayName?: string;
  readonly main?: string;
  readonly contributes?: { readonly languages?: readonly { readonly id?: string }[] };
}

const isManifest = (value: unknown): value is Manifest =>
  typeof value === 'object' && value !== null;

const manifestOf = (extension: vscode.Extension<unknown>): Manifest => {
  const manifest: unknown = extension.packageJSON;
  return isManifest(manifest) ? manifest : {};
};

const answers = (manifest: Manifest): boolean =>
  manifest.main !== undefined &&
  (manifest.contributes?.languages ?? []).some((language) => ours.includes(language.id ?? ''));

const othersThan = (own: string): vscode.Extension<unknown>[] =>
  vscode.extensions.all.filter((one) => one.id !== own && answers(manifestOf(one)));

const useForAll = async (): Promise<void> => {
  const folders = vscode.workspace.workspaceFolders ?? [];
  const target =
    folders.length === 0 ? vscode.ConfigurationTarget.Global : vscode.ConfigurationTarget.Workspace;
  await vscode.workspace.getConfiguration(settingsSection).update('codeSupport', 'on', target);
};

const tell = async (names: readonly string[]): Promise<void> => {
  const verb = names.length === 1 ? 'answers' : 'answer';
  const them = names.length === 1 ? 'it' : 'them';
  const picked = await vscode.window.showInformationMessage(
    `${plain(names.join(' and '))} also ${verb} for Rattle files. Rattlery leaves the code to ${them}: errors, proof marks, hover, completion, navigation and the Run and Test lines. Packages stay with Rattlery. Fine keeps it that way and changes nothing.`,
    useAll,
    'Fine',
  );
  if (picked === useAll) {
    await useForAll();
  }
};

const watch = (context: vscode.ExtensionContext, names: readonly string[]): vscode.Disposable => {
  const opened = async (document: vscode.TextDocument): Promise<void> => {
    if (
      !ours.includes(document.languageId) ||
      serverSettings().language !== 'auto' ||
      context.workspaceState.get(said) === true
    ) {
      return;
    }
    await context.workspaceState.update(said, true);
    await tell(names);
  };
  for (const document of vscode.workspace.textDocuments) {
    opened(document).catch(async (error: unknown) =>
      vscode.window.showErrorMessage(plain(String(error))),
    );
  }
  return vscode.workspace.onDidOpenTextDocument(opened);
};

const start = (context: vscode.ExtensionContext, session: Session): void => {
  const others = othersThan(context.extension.id);
  session.others = others.map((one) => one.id);
  context.subscriptions.push(vscode.commands.registerCommand('rattlery.useForAll', useForAll));
  if (others.length > 0) {
    const names = others.map(
      (one) => manifestOf(one).displayName ?? manifestOf(one).name ?? one.id,
    );
    context.subscriptions.push(watch(context, names));
  }
};

export const part: Part = { start };
