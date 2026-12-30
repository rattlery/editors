type Listener<T> = (event: T) => unknown;

export class Emitter<T> {
  private readonly listeners = new Set<Listener<T>>();

  public readonly event = (listener: Listener<T>): { dispose: () => void } => {
    this.listeners.add(listener);
    return {
      dispose: (): void => {
        this.listeners.delete(listener);
      },
    };
  };

  public async fire(event: T): Promise<void> {
    for (const listener of this.listeners) {
      await listener(event);
    }
  }
}

export class EventEmitter<T> extends Emitter<T> {}

export class Uri {
  public readonly scheme: string;
  public readonly fsPath: string;

  private constructor(scheme: string, fsPath: string) {
    this.scheme = scheme;
    this.fsPath = fsPath;
  }

  public static file(fsPath: string): Uri {
    return new Uri('file', fsPath);
  }

  public static parse(text: string): Uri {
    const colon = text.indexOf(':');
    return new Uri(text.slice(0, colon), text.slice(colon + 1).replace(/^\/\//u, ''));
  }

  public toString(): string {
    return `${this.scheme}://${this.fsPath}`;
  }
}

export interface Folder {
  readonly uri: Uri;
  readonly name: string;
}

export class ThemeIcon {
  public constructor(public readonly id: string) {}
}

export class ThemeColor {
  public constructor(public readonly id: string) {}
}

export class Position {
  public constructor(
    public readonly line: number,
    public readonly character: number,
  ) {}
}

export class Range {
  public readonly start: Position;
  public readonly end: Position;

  public constructor(line: number, character: number, endLine: number, endCharacter: number) {
    this.start = new Position(line, character);
    this.end = new Position(endLine, endCharacter);
  }
}

export class Selection {
  public readonly active: Position;

  public constructor(
    public readonly anchor: Position,
    active: Position,
  ) {
    this.active = active;
  }
}

export class FileDecoration {
  public constructor(
    public readonly badge: string,
    public readonly tooltip: string,
    public readonly color: ThemeColor,
  ) {}
}

export class TreeItem {
  public description: string | undefined;
  public tooltip: string | undefined;
  public iconPath: ThemeIcon | undefined;
  public command: { command: string; arguments: unknown[] } | undefined;

  public constructor(
    public readonly label: string,
    public readonly collapsibleState: number,
  ) {}
}

export const TreeItemCollapsibleState = { None: 0, Collapsed: 1 };
export const ViewColumn = { Active: -1 };
export const TextEditorRevealType = { InCenterIfOutsideViewport: 2 };

export interface Panel {
  title: string;
  readonly options: unknown;
  readonly webview: { html: string };
}

export interface View {
  message?: string;
  readonly provider: unknown;
}

interface Provider {
  onDidChangeMcpServerDefinitions: unknown;
  provideMcpServerDefinitions: () => Promise<object[]>;
}

export const fake = {
  views: new Map<string, View>(),
  panels: [] as Panel[],
  decorators: [] as { provideFileDecoration: (uri: Uri) => unknown }[],
  diagnostics: new Map<string, unknown[]>(),
  diagnosed: new Emitter<{ uris: Uri[] }>(),
  flashed: [] as string[],
  settings: new Map<string, unknown>(),
  answers: [] as unknown[],
  asked: [] as unknown[][],
  commands: new Map<string, (...args: unknown[]) => unknown>(),
  ran: [] as unknown[][],
  tasks: [] as Task[],
  typed: [] as [string, boolean][],
  terminals: [] as unknown[],
  updated: [] as unknown[][],
  others: [] as object[],
  known: [] as string[],
  providers: new Map<string, Provider>(),
  openedDocument: new Emitter<{ languageId: string }>(),
  opened: [] as string[],
  status: { text: '', tooltip: '' },
  installed: new Set<string>(),
  trust: new Emitter<undefined>(),
  taskStarted: new Emitter<unknown>(),
  taskEnded: new Emitter<unknown>(),
  typedText: new Emitter<{ document: { uri: Uri }; contentChanges: unknown[] }>(),
  changed: new Emitter<Uri>(),
  configured: new Emitter<{ affectsConfiguration: (key: string) => boolean }>(),
};

const ask = async (...args: unknown[]): Promise<unknown> => {
  fake.asked.push(args);
  const answer = fake.answers.shift();
  return Promise.resolve(
    typeof answer === 'function' ? (answer as (a: unknown) => unknown)(args[0]) : answer,
  );
};

const nothing = { dispose: (): void => undefined };
const never = (): typeof nothing => nothing;

export const workspace = {
  isTrusted: true,
  workspaceFolders: [] as Folder[],
  textDocuments: [] as { languageId: string }[],
  getConfiguration: (section: string) => ({
    get: <T>(key: string, fallback: T): T =>
      (fake.settings.get(`${section}.${key}`) as T | undefined) ?? fallback,
    update: async (key: string, value: unknown, target: number) => {
      fake.settings.set(`${section}.${key}`, value);
      return Promise.resolve(fake.updated.push([`${section}.${key}`, value, target]));
    },
  }),
  onDidOpenTextDocument: fake.openedDocument.event,
  getWorkspaceFolder: (uri: Uri): Folder | undefined =>
    workspace.workspaceFolders.find((folder) => uri.fsPath.startsWith(folder.uri.fsPath)),
  onDidGrantWorkspaceTrust: fake.trust.event,
  onDidChangeTextDocument: fake.typedText.event,
  onDidChangeConfiguration: fake.configured.event,
  createFileSystemWatcher: () => ({
    ...nothing,
    onDidChange: fake.changed.event,
    onDidCreate: never,
    onDidDelete: never,
  }),
};

export const window = {
  activeTextEditor: undefined as { document: { uri: Uri } } | undefined,
  createOutputChannel: () => ({
    ...nothing,
    append: () => undefined,
    appendLine: () => undefined,
    show: () => undefined,
  }),
  createStatusBarItem: () =>
    Object.assign(fake.status, { ...nothing, command: '', show: () => undefined }),
  createTerminal: (options: unknown) => {
    fake.terminals.push(options);
    return {
      show: () => undefined,
      sendText: (text: string, run: boolean) => fake.typed.push([text, run]),
    };
  },
  onDidChangeActiveTextEditor: never,
  createTreeView: (id: string, { treeDataProvider }: { treeDataProvider: unknown }) => {
    const view = { ...nothing, provider: treeDataProvider };
    fake.views.set(id, view);
    return view;
  },
  createWebviewPanel: (_type: string, title: string, _column: number, options: unknown) => {
    const panel = {
      ...nothing,
      title,
      options,
      webview: { html: '' },
      reveal: () => undefined,
      onDidDispose: never,
    };
    fake.panels.push(panel);
    return panel;
  },
  registerFileDecorationProvider: (provider: (typeof fake.decorators)[number]) => {
    fake.decorators.push(provider);
    return nothing;
  },
  setStatusBarMessage: (text: string) => fake.flashed.push(text),
  showInputBox: ask,
  showQuickPick: ask,
  showWorkspaceFolderPick: ask,
  showInformationMessage: ask,
  showWarningMessage: ask,
  showErrorMessage: ask,
  withProgress: (_options: unknown, run: (progress: unknown, token: unknown) => unknown) =>
    run(undefined, { isCancellationRequested: false, onCancellationRequested: never }),
};

export const commands = {
  getCommands: async () => Promise.resolve(fake.known),
  registerCommand: (id: string, run: (...args: unknown[]) => unknown) => {
    fake.commands.set(id, run);
    return nothing;
  },
  executeCommand: async (id: string, ...args: unknown[]): Promise<unknown> => {
    fake.ran.push([id, ...args]);
    return Promise.resolve(fake.commands.get(id)?.(...args));
  },
};

export const tasks = {
  registerTaskProvider: never,
  onDidStartTaskProcess: fake.taskStarted.event,
  onDidEndTaskProcess: fake.taskEnded.event,
  executeTask: async (task: Task) => Promise.resolve(fake.tasks.push(task)),
};

export const languages = {
  getDiagnostics: (uri: Uri): unknown[] => fake.diagnostics.get(uri.toString()) ?? [],
  onDidChangeDiagnostics: fake.diagnosed.event,
};

export const env = {
  openExternal: async (uri: Uri) => Promise.resolve(fake.opened.push(uri.toString())),
};

export const extensions = {
  all: fake.others,
  getExtension: (id: string): object | undefined => (fake.installed.has(id) ? {} : undefined),
};

export class ProcessExecution {
  public constructor(
    public readonly process: string,
    public readonly args: string[],
    public readonly options: { cwd: string; env: Record<string, string> },
  ) {}
}

export class Task {
  public group: unknown;
  public presentationOptions: unknown;

  public constructor(
    public definition: { type: string; command: string },
    public readonly scope: Folder,
    public readonly name: string,
    public readonly source: string,
    public readonly execution: ProcessExecution,
  ) {}
}

export const lm = {
  registerMcpServerDefinitionProvider: (id: string, provider: Provider) => {
    fake.providers.set(id, provider);
    return nothing;
  },
};

export class McpStdioServerDefinition {
  public constructor(
    public readonly label: string,
    public readonly command: string,
    public readonly args: string[],
    public readonly variables: Record<string, string>,
    public readonly version: string,
  ) {}
}

export const ConfigurationTarget = { Global: 1, Workspace: 2 };
export const TaskGroup = { Build: 'build', Test: 'test' };
export const TaskRevealKind = { Always: 1 };
export const ProgressLocation = { Notification: 15 };
export const StatusBarAlignment = { Left: 1 };
