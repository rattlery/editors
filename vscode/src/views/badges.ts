import * as vscode from 'vscode';

const marked = new Set(['open', 'unproved']);

const counts = ({ source, code }: vscode.Diagnostic): boolean =>
  (source === 'rtly' || source?.startsWith('rattlery') === true) &&
  typeof code === 'string' &&
  marked.has(code);

const decorate = (uri: vscode.Uri): vscode.FileDecoration | undefined => {
  const found = vscode.languages.getDiagnostics(uri).filter(counts).length;
  return found === 0
    ? undefined
    : new vscode.FileDecoration(
        '?',
        `Open or unproved code: ${String(found)}`,
        new vscode.ThemeColor('list.warningForeground'),
      );
};

export const badges = (): vscode.Disposable[] => {
  const changed = new vscode.EventEmitter<vscode.Uri[]>();
  return [
    vscode.languages.onDidChangeDiagnostics((event) => {
      changed.fire([...event.uris]);
    }),
    vscode.window.registerFileDecorationProvider({
      onDidChangeFileDecorations: changed.event,
      provideFileDecoration: decorate,
    }),
  ];
};
