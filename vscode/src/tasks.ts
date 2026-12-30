import * as vscode from 'vscode';
import { canProve } from './proofs';
import { environment, quiet, type Session } from './session';

export const taskType = 'rtly';

const jobs = ['check', 'test', 'build', 'run'] as const;

export type Job = (typeof jobs)[number];

const titles: Readonly<Record<Job, string>> = {
  check: 'Check proofs',
  test: 'Run tests',
  build: 'Build',
  run: 'Run',
};

const groups: Readonly<Partial<Record<Job, vscode.TaskGroup>>> = {
  check: vscode.TaskGroup.Build,
  test: vscode.TaskGroup.Test,
  build: vscode.TaskGroup.Build,
};

const argsFor = (job: Job, target: string): string[] => {
  if (target === '') {
    return [job];
  }
  return job === 'check' || job === 'test'
    ? [job, '--', target]
    : [job, '--bin', target.slice(target.lastIndexOf(':') + 1)];
};

export interface Wanted {
  readonly job: Job;
  readonly target?: string;
  readonly cwd?: string;
}

export const makeTask = (
  session: Session,
  folder: vscode.WorkspaceFolder,
  { job, target = '', cwd = folder.uri.fsPath }: Wanted,
): vscode.Task | undefined => {
  if (session.rtly === undefined || !canProve(process.platform, process.arch)) {
    return undefined;
  }
  const task = new vscode.Task(
    { type: taskType, command: job, ...(target !== '' && { target }) },
    folder,
    titles[job],
    taskType,
    new vscode.ProcessExecution(session.rtly.path, argsFor(job, target), {
      cwd,
      env: environment(),
    }),
    '$rtly',
  );
  const group = groups[job];
  if (group !== undefined) {
    task.group = group;
  }
  task.presentationOptions = { reveal: vscode.TaskRevealKind.Always };
  return task;
};

export const provider = (session: Session): vscode.TaskProvider => ({
  provideTasks: (): vscode.Task[] =>
    (vscode.workspace.workspaceFolders ?? []).flatMap((folder) =>
      jobs.flatMap((job) => makeTask(session, folder, { job }) ?? []),
    ),
  resolveTask: (task): vscode.Task | undefined => {
    const job = jobs.find((one) => one === task.definition['command']);
    const { scope } = task;
    if (job === undefined || typeof scope !== 'object') {
      return undefined;
    }
    const target: unknown = task.definition['target'];
    const made = makeTask(session, scope, {
      job,
      ...(typeof target === 'string' && { target }),
    });
    if (made !== undefined) {
      made.definition = task.definition;
    }
    return made;
  },
});

export const stopCheck = (): void => {
  for (const execution of vscode.tasks.taskExecutions) {
    const { definition } = execution.task;
    if (definition.type === taskType && definition['command'] === 'check') {
      execution.terminate();
    }
  }
};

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
    const terminal = vscode.window.createTerminal({ name: 'rtly', env: quiet() });
    terminal.show();
    terminal.sendText('rtly init --ci', false);
  } else if (picked?.url !== undefined) {
    await vscode.env.openExternal(vscode.Uri.parse(picked.url));
  }
};
