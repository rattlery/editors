import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { ExtensionContext } from 'vscode';
import { part } from '../src/start';
import type { Session } from '../src/session';
import { fake } from './fake/vscode';

const session = { rtly: undefined, notice: undefined } as unknown as Session;

part.start(
  { subscriptions: [], extension: { id: 'rattlery.rattlery' } } as unknown as ExtensionContext,
  session,
);

const run = async (name: string): Promise<void> => {
  await fake.commands.get(`rattlery.${name}`)?.();
};

const onWindows = async (step: () => Promise<void>): Promise<void> => {
  const { platform } = process;
  Object.defineProperty(process, 'platform', { value: 'win32' });
  try {
    await step();
  } finally {
    Object.defineProperty(process, 'platform', { value: platform });
  }
};

test('every button of the guide is a command', () => {
  const { contributes } = JSON.parse(readFileSync('package.json', 'utf8')) as {
    contributes: { walkthroughs: { steps: { description: string }[] }[] };
  };
  const named = contributes.walkthroughs[0]?.steps.flatMap((step) =>
    [...step.description.matchAll(/command:rattlery\.(?<name>\w+)/gu)].map(
      (found) => found.groups?.['name'] ?? '',
    ),
  );
  const elsewhere = new Set(['addPackage', 'checkProofs']);
  assert.deepEqual(
    named?.filter((one) => !elsewhere.has(one) && !fake.commands.has(`rattlery.${one}`)),
    [],
  );
});

test('without rtly a button says why', async () => {
  Object.assign(session, { notice: 'no rtly here' });
  fake.answers.push(undefined);
  await run('runDoctor');
  assert.equal(fake.asked.at(-1)?.[0], 'no rtly here');
  assert.deepEqual(fake.typed, []);
});

test('on Windows the toolchain button says what it needs and offers the ways there', async () => {
  fake.known.push('remote-wsl.reopenInWSL');
  fake.answers.push('Reopen elsewhere', (items: { label: string }[]) => items[0]);
  await onWindows(async () => run('installToolchain'));
  assert.match(String(fake.asked.at(-2)?.[0]), /x86-64 Linux only/u);
  assert.deepEqual(fake.ran.at(-1), ['remote-wsl.reopenInWSL']);
  fake.answers.push((items: { label: string }[]) => items[1]);
  await onWindows(async () => run('reopenElsewhere'));
  assert.deepEqual(fake.ran.at(-1), ['extension.open', 'ms-vscode-remote.remote-containers']);
});

test('the guide opens', async () => {
  await run('openGuide');
  assert.deepEqual(fake.ran.at(-1), [
    'workbench.action.openWalkthrough',
    'rattlery.rattlery#start',
  ]);
});
