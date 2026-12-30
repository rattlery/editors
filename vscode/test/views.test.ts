import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import type { ExtensionContext } from 'vscode';
import { activate, deactivate } from '../src/extension';
import type { Node, Position } from '../src/contract';
import { type Hole, pickHole } from '../src/navigate';
import { safeHtml } from '../src/views/page';
import type { Tree } from '../src/views/tree';
import { Uri, commands, fake, window, workspace } from './fake/vscode';
import { bundle, seen, temp, until } from './helpers';

const extensionDir = temp();
const project = temp();
const log = path.join(temp(), 'log');
bundle(extensionDir, { log });
process.env['PATH'] = '';
workspace.workspaceFolders = [{ uri: Uri.file(project), name: 'basic' }];

const file = (name: string, content: unknown): void => {
  writeFileSync(path.join(extensionDir, 'bin', name), JSON.stringify(content));
};

const hostile = [
  '# hex',
  '<script>fetch("https://evil.test")</script>',
  '<img src="https://evil.test/a.png" onerror="alert(1)">',
  '<meta http-equiv="refresh" content="0;url=https://evil.test">',
  '<a href="command:workbench.action.terminal.new" onclick="x()">run</a>',
  '<a href="javascript:alert(1)">js</a> <iframe src="https://evil.test"></iframe>',
  '<style>@import "https://evil.test";</style><p style="background:url(https://evil.test)">p</p>',
  '<link rel="stylesheet" href="https://evil.test"><a href="https://rattlery.dev/">ok</a>',
].join('\n');

commands.registerCommand('markdown.api.render', (text) => text);

const tree = (id: string): Tree => fake.views.get(`rattlery.${id}`)?.provider as Tree;

const asked = (): unknown[] =>
  seen(log)
    .filter((one) => one.method === 'rattlery/view')
    .map((one) => one.params);

const uri = Uri.file(project).toString();

after(deactivate);

test('nothing is asked until a view is shown', async () => {
  await activate({ extensionPath: extensionDir, subscriptions: [] } as unknown as ExtensionContext);
  await until(() => seen(log).some((one) => one.method === 'initialized'));
  assert.deepEqual(asked(), []);
  assert.ok(fake.views.has('rattlery.packages'));
  assert.equal(fake.views.has('rattlery.goals'), false);
});

test('a view shows the tree, its date and a lazy child', async () => {
  const [hex] = await tree('packages').getChildren();
  assert.ok(hex);
  assert.equal(fake.views.get('rattlery.packages')?.message, 'As of 2026-01-02');
  const item = tree('packages').getTreeItem(hex) as unknown as {
    description: string;
    collapsibleState: number;
    iconPath: { id: string };
  };
  assert.deepEqual(
    [item.description, item.collapsibleState, item.iconPath.id],
    ['0.1.0', 1, 'package'],
  );
  const children = await tree('packages').getChildren(hex);
  assert.equal(children[0]?.label, 'github.com/rattlery/json');
  assert.deepEqual(asked(), [
    { id: 'packages', uri },
    { id: 'packages', node: 'hex', uri },
  ]);
});

test('an act with a question runs only after the answer', async () => {
  const [hex] = await tree('packages').getChildren();
  const removed = (): number => fake.ran.filter(([id]) => id === 'rattlery.server.remove').length;
  fake.answers = [undefined];
  await commands.executeCommand('rattlery.clickNode', hex);
  assert.equal(fake.asked.at(-1)?.[0], 'Remove hex?');
  assert.equal(removed(), 0);
  fake.answers = ['Remove'];
  await commands.executeCommand('rattlery.clickNode', hex);
  assert.equal(removed(), 1);
});

test('an act cannot run a command that is not ours', async () => {
  const before = fake.ran.length;
  const node: Node = {
    id: 'x',
    label: 'x',
    acts: [{ title: 'Run', command: 'workbench.action.terminal.new' }],
  };
  await commands.executeCommand('rattlery.clickNode', node);
  assert.equal(fake.ran.length, before + 1);
});

