import { execFileSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveCliArgsFromVSCodeExecutablePath } from '@vscode/test-electron';
import { bundle, neighbour, temporary } from './standin';

const root = path.resolve(__dirname, '..', '..');

// A .vsix of the extension with the stand-in as its rtly, so no window says it is in development.
export const packed = (): string => {
  const bin = path.join(root, 'bin');
  const vsix = path.join(temporary('vsix'), 'rattlery.vsix');
  rmSync(bin, { recursive: true, force: true });
  bundle(bin, {});
  try {
    execFileSync('npx', ['vsce', 'package', '--no-dependencies', '--out', vsix], {
      cwd: root,
      stdio: 'inherit',
    });
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
  return vsix;
};

export interface Beside {
  readonly beside: boolean;
}

export const installed = (executablePath: string, vsix: string, { beside }: Beside): string => {
  // Where an install puts them, since a window may show the path of rtly.
  const dir = path.join(os.homedir(), beside ? '.vscode-beside' : '.vscode', 'extensions');
  if (beside) {
    cpSync(neighbour(), path.join(dir, 'example.other-rattle-1.0.0'), { recursive: true });
  }
  const [cli = ''] = resolveCliArgsFromVSCodeExecutablePath(executablePath);
  execFileSync(
    cli,
    [
      '--install-extension',
      vsix,
      '--force',
      '--extensions-dir',
      dir,
      '--user-data-dir',
      temporary('install'),
    ],
    { stdio: 'inherit' },
  );
  return dir;
};
