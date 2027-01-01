import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(__dirname, '..', '..');
const tests = path.resolve(root, '..', 'tests');
const executable = process.platform === 'win32' ? 'rtly.exe' : 'rtly';

export const temporary = (name: string): string =>
  mkdtempSync(path.join(os.tmpdir(), `rattlery-${name}-`));

export const bundle = (bin: string, shape: Readonly<Record<string, unknown>>): void => {
  mkdirSync(bin);
  cpSync(path.join(root, 'out', 'standin', executable), path.join(bin, executable));
  for (const answers of ['data', 'recorded']) {
    cpSync(path.join(tests, 'standin', answers), bin, { recursive: true });
  }
  writeFileSync(path.join(bin, 'version'), 'v0.19.0\n');
  writeFileSync(path.join(bin, 'standin.json'), JSON.stringify({ exit: 1, ...shape }));
};

// A copy of the built extension, which still lacks its bundled rtly.
export const unbundled = (): string => {
  const dir = temporary('extension');
  for (const part of ['package.json', 'dist', 'grammar', 'media']) {
    cpSync(path.join(root, part), path.join(dir, part), { recursive: true });
  }
  return dir;
};

// With the stand-in as its bundled rtly.
export const withStandin = (): string => {
  const dir = unbundled();
  const bin = path.join(dir, 'bin');
  bundle(bin, { log: path.join(bin, 'log') });
  return dir;
};

export const project = (name: string, dir = path.join(temporary('project'), name)): string => {
  rmSync(dir, { recursive: true, force: true });
  cpSync(path.join(tests, 'projects', name), dir, { recursive: true });
  return dir;
};

export const userData = (settings: Readonly<Record<string, unknown>>): string => {
  const dir = temporary('user');
  mkdirSync(path.join(dir, 'User'));
  writeFileSync(path.join(dir, 'User', 'settings.json'), JSON.stringify(settings));
  return dir;
};

// Another extension that answers for Rattle files.
export const neighbour = (): string => {
  const dir = temporary('neighbour');
  const manifest = {
    name: 'other-rattle',
    displayName: 'Other Rattle',
    publisher: 'example',
    version: '1.0.0',
    engines: { vscode: '^1.91.0' },
    main: './main.js',
    contributes: { languages: [{ id: 'rattle', extensions: ['.rt'] }] },
  };
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify(manifest));
  writeFileSync(path.join(dir, 'main.js'), 'exports.activate = () => {};\n');
  return dir;
};

export const started = (extension: string): boolean =>
  existsSync(path.join(extension, 'bin', 'runs'));

export const logged = (extension: string): string => {
  const file = path.join(extension, 'bin', 'log');
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
};
