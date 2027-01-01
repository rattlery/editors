import * as vscode from 'vscode';
import type { Page, ViewAsk } from '../contract';
import type { Session } from '../session';
import { askView } from '../views/tree';

const unfinished = { id: 'goals', node: 'unfinished' } as const;

const offer = async (key: string, value: boolean): Promise<unknown> =>
  vscode.commands.executeCommand('setContext', `rattlery.${key}`, value);

const named = async (session: Session, ask: ViewAsk): Promise<string> => {
  const { title } = await askView(session, ask);
  return title.replace(/\s*\(\d+\)$/u, '');
};

// A server without the filter answers with the plain goals page, so under the same name.
const answers = async (session: Session): Promise<boolean> => {
  try {
    const [plain, filtered] = await Promise.all([
      named(session, { id: unfinished.id }),
      named(session, unfinished),
    ]);
    return filtered !== '' && filtered !== plain;
  } catch {
    return false;
  }
};

export interface Described {
  description?: string | undefined;
}

// The filter of the goals view. A restarted server is asked again whether it has it.
export class Unfinished {
  private only = false;
  private asked: Session['server'];
  private readonly session: Session;
  private readonly changed = new vscode.EventEmitter<undefined>();

  public constructor(session: Session) {
    this.session = session;
  }

  public get onChange(): vscode.Event<undefined> {
    return this.changed.event;
  }

  public get on(): boolean {
    return this.only;
  }

  public get ask(): Pick<ViewAsk, 'node'> {
    return this.only ? { node: unfinished.node } : {};
  }

  public async show(only: boolean): Promise<void> {
    this.only = only;
    await offer('unfinishedOnly', only);
    this.changed.fire(undefined);
  }

  public async drawn(page: Page, view: Described): Promise<void> {
    view.description = this.only ? page.title : '';
    const { server } = this.session;
    if (server === this.asked) {
      return;
    }
    if (this.only) {
      await this.show(false);
      return;
    }
    this.asked = server;
    await offer('canShowUnfinished', await answers(this.session));
  }
}
