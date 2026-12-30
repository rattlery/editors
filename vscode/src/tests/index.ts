import * as vscode from 'vscode';
import { type RunTestsAsk, type Test, type TestsReply, methods } from '../contract';
import type { Part } from '../parts';
import type { Session } from '../session';
import { Run, type Listener } from './run';

export interface Leaf {
  readonly folder: string;
  readonly target: string;
  readonly name: string;
}

const at = ({ open }: Test): Pick<Test, 'open'> => (open === undefined ? {} : { open });

const byFolder = <T extends Leaf>(leaves: readonly T[]): Map<string, T[]> => {
  const folders = new Map<string, T[]>();
  for (const leaf of leaves) {
    folders.set(leaf.folder, [...(folders.get(leaf.folder) ?? []), leaf]);
  }
  return folders;
};

const itemAt = (
  controller: vscode.TestController,
  { id, label, open }: { readonly id: string; readonly label: string } & Pick<Test, 'open'>,
): vscode.TestItem => {
  const uri = open === undefined ? undefined : vscode.Uri.parse(open.uri);
  const item = controller.createTestItem(id, label, uri);
  if (open !== undefined) {
    const { start, end } = open.range;
    item.range = new vscode.Range(start.line, start.character, end.line, end.character);
  }
  return item;
};

export class Explorer implements vscode.Disposable {
  private readonly controller = vscode.tests.createTestController('rattlery', 'Rattlery');
  private readonly leaves = new WeakMap<vscode.TestItem, Leaf>();
  private readonly listeners = new Set<Listener>();
  private readonly session: Session;
  private loaded = false;

  public constructor(session: Session) {
    this.session = session;
    this.controller.resolveHandler = async (item): Promise<void> => {
      if (item === undefined) {
        await this.load();
      }
    };
    this.controller.refreshHandler = async (): Promise<void> => this.load();
    this.controller.createRunProfile(
      'Run',
      vscode.TestRunProfileKind.Run,
      async (request, token) => this.run(request, token),
      true,
    );
  }

  public heard(test: Test): void {
    for (const listener of this.listeners) {
      listener(test);
    }
  }

  public async stale(): Promise<void> {
    if (this.loaded) {
      await this.load();
    }
  }

  public dispose(): void {
    this.controller.dispose();
  }

  private async load(): Promise<void> {
    this.loaded = true;
    const folders = vscode.workspace.workspaceFolders ?? [];
    const found = await Promise.all(
      folders.map(async (folder) => this.list(folder.uri.toString())),
    );
    this.controller.items.replace(found.flat());
  }

  private async list(folder: string): Promise<vscode.TestItem[]> {
    const reply = await this.session.server?.sendRequest<TestsReply | null>(methods.tests, {
      uri: folder,
    });
    const targets = new Map<string, vscode.TestItem>();
    for (const test of reply?.tests ?? []) {
      this.add(targets, folder, test);
    }
    return [...targets.values()];
  }

  private add(targets: Map<string, vscode.TestItem>, folder: string, test: Test): void {
    const { target, name } = test;
    const id = `${folder} ${target}`;
    const parent =
      targets.get(target) ?? itemAt(this.controller, { id, label: target, ...at(test) });
    targets.set(target, parent);
    const item =
      name === ''
        ? parent
        : itemAt(this.controller, { id: `${id} ${name}`, label: name, ...at(test) });
    if (item !== parent) {
      parent.children.add(item);
    }
    this.leaves.set(item, { folder, target, name });
  }

  private under(item: vscode.TestItem, skip: ReadonlySet<vscode.TestItem>): vscode.TestItem[] {
    if (skip.has(item)) {
      return [];
    }
    const below: vscode.TestItem[] = [];
    item.children.forEach((child) => {
      below.push(...this.under(child, skip));
    });
    return below.length === 0 && this.leaves.has(item) ? [item] : below;
  }

  private chosen({ include, exclude }: vscode.TestRunRequest): vscode.TestItem[] {
    const top: vscode.TestItem[] = [...(include ?? [])];
    if (include === undefined) {
      this.controller.items.forEach((item) => top.push(item));
    }
    const skip = new Set(exclude);
    return top.flatMap((item) => this.under(item, skip));
  }

  private async run(
    request: vscode.TestRunRequest,
    token: vscode.CancellationToken,
  ): Promise<void> {
    if (!this.loaded) {
      await this.load();
    }
    const run = new Run(this.controller.createTestRun(request), this.listeners, token);
    const all = request.include === undefined && (request.exclude ?? []).length === 0;
    const leaves = this.chosen(request).flatMap((item) => {
      const leaf = this.leaves.get(item);
      return leaf === undefined ? [] : [{ item, ...leaf }];
    });
    for (const [folder, chosen] of byFolder(leaves)) {
      const tests = chosen.map(({ target, name }) => ({ target, name }));
      const ask: RunTestsAsk = { uri: folder, ...(all ? {} : { tests }) };
      // eslint-disable-next-line no-await-in-loop -- events name no folder, so folders run in turn
      await run.folder(this.session.server, ask, chosen);
    }
    run.end();
  }
}

const start = (context: vscode.ExtensionContext, session: Session): void => {
  const explorer = new Explorer(session);
  context.subscriptions.push(
    explorer,
    session.onClient((client) => {
      client.onNotification(methods.testEvent, (test: Test) => {
        explorer.heard(test);
      });
    }),
    session.onRedraw((id) => {
      if (id === undefined || id === 'tests') {
        explorer.stale().catch(() => undefined);
      }
    }),
  );
};

export const part: Part = { start };
