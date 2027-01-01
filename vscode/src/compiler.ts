import * as vscode from 'vscode';
import { plain } from './plain';
import { canProve } from './proofs';

const button = 'Install compiler';

// The command's name is all a reply and the language server's own lines have in common.
export const needsCompiler = (message: string): boolean =>
  message.includes('rtly toolchain install');

export const sayError = async (message: string): Promise<void> => {
  const offered =
    needsCompiler(message) &&
    canProve(process.platform, process.arch) &&
    vscode.workspace.isTrusted;
  const picked = await vscode.window.showErrorMessage(plain(message), ...(offered ? [button] : []));
  if (picked === button) {
    await vscode.commands.executeCommand('rattlery.installToolchain', true);
  }
};
