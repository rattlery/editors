import * as vscode from 'vscode';
import { showOutdated, whyHere } from './reading';
import { checkFunctionCommand, settingsSection } from './contract';
import { showMenu } from './menu';
import { Packages, projectFolder } from './packages';
import { parts as features } from './parts';
import { canProve } from './proofs';
import { Session } from './session';
import { Status } from './status';
import { type Job, makeTask, provider, stopCheck, taskType, type Wanted, waysOn } from './tasks';

let session: Session | undefined;

const untrusted = 'Trust this folder to use Rattlery. Until then you get colours only.';

const openFolder = async (): Promise<vscode.WorkspaceFolder | undefined> => {
  const uri = await projectFolder();
  return uri === undefined ? undefined : vscode.workspace.getWorkspaceFolder(vscode.Uri.parse(uri));
};

const launch = async (
  running: Session,
  folder: vscode.WorkspaceFolder,
  wanted: Wanted,
): Promise<void> => {
  const task = makeTask(running, folder, wanted);
  if (task === undefined) {
    await vscode.window.showWarningMessage(running.notice ?? 'rtly is not running.');
    return;
  }
  await vscode.tasks.executeTask(task);
};

// What a code lens of the server hands over: the project's folder and one of its targets.
interface Aimed {
  readonly folder: string;
  readonly target: string;
}

const isAimed = (value: unknown): value is Aimed =>
  typeof value === 'object' && value !== null && 'folder' in value && 'target' in value;

const job = async (running: Session, wanted: Job, aimed?: unknown): Promise<void> => {
  if (!canProve(process.platform, process.arch)) {
    await waysOn();
    return;
  }
  const project = isAimed(aimed) ? vscode.Uri.parse(aimed.folder) : undefined;
  const folder = (project && vscode.workspace.getWorkspaceFolder(project)) ?? (await openFolder());
  if (folder !== undefined) {
    await launch(running, folder, {
      job: wanted,
      ...(isAimed(aimed) && { target: aimed.target }),
      ...(project && { cwd: project.fsPath }),
    });
  }
};

// Says whether the server has the command and was asked to run it.
const onServer = async (running: Session, name: 'check' | 'stopCheck'): Promise<boolean> => {
  const id = `rattlery.server.${name}`;
  const offered = running.server?.initializeResult?.capabilities.executeCommandProvider;
  const folder = offered?.commands.includes(id) === true ? await projectFolder() : undefined;
  if (folder === undefined) {
    return false;
  }
  await vscode.commands.executeCommand(id, { folder });
  return true;
};

// On demand nothing else fills the goals, so the server checks instead of a terminal.
const checkProofs = async (running: Session): Promise<void> => {
  const byServer =
    vscode.workspace.getConfiguration(settingsSection).get('check.on') === 'demand' &&
    canProve(process.platform, process.arch);
  if (!(byServer && (await onServer(running, 'check')))) {
    await job(running, 'check');
  }
};

// The server takes the function around the line and says the answer itself.
const checkFunction = async (running: Session): Promise<void> => {
  const editor = vscode.window.activeTextEditor;
  if (editor?.document.languageId === 'rattle' && running.offers(checkFunctionCommand)) {
    await vscode.commands.executeCommand(checkFunctionCommand, {
      folder: editor.document.uri.toString(),
      query: '',
      limit: editor.selection.active.line + 1,
    });
  }
};

type Command = (argument?: unknown) => Promise<void> | void;

interface Parts {
  readonly running: Session;
  readonly packages: Packages;
  readonly restart: () => Promise<void>;
  readonly output: vscode.LogOutputChannel;
}

const packageCommands = (packages: Packages): Readonly<Record<string, Command>> => ({
  addPackage: async () => packages.add(),
  removePackage: async () => packages.remove(),
  updatePackages: async () => packages.update(),
  search: async () => packages.search(),
  searchContracts: async () => packages.searchContracts(),
  audit: async () => packages.plain('audit'),
  fetch: async () => packages.plain('fetch'),
  verify: async () => packages.plain('verify'),
});

const commandsFor = ({
  running,
  packages,
  restart,
  output,
}: Parts): Readonly<Record<string, Command>> => ({
  ...packageCommands(packages),
  whyHere: async () => whyHere(running),
  showOutdated: async () => showOutdated(running),
  showMenu: async () => showMenu(running),
  checkProofs: async () => checkProofs(running),
  checkFunction: async () => checkFunction(running),
  runTests: async (aimed) => job(running, 'test', aimed),
  build: async (aimed) => job(running, 'build', aimed),
  stopCheck: async (): Promise<void> => {
    stopCheck();
    await onServer(running, 'stopCheck');
  },
  run: async (aimed) => job(running, 'run', aimed),
  restartServer: restart,
  showOutput: (): void => {
    output.show();
  },
});

