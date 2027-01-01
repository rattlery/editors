import type * as vscode from 'vscode';
import { taskType } from './tasks';

const second = 1000;
const minute = 60;
const precise = 10;

// Written as the server writes the time of its own check.
export const lasted = (ms: number): string => {
  if (ms < precise * second) {
    return `${(ms / second).toFixed(1)} s`;
  }
  const whole = Math.round(ms / second);
  return whole < minute
    ? `${String(whole)} s`
    : `${String(Math.floor(whole / minute))} min ${String(whole % minute)} s`;
};

const timed = ({ definition, scope }: vscode.Task): string | undefined => {
  const job: unknown = definition['command'];
  return definition.type === taskType &&
    (job === 'check' || job === 'build') &&
    typeof scope === 'object'
    ? scope.uri.toString()
    : undefined;
};

export interface CheckTime {
  readonly took: string;
  readonly at?: number | undefined;
}

interface Timed {
  readonly took: string;
  readonly at: number;
}

// How long the last check or build of each folder took, by a task or by the server.
export class Took {
  private readonly last = new Map<string, Timed>();
  private readonly starts = new Map<vscode.TaskExecution, number>();
  private readonly served = new Map<string, string>();
  private readonly folders = new Map<string, string>();

  public started({ execution }: vscode.TaskProcessStartEvent): void {
    if (timed(execution.task) !== undefined) {
      this.starts.set(execution, Date.now());
    }
  }

  public ended({ execution, exitCode }: vscode.TaskProcessEndEvent): boolean {
    const folder = timed(execution.task);
    const since = this.starts.get(execution);
    this.starts.delete(execution);
    if (folder === undefined || since === undefined || exitCode === undefined) {
      return false;
    }
    this.last.set(folder, { took: lasted(Date.now() - since), at: Date.now() });
    return true;
  }

  // Without a moment from the server, only a duration new to the file and its folder is a newer one.
  public heard(uri: string, folder: string, { took, at }: CheckTime): void {
    const fresh = this.served.get(uri) !== took && this.folders.get(folder) !== took;
    this.served.set(uri, took);
    this.folders.set(folder, took);
    const newer = at === undefined ? fresh : at >= (this.last.get(folder)?.at ?? 0);
    if (newer) {
      this.last.set(folder, { took, at: at ?? Date.now() });
    }
  }

  public of(folder: string): string | undefined {
    return this.last.get(folder)?.took;
  }
}
