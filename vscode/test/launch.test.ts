import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

// Each of these starts a program, or says how one is started.
const starts =
  /(?<!\.)\bexec\(|\b(?:spawn|spawnSync|execFile|execFileSync|execSync|fork|findRtly|createTerminal|ProcessExecution|ShellExecution|Reflect\.construct)\(/gu;

const callAt = (text: string, open: number): string => {
  let depth = 0;
  for (let at = open; at < text.length; at += 1) {
    depth += Number(text[at] === '(') - Number(text[at] === ')');
    if (depth === 0) {
      return text.slice(open, at + 1);
    }
  }
  return text.slice(open);
};

const callsIn = (file: string): { file: string; call: string }[] => {
  const text = readFileSync(path.join('src', file), 'utf8');
  return [...text.matchAll(starts)].map((found) => ({
    file,
    call: callAt(text, found.index + found[0].length - 1),
  }));
};

test('every start of rtly takes its variables from the session', () => {
  const calls = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .flatMap(callsIn);
  assert.deepEqual(
    calls.map(({ file }) => file).sort(),
    ['agents.ts', 'find.ts', 'packages.ts', 'session.ts', 'session.ts', 'tasks.ts', 'tasks.ts'],
    'the starts are no longer found, or a new one is not listed here',
  );
  const bare = calls.filter(
    ({ file, call }) =>
      !/\b(?:environment|quiet)\(\)/u.test(call) &&
      // The probes get theirs from the caller of findRtly, which is checked above.
      !(file === 'find.ts' && call.includes('...extra')),
  );
  assert.deepEqual(bare, []);
});
