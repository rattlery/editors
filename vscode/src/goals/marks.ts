import path from 'node:path';
import * as vscode from 'vscode';
import type { Node } from '../contract';
import { unlinked } from '../plain';
import { type Session, serverSettings } from '../session';
import type { CheckTime } from '../took';
import { askView } from '../views/tree';

export const languages: readonly string[] = ['rattle', 'antt'];

const states = [
  { state: 'checked', icon: 'pass', says: 'Checked' },
  { state: 'open', icon: 'circle-large-outline', says: 'Open goal' },
  { state: 'failed', icon: 'error', says: 'Failed' },
  { state: 'changed', icon: 'history', says: 'Changed since the check' },
  { state: 'unknown', icon: '', says: 'Not checked' },
] as const;

// Another Rattle extension has the errors job until the user takes it back.
const off = ({ others }: Session): boolean => {
  const { language } = serverSettings();
  return language === 'off' || (language === 'auto' && others.length > 0);
};

// The tip is the server's words, and VS Code draws a hover as Markdown.
const hover = (tip: string): vscode.MarkdownString =>
  new vscode.MarkdownString().appendText(unlinked(tip));

const here = (nodes: readonly Node[], uri: string): Node[] =>
  nodes.flatMap((node) => [
    ...(node.open !== undefined && vscode.Uri.parse(node.open.uri).toString() === uri
      ? [node]
      : []),
    ...here(node.children ?? [], uri),
  ]);

interface Answer {
  readonly nodes: Node[];
  readonly took?: CheckTime | undefined;
}

const marksOf = async (session: Session, uri: string): Promise<Answer> => {
  if (off(session)) {
    return { nodes: [] };
  }
  try {
    const page = await askView(session, { id: 'goals', node: 'marks', uri });
    const { nodes = [], took, tookAt: at } = page;
    return { nodes: here(nodes, uri), ...(took !== undefined && { took: { took, at } }) };
  } catch {
    return { nodes: [] };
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
    const seen = new Set(editors.map((editor) => editor.document.uri.toString()));
    for (const uri of this.session.marks.keys()) {
      if (!seen.has(uri)) {
        this.session.marks.delete(uri);
      }
    }
    await Promise.all(
      editors.map(async (editor) => {
        const uri = editor.document.uri.toString();
        const { nodes, took } = await marksOf(this.session, uri);
        if (round === this.round) {
          this.put(editor, nodes);
          this.session.mark(
            uri,
            nodes.map((node) => node.icon),
            took,
          );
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
          return (node.icon ?? '') !== icon || line === undefined
            ? []
            : [
                // The whole line, so that pointing at it reads the mark's words.
                {
                  range: new vscode.Range(line, 0, line, Number.MAX_SAFE_INTEGER),
                  hoverMessage: icon === '' && node.tip !== undefined ? hover(node.tip) : says,
                },
              ];
        }),
      );
    }
  }
}
