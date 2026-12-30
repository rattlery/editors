import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import * as vscode from 'vscode';
import type { Part } from './parts';
import { type Session, environment } from './session';

interface Provider {
  readonly onDidChangeMcpServerDefinitions: vscode.Event<unknown>;
  readonly provideMcpServerDefinitions: () => Promise<object[]>;
}

// The engine floor is older than the MCP API, so its types are spelled here.
type Register = (id: string, provider: Provider) => vscode.Disposable;

const isFunction = (value: unknown): value is (...args: never[]) => unknown =>
  typeof value === 'function';

const isRegister = (value: unknown): value is Register => typeof value === 'function';

const member = (of: object, name: string): unknown => Reflect.get(of, name);

const startsRtly = /"command"\s*:\s*"(?:[^"]*[\\/])?rtly(?:\.exe)?"/u;

const read = async (file: string): Promise<string> => {
  try {
    return await readFile(file, 'utf8');
  } catch {
    return '';
  }
};

// The user's mcp.json sits two folders above an extension's storage, also in a profile.
const entryFiles = (context: vscode.ExtensionContext): string[] => [
  path.join(context.globalStorageUri.fsPath, '..', '..', 'mcp.json'),
  path.join(process.env['COPILOT_HOME'] ?? path.join(homedir(), '.copilot'), 'mcp-config.json'),
  ...(vscode.workspace.workspaceFolders ?? []).map((folder) =>
    path.join(folder.uri.fsPath, '.vscode', 'mcp.json'),
  ),
];

const hasEntry = async (context: vscode.ExtensionContext): Promise<boolean> => {
  const texts = await Promise.all(entryFiles(context).map(read));
  return texts.some((text) => startsRtly.test(text));
};

const definitions = async (
  context: vscode.ExtensionContext,
  session: Session,
): Promise<object[]> => {
  const { rtly } = session;
  if (rtly === undefined || (await hasEntry(context))) {
    return [];
  }
  const definition = member(vscode, 'McpStdioServerDefinition');
  if (!isFunction(definition)) {
    return [];
  }
  const made: unknown = Reflect.construct(definition, [
    'rtly',
    rtly.path,
    ['mcp'],
    environment(),
    rtly.version,
  ]);
  return typeof made === 'object' && made !== null ? [made] : [];
};

const start = (context: vscode.ExtensionContext, session: Session): void => {
  const lm = member(vscode, 'lm');
  if (typeof lm !== 'object' || lm === null) {
    return;
  }
  const register = member(lm, 'registerMcpServerDefinitionProvider');
  if (!isRegister(register)) {
    return;
  }
  context.subscriptions.push(
    register('rattlery.mcp', {
      onDidChangeMcpServerDefinitions: session.onClient,
      provideMcpServerDefinitions: async () => definitions(context, session),
    }),
  );
};

export const part: Part = { start };
