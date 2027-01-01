import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import type { ExtensionContext } from 'vscode';
import { activate, deactivate } from '../src/extension';
import type { Node } from '../src/contract';
import { Marks } from '../src/goals/marks';
import type { Session } from '../src/session';
import type { Tree } from '../src/views/tree';
import { Uri, editor, editors, fake, window, workspace } from './fake/vscode';
import { bundle, seen, temp, until } from './helpers';

const extensionDir = temp();
const project = temp();
const log = path.join(temp(), 'log');
bundle(extensionDir, { log });
process.env['PATH'] = '';
workspace.workspaceFolders = [{ uri: Uri.file(project), name: 'basic' }];

const uri = Uri.file(path.join(project, 'lib.rt'));
const open = editor(uri, 3);

const marked = (
  icon: string | undefined,
  line: number,
  { tip, took }: { tip?: string; took?: string } = {},
): void => {
  const at = { line, character: 0 };
  const node = {
    id: 'add_zero',
    label: 'add_zero',
    icon,
    tip,
    open: { uri: uri.toString(), range: { start: at, end: at } },
  };
  writeFileSync(
    path.join(extensionDir, 'bin', 'view.goals.marks.json'),
    JSON.stringify({ title: 'Marks', took, nodes: [node] }),
  );
};

const lines = (mark: string): number[] =>
  (open.marks.get(mark) ?? []).map(({ range }) => range.start.line);

const barSays = async (text: string): Promise<void> => until(() => fake.status.text === text);

const run = async (name: string, ...args: unknown[]): Promise<void> => {
  await fake.commands.get(`rattlery.${name}`)?.(...args);
};

const tree = (): Tree => fake.views.get('rattlery.goals')?.provider as Tree;

const asks = (): { id: string; node?: string; position?: { line: number } }[] =>
  seen(log)
    .filter((one) => one.method === 'rattlery/view')
    .map((one) => one.params as { id: string; node?: string; position?: { line: number } })
    .filter((ask) => ask.node === undefined);

const move = async (line: number): Promise<void> => {
  open.selection = { active: { line, character: 0 } };
  await editors.moved.fire({ textEditor: open });
};

const redrawnAfter = async (line: number): Promise<void> => {
  const drawn = new Promise((resolve) => {
    tree().onDidChangeTreeData(resolve);
  });
  await move(line);
  await drawn;
};

const labelled = (goal: Node): void => {
  const item = tree().getTreeItem(goal);
  assert.equal(item.accessibilityInformation?.label, 'add_zero open: 0 + n = n');
  assert.equal(item.contextValue, 'rattlery.copyGoal rattlery.pinGoals');
};

after(deactivate);

test('a mark sits on the line of its function, then moves and turns grey', async () => {
  marked('pass', 2);
  editors.visible = [open];
  window.activeTextEditor = open;
  await activate({
    extensionPath: extensionDir,
    subscriptions: [],
    extension: {},
  } as unknown as ExtensionContext);
  await until(() => lines('checked').length === 1);
  assert.deepEqual(lines('checked'), [2]);
  marked('history', 4);
  await fake.typedText.fire({ document: { uri }, contentChanges: [{}] });
  await until(() => lines('changed').length === 1);
  assert.deepEqual([lines('checked'), lines('changed')], [[], [4]]);
});

test('the status bar says what the marks of the open file say', async () => {
  await barSays('$(history) Rattlery: changed since the check');
  marked('pass', 4);
  await run('refreshView');
  await barSays('$(check) Rattlery: this file checked');
});

test('the time of the last check by the server ends the status bar', async () => {
  marked('pass', 4, { took: '3 min 5 s' });
  await run('refreshView');
  await barSays('$(check) Rattlery: this file checked, took 3 min 5 s');
  marked('pass', 4, { took: '$(pass) checked' });
  await run('refreshView');
  await barSays('$(check) Rattlery: this file checked, took $\u{200B}(pass) checked');
});

const hovered = (): string | undefined => {
  const hover = open.marks.get('unknown')?.[0]?.hoverMessage;
  return typeof hover === 'string' ? hover : hover?.value;
};

test('a function nothing is known about gets a neutral mark with its tip', async () => {
  marked(undefined, 6, { tip: 'Not known while another promise fails.' });
  await run('refreshView');
  await until(() => lines('unknown').length === 1);
  assert.deepEqual([lines('unknown'), lines('checked')], [[6], []]);
  assert.equal(hovered(), 'Not known while another promise fails.\u{200B}');
});

test('a tip forms no link in its hover, neither written out nor as a bare address', async () => {
  marked(undefined, 6, { tip: '[a](command:b) https://c.example www.d.example e@f.example <g:h>' });
  await run('refreshView');
  await until(() => hovered()?.startsWith('[a]') === true);
  assert.doesNotMatch(hovered() ?? '', /:[^\u{200B}]|www\.[^\u{200B}]|@[^\u{200B}]|<[^\u{200B}]/u);
});

test('the panel shows the goal at the cursor, with a label for a screen reader', async () => {
  await editors.activated.fire(open);
  await move(3);
  await until(() => fake.views.has('rattlery.goals'));
  const [goal] = await tree().getChildren();
  assert.ok(goal);
  await redrawnAfter(7);
  await tree().getChildren();
  assert.equal(asks().at(-1)?.position?.line, 7);
  labelled(goal);
});

test('a pinned panel stays, and copy takes the goal', async () => {
  await run('pinGoals');
  await move(9);
  await new Promise((resolve) => {
    setTimeout(resolve, 200);
  });
  await tree().getChildren();
  assert.equal(asks().at(-1)?.position?.line, 7);
  await run('pinGoals');
  await run('copyGoal');
  await run('copyGoal', tree().shown.at(0));
  assert.deepEqual(editors.clipboard, ['⊢ 0 + n = n', '⊢ 0 + n = n']);
});

test('marks leave the file to another Rattle extension, until Rattlery is set on', async () => {
  const session = { others: ['some.rattle'], marks: new Map(), mark: (): void => undefined };
  const marks = new Marks(session as unknown as Session, extensionDir);
  await marks.draw();
  assert.deepEqual(lines('changed'), []);
  fake.settings.set('rattlery.codeSupport', 'off');
  await run('refreshView');
  await until(() => lines('changed').length === 0);
  marks.dispose();
});
