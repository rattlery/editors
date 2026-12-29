import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { type Places, findRtly } from '../src/find';
import { missingLine } from '../src/missing';
import { bundle, standin, temp, windows } from './helpers';

const places = (extensionDir: string, more: Partial<Places> = {}): Places => ({
  setting: '',
  searchPath: '',
  windows,
  extensionDir,
  ...more,
});

test('the bundled rtly is used when nothing else is there', async () => {
  const dir = temp();
  const own = bundle(dir);
  assert.deepEqual(await findRtly(places(dir)), {
    rtly: { path: own, version: '0.19.0', source: 'bundled' },
  });
});

test('an rtly on PATH wins when it serves editors and is not older', async () => {
  const dir = temp();
  bundle(dir);
  const installed = temp();
  const program = standin(installed, { version: '0.20.0' });
  const searchPath = [path.join(installed, 'nothing'), installed].join(windows ? ';' : ':');
  assert.deepEqual(await findRtly(places(dir, { searchPath })), {
    rtly: { path: program, version: '0.20.0', source: 'path' },
  });
});

test('an rtly on PATH that is older or cannot serve is passed over', async () => {
  const dir = temp();
  const own = bundle(dir);
  for (const shape of [{ version: '0.18.0' }, { version: '0.20.0', noLsp: true }]) {
    const installed = temp();
    standin(installed, shape);
    const found = await findRtly(places(dir, { searchPath: installed }));
    assert.deepEqual(found, { rtly: { path: own, version: '0.19.0', source: 'bundled' } });
  }
});

test('a chosen rtly is used even when older, and a broken one is not replaced', async () => {
  const dir = temp();
  bundle(dir);
  const setting = standin(temp(), { version: '0.18.5' });
  assert.deepEqual(await findRtly(places(dir, { setting })), {
    rtly: { path: setting, version: '0.18.5', source: 'setting', olderThan: '0.19.0' },
  });
  const broken = standin(temp(), { noLsp: true });
  const refused = await findRtly(places(dir, { setting: broken }));
  assert.ok('reason' in refused && refused.reason.includes(broken));
});

test('without any rtly the reason says what to do', async () => {
  const found = await findRtly(places(temp()));
  assert.ok('reason' in found && found.reason.includes('rattlery.path'));
});

test('an older rtly gets one line naming what it lacks', () => {
  const rtly = { path: 'rtly', version: '0.18.5', source: 'setting' } as const;
  const offered = {
    hoverProvider: true,
    completionProvider: {},
    codeActionProvider: true,
    executeCommandProvider: {
      commands: ['search', 'searchContracts', 'add', 'remove', 'update', 'fetch'].map(
        (name) => `rattlery.server.${name}`,
      ),
    },
  };
  assert.equal(
    missingLine({ ...rtly, olderThan: '0.19.0' }, offered),
    'rtly 0.18.5 at rtly is older than the bundled 0.19.0 and lacks: hints, audit, verify.',
  );
  assert.equal(missingLine(rtly, offered), undefined);
});
