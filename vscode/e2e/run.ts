import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { runTests } from '@vscode/test-electron';
import { hidden } from './hidden';
import { bundled } from './installed';
import { links } from './links';
import { neighbour, project, unbundled, userData, withStandin } from './standin';

const root = path.resolve(__dirname, '..', '..');

interface Launch {
  readonly scenario: string;
  readonly folder: string;
  readonly settings?: Readonly<Record<string, unknown>>;
  readonly beside?: readonly string[];
  readonly trust?: boolean;
}

const launches: readonly Launch[] = [
  { scenario: 'main', folder: 'hex' },
  { scenario: 'bare', folder: 'bare' },
  {
    scenario: 'untrusted',
    folder: 'hex',
    trust: true,
    settings: { 'security.workspace.trust.startupPrompt': 'never' },
  },
  { scenario: 'telemetryOff', folder: 'hex', settings: { 'telemetry.telemetryLevel': 'off' } },
  { scenario: 'neighbour', folder: 'hex', beside: [neighbour()] },
];

// Set to test a real rtly in a real project in place of the stand-in.
const { RATTLERY_RTLY: rtly, RATTLERY_PROJECT: ready = '', RATTLERY_CARGO: cargo } = process.env;

const withReal = (binary: string): string => {
  const dir = unbundled();
  bundled(path.join(dir, 'bin'), binary);
  return dir;
};

const against = async (binary: string, scenario: string, folder: string): Promise<void> => {
  await runTests({
    extensionDevelopmentPath: withReal(binary),
    extensionTestsPath: path.join(__dirname, 'suite.js'),
    extensionTestsEnv: { E2E_SCENARIO: scenario },
    launchArgs: [
      folder,
      '--disable-extensions',
      '--disable-workspace-trust',
      '--user-data-dir',
      userData({ 'rattlery.check.on': 'typing' }),
    ],
  });
};

const launch = async ({
  scenario,
  folder,
  settings = {},
  beside = [],
  trust = false,
}: Launch): Promise<void> => {
  const packaged = process.env['EXTENSION_DIR'];
  const extension = packaged ?? withStandin();
  await runTests({
    extensionDevelopmentPath: [extension, ...beside],
    extensionTestsPath: path.join(__dirname, 'suite.js'),
    extensionTestsEnv: { E2E_SCENARIO: scenario, E2E_EXTENSION: extension },
    enableWorkspaceTrust: trust,
    launchArgs: [project(folder), '--disable-extensions', '--user-data-dir', userData(settings)],
  });
};

const build = (packaged: boolean): void => {
  if (!packaged) {
    execFileSync(process.execPath, ['build.mjs'], { cwd: root, stdio: 'inherit' });
  }
};

const main = async (): Promise<void> => {
  const packaged = process.env['EXTENSION_DIR'] !== undefined;
  build(packaged);
  if (rtly !== undefined) {
    await (cargo === undefined ? against(rtly, 'real', ready) : against(rtly, 'cargo', cargo));
    return;
  }
  for (const one of packaged ? [{ scenario: 'packaged', folder: 'hex' }] : launches) {
    await launch(one);
  }
  if (!packaged) {
    await hidden();
    await links();
  }
};

main().catch((error: unknown) => {
  process.exitCode = 1;
  process.stderr.write(`${String(error)}\n`);
});
