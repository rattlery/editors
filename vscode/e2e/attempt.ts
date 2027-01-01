import assert from 'node:assert/strict';
import * as vscode from 'vscode';

// A real check builds the proofs, which takes minutes.
export const patience = 6000;

// A server without the command fails at once, without the wait for its answers.
export const need = async (...names: readonly string[]): Promise<void> => {
  const commands = await vscode.commands.getCommands(true);
  assert.deepEqual(
    names.filter((name) => !commands.includes(`rattlery.server.${name}`)),
    [],
    'commands the server does not offer',
  );
};

export const passes = async (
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
