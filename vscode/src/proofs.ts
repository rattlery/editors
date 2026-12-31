import path from 'node:path';

export type State = 'unknown' | 'checked' | 'failed' | 'changed';

export interface Record {
  readonly state: State;
  readonly at?: Date;
  readonly since?: number;
}

export interface Run {
  readonly since: number;
  edited: boolean;
}

const sources = new Set(['.rt', '.antt']);
const files = new Set([
  'rtly.toml',
  'rtly.lock',
  'BUILD',
  'BUILD.bazel',
  'MODULE.bazel',
  'Rattle.json',
]);

export const affectsProofs = (file: string): boolean =>
  sources.has(path.extname(file)) || files.has(path.basename(file));

export const fetchedByCheck = (file: string): boolean =>
  file.replaceAll('\\', '/').includes('/.rtly/pkgs/');

export const afterRun = (exitCode: number | undefined, at: Date, run?: Run): Record | undefined => {
  if (exitCode === undefined) {
    return undefined;
  }
  if (exitCode !== 0) {
    return { state: 'failed', at };
  }
  return run?.edited === true
    ? { state: 'changed' }
    : { state: 'checked', at, ...(run && { since: run.since }) };
};

export const afterEdit = (before: Record): Record =>
  before.state === 'unknown' ? before : { state: 'changed' };

const digits = 2;

const clock = (at: Date): string =>
  `${String(at.getHours()).padStart(digits, '0')}:${String(at.getMinutes()).padStart(digits, '0')}`;

export interface FileWords {
  readonly icon: string;
  readonly text: string;
}

// Words for one file from the marks of its functions. A function without a mark is never checked.
export const fileWords = (marks: readonly (string | undefined)[]): FileWords | undefined => {
  const count = (mark: string): number => marks.filter((one) => one === mark).length;
  const failed = count('error');
  const open = count('circle-large-outline');
  const goals = [
    ...(failed > 0 ? [`${String(failed)} failed`] : []),
    ...(open > 0 ? [`${String(open)} open`] : []),
  ];
  if (goals.length > 0) {
    const icon = failed > 0 ? '$(error)' : '$(warning)';
    return { icon, text: `${goals.join(', ')} in this file` };
  }
  if (count('history') > 0) {
    return { icon: '$(history)', text: 'changed since the check' };
  }
  return count('pass') === marks.length
    ? { icon: '$(check)', text: 'this file checked' }
    : undefined;
};

export const words = (record: Record): string => {
  switch (record.state) {
    case 'checked': {
      return `all proofs checked, ${record.at === undefined ? '' : clock(record.at)}`;
    }
    case 'failed': {
      return 'check failed, see terminal';
    }
    case 'changed': {
      return 'changed since';
    }
    case 'unknown':
    default: {
      return '';
    }
  }
};

export const canProve = (platform: string, arch: string): boolean =>
  platform === 'linux' && arch === 'x64';
