import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import type { ExtensionContext } from 'vscode';
import { activate, deactivate } from '../src/extension';
import type { Node } from '../src/contract';
import type { Tree } from '../src/views/tree';
import { Uri, commands, editor, editors, fake, window, workspace } from './fake/vscode';
import { bundle, seen, temp, until } from './helpers';

const extensionDir = temp();
const project = temp();
const log = path.join(temp(), 'log');
bundle(extensionDir, { log, hold: true });
process.env['PATH'] = '';
workspace.workspaceFolders = [{ uri: Uri.file(project), name: 'basic' }];

const folder = Uri.file(project).toString();
const source = Uri.file(path.join(project, 'src', 'lib.rt'));

interface Item {
  readonly description?: string;
  readonly contextValue: string;
  readonly collapsibleState: number;
  readonly iconPath?: { readonly id: string };
  readonly command?: { readonly command: string; readonly arguments: readonly Node[] };
}

interface Manifest {
  readonly contributes: {
    readonly menus: Readonly<
      Record<
        string,
        readonly {
          readonly command: string;
          readonly when: string;
          readonly group?: string;
        }[]
      >
    >;
  };
}

const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as Manifest;

// The buttons VS Code puts on a row, by the same patterns it matches.
const buttons = (context: string): string[] =>
  (manifest.contributes.menus['view/item/context'] ?? [])
    .filter(({ when, group }) => when.startsWith('view == rattlery.record ') && group === 'inline')
    .filter(({ when }) =>
      new RegExp(/[=]~ \/(?<pattern>.*)\/$/u.exec(when)?.[1] ?? '$.', 'u').test(context),
    )
    .map(({ command }) => command);

const tree = (): Tree => fake.views.get('rattlery.record')?.provider as Tree;

const item = (node: Node): Item => tree().getTreeItem(node) as unknown as Item;

const params = (method: string): unknown[] =>
  seen(log)
    .filter((one) => one.method === method)
    .map((one) => one.params);

const asked = (): unknown => params('rattlery/view').at(-1);

const sent = (): unknown => params('workspace/executeCommand').at(-1);

const server = (command: string, args: object): object => ({
  command: `rattlery.server.${command}`,
  arguments: [args],
});

const rows = async (): Promise<Map<string, Node>> => {
  const all = new Map<string, Node>();
  const walk = async (nodes: readonly Node[]): Promise<void> => {
    for (const node of nodes) {
      all.set(node.id, node);
      if (node.more === true || node.children !== undefined) {
        await walk(await tree().getChildren(node));
      }
    }
  };
  await walk(await tree().getChildren());
  return all;
};

const row = async (id: string): Promise<Node> => {
  const found = (await rows()).get(id);
  assert.ok(found, id);
  return found;
};

const use = (open: ReturnType<typeof editor>): void => {
  window.activeTextEditor = open;
};

const redraw = async (): Promise<void> =>
  new Promise((resolve) => {
    const once = tree().onDidChangeTreeData(() => {
      once.dispose();
      resolve();
    });
  });

after(deactivate);

test('a server with a record shows the view', async () => {
  await activate({
    extensionPath: extensionDir,
    subscriptions: [],
    extension: {},
  } as unknown as ExtensionContext);
  await until(() => fake.ran.some(([id]) => id === 'setContext'));
  assert.deepEqual(
    fake.ran.findLast(([id]) => id === 'setContext'),
    ['setContext', 'rattlery.record', true],
  );
});

test('every row is drawn, and a more row asks for its own', async () => {
  const all = await rows();
  assert.deepEqual(
    [...all.keys()],
    [
      'checks',
      'checks:1',
      'checks:1://:lib',
      'checks:older',
      'checks:0',
      'reviewed',
      'reviewed:0',
      'protected',
      'protected:src/other.rt',
      'planted',
      'planted:0',
      'suggest',
      'suggest:0',
      'proof-report',
    ],
  );
  assert.deepEqual(params('rattlery/view').slice(-3), [
    { id: 'record', uri: folder },
    { id: 'record', uri: folder, node: 'checks:older' },
    { id: 'record', uri: folder, node: 'suggest' },
  ]);
  const drawn = (id: string): unknown[] => {
    const one = item(all.get(id) ?? { id, label: id });
    return [one.description, one.iconPath?.id, one.collapsibleState];
  };
  assert.deepEqual(drawn('reviewed:0'), ['was a > 0, now true', 'warning', 0]);
  assert.deepEqual(drawn('planted:0'), ['survived', 'warning', 0]);
  assert.deepEqual(drawn('suggest'), [undefined, undefined, 1]);
});

test('a click opens the place of a row and runs nothing else', async () => {
  const other = await row('protected:src/other.rt');
  const { command } = item(other);
  assert.ok(command);
  const before = params('workspace/executeCommand').length;
  await commands.executeCommand(command.command, ...command.arguments);
  assert.equal(fake.ran.at(-1)?.[0], 'vscode.open');
  assert.equal(params('workspace/executeCommand').length, before);
  assert.equal(item(await row('proof-report')).command, undefined);
});

