import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { executable } from '../src/find';

export const windows = process.platform === 'win32';

export const temp = (): string => mkdtempSync(path.join(os.tmpdir(), 'rattlery-test-'));

export interface Shape {
  readonly version?: string;
  readonly noLsp?: boolean;
  readonly commands?: readonly string[];
  readonly log?: string;
  readonly hold?: boolean;
}

export const standin = (dir: string, shape: Shape = {}): string => {
  mkdirSync(dir, { recursive: true });
  const program = path.join(dir, executable(windows));
  copyFileSync(path.resolve('out/standin', executable(windows)), program);
  cpSync(path.resolve('../tests/standin/data'), dir, { recursive: true });
  writeFileSync(path.join(dir, 'standin.json'), JSON.stringify({ version: '0.19.0', ...shape }));
  return program;
};

export const bundle = (extensionDir: string, shape: Shape = {}): string => {
  const program = standin(path.join(extensionDir, 'bin'), shape);
  writeFileSync(path.join(extensionDir, 'bin', 'version'), 'v0.19.0\n');
  return program;
};

export const until = async (ready: () => boolean): Promise<void> => {
  while (!ready()) {
    await setTimeout(1);
  }
};

export interface Seen {
  readonly method: string;
  readonly params?: unknown;
}

export const seen = (log: string): Seen[] =>
  existsSync(log)
    ? readFileSync(log, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Seen)
    : [];
