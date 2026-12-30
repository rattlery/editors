import * as vscode from 'vscode';
import { type Node, type ViewAsk, type ViewChanged, methods } from '../contract';
import { navigate } from '../navigate';
import type { Part } from '../parts';
import type { Session } from '../session';
import { badges } from './badges';
import { Pages } from './page';
import { Tree, clickCommand, clickNode, pageCommand } from './tree';

const trees = ['project', 'packages', 'contracts', 'promises', 'modules', 'publish', 'record'];

const start = (context: vscode.ExtensionContext, session: Session): void => {
  const views = new Map(trees.map((id) => [id, new Tree(session, id)]));
  const pages = new Pages(session);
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
    vscode.commands.registerCommand(clickCommand, async (node: Node) => clickNode(node)),
    vscode.commands.registerCommand(pageCommand, async (ask: ViewAsk) => pages.open(ask)),
    vscode.commands.registerCommand('rattlery.refreshView', () => {
      redraw();
    }),
    session.onClient((client) => {
      client.onNotification(methods.viewChanged, ({ id }: ViewChanged) => {
        redraw(id);
      });
      redraw();
    }),
  );
};

export const part: Part = { start };
