import assert from 'node:assert/strict';
import { test } from 'node:test';
import { affectsProofs, afterEdit, afterRun, canProve, words } from '../src/proofs';

test('a check run and a later edit word the status bar', () => {
  const at = new Date(2026, 0, 1, 14, 2);
  const passed = afterRun(0, at);
  assert.ok(passed);
  assert.equal(words(passed), 'all proofs checked, 14:02');
  assert.equal(words(afterEdit(passed)), 'changed since');
  assert.equal(words(afterRun(1, at) ?? { state: 'unknown' }), 'check failed, see terminal');
  assert.equal(afterRun(undefined, at), undefined);
  assert.equal(words(afterEdit({ state: 'unknown' })), '');
});

test('only files a proof reads count as a change', () => {
  assert.ok(['/a/lib.rt', '/a/x.antt', '/a/rtly.toml', '/a/BUILD'].every(affectsProofs));
  assert.ok(!['/a/README.md', '/a/rtly-proofs/x.json'].some(affectsProofs));
});

test('proofs run on x86-64 Linux only', () => {
  assert.ok(canProve('linux', 'x64'));
  assert.ok(
    ![
      ['linux', 'arm64'],
      ['win32', 'x64'],
      ['darwin', 'arm64'],
    ].some(([os = '', arch = '']) => canProve(os, arch)),
  );
});
