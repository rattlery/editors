import * as vscode from 'vscode';
import type { Position } from './contract';
import { plain } from './plain';
import type { Session } from './session';

const messageTime = 5000;

export const holesMethod = 'rattlery/holes';
export const symbolsMethod = 'rattlery/symbols';

export interface Hole {
  readonly start: Position;
  readonly end: Position;
}

export interface Named {
  readonly symbol: string;
  readonly name: string;
  readonly input: string;
}

const before = (one: Position, other: Position): boolean =>
  one.line < other.line || (one.line === other.line && one.character < other.character);

export type Way = 'next' | 'previous';

export const pickHole = (holes: readonly Hole[], at: Position, way: Way): number => {
  if (way === 'next') {
    return Math.max(
      holes.findIndex((hole) => before(at, hole.start)),
      0,
    );
  }
  const found = holes.findLastIndex((hole) => before(hole.start, at));
  return found < 0 ? holes.length - 1 : found;
};

const ask = async <T>(
  session: Session,
  method: string,
  uri: vscode.Uri,
): Promise<T | undefined> => {
  const client = session.server;
  if (client === undefined) {
    await vscode.window.showWarningMessage(session.notice ?? 'rtly is not running.');
    return undefined;
  }
  try {
    return await client.sendRequest<T>(method, { uri: uri.toString() });
  } catch (error) {
    await vscode.window.showErrorMessage(
      plain(error instanceof Error ? error.message : String(error)),
    );
    return undefined;
  }
};

const select = (editor: vscode.TextEditor, { start, end }: Hole): void => {
  const range = new vscode.Range(start.line, start.character, end.line, end.character);
  editor.selection = new vscode.Selection(range.start, range.end);
  editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
};

const flash = (text: string): void => {
  vscode.window.setStatusBarMessage(text, messageTime);
};

const show = (editor: vscode.TextEditor, holes: readonly Hole[], way: Way): void => {
  const index = pickHole(holes, editor.selection.active, way);
  const hole = holes[index];
  if (hole === undefined) {
    flash('No todo!() or unimplemented!() in this file. For open goals, press F8.');
    return;
  }
  select(editor, hole);
  flash(`todo!() ${String(index + 1)} of ${String(holes.length)}`);
};

const jump = async (session: Session, way: Way): Promise<void> => {
  const editor = vscode.window.activeTextEditor;
  if (editor === undefined) {
    return;
  }
  const holes = await ask<readonly Hole[] | null>(session, holesMethod, editor.document.uri);
  if (holes === undefined) {
    return;
  }
  show(editor, holes ?? [], way);
};

const pickSymbol = async (symbols: readonly Named[]): Promise<string | undefined> => {
  const picked = await vscode.window.showQuickPick(
    symbols.map(({ symbol, name, input }) => ({
      label: symbol,
      description: plain(name),
      detail: plain(input),
    })),
    { title: 'Pick a symbol', matchOnDescription: true, matchOnDetail: true },
  );
  return picked?.label;
};

const insertSymbol = async (session: Session): Promise<void> => {
  const editor = vscode.window.activeTextEditor;
  if (editor === undefined) {
    return;
  }
  const symbols = await ask<readonly Named[] | null>(session, symbolsMethod, editor.document.uri);
  if (symbols === undefined) {
    return;
  }
  const picked = await pickSymbol(symbols ?? []);
  if (picked !== undefined) {
    await editor.edit((change) => {
      change.replace(editor.selection, picked);
    });
  }
};

export const navigate = (session: Session): vscode.Disposable[] => [
  vscode.commands.registerCommand('rattlery.foldContracts', async () =>
    vscode.commands.executeCommand('editor.foldAllMarkerRegions'),
  ),
  vscode.commands.registerCommand('rattlery.nextHole', async () => jump(session, 'next')),
  vscode.commands.registerCommand('rattlery.previousHole', async () => jump(session, 'previous')),
  vscode.commands.registerCommand('rattlery.insertSymbol', async () => insertSymbol(session)),
];