test('a page is drawn without scripts and refused loads', async () => {
  await commands.executeCommand('rattlery.openPage', { id: 'page' });
  const [panel] = fake.panels;
  assert.equal(panel?.title, 'github.com/rattlery/hex');
  assert.match(panel.webview.html, /default-src 'none'/u);
  assert.match(panel.webview.html, /Hex text\./u);
  assert.deepEqual(panel.options, {
    enableScripts: false,
    enableCommandUris: false,
    localResourceRoots: [],
  });
});

test('a hostile page runs nothing and loads nothing', async () => {
  file('view.page.hostile.json', { title: 'hostile', markdown: hostile });
  await commands.executeCommand('rattlery.openPage', { id: 'page', node: 'hostile' });
  const html = fake.panels[0]?.webview.html.split('<body>')[1] ?? '';
  const tags = html.match(/<[^>]*>/gu) ?? [];
  assert.deepEqual(
    tags.filter(
      (one) => !/^<\/?(?:a|p|body|html)(?: href="https:\/\/rattlery\.dev\/")?>$/u.test(one),
    ),
    [],
  );
  assert.match(html, /&lt;script&gt;/u);
});

const attacks: [name: string, html: string, safe: string][] = [
  ['<!<!---->--', '<!<!---->--', '&lt;!--'],
  ['<scr<script>ipt>', '<scr<script>ipt>', '&lt;scr&lt;script&gt;ipt&gt;'],
  ['an unclosed <!--', '<!-- <script>x', '&lt;!-- &lt;script&gt;x'],
  [
    'an attribute breakout with double quotes',
    '<a href="https://x/" onclick="y">z</a>',
    '<a href="https://x/">z</a>',
  ],
  [
    'an attribute breakout with single quotes',
    `<a href='https://x/" onclick="y'>z</a>`,
    '<a>z</a>',
  ],
  [
    'an attribute breakout with an open quote',
    '<a href="https://x/>"z',
    '&lt;a href=&quot;https://x/&gt;&quot;z',
  ],
  ['an entity kept once', 'a &lt; b & c', 'a &lt; b &amp; c'],
];

for (const [name, html, safe] of attacks) {
  test(`hostile text stays text: ${name}`, () => {
    assert.equal(safeHtml(html), safe);
  });
}

test('a view says why it is empty', async () => {
  file('view.contracts.json', { title: 'Contracts', markdown: 'No project here.' });
  assert.deepEqual(await tree('contracts').getChildren(), []);
  assert.equal(fake.views.get('rattlery.contracts')?.message, 'No project here.');
  assert.deepEqual(await tree('record').getChildren(), []);
  assert.equal(fake.views.get('rattlery.record')?.message, 'No such view.');
});

test('a file with open or unproved code gets a badge', () => {
  const source = Uri.file(path.join(project, 'lib.rt'));
  const badge = (): unknown => fake.decorators[0]?.provideFileDecoration(source);
  fake.diagnostics.set(source.toString(), [{ source: 'rattlery syntax', code: 'slip' }]);
  assert.equal(badge(), undefined);
  fake.diagnostics.set(source.toString(), [{ source: 'rtly', code: 'open' }]);
  assert.equal((badge() as { badge: string }).badge, '?');
});

test('the next and previous hole wrap round the file', () => {
  const hole = (line: number): Hole => ({
    start: { line, character: 2 },
    end: { line, character: 3 },
  });
  const holes = [hole(1), hole(4)];
  const at = (line: number): Position => ({ line, character: 2 });
  assert.equal(pickHole(holes, at(1), 'next'), 1);
  assert.equal(pickHole(holes, at(4), 'next'), 0);
  assert.equal(pickHole(holes, at(4), 'previous'), 0);
  assert.equal(pickHole(holes, at(1), 'previous'), 1);
});

test('a hole the server cannot answer for moves nothing', async () => {
  const editor = {
    document: { uri: Uri.file(path.join(project, 'lib.rt')) },
    selection: { active: { line: 0, character: 0 } },
  };
  window.activeTextEditor = editor;
  await commands.executeCommand('rattlery.nextHole');
  assert.equal(fake.flashed.at(-1), 'No holes in this file.');
});
