import * as vscode from 'vscode';
import { canProve } from './proofs';

const button = 'Install compiler';

// Rtly puts `compiler` in a reply, but the language server's own lines only name the command.
export const needsCompiler = (message: string, compiler?: unknown): boolean =>
  compiler !== undefined || message.includes('rtly toolchain install');

export const sayError = async (message: string, compiler?: unknown): Promise<void> => {
  const offered =
    needsCompiler(message, compiler) &&
    canProve(process.platform, process.arch) &&
    vscode.workspace.isTrusted;
  const picked = await vscode.window.showErrorMessage(message, ...(offered ? [button] : []));
  if (picked === button) {
    await vscode.commands.executeCommand('rattlery.installToolchain', true);
  }
};
