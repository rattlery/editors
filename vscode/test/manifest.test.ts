import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { serverCommands } from '../src/contract';

interface Manifest {
  readonly capabilities: {
    readonly untrustedWorkspaces: { readonly restrictedConfigurations: readonly string[] };
  };
  readonly displayName: string;
  readonly description: string;
  readonly keywords: readonly string[];
  readonly contributes: {
    readonly commands: readonly { readonly command: string; readonly title: string }[];
    readonly menus: Readonly<Record<string, readonly { readonly command: string }[]>>;
    readonly keybindings: readonly { readonly command: string }[];
    readonly views: {
      readonly rattlery: readonly { readonly id: string; readonly when?: string }[];
    };
    readonly walkthroughs: readonly {
      readonly steps: readonly {
        readonly description: string;
        readonly media: { readonly markdown: string };
      }[];
    }[];
    readonly configuration: { readonly properties: Readonly<Record<string, unknown>> };
    readonly grammars: readonly { readonly path: string; readonly scopeName: string }[];
    readonly languages: readonly {
      readonly id: string;
      readonly configuration: string;
      readonly icon: { readonly light: string; readonly dark: string };
    }[];
  };
}

const titles = {
  showMenu: 'Show menu',
  addPackage: 'Add package',
  removePackage: 'Remove package',
  updatePackages: 'Update packages',
  search: 'Search packages',
  searchContracts: 'Search by contract',
  audit: 'Audit packages',
  fetch: 'Fetch packages',
  verify: 'Verify packages',
  whyHere: 'Why is this package here',
  showOutdated: 'What is outdated',
  checkProofs: 'Check proofs',
  runTests: 'Run tests',
  restartServer: 'Restart rtly',
  showOutput: 'Show output',
  run: 'Run',
  build: 'Build',
  showGoals: 'Show goals',
  pinGoals: 'Pin goals',
  copyGoal: 'Copy goal',
  stopCheck: 'Stop the running check',
  refreshView: 'Refresh',
  foldContracts: 'Fold all contracts and proofs',
  nextHole: 'Jump to the next todo!()',
  previousHole: 'Jump to the previous todo!()',
  insertSymbol: 'Pick a symbol by its name',
  newProject: 'New project',
  runDoctor: 'Check what is missing',
  installToolchain: 'Install the Rattle toolchain',
  pinToolchain: 'Pin the toolchain version',
  exportSbom: 'Export a bill of materials',
  vendor: 'Copy the packages into the project',
  cleanCache: 'Clear the package cache',
  logIn: 'Log in',
  logOut: 'Log out',
  dryRun: 'Dry run of a publish',
  setUpCi: 'Set up publishing from CI',
  reopenElsewhere: 'Reopen in WSL, a container or over SSH',
  useForAll: 'Use Rattlery for all',
  openGuide: 'First steps',
  showRecord: 'Show record',
  acceptReviewed: 'Accept as reviewed',
  writeProofReport: 'Write proof report',
  protectFile: 'Protect this file',
  stopProtecting: 'Stop protecting',
  plantMistakes: 'Plant mistakes',
  packageActions: 'Package actions',
  checkFunction: 'Check this function',
  tryInputs: 'Try inputs',
  showUnfinished: 'Show unfinished proofs',
  showAllGoals: 'Show goals at the cursor',
};

const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as Manifest;

test('the listing starts with Rattle and keeps to 30 keywords', () => {
  assert.match(manifest.displayName, /^Rattle /u);
  assert.match(manifest.description, /\bRattle\b/u);
  assert.ok(manifest.keywords.length <= 30);
});

test('every command is listed under its title, and nothing names another', () => {
  const { commands, menus, keybindings, walkthroughs } = manifest.contributes;
  assert.deepEqual(
    Object.fromEntries(commands.map((one) => [one.command.replace('rattlery.', ''), one.title])),
    titles,
  );
  const ids = new Set(commands.map((one) => one.command));
  const steps = walkthroughs.flatMap((one) => one.steps);
  const named = [
    ...Object.values(menus).flat(),
    ...keybindings,
    ...steps.flatMap((step) =>
      [...step.description.matchAll(/command:(?<id>[\w.]+)/gu)].map((found) => ({
        command: found.groups?.['id'] ?? '',
      })),
    ),
  ];
  assert.deepEqual(
    named.filter((one) => !ids.has(one.command)),
    [],
  );
  assert.ok(steps.every((step) => existsSync(step.media.markdown)));
});

test('the side bar, the settings and the untrusted limits are as planned', () => {
  const { views, configuration } = manifest.contributes;
  assert.deepEqual(
    views.rattlery.map((one) => one.id.replace('rattlery.', '')),
    ['project', 'packages', 'contracts', 'goals', 'promises', 'modules', 'record', 'publish'],
  );
  const names = Object.keys(configuration.properties).map((one) => one.replace('rattlery.', ''));
  assert.deepEqual(names, [
    'path',
    'offline',
    'codeSupport',
    'check.on',
    'check.timeout',
    'check.threads',
    'check.arguments',
    'hints',
    'lint',
    'lintRules',
    'prereleases',
  ]);
  const restricted = new Set(manifest.capabilities.untrustedWorkspaces.restrictedConfigurations);
  assert.ok(
    names
      .filter((one) => one.startsWith('lint') || one.startsWith('check.'))
      .every((one) => restricted.has(`rattlery.${one}`)),
  );
});

test('no command of ours takes a name of the server or a neighbour', () => {
  const ids = manifest.contributes.commands.map((one) => one.command);
  assert.ok(ids.every((id) => id.startsWith('rattlery.')));
  assert.ok(Object.values(serverCommands).every((id) => !ids.includes(id)));
});

test('an untrusted folder shows the project view only, never an empty one', () => {
  const open = manifest.contributes.views.rattlery.filter((one) => one.when === undefined);
  assert.deepEqual(
    open.map((one) => one.id),
    ['rattlery.project'],
  );
});

test('the grammar files are the copied ones under the agreed names', () => {
  const { grammars, languages } = manifest.contributes;
  assert.deepEqual(
    languages.map((one) => one.id),
    ['rattle', 'antt'],
  );
  for (const grammar of grammars) {
    const file = JSON.parse(readFileSync(`../${grammar.path}`, 'utf8')) as { scopeName: string };
    assert.equal(file.scopeName, grammar.scopeName);
  }
  assert.ok(languages.every((one) => existsSync(`../${one.configuration}`)));
  assert.ok(languages.every(({ icon }) => existsSync(icon.light) && existsSync(icon.dark)));
});

const bullet = (start: string): string =>
  readFileSync('README.md', 'utf8')
    .split('\n')
    .find((line) => line.startsWith(`- ${start}`)) ?? '';

test('the notices name a package nested below another one', () => {
  execFileSync(process.execPath, ['build.mjs'], { stdio: 'pipe', windowsHide: true });
  assert.match(readFileSync('dist/THIRD-PARTY-NOTICES.txt', 'utf8'), /^minimatch .+BlueOak/mu);
});

test('the package page says only what rtly lsp does', () => {
  assert.doesNotMatch(bullet('`rtly.toml`'), /contract/iu);
  assert.match(readFileSync('README.md', 'utf8'), /^!\[Hover .*contract.*proved/mu);
  assert.doesNotMatch(manifest.description, /their contracts/u);
});
