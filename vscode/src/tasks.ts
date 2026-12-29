import * as vscode from 'vscode';
import { canProve } from './proofs';
import { environment, type Session } from './session';

export const taskType = 'rtly';

export type Job = 'check' | 'test';

const jobs: readonly Job[] = ['check', 'test'];

export const makeTask = (
  session: Session,
  folder: vscode.WorkspaceFolder,
  job: Job,
): vscode.Task | undefined => {
  if (session.rtly === undefined || !canProve(process.platform, process.arch)) {
    return undefined;
  }
  const task = new vscode.Task(
    { type: taskType, command: job },
    folder,
    job === 'check' ? 'Check proofs' : 'Run tests',
    taskType,
    new vscode.ProcessExecution(session.rtly.path, [job], {
      cwd: folder.uri.fsPath,
      env: environment(),
    }),
  );
  task.group = job === 'check' ? vscode.TaskGroup.Build : vscode.TaskGroup.Test;
  task.presentationOptions = { reveal: vscode.TaskRevealKind.Always };
  return task;
};

export const provider = (session: Session): vscode.TaskProvider => ({
  provideTasks: (): vscode.Task[] =>
    (vscode.workspace.workspaceFolders ?? []).flatMap((folder) =>
      jobs.flatMap((job) => makeTask(session, folder, job) ?? []),
    ),
  resolveTask: (task): vscode.Task | undefined => {
    const job = jobs.find((one) => one === task.definition['command']);
    const { scope } = task;
    if (job === undefined || typeof scope !== 'object') {
      return undefined;
    }
    const made = makeTask(session, scope, job);
    if (made !== undefined) {
      made.definition = task.definition;
    }
    return made;
  },
});

export const waysOn = async (): Promise<void> => {
  const ci = 'Let your CI prove it';
  const picked = await vscode.window.showQuickPick(
    [
      {
        label: 'Open in WSL',
        url: 'https://code.visualstudio.com/docs/remote/wsl',
      },
      {
        label: 'Connect with Remote - SSH',
        url: 'https://code.visualstudio.com/docs/remote/ssh',
      },
      { label: ci, detail: 'Types "rtly init --ci" into a terminal. You press Enter.' },
    ],
    { title: 'Proofs run on x86-64 Linux only. Ways on:' },
  );
  if (picked?.label === ci) {
    const terminal = vscode.window.createTerminal('rtly');
    terminal.show();
    terminal.sendText('rtly init --ci', false);
  } else if (picked?.url !== undefined) {
    await vscode.env.openExternal(vscode.Uri.parse(picked.url));
  }
};
