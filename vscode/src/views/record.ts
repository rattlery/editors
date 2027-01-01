import * as vscode from 'vscode';
import type { Act, Node, Page, ViewAsk } from '../contract';
import { plain } from '../plain';
import type { Session } from '../session';
import { Tree, askView, runAct, said } from './tree';

const record = 'record';
const languages = new Set(['rattle', 'antt']);
const accept = 'rattlery.server.acceptState';

const commands = {
  'rattlery.acceptReviewed': accept,
  'rattlery.protectFile': 'rattlery.server.protectFile',
  'rattlery.stopProtecting': 'rattlery.server.unprotectFile',
  'rattlery.plantMistakes': 'rattlery.server.plantMistakes',
  'rattlery.writeProofReport': 'rattlery.server.proofReport',
} as const;

// The server takes the uri as the folder of each button, so the file in use comes first.
const where = (): Pick<ViewAsk, 'uri'> => {
  const open = vscode.window.activeTextEditor?.document;
  const uri =
    open?.uri.scheme === 'file' && languages.has(open.languageId)
      ? open.uri
      : vscode.workspace.workspaceFolders?.[0]?.uri;
  return uri === undefined ? {} : { uri: uri.toString() };
};

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && 'id' in value;

const choose = async (session: Session, acts: readonly Act[]): Promise<void> => {
  const [first, ...rest] = acts;
  if (first === undefined) {
    return;
  }
  if (rest.length === 0) {
    await runAct(session, first);
    return;
  }
  const picked = await vscode.window.showQuickPick(
    acts.map((act) => ({ label: plain(act.title), act })),
  );
  if (picked !== undefined) {
    await runAct(session, picked.act);
  }
};

// A row's button hands over its row. The command palette hands over nothing, so the view is asked.
const press =
  (session: Session, command: string) =>
  async (node?: unknown): Promise<void> => {
    let page: Page;
    try {
      page = isNode(node)
        ? { title: node.label, nodes: [node] }
        : await askView(session, { id: record, ...where() });
    } catch (error) {
      await vscode.window.showErrorMessage(plain(said(error)));
      return;
    }
    const acts = (page.nodes ?? [])
      .flatMap((row) => row.acts ?? [])
      .filter((act) => act.command === command);
    if (acts.length === 0) {
      await vscode.window.showInformationMessage(
        plain(page.markdown ?? 'The record offers this for no open file.'),
      );
      return;
    }
    await choose(session, acts);
  };

// An older rtly has no record, and then neither the view nor its commands are shown.
const offered = async (session: Session): Promise<void> => {
  const provider = session.server?.initializeResult?.capabilities.executeCommandProvider;
  await vscode.commands.executeCommand(
    'setContext',
    'rattlery.record',
    provider?.commands.includes(accept) === true,
  );
};

export const recordView = (session: Session): Tree =>
  new Tree(session, record, { where, buttons: true });

export const recordParts = (session: Session, tree: Tree): vscode.Disposable[] => [
  session.onClient(async () => offered(session)),
  vscode.window.onDidChangeActiveTextEditor(() => {
    tree.refresh();
  }),
  vscode.commands.registerCommand('rattlery.showRecord', async () => {
    await vscode.commands.executeCommand('rattlery.record.focus');
  }),
  ...Object.entries(commands).map(([id, command]) =>
    vscode.commands.registerCommand(id, press(session, command)),
  ),
];
