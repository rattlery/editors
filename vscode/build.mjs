import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const common = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  logLevel: 'warning',
};
const [, , mode] = process.argv;
const allowed = new Set([
  'Apache-2.0',
  'MIT',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  'MPL-2.0',
  'BlueOak-1.0.0',
]);

const notices = (inputs) => {
  const packages = new Set(
    inputs.flatMap(
      (file) =>
        /^(?<dir>(?:.*\/)?node_modules\/(?:@[^/]+\/)?[^/]+)\//u.exec(file)?.groups?.dir ?? [],
    ),
  );
  return [...packages]
    .sort()
    .map((dir) => {
      const { name, version, license } = JSON.parse(
        readFileSync(path.join(dir, 'package.json'), 'utf8'),
      );
      if (!allowed.has(license)) {
        throw new Error(`${name} is under ${license}, which may not ship`);
      }
      const text = readdirSync(dir).find((file) => /^licen[cs]e/iu.test(file));
      if (text === undefined) {
        throw new Error(`${name} has no licence file to ship`);
      }
      return `${name} ${version} (${license})\n\n${readFileSync(path.join(dir, text), 'utf8')}`;
    })
    .join('\n\n');
};

const standin = (dir) => {
  const name = process.platform === 'win32' ? 'rtly.exe' : 'rtly';
  execFileSync('go', ['build', '-o', path.resolve(dir, name), './tests/standin'], {
    cwd: '..',
    stdio: 'inherit',
    windowsHide: true,
    env: { ...process.env, GOMAXPROCS: '4', GOFLAGS: '-trimpath -p=2', GOWORK: 'off' },
  });
};

if (mode === '--test') {
  standin('out/standin');
  rmSync('out/test', { recursive: true, force: true });
  await build({
    ...common,
    entryPoints: readdirSync('test')
      .filter((file) => file.endsWith('.test.ts'))
      .map((file) => `test/${file}`),
    outdir: 'out/test',
    alias: {
      vscode: './test/fake/vscode.ts',
      'vscode-languageclient/node': './test/fake/client.ts',
    },
  });
} else if (mode === '--e2e') {
  standin('out/standin');
  await build({
    ...common,
    entryPoints: ['e2e/run.ts', 'e2e/suite.ts', 'e2e/shots.ts'],
    outdir: 'out/e2e',
    external: ['vscode', '@vscode/test-electron', 'playwright-core'],
  });
} else {
  const made = await build({
    ...common,
    entryPoints: ['src/extension.ts'],
    outfile: 'dist/extension.js',
    external: ['vscode'],
    minify: true,
    metafile: true,
  });
  writeFileSync('dist/THIRD-PARTY-NOTICES.txt', notices(Object.keys(made.metafile.inputs)));
}
if (mode !== '--test') {
  cpSync('../grammar', 'grammar', { recursive: true });
  if (existsSync('../LICENSE')) {
    cpSync('../LICENSE', 'LICENSE');
  }
}
