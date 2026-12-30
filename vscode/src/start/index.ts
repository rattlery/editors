import path from 'node:path';
import * as vscode from 'vscode';
import type { Part } from '../parts';
import { canProve } from '../proofs';
import { type Session, environment } from '../session';
import { reopenElsewhere } from './reopen';

interface Line {
  readonly text: string;
  readonly run: boolean;
}

// The bundled rtly is on no PATH, so the terminal gets its folder first.
const type = async (session: Session, { text, run }: Line): Promise<void> => {
  const { rtly, notice } = session;
  if (rtly === undefined) {
    await vscode.window.showWarningMessage(notice ?? 'rtly is not running.');
    return;
  }
  const terminal = vscode.window.createTerminal({
    name: 'rtly',
    env: {
      ...environment(),
      PATH: [path.dirname(rtly.path), process.env['PATH'] ?? ''].join(path.delimiter),
    },
  });
  terminal.show();
  terminal.sendText(text, run);
};

const installToolchain = async (session: Session): Promise<void> => {
  if (canProve(process.platform, process.arch)) {
    await type(session, { text: 'rtly toolchain install', run: false });
    return;
  }
  const reopen = 'Reopen elsewhere';
  const picked = await vscode.window.showInformationMessage(
    'The Rattle compiler runs on x86-64 Linux only. Open your folder in WSL, a container or over SSH first.',
    reopen,
  );
  if (picked === reopen) {
    await reopenElsewhere();
  }
};

const start = (context: vscode.ExtensionContext, session: Session): void => {
  const commands: Readonly<Record<string, () => unknown>> = {
    openGuide: async () =>
      vscode.commands.executeCommand(
        'workbench.action.openWalkthrough',
        `${context.extension.id}#start`,
      ),
    newProject: async () => type(session, { text: 'rtly new ', run: false }),
    runDoctor: async () => type(session, { text: 'rtly doctor', run: true }),
    installToolchain: async () => installToolchain(session),
    reopenElsewhere,
  };
  context.subscriptions.push(
    ...Object.entries(commands).map(([name, run]) =>
      vscode.commands.registerCommand(`rattlery.${name}`, run),
    ),
  );
};

export const part: Part = { start };
