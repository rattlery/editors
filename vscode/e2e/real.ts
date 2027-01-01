import assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { open, serving, until } from './wait';

// A real check builds the proofs, which takes minutes.
const patience = 6000;

const lensesOf = async (uri: vscode.Uri): Promise<readonly vscode.Command[]> => {
  const lenses = await vscode.commands.executeCommand<vscode.CodeLens[]>(
    'vscode.executeCodeLensProvider',
    uri,
  );
  return lenses.flatMap((lens) => lens.command ?? []);
};

const lens = async (
  uri: vscode.Uri,
  id: string,
  line: number,
): Promise<readonly unknown[] | undefined> => {
  let found: vscode.Command | undefined;
  await until(
    `the lens of ${id}`,
    async () => {
      const lenses = await lensesOf(uri);
      found = lenses.find(
        (one) => one.command === id && JSON.stringify(one.arguments).includes(String(line)),
      );
      return found !== undefined;
    },
    patience,
  );
  return found?.arguments;
};

const lineOf = (document: vscode.TextDocument, text: string): number =>
  document.positionAt(document.getText().indexOf(text)).line;

// A server without the command fails at once, without the wait for its answers.
const need = async (...names: readonly string[]): Promise<void> => {
  const commands = await vscode.commands.getCommands(true);
  assert.deepEqual(
    names.filter((name) => !commands.includes(`rattlery.server.${name}`)),
    [],
    'commands the server does not offer',
  );
};

const oneFunction = async (document: vscode.TextDocument): Promise<void> => {
  await need('checkFunction');
  const line = lineOf(document, 'pub fn brighter') + 1;
  const reply = await vscode.commands.executeCommand<
    { readonly function: string; readonly errors: number } | undefined
  >('rattlery.server.checkFunction', {
    folder: document.uri.toString(),
    query: '',
    limit: line,
  });
  assert.match(reply?.function ?? '', /brighter/u);
  assert.equal(reply?.errors, 0);
};

const contractPage = (): boolean =>
  vscode.window.tabGroups.all
    .flatMap((group) => group.tabs)
    .some(
      ({ input }) =>
        input instanceof vscode.TabInputWebview && input.viewType.includes('rattlery.contract'),
    );

const contracts = async (document: vscode.TextDocument): Promise<void> => {
  await need('contractGaps', 'tryContract');
  const given: readonly unknown[] =
    (await lens(
      document.uri,
      'rattlery.server.contractGaps',
      lineOf(document, 'pub fn lighten'),
    )) ?? [];
  const [args] = given;
  assert.ok(typeof args === 'object' && args !== null, 'no lens above lighten');
  await vscode.commands.executeCommand('rattlery.server.contractGaps', args);
  await until('the contract page', contractPage, patience);
  const page = await vscode.commands.executeCommand<
    { readonly title: string; readonly params?: readonly unknown[] } | undefined
  >('rattlery.server.tryContract', { ...args, inputs: ['1', '2'], draw: true });
  assert.equal(page?.params?.length, 2);
};

const typing = async (document: vscode.TextDocument): Promise<void> => {
  // Only a server with this command is told to check while typing.
  await need('checkFunction');
  const errors = (): number =>
    vscode.languages
      .getDiagnostics(document.uri)
      .filter((one) => one.severity === vscode.DiagnosticSeverity.Error).length;
  const edit = new vscode.WorkspaceEdit();
  edit.insert(
    document.uri,
    document.positionAt(document.getText().length),
    '\npub fn broken() -> u8 {\n    true\n}\n',
  );
  await vscode.workspace.applyEdit(edit);
  try {
    await until('a compiler error without a save', () => errors() > 0, patience);
  } finally {
    await vscode.commands.executeCommand('workbench.action.files.revert');
  }
};

const passes = async (
  name: string,
  attempt: (document: vscode.TextDocument) => Promise<void>,
  document: vscode.TextDocument,
): Promise<boolean> => {
  try {
    await attempt(document);
    process.stdout.write(`real ${name}: passed\n`);
    return true;
  } catch (error) {
    process.stdout.write(`real ${name}: ${String(error)}\n`);
    return false;
  }
};

// Every feature is tried, so that one run names all that fail.
export const real = async (folder: vscode.WorkspaceFolder): Promise<void> => {
  const document = await open(folder, 'src/lib.rt');
  await serving();
  const failed: string[] = [];
  const attempts = { oneFunction, contracts, typing };
  for (const [name, attempt] of Object.entries(attempts)) {
    if (!(await passes(name, attempt, document))) {
      failed.push(name);
    }
  }
  assert.deepEqual(failed, []);
};
