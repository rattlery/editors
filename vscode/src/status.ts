import { statSync } from 'node:fs';
import * as vscode from 'vscode';
import {
  type Record,
  type Run,
  afterEdit,
  afterRun,
  affectsProofs,
  fetchedByCheck,
  fileWords,
  words,
} from './proofs';
import { languages } from './goals/marks';
import type { Session } from './session';
import { taskType } from './tasks';

export const neighbours = ['RattleFoundation.rattle', 'ohernandezdev.rattle-language-support'];

const checked = (task: vscode.Task): string | undefined => {
  const { definition, scope } = task;
  return definition.type === taskType &&
    definition['command'] === 'check' &&
    // A check of one target says nothing about all proofs.
    (definition['target'] ?? '') === '' &&
    typeof scope === 'object'
    ? scope.uri.toString()
    : undefined;
};

// A watcher reports a save late, so a file written before the run is not an edit during it.
const writtenBefore = (file: string, since: number | undefined): boolean => {
  const found = since === undefined ? undefined : statSync(file, { throwIfNoEntry: false });
  return (
    found !== undefined && since !== undefined && Math.max(found.mtimeMs, found.ctimeMs) < since
  );
};

export class Status implements vscode.Disposable {
  private readonly records = new Map<string, Record>();
  private readonly runs = new Map<string, Run>();
  private readonly item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left);
  private readonly session: Session;

  public constructor(session: Session) {
    this.session = session;
    this.item.command = 'rattlery.showMenu';
    session.onMarks(() => {
      this.draw();
    });
    this.draw();
    this.item.show();
  }

  public draw(): void {
    const open = vscode.window.activeTextEditor?.document.uri;
    const folder =
      (open && vscode.workspace.getWorkspaceFolder(open)) ?? vscode.workspace.workspaceFolders?.[0];
    const record = folder && this.records.get(folder.uri.toString());
    const { icon, text: said } = this.say(record);
    this.item.text = said === '' ? `${icon} Rattlery` : `${icon} Rattlery: ${said}`;
    this.item.tooltip = this.session.notice ?? 'Rattle packages and proofs';
  }

  public started(event: vscode.TaskProcessStartEvent): void {
    const folder = checked(event.execution.task);
    if (folder !== undefined) {
      this.runs.set(folder, { since: Date.now(), edited: false });
    }
  }

  public onDisk(uri: vscode.Uri, change: 'written' | 'moved'): void {
    const folder = vscode.workspace.getWorkspaceFolder(uri)?.uri.toString();
    if (folder === undefined || fetchedByCheck(uri.fsPath)) {
      return;
    }
    const since = this.runs.get(folder)?.since ?? this.records.get(folder)?.since;
    if (change === 'moved' || !writtenBefore(uri.fsPath, since)) {
      this.edited(uri);
    }
  }

  public edited(uri: vscode.Uri): void {
    const folder = vscode.workspace.getWorkspaceFolder(uri)?.uri.toString();
    if (folder === undefined || !affectsProofs(uri.fsPath)) {
      return;
    }
    const run = this.runs.get(folder);
    if (run !== undefined) {
      run.edited = true;
    }
    const before = this.records.get(folder);
    if (before !== undefined) {
      this.records.set(folder, afterEdit(before));
      this.draw();
    }
  }

  public ended(event: vscode.TaskProcessEndEvent): void {
    const folder = checked(event.execution.task);
    if (folder === undefined) {
      return;
    }
    const record = afterRun(event.exitCode, new Date(), this.runs.get(folder));
    this.runs.delete(folder);
    if (record !== undefined) {
      this.records.set(folder, record);
      this.draw();
    }
  }

  public dispose(): void {
    this.item.dispose();
  }

  // An open Rattle file is spoken for by its marks, and only they may say checked.
  private say(record: Record | undefined): { readonly icon: string; readonly text: string } {
    const icon = this.session.notice === undefined ? '$(package)' : '$(warning)';
    const open = vscode.window.activeTextEditor?.document;
    const file = open !== undefined && languages.includes(open.languageId);
    const marks = file ? (this.session.marks.get(open.uri.toString()) ?? []) : [];
    if (marks.length > 0) {
      return fileWords(marks) ?? { icon, text: '' };
    }
    const text = record === undefined || (file && record.state === 'checked') ? '' : words(record);
    return { icon, text };
  }
}