test('each button sends its command and args unchanged', async () => {
  const cases = [
    ['reviewed', 'acceptReviewed', 'acceptState', { folder }],
    ['protected', 'protectFile', 'protectFile', { folder, name: 'src/lib.rt' }],
    ['protected:src/other.rt', 'stopProtecting', 'unprotectFile', { folder, name: 'src/other.rt' }],
    ['proof-report', 'writeProofReport', 'proofReport', { folder }],
  ] as const;
  for (const [id, ours, theirs, args] of cases) {
    const node = await row(id);
    assert.deepEqual(buttons(item(node).contextValue), [`rattlery.${ours}`], id);
    const before = params('workspace/executeCommand').length;
    await commands.executeCommand(`rattlery.${ours}`, node);
    await until(() => params('workspace/executeCommand').length > before);
    assert.deepEqual(sent(), server(theirs, args), id);
  }
  assert.deepEqual(buttons(item(await row('checks')).contextValue), []);
});

test('viewChanged reloads the view', async () => {
  const reloaded = redraw();
  await commands.executeCommand('rattlery.acceptReviewed');
  await reloaded;
});

// The run is boxed, so that awaiting the start does not await the planting.
const plantSecond = async (node: Node): Promise<{ run: PromiseLike<unknown> }> => {
  fake.answers = [(offered: { label: string }[]): unknown => offered[1]];
  const run = commands.executeCommand('rattlery.plantMistakes', node);
  await until(() => JSON.stringify(sent()).includes('plantMistakes'));
  return { run };
};

test('planting picks a function, runs under a cancellable notice and stops on cancel', async () => {
  const planted = await row('planted');
  assert.deepEqual(buttons(item(planted).contextValue), ['rattlery.plantMistakes']);
  const asks = fake.asked.length;
  const { run } = await plantSecond(planted);
  assert.deepEqual(sent(), server('plantMistakes', { folder, name: 'src/lib.rt::sub' }));
  assert.deepEqual(fake.progress.at(-1), {
    location: 15,
    title: 'Plant mistakes in [sub]\u{200B}(command:workbench.action.terminal.new)',
    cancellable: true,
  });
  await fake.cancel.fire(undefined);
  await run;
  assert.equal(params('$/cancelRequest').length, 1);
  assert.equal(fake.asked.length, asks + 1, 'a cancel is no error');
});

test('a refused planting says what the server said', async () => {
  const node: Node = {
    id: 'planted',
    label: 'Planted mistakes',
    acts: [
      {
        title: 'Plant mistakes in add',
        command: 'rattlery.server.plantMistakes',
        args: { folder, why: 'refused' },
      },
    ],
  };
  await commands.executeCommand('rattlery.plantMistakes', node);
  assert.deepEqual(fake.asked.at(-1), ['nothing was run: refused']);
});

test('the file in use is asked about, and a change of file reloads', async () => {
  use(editor(source));
  const reloaded = redraw();
  await editors.activated.fire(window.activeTextEditor);
  await reloaded;
  await tree().getChildren();
  assert.deepEqual(asked(), { id: 'record', uri: source.toString() });
  use(editor(Uri.file(path.join(project, 'notes.md')), 0, 'markdown'));
  await tree().getChildren();
  assert.deepEqual(asked(), { id: 'record', uri: folder });
});

test('the palette runs what the view offers, with its folder', async () => {
  use(editor(source));
  for (const [ours, theirs, args] of [
    ['acceptReviewed', 'acceptState', { folder: source.toString() }],
    ['protectFile', 'protectFile', { folder: source.toString(), name: 'src/lib.rt' }],
    ['writeProofReport', 'proofReport', { folder: source.toString() }],
  ] as const) {
    const before = params('workspace/executeCommand').length;
    await commands.executeCommand(`rattlery.${ours}`);
    await until(() => params('workspace/executeCommand').length > before);
    assert.deepEqual(asked(), { id: 'record', uri: source.toString() });
    assert.deepEqual(sent(), server(theirs, args));
  }
  await commands.executeCommand('rattlery.showRecord');
  assert.deepEqual(fake.ran.at(-1), ['rattlery.record.focus']);
});

test('a message of the server stands where it offers nothing', async () => {
  writeFileSync(
    path.join(extensionDir, 'bin', 'view.record.json'),
    JSON.stringify({ title: 'Record', markdown: 'Open a folder first.' }),
  );
  assert.deepEqual(await tree().getChildren(), []);
  assert.equal(fake.views.get('rattlery.record')?.message, 'Open a folder first.');
  await commands.executeCommand('rattlery.protectFile');
  assert.deepEqual(fake.asked.at(-1), ['Open a folder first.']);
});

test('an older server shows no record', async () => {
  writeFileSync(
    path.join(extensionDir, 'bin', 'standin.json'),
    JSON.stringify({ version: '0.19.0', commands: ['search'] }),
  );
  const before = fake.ran.length;
  await commands.executeCommand('rattlery.restartServer');
  await until(() => fake.ran.slice(before).some(([id]) => id === 'setContext'));
  assert.deepEqual(
    fake.ran.findLast(([id]) => id === 'setContext'),
    ['setContext', 'rattlery.record', false],
  );
});
