import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runTests } from '@vscode/test-electron';

const root = path.resolve(__dirname, '..', '..');
const executable = process.platform === 'win32' ? 'rtly.exe' : 'rtly';

const withStandin = (): string => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'rattlery-extension-'));
  for (const part of ['package.json', 'dist', 'grammar', 'media']) {
    cpSync(path.join(root, part), path.join(dir, part), { recursive: true });
  }
  mkdirSync(path.join(dir, 'bin'));
  cpSync(path.join(root, 'out', 'standin', executable), path.join(dir, 'bin', executable));
  cpSync(path.join(root, '..', 'tests', 'standin', 'data'), path.join(dir, 'bin'), {
    recursive: true,
  });
  writeFileSync(path.join(dir, 'bin', 'version'), 'v0.19.0\n');
  return dir;
};

const main = async (): Promise<void> => {
  const packaged = process.env['EXTENSION_DIR'];
  if (packaged === undefined) {
    execFileSync(process.execPath, ['build.mjs'], { cwd: root, stdio: 'inherit' });
  }
  await runTests({
    extensionDevelopmentPath: packaged ?? withStandin(),
    extensionTestsPath: path.join(__dirname, 'suite.js'),
    launchArgs: [path.resolve(root, '..', 'tests', 'projects', 'basic'), '--disable-extensions'],
  });
};

main().catch((error: unknown) => {
  process.exitCode = 1;
  process.stderr.write(`${String(error)}\n`);
});