const register = ([name, run]: readonly [string, Command]): vscode.Disposable =>
  vscode.commands.registerCommand(`rattlery.${name}`, async (argument?: unknown) => {
    if (!vscode.workspace.isTrusted) {
      await vscode.window.showInformationMessage(untrusted);
      return;
    }
    await run(argument);
  });

const isManifest = (
  value: unknown,
): value is { readonly contributes: { readonly commands: readonly { command: string }[] } } =>
  typeof value === 'object' && value !== null && 'contributes' in value;

// Features register their commands on trust, so until then each of them answers with the reason.
const holdBack = (
  context: vscode.ExtensionContext,
  taken: readonly string[],
): vscode.Disposable[] => {
  const manifest: unknown = context.extension.packageJSON;
  const ids = isManifest(manifest) ? manifest.contributes.commands.map((one) => one.command) : [];
  return ids
    .filter((id) => !taken.includes(id))
    .map((id) =>
      vscode.commands.registerCommand(id, async () =>
        vscode.window.showInformationMessage(untrusted),
      ),
    );
};

const onTrust = (
  context: vscode.ExtensionContext,
  parts: Parts,
  start: () => Promise<void>,
): void => {
  const taken = Object.keys(commandsFor(parts)).map((name) => `rattlery.${name}`);
  const held = holdBack(context, taken);
  context.subscriptions.push(
    ...held,
    vscode.workspace.onDidGrantWorkspaceTrust(async () => {
      for (const one of held) {
        one.dispose();
      }
      await start();
    }),
  );
};

const watchFiles = (status: Status): vscode.Disposable[] => {
  const watcher = vscode.workspace.createFileSystemWatcher('**/*');
  const moved = (uri: vscode.Uri): void => {
    status.onDisk(uri, 'moved');
  };
  return [
    watcher,
    watcher.onDidChange((uri) => {
      status.onDisk(uri, 'written');
    }),
    watcher.onDidCreate(moved),
    watcher.onDidDelete(moved),
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.contentChanges.length > 0) {
        status.edited(event.document.uri);
      }
    }),
  ];
};

const watchEditor = ({ running, restart }: Parts, status: Status): vscode.Disposable[] => [
  vscode.window.onDidChangeActiveTextEditor(() => {
    status.draw();
  }),
  vscode.tasks.onDidStartTaskProcess((event) => {
    status.started(event);
  }),
  vscode.tasks.onDidEndTaskProcess((event) => {
    status.ended(event);
  }),
  vscode.tasks.registerTaskProvider(taskType, provider(running)),
  vscode.env.onDidChangeTelemetryEnabled(async () => restart()),
  vscode.workspace.onDidChangeConfiguration(async (event) => {
    const affects = (key: string): boolean =>
      event.affectsConfiguration(`${settingsSection}.${key}`);
    if (affects('path') || affects('codeSupport')) {
      await restart();
    } else if (event.affectsConfiguration(settingsSection)) {
      await running.sendSettings();
    }
  }),
];

const warnOnce = async ({ running, output }: Parts): Promise<void> => {
  const { notice } = running;
  const show = 'Show output';
  if (notice !== undefined && (await vscode.window.showWarningMessage(notice, show)) === show) {
    output.show();
  }
};

const versionOf = ({ extension }: Partial<vscode.ExtensionContext>): string | undefined => {
  const manifest: unknown = extension?.packageJSON;
  return typeof manifest === 'object' &&
    manifest !== null &&
    'version' in manifest &&
    typeof manifest.version === 'string'
    ? manifest.version
    : undefined;
};

const partsFor = (running: Session, status: Status, output: vscode.LogOutputChannel): Parts => ({
  running,
  output,
  packages: new Packages(running, output),
  restart: async (): Promise<void> => {
    await running.restart();
    status.draw();
  },
});

export const activate = async (context: vscode.ExtensionContext): Promise<void> => {
  const output = vscode.window.createOutputChannel('Rattlery', { log: true });
  const running = new Session(context.extensionPath, output, versionOf(context));
  session = running;
  const status = new Status(running);
  const parts = partsFor(running, status, output);
  context.subscriptions.push(output, status, ...Object.entries(commandsFor(parts)).map(register));

  const start = async (): Promise<void> => {
    context.subscriptions.push(...watchFiles(status), ...watchEditor(parts, status));
    for (const feature of features) {
      feature.start(context, running);
    }
    await parts.restart();
    warnOnce(parts).catch((error: unknown) => {
      parts.output.appendLine(String(error));
    });
  };

  if (vscode.workspace.isTrusted) {
    await start();
  } else {
    onTrust(context, parts, start);
  }
};

export const deactivate = async (): Promise<void> => {
  await session?.stop();
};
