import * as vscode from 'vscode';
import type { ContractArgs, Node, ViewAsk } from '../contract';
import { navigate } from '../navigate';
import type { Part } from '../parts';
import type { Session } from '../session';
import { badges } from './badges';
import { Contracts, contractCommand } from './gaps';
import { Pages } from './page';
import { recordParts, recordView } from './record';
import { Tree, clickCommand, clickNode, pageCommand } from './tree';

const trees = ['project', 'packages', 'contracts', 'promises', 'modules', 'publish'];

const contracts = (session: Session): { dispose: () => unknown }[] => {
  const page = new Contracts(session);
  return [
    page,
    vscode.commands.registerCommand(contractCommand, async (args: ContractArgs) => page.open(args)),
    vscode.commands.registerCommand('rattlery.tryInputs', async () => page.tryInputs()),
  ];
};

const start = (context: vscode.ExtensionContext, session: Session): void => {
  const views = new Map(trees.map((id) => [id, new Tree(session, id)]));
  const pages = new Pages(session);
  const record = recordView(session);
  views.set('record', record);
  const redraw = (id?: string): void => {
    for (const [name, tree] of views) {
      if (id === undefined || id === name) {
        tree.refresh();
      }
    }
    if (id === undefined || id === 'page') {
      pages.refresh().catch(() => undefined);
    }
  };
  context.subscriptions.push(
    ...views.values(),
    pages,
    ...badges(),
    ...navigate(session),
    ...recordParts(session, record),
    ...contracts(session),
    vscode.commands.registerCommand(clickCommand, async (node: Node) => clickNode(session, node)),
    vscode.commands.registerCommand(pageCommand, async (ask: ViewAsk) => pages.open(ask)),
    vscode.commands.registerCommand('rattlery.packageActions', async () => pages.act()),
    vscode.commands.registerCommand('rattlery.refreshView', () => {
      session.redraw();
    }),
    session.onRedraw(redraw),
  );
};

export const part: Part = { start };
