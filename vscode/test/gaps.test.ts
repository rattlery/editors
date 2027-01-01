import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import type { ExtensionContext } from 'vscode';
import { activate, deactivate } from '../src/extension';
import { Uri, commands, fake, workspace } from './fake/vscode';
import { bundle, seen, temp } from './helpers';
import { links } from './links';

const extensionDir = temp();
const project = temp();
const log = path.join(temp(), 'log');
bundle(extensionDir, { log, commands: ['contractGaps', 'tryContract'] });
process.env['PATH'] = '';
workspace.workspaceFolders = [{ uri: Uri.file(project), name: 'basic' }];

commands.registerCommand('markdown.api.render', (text) => text);

const answers = (name: 'contractGaps' | 'tryContract', page: object): void => {
  writeFileSync(path.join(extensionDir, 'bin', `reply.${name}.json`), JSON.stringify(page));
};

const params = [
  { name: 'x', type: 'u64' },
  { name: 'y', type: 'Option<u32>' },
];
const lens = { uri: 'file:///lib.rt', name: 'up', container: '', draw: false };

const sent = (): unknown[] =>
  seen(log)
    .filter((one) => one.method === 'workspace/executeCommand')
    .map((one) => one.params);

const click = async (args: object = lens): Promise<void> => {
  await commands.executeCommand('rattlery.server.contractGaps', args);
};

const tryInputs = async (): Promise<void> => {
  await commands.executeCommand('rattlery.tryInputs');
};

const page = (): string => fake.panels.at(-1)?.webview.html ?? '';

const offered = (): unknown =>
  fake.ran
    .filter(([id, key]) => id === 'setContext' && key === 'rattlery.canTryInputs')
    .at(-1)?.[2];

const boxes = (from: number): { prompt: string; value: string }[] =>
  fake.asked.slice(from).map(([box]) => box as { prompt: string; value: string });

const drawn = (command: string, more: object): object => ({
  command: `rattlery.server.${command}`,
  arguments: [{ ...lens, ...more, draw: true }],
});

const start = async (): Promise<unknown> =>
  activate({
    extensionPath: extensionDir,
    subscriptions: [],
    extension: { packageJSON: JSON.parse(readFileSync('package.json', 'utf8')) as unknown },
  } as unknown as ExtensionContext);

const locked = { enableScripts: false, enableCommandUris: false, localResourceRoots: [] };

const beside = (title: string): void => {
  const [panel] = fake.panels;
  assert.deepEqual(
    [panel?.type, panel?.column, panel?.title, panel?.options],
    ['rattlery.contract', -2, title, locked],
  );
};

after(deactivate);

test('a click on the lens asks for the page and draws it beside the code', async () => {
  await start();
  answers('contractGaps', { title: 'up: 3 wrong answers', markdown: 'For 0 the code gives 1.' });
  const said = fake.asked.length;
  await click();
  assert.deepEqual(sent(), [drawn('contractGaps', {})]);
  beside('up: 3 wrong answers');
  assert.match(page(), /For 0 the code gives 1\./u);
  assert.equal(fake.asked.length, said);
});

test('the page runs no command link, no HTML and no remote picture', async () => {
  answers('contractGaps', {
    title: 't',
    markdown:
      '<b>bold</b> <img src="https://evil.test/p.png"> <a href="command:evil">go</a><script>x</script>',
  });
  await click();
  assert.doesNotMatch(page(), /<(?:b|img|a|script)\b/u);
  assert.match(page(), /default-src 'none'/u);
  assert.equal(fake.panels.length, 1);
});

test('without text the title is the page, and without parameters nothing is offered', async () => {
  answers('contractGaps', { title: 'No gap found <here>', markdown: '' });
  await click();
  assert.match(page(), /No gap found &lt;here&gt;/u);
  assert.equal(offered(), false);
  const count = sent().length;
  await tryInputs();
  assert.equal(sent().length, count);
});

test('try inputs asks one box per parameter and draws the answer', async () => {
  answers('contractGaps', { title: 'up', markdown: 'first', params });
  answers('tryContract', { title: 'up', markdown: 'For 7 and None the code gives 8.' });
  await click();
  const from = fake.asked.length;
  fake.answers = ['7', 'None'];
  await tryInputs();
  assert.deepEqual(
    boxes(from).map(({ prompt, value }) => [prompt, value]),
    [
      ['x: u64', ''],
      ['y: Option<u32>', ''],
    ],
  );
  assert.deepEqual(sent().at(-1), drawn('tryContract', { inputs: ['7', 'None'] }));
  assert.match(page(), /For 7 and None the code gives 8\./u);
  assert.equal(offered(), true);
});

test('a refused value shows the sentence of the server and keeps what was typed', async () => {
  const from = fake.asked.length;
  fake.answers = ['refused', 'None', undefined];
  await tryInputs();
  const again = boxes(from).at(-1);
  assert.deepEqual([again?.prompt, again?.value], ['nothing was run: refused x: u64', 'refused']);
  assert.match(page(), /For 7 and None/u);
});

test('a parameter named as a command link asks in plain text', async () => {
  const name = '[click](command:workbench.action.terminal.new)';
  answers('contractGaps', { title: 'up', params: [{ name, type: 'Vec<(u8, [u8; 4])>' }] });
  await click();
  const from = fake.asked.length;
  fake.answers = [undefined];
  await tryInputs();
  const { prompt = '' } = boxes(from)[0] ?? {};
  assert.deepEqual([links(prompt), prompt.includes('Vec<(u8, [u8; 4])>')], [[], true]);
  answers('contractGaps', { title: 'up', markdown: 'first', params });
  await click();
});

test('a refusal that no value mends is said once, and the boxes stay away', async () => {
  const from = fake.asked.length;
  fake.answers = ['closed', 'None', 'never asked'];
  await tryInputs();
  assert.deepEqual(
    fake.asked.slice(from + 2).map(([said]) => said),
    ['the file is not open'],
  );
  fake.answers = [];
});

test('a closed later box keeps what was typed for the next time', async () => {
  fake.answers = ['41', undefined];
  await tryInputs();
  const from = fake.asked.length;
  fake.answers = [undefined];
  await tryInputs();
  assert.equal(boxes(from)[0]?.value, '41');
});

test('a closed box asks the server nothing', async () => {
  const count = sent().length;
  fake.answers = ['1', undefined];
  await tryInputs();
  assert.equal(sent().length, count);
});

test('a refused click says the sentence of the server', async () => {
  await click({ ...lens, name: 'refused' });
  assert.equal(fake.asked.at(-1)?.[0], 'nothing was run: refused');
});
