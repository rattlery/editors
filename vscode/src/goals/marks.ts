import path from 'node:path';
import * as vscode from 'vscode';
import type { Node } from '../contract';
import { type Session, serverSettings } from '../session';
import { askView } from '../views/tree';

export const languages: readonly string[] = ['rattle', 'antt'];

const states = [
  { state: 'checked', icon: 'pass', says: 'Checked' },
  { state: 'open', icon: 'circle-large-outline', says: 'Open goal' },
  { state: 'failed', icon: 'error', says: 'Failed' },
  { state: 'changed', icon: 'history', says: 'Changed since the check' },
] as const;

// Another Rattle extension has the errors job until the user takes it back.
const off = ({ others }: Session): boolean => {
  const { language } = serverSettings();
  return language === 'off' || (language === 'auto' && others.length > 0);
};

const here = (nodes: readonly Node[], uri: string): Node[] =>
  nodes.flatMap((node) => [
    ...(node.open !== undefined && vscode.Uri.parse(node.open.uri).toString() === uri
      ? [node]
      : []),
    ...here(node.children ?? [], uri),
  ]);

const marksOf = async (session: Session, uri: string): Promise<Node[]> => {
  if (off(session)) {
    return [];
  }
  try {
    const page = await askView(session, { id: 'goals', node: 'marks', uri });
    return here(page.nodes ?? [], uri);
  } catch {
    return [];
  }
};

export class Marks implements vscode.Disposable {
  private readonly types: readonly vscode.TextEditorDecorationType[];
  private readonly session: Session;
  private round = 0;

  public constructor(session: Session, extensionPath: string) {
    this.session = session;
    this.types = states.map(({ state }) =>
      vscode.window.createTextEditorDecorationType({
        gutterIconPath: path.join(extensionPath, 'media', 'marks', `${state}.svg`),
        gutterIconSize: 'contain',
      }),
    );
  }

  public async draw(): Promise<void> {
    this.round += 1;
    const { round } = this;
    const editors = vscode.window.visibleTextEditors.filter((editor) =>
      languages.includes(editor.document.languageId),
    );
    await Promise.all(
      editors.map(async (editor) => {
        const nodes = await marksOf(this.session, editor.document.uri.toString());
        if (round === this.round) {
          this.put(editor, nodes);
        }
      }),
    );
  }

  public dispose(): void {
    for (const type of this.types) {
      type.dispose();
    }
  }

  private put(editor: vscode.TextEditor, nodes: readonly Node[]): void {
    for (const [index, type] of this.types.entries()) {
      const { icon, says } = states[index] ?? states[0];
      editor.setDecorations(
        type,
        nodes.flatMap((node) => {
          const line = node.open?.range.start.line;
          return node.icon !== icon || line === undefined
            ? []
            : [{ range: new vscode.Range(line, 0, line, 0), hoverMessage: says }];
        }),
      );
    }
  }
}
