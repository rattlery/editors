import assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { need, patience, passes } from './attempt';
import { open, serving, until } from './wait';

// As rtly prints its report of a check.
type Report = Readonly<Record<string, unknown>>;

const listed = (report: Report, name: string): readonly Report[] =>
  (report[name] as readonly Report[] | null) ?? [];

const checked = async (document: vscode.TextDocument): Promise<Report> => {
  await need('check');
  const report = await vscode.commands.executeCommand<Report>('rattlery.server.check', {
    folder: document.uri.toString(),
  });
  process.stdout.write(`${JSON.stringify(report)}\n`);
  return report;
};

const openGoals = (uri: vscode.Uri): readonly string[] =>
  vscode.languages
    .getDiagnostics(uri)
    .map(({ message }) => message)
    .filter((message) => message.startsWith('open goal'));

const proved = async (document: vscode.TextDocument): Promise<void> => {
  const report = await checked(document);
  assert.equal(report['Complete'], true);
  assert.deepEqual([listed(report, 'Goals'), listed(report, 'Errors')], [[], []]);
  assert.deepEqual(openGoals(document.uri), []);
};

const atSum = (document: vscode.TextDocument): void => {
  const editor = vscode.window.activeTextEditor;
  assert.ok(editor);
  const at = document.positionAt(document.getText().indexOf('x + x\n}'));
  editor.selection = new vscode.Selection(at, at);
};

const shown = async (document: vscode.TextDocument, statement: string): Promise<void> => {
  atSum(document);
  await vscode.env.clipboard.writeText('');
  await vscode.commands.executeCommand('rattlery.showGoals');
  await until(
    'the goal in the goals view',
    async () => {
      await vscode.commands.executeCommand('rattlery.copyGoal');
      return (await vscode.env.clipboard.readText()).includes(statement);
    },
    patience,
  );
};

const refused = async (document: vscode.TextDocument): Promise<void> => {
  const report = await checked(document);
  assert.equal(report['Complete'], false);
  const [first] = listed(report, 'Goals');
  assert.ok(first, 'no goal');
  assert.match(String(first['Function']), /double/u);
  await until('the open goal on the file', () => openGoals(document.uri).length > 0);
  await shown(document, String(first['Statement']));
};

// The folder holds two cargo rattle projects, one that proves and one that does not.
export const cargo = async (folder: vscode.WorkspaceFolder): Promise<void> => {
  const first = await open(folder, 'proved/src/lib.rt');
  await serving();
  const ok = await passes('cargo proved', proved, first);
  const second = await open(folder, 'refused/src/lib.rt');
  assert.deepEqual([ok, await passes('cargo refused', refused, second)], [true, true]);
};
