import * as vscode from 'vscode';
import { type Act, type Location, type Node, type Page, type ViewAsk, methods } from '../contract';
import type { Session } from '../session';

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

export const runAct = async ({ title, command, ask, args }: Act): Promise<void> => {
  if (!command.startsWith(prefix)) {
    return;
  }
  if (ask !== undefined) {
    // Writing the workflow is an ordinary write, so it asks without a warning sign.
    const confirm =
      command === 'rattlery.server.ciWrite'
        ? vscode.window.showInformationMessage
        : vscode.window.showWarningMessage;
    if ((await confirm(ask, { modal: true }, title)) !== title) {
      return;
    }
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

const choicesFor = ({ open, acts = [] }: Node): Choice[] => [
  ...acts.map((act) => ({ label: act.title, run: async (): Promise<void> => runAct(act) })),
  ...(open === undefined
    ? []
    : [{ label: 'Open file', run: async (): Promise<void> => openPlace(open) }]),
];

export const clickNode = async (node: Node): Promise<void> => {
  const choices = choicesFor(node);
  const [first, ...rest] = choices;
  const picked =
    rest.length === 0 ? first : await vscode.window.showQuickPick(choices, { title: node.label });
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

const itemFor = (node: Node): vscode.TreeItem => {
  const { label, open, acts = [], children = [], more = false } = node;
  const item = new vscode.TreeItem(
    label,
    more || children.length > 0
      ? vscode.TreeItemCollapsibleState.Collapsed
      : vscode.TreeItemCollapsibleState.None,
  );
  describe(item, node);
  if (open !== undefined || acts.length > 0) {
    item.command = { command: clickCommand, title: label, arguments: [node] };
  }
  return item;
};

const note = ({ markdown, asOf }: Page): string =>
  [markdown, asOf === undefined ? undefined : `As of ${asOf}`]
    .filter((line) => line !== undefined && line !== '')
    .join('\n');

export type Where = () => Pick<ViewAsk, 'uri' | 'position'>;

export class Tree implements vscode.TreeDataProvider<Node>, vscode.Disposable {
  private readonly changed = new vscode.EventEmitter<undefined>();
  private readonly view: vscode.TreeView<Node>;
  private readonly session: Session;
  private readonly id: string;
  private readonly where: Where;
  private rows: readonly Node[] = [];

  public constructor(session: Session, id: string, where: Where = (): ReturnType<Where> => ({})) {
    this.session = session;
    this.id = id;
    this.where = where;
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

  // eslint-disable-next-line @typescript-eslint/class-methods-use-this -- VS Code's provider shape
  public getTreeItem(node: Node): vscode.TreeItem {
    return itemFor(node);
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
        this.view.message = note(page);
        this.rows = page.nodes ?? [];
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
}
