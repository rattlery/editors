import { type Editor, editors } from './editor.js';
import { Emitter } from './emitter.js';
import type { Panel, View } from './ui.js';

export * from './editor.js';
export * from './emitter.js';
export * from './testing.js';
export * from './ui.js';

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

export class MarkdownString {
  public value = '';

  public appendText(text: string): this {
    this.value += text;
    return this;
  }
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
  written: [] as string[],
  status: { text: '', tooltip: '' },
  installed: new Set<string>(),
  trust: new Emitter<undefined>(),
  taskStarted: new Emitter<unknown>(),
  taskEnded: new Emitter<unknown>(),
  typedText: new Emitter<{ document: { uri: Uri }; contentChanges: unknown[] }>(),
  changed: new Emitter<Uri>(),
  telemetry: new Emitter<boolean>(),
  progress: [] as unknown[],
  reported: [] as unknown[],
  cancel: new Emitter<undefined>(),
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

export const QuickPickItemKind = { Separator: -1 } as const;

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
  activeTextEditor: undefined as Editor | undefined,
  get visibleTextEditors(): Editor[] {
    return editors.visible;
  },
  createTextEditorDecorationType: ({ gutterIconPath }: { gutterIconPath: string }) => ({
    ...nothing,
    key: gutterIconPath.replace(/^.*[\\/]|\.svg$/gu, ''),
  }),
  onDidChangeTextEditorSelection: editors.moved.event,
  onDidChangeVisibleTextEditors: editors.shown.event,
  createOutputChannel: () => ({
    ...nothing,
    append: () => undefined,
    appendLine: (line: string) => fake.written.push(line),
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
  onDidChangeActiveTextEditor: editors.activated.event,
  createTreeView: (id: string, { treeDataProvider }: { treeDataProvider: unknown }) => {
    const view = { ...nothing, provider: treeDataProvider };
    fake.views.set(id, view);
    return view;
  },
  createWebviewPanel: (type: string, title: string, column: number, options: unknown) => {
    const panel = {
      ...nothing,
      type,
      column,
      title,
      options,
      webview: { html: '' },
      revealed: 0,
      reveal: () => {
        panel.revealed += 1;
      },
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
  showOpenDialog: ask,
  showInformationMessage: ask,
  showWarningMessage: ask,
  showErrorMessage: ask,
  withProgress: async (options: unknown, run: (progress: unknown, token: unknown) => unknown) => {
    fake.progress.push(options);
    const token = { isCancellationRequested: false, onCancellationRequested: fake.cancel.event };
    const subscription = fake.cancel.event(() => {
      token.isCancellationRequested = true;
    });
    try {
      const progress = { report: (value: unknown): number => fake.reported.push(value) };
      return await run(progress, token);
    } finally {
      subscription.dispose();
    }
  },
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
  taskExecutions: [] as { task: { definition: object }; terminate: () => void }[],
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
  clipboard: {
    writeText: async (text: string) => Promise.resolve(editors.clipboard.push(text)),
  },
  isTelemetryEnabled: true,
  onDidChangeTelemetryEnabled: fake.telemetry.event,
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
    public readonly problemMatchers?: string,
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
