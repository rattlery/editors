import * as vscode from 'vscode';
import { type Act, type Location, type Node, type Page, type ViewAsk, methods } from '../contract';
import { plain } from '../plain';
import type { Session } from '../session';
import { plant } from './plant';

const prefix = 'rattlery.';

export const clickCommand = 'rattlery.clickNode';
export const pageCommand = 'rattlery.openPage';

export const viewUri = (): string | undefined => {
  const open = vscode.window.activeTextEditor?.document.uri;
  if (open?.scheme === 'file' && vscode.workspace.getWorkspaceFolder(open) !== undefined) {
    return open.toString();
  }
  return vscode.workspace.workspaceFolders?.[0]?.uri.toString();
};

export const askView = async (session: Session, ask: ViewAsk): Promise<Page> => {
  const client = session.server;
  if (client === undefined) {
    throw new Error(session.notice ?? 'rtly is not running.');
  }
  const uri = ask.uri ?? viewUri();
  return client.sendRequest<Page>(methods.view, { ...ask, ...(uri === undefined ? {} : { uri }) });
};

export const said = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const agreed = async ({ title, command, ask }: Act): Promise<boolean> => {
  if (ask === undefined) {
    return true;
  }
  // Writing the workflow is an ordinary write, so it asks without a warning sign.
  const confirm =
    command === 'rattlery.server.ciWrite'
      ? vscode.window.showInformationMessage
      : vscode.window.showWarningMessage;
  return (await confirm(ask, { modal: true }, title)) === title;
};

export const runAct = async (session: Session, act: Act): Promise<void> => {
  const { command, args } = act;
  if (!command.startsWith(prefix) || !(await agreed(act))) {
    return;
  }
  if (command === 'rattlery.server.plantMistakes') {
    await plant(session, act);
    return;
  }
  await vscode.commands.executeCommand(command, ...(args === undefined ? [] : [args]));
};

const openPlace = async ({ uri, range: { start, end } }: Location): Promise<void> => {
  const selection = new vscode.Range(start.line, start.character, end.line, end.character);
  await vscode.commands.executeCommand('vscode.open', vscode.Uri.parse(uri), { selection });
};

interface Choice {
  readonly label: string;
  readonly run: () => Promise<void>;
}

const choicesFor = (session: Session, { open, acts = [] }: Node): Choice[] => [
  ...acts.map((act) => ({
    label: plain(act.title),
    run: async (): Promise<void> => runAct(session, act),
  })),
  ...(open === undefined
    ? []
    : [{ label: 'Open file', run: async (): Promise<void> => openPlace(open) }]),
];

export const clickNode = async (session: Session, node: Node): Promise<void> => {
  const choices = choicesFor(session, node);
  const [first, ...rest] = choices;
  const picked =
    rest.length === 0
      ? first
      : await vscode.window.showQuickPick(choices, { title: plain(node.label) });
  await picked?.run();
};

const describe = (item: vscode.TreeItem, { label, detail, tip, icon, acts = [] }: Node): void => {
  item.accessibilityInformation = {
    label: [label, detail].filter((part) => part !== undefined).join(', '),
  };
  // The row buttons of package.json match on the commands a row offers.
  item.contextValue = acts.map((act) => act.command).join(' ');
  if (detail !== undefined) {
    item.description = detail;
  }
  if (tip !== undefined) {
    item.tooltip = tip;
  }
  if (icon !== undefined) {
    item.iconPath = new vscode.ThemeIcon(icon);
  }
};

// Where the acts of a row are its buttons, a click only opens the row's place.
const clicked = (node: Node, buttons: boolean): Node | undefined => {
  const { open, acts = [] } = node;
  if (buttons) {
    return open === undefined ? undefined : { ...node, acts: [] };
  }
  return open === undefined && acts.length === 0 ? undefined : node;
};

const itemFor = (node: Node, buttons: boolean): vscode.TreeItem => {
  const { label, children = [], more = false } = node;
  const item = new vscode.TreeItem(
    label,
    more || children.length > 0
      ? vscode.TreeItemCollapsibleState.Collapsed
      : vscode.TreeItemCollapsibleState.None,
  );
  describe(item, node);
  const target = clicked(node, buttons);
  if (target !== undefined) {
    item.command = { command: clickCommand, title: label, arguments: [target] };
  }
  return item;
};

const note = ({ markdown, asOf }: Page): string =>
  [markdown, asOf === undefined ? undefined : `As of ${asOf}`]
    .filter((line) => line !== undefined && line !== '')
    .join('\n');

export type Where = () => Pick<ViewAsk, 'uri' | 'position' | 'node'>;

export interface Drawn {
  readonly where?: Where;
  readonly buttons?: boolean;
  // Told of every top page once it is shown.
  readonly drawn?: (page: Page, view: vscode.TreeView<Node>) => void;
}

export class Tree implements vscode.TreeDataProvider<Node>, vscode.Disposable {
  private readonly changed = new vscode.EventEmitter<undefined>();
  private readonly view: vscode.TreeView<Node>;
  private readonly session: Session;
  private readonly id: string;
  private readonly where: Where;
  private readonly buttons: boolean;
  private readonly drawn: Drawn['drawn'];
  private rows: readonly Node[] = [];

  public constructor(
    session: Session,
    id: string,
    { where = (): ReturnType<Where> => ({}), buttons = false, drawn }: Drawn = {},
  ) {
    this.session = session;
    this.id = id;
    this.where = where;
    this.buttons = buttons;
    this.drawn = drawn;
    this.view = vscode.window.createTreeView(`${prefix}${id}`, { treeDataProvider: this });
  }

  public get onDidChangeTreeData(): vscode.Event<undefined> {
    return this.changed.event;
  }

  // The top rows as last drawn.
  public get shown(): readonly Node[] {
    return this.rows;
  }

  public refresh(): void {
    this.changed.fire(undefined);
  }

  public getTreeItem(node: Node): vscode.TreeItem {
    return itemFor(node, this.buttons);
  }

  public async getChildren(node?: Node): Promise<Node[]> {
    if (node?.children !== undefined) {
      return [...node.children];
    }
    try {
      const page = await askView(this.session, {
        id: this.id,
        ...this.where(),
        ...(node === undefined ? {} : { node: node.id }),
      });
      if (node === undefined) {
        this.show(page);
      }
      return [...(page.nodes ?? [])];
    } catch (error) {
      this.view.message = said(error);
      return [];
    }
  }

  public dispose(): void {
    this.view.dispose();
    this.changed.dispose();
  }

  private show(page: Page): void {
    this.view.message = note(page);
    this.rows = page.nodes ?? [];
    this.drawn?.(page, this.view);
  }
}
