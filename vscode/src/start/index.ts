import * as vscode from 'vscode';
import type { Part } from '../parts';
import type { Session } from '../session';
import { projectCommands } from './project';
import { reopenElsewhere } from './reopen';

const start = (context: vscode.ExtensionContext, session: Session): void => {
  const commands: Readonly<Record<string, (argument?: unknown) => unknown>> = {
    openGuide: async () =>
      vscode.commands.executeCommand(
        'workbench.action.openWalkthrough',
        `${context.extension.id}#start`,
      ),
    reopenElsewhere,
    ...Object.fromEntries(
      Object.entries(projectCommands).map(([name, run]) => [
        name,
        async (argument?: unknown): Promise<void> => run(session, argument),
      ]),
    ),
  };
  context.subscriptions.push(
    ...Object.entries(commands).map(([name, run]) =>
      vscode.commands.registerCommand(`rattlery.${name}`, run),
    ),
  );
};

export const part: Part = { start };
