import * as vscode from 'vscode';
import type { Node, Position } from '../contract';
import type { Part } from '../parts';
import type { Session } from '../session';
import { Tree, type Where } from '../views/tree';
import { Marks, languages } from './marks';
import { Unfinished } from './unfinished';

const rest = 150;
const flashTime = 5000;
const copy = 'rattlery.copyGoal';

interface Place {
  readonly uri: string;
  readonly position: Position;
}

const placeOf = (editor: vscode.TextEditor | undefined): Place | undefined => {
  if (editor === undefined || !languages.includes(editor.document.languageId)) {
    return undefined;
  }
  const { line, character } = editor.selection.active;
  return { uri: editor.document.uri.toString(), position: { line, character } };
};

const flash = (text: string): void => {
  vscode.window.setStatusBarMessage(text, flashTime);
};

const later = (run: () => void): ((...args: unknown[]) => void) => {
  let timer: NodeJS.Timeout | undefined;
  return (): void => {
    clearTimeout(timer);
    timer = setTimeout(run, rest);
  };
};

class Cursor {
  public place: Place | undefined;
  public pinned = false;

  public follow(editor: vscode.TextEditor | undefined): boolean {
    const next = placeOf(editor);
    if (this.pinned || next === undefined) {
      return false;
    }
    this.place = next;
    return true;
  }

  public pin(): void {
    this.follow(vscode.window.activeTextEditor);
    this.pinned = !this.pinned;
    flash(this.pinned ? 'Goals pinned.' : 'Goals follow the cursor.');
  }
}

const textIn = (nodes: readonly Node[]): string | undefined => {
  for (const node of nodes) {
    const args = node.acts?.find((act) => act.command === copy)?.args;
    const text = typeof args === 'string' ? args : textIn(node.children ?? []);
    if (text !== undefined) {
      return text;
    }
  }
  return undefined;
};

// Called by an act with the text, by a row button with the row, and by the palette with nothing.
const copyGoal = async (tree: Tree, from?: string | Node): Promise<void> => {
  const text = typeof from === 'string' ? from : textIn(from === undefined ? tree.shown : [from]);
  if (text === undefined) {
    flash('No goal to copy.');
    return;
  }
  await vscode.env.clipboard.writeText(text);
  flash('Goal copied.');
};

const follow = (cursor: Cursor, tree: Tree): vscode.Disposable[] => {
  let next: vscode.TextEditor | undefined;
  const settle = later(() => {
    if (cursor.follow(next)) {
      tree.refresh();
    }
  });
  const moved = (editor: vscode.TextEditor | undefined): void => {
    next = editor;
    settle();
  };
  return [
    vscode.window.onDidChangeTextEditorSelection((event) => {
      moved(event.textEditor);
    }),
    vscode.window.onDidChangeActiveTextEditor(moved),
  ];
};

const watch = (session: Session, marks: Marks): vscode.Disposable[] => {
  const draw = (): void => {
    marks.draw().catch(() => undefined);
  };
  const settle = later(draw);
  return [
    session.onRedraw((id) => {
      if (id === undefined || id === 'goals') {
        draw();
      }
    }),
    vscode.window.onDidChangeVisibleTextEditors(draw),
    vscode.workspace.onDidChangeTextDocument(settle),
  ];
};

// The unfinished proofs are those of the whole project, so the cursor is left out.
const goalsTree = (
  session: Session,
  cursor: Cursor,
): { readonly tree: Tree; readonly filter: Unfinished } => {
  const filter = new Unfinished(session);
  const tree = new Tree(session, 'goals', {
    where: (): ReturnType<Where> => (filter.on ? filter.ask : (cursor.place ?? {})),
    drawn: (page, view): void => {
      filter.drawn(page, view).catch(() => undefined);
    },
  });
  filter.onChange(() => {
    tree.refresh();
  });
  return { tree, filter };
};

const filters = (filter: Unfinished): vscode.Disposable[] => [
  vscode.commands.registerCommand('rattlery.showUnfinished', async () => filter.show(true)),
  vscode.commands.registerCommand('rattlery.showAllGoals', async () => filter.show(false)),
];

const commandsFor = (cursor: Cursor, tree: Tree): vscode.Disposable[] => [
  vscode.commands.registerCommand('rattlery.showGoals', async () =>
    vscode.commands.executeCommand('rattlery.goals.focus'),
  ),
  vscode.commands.registerCommand('rattlery.pinGoals', () => {
    cursor.pin();
    tree.refresh();
  }),
  vscode.commands.registerCommand(copy, async (from?: string | Node) => copyGoal(tree, from)),
];

const start = (context: vscode.ExtensionContext, session: Session): void => {
  const cursor = new Cursor();
  cursor.follow(vscode.window.activeTextEditor);
  const { tree, filter } = goalsTree(session, cursor);
  const marks = new Marks(session, context.extensionPath);
  context.subscriptions.push(
    tree,
    marks,
    ...follow(cursor, tree),
    ...watch(session, marks),
    ...commandsFor(cursor, tree),
    ...filters(filter),
    session.onRedraw((id) => {
      if (id === undefined || id === 'goals') {
        tree.refresh();
      }
    }),
  );
};

export const part: Part = { start };
