import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as vscode from 'vscode';

// Badly laid out, formatted and broken files, from rtly's own tests.
const sample = (name: string): string =>
  readFileSync(path.join(process.env['RATTLERY_FORMATS'] ?? '', name), 'utf8');

const replaced = async (document: vscode.TextDocument, text: string): Promise<void> => {
  const edit = new vscode.WorkspaceEdit();
  const all = new vscode.Range(0, 0, document.lineCount, 0);
  edit.replace(document.uri, document.validateRange(all), text);
  await vscode.workspace.applyEdit(edit);
};

const formatted = async (document: vscode.TextDocument): Promise<string> => {
  const edits = await vscode.commands.executeCommand<vscode.TextEdit[] | undefined>(
    'vscode.executeFormatDocumentProvider',
    document.uri,
    { tabSize: 4, insertSpaces: true },
  );
  const edit = new vscode.WorkspaceEdit();
  edit.set(document.uri, edits ?? []);
  await vscode.workspace.applyEdit(edit);
  return document.getText();
};

export const formatting = async (document: vscode.TextDocument): Promise<void> => {
  try {
    await replaced(document, sample('messy.rt'));
    assert.equal(await formatted(document), sample('messy.formatted.rt'));
    await replaced(document, sample('broken.rt'));
    assert.equal(await formatted(document), sample('broken.rt'));
  } finally {
    await vscode.commands.executeCommand('workbench.action.files.revert');
  }
};
