import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Task, TaskProcessEndEvent, TaskProcessStartEvent } from 'vscode';
import { Took, lasted } from '../src/took';

const folder = 'file:///project';

const run = (command: string, type = 'rtly'): TaskProcessStartEvent & TaskProcessEndEvent =>
  ({
    exitCode: 0,
    execution: {
      task: {
        definition: { type, command },
        scope: { uri: { toString: (): string => folder } },
      } as unknown as Task,
    },
  }) as unknown as TaskProcessStartEvent & TaskProcessEndEvent;

test('a duration is written as the server writes it', () => {
  assert.deepEqual([1234, 12_400, 185_000].map(lasted), ['1.2 s', '12 s', '3 min 5 s']);
});

test('only checks and builds of rtly are timed', () => {
  const took = new Took();
  for (const event of [run('test'), run('check', 'shell')]) {
    took.started(event);
    assert.equal(took.ended(event), false);
  }
  const build = run('build');
  took.started(build);
  assert.equal(took.ended(build), true);
  assert.match(took.of(folder) ?? '', /^\d\.\d s$/u);
});

test('the later of a task and the check of the server is the one said', () => {
  const took = new Took();
  took.heard('file:///lib.rt', folder, { took: '12 s' });
  const check = run('check');
  took.started(check);
  took.ended(check);
  took.heard('file:///lib.rt', folder, { took: '12 s' });
  assert.notEqual(took.of(folder), '12 s');
  took.heard('file:///lib.rt', folder, { took: '13 s' });
  assert.equal(took.of(folder), '13 s');
});

const built = (took: Took): string | undefined => {
  const build = run('build');
  took.started(build);
  took.ended(build);
  return took.of(folder);
};

test('a check heard again from another file leaves the newer build', () => {
  const took = new Took();
  took.heard('file:///lib.rt', folder, { took: '12 s' });
  const newest = built(took);
  took.heard('file:///other.rt', folder, { took: '12 s' });
  assert.equal(took.of(folder), newest);
});

test('a check the server dates before the build leaves the newer build', () => {
  const took = new Took();
  const newest = built(took);
  took.heard('file:///lib.rt', folder, { took: '12 s', at: Date.now() - 60_000 });
  assert.equal(took.of(folder), newest);
  took.heard('file:///lib.rt', folder, { took: '13 s', at: Date.now() + 60_000 });
  assert.equal(took.of(folder), '13 s');
});
