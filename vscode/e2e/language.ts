import assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { sent, until } from './wait';

const at = (document: vscode.TextDocument, text: string): vscode.Position =>
  document.positionAt(document.getText().indexOf(text));

const provided = async <T>(command: string, ...args: unknown[]): Promise<T> =>
  vscode.commands.executeCommand<T>(command, ...args);

const hover = async (document: vscode.TextDocument): Promise<void> => {
  const hovers = await provided<vscode.Hover[]>(
    'vscode.executeHoverProvider',
    document.uri,
    at(document, 'clamp'),
  );
  const said = hovers.flatMap((one) =>
    one.contents.map((part) => (part instanceof vscode.MarkdownString ? part.value : '')),
  );
  assert.match(said.join('\n'), /requires/u);
};

const completion = async (document: vscode.TextDocument): Promise<void> => {
  const { items } = await provided<vscode.CompletionList>(
    'vscode.executeCompletionItemProvider',
    document.uri,
    at(document, 'clamp(12'),
  );
  assert.ok(items.some((item) => item.label === 'triangle'));
};

const outline = async (document: vscode.TextDocument): Promise<void> => {
  const symbols = await provided<vscode.DocumentSymbol[]>(
    'vscode.executeDocumentSymbolProvider',
    document.uri,
  );
  assert.ok(symbols.some((symbol) => symbol.name === 'clamp'));
  const folds = await provided<vscode.FoldingRange[]>(
    'vscode.executeFoldingRangeProvider',
    document.uri,
  );
  const contract = at(document, 'pub fn clamp').line;
  assert.ok(folds.some((fold) => fold.start === contract));
};

const lenses = async (document: vscode.TextDocument): Promise<void> => {
  const found = await provided<vscode.CodeLens[]>(
    'vscode.executeCodeLensProvider',
    document.uri,
    Number.MAX_SAFE_INTEGER,
  );
  assert.equal(found.filter((lens) => lens.command?.title === 'Test').length, 2);
};

const hints = async (document: vscode.TextDocument): Promise<void> => {
  const found = await provided<vscode.InlayHint[]>(
    'vscode.executeInlayHintProvider',
    document.uri,
    new vscode.Range(new vscode.Position(0, 0), document.positionAt(document.getText().length)),
  );
  assert.ok(found.some((hint) => hint.label === 'limit:'));
};

// The client formats through the server, which alone knows how.
const format = async (document: vscode.TextDocument): Promise<void> => {
  const edits = await provided<vscode.TextEdit[]>(
    'vscode.executeFormatDocumentProvider',
    document.uri,
    { tabSize: 2, insertSpaces: true },
  );
  assert.deepEqual(
    edits.map((one) => one.newText),
    ['// formatted\n'],
  );
  await sent('textDocument/formatting');
};

export const language = async (document: vscode.TextDocument): Promise<void> => {
  assert.equal(document.languageId, 'rattle');
  await until('the diagnostics', () => vscode.languages.getDiagnostics(document.uri).length === 2);
  await hover(document);
  await completion(document);
  await outline(document);
  await lenses(document);
  await hints(document);
  await format(document);
};
