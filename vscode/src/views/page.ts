import * as vscode from 'vscode';
import type { Act, Node, Page, ViewAsk } from '../contract';
import { plain } from '../plain';
import type { Session } from '../session';
import { askView, runAct, said } from './tree';

const allowed = new Set(
  (
    'a b blockquote br code dd del details div dl dt em h1 h2 h3 h4 h5 h6 hr i kbd li ol p pre ' +
    's span strong sub summary sup table tbody td th thead tr ul'
  ).split(' '),
);

const token =
  /<!--.*?-->|<(?<end>\/?)(?<name>[a-z][a-z0-9]*)(?<rest>(?:[^<>"']|"[^"]*"|'[^']*')*)>|&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);|[&<>"']/gisu;
const link = /(?:^|\s)href="(?<to>(?:https?:\/\/|#)[^"<>]*)"/iu;

const escapes = new Map([
  ['&', '&amp;'],
  ['<', '&lt;'],
  ['>', '&gt;'],
  ['"', '&quot;'],
  ["'", '&#39;'],
]);

const escaped = (text: string): string =>
  Array.from(text, (one) => escapes.get(one) ?? one).join('');

const rewrite = (found: string, groups: Record<string, string | undefined>): string => {
  const { end = '', name = '', rest = '' } = groups;
  const tag = name.toLowerCase();
  if (allowed.has(tag)) {
    const to = tag === 'a' && end === '' ? link.exec(rest)?.groups?.['to'] : undefined;
    return `<${end}${tag}${to === undefined ? '' : ` href="${to}"`}>`;
  }
  if (found.startsWith('<!--')) {
    return '';
  }
  return found.startsWith('&') && found.endsWith(';') ? found : escaped(found);
};

// Package text is from strangers: what is not an entity, a comment or an allowed tag is escaped.
export const safeHtml = (html: string): string => {
  const parts: string[] = [];
  let from = 0;
  for (const match of html.matchAll(token)) {
    const [found] = match;
    parts.push(html.slice(from, match.index), rewrite(found, match.groups ?? {}));
    from = match.index + found.length;
  }
  parts.push(html.slice(from));
  return parts.join('');
};

const line = ({ label, detail }: Node): string =>
  detail === undefined ? `- ${label}` : `- ${label}: ${detail}`;

// The sanitiser drops every class, so code is coloured here, after it.
const words =
  /\b(?:(?<clause>requires|ensures)|(?<word>pub|fn|struct|enum|trait|impl|const|mod|use|type|where|let|mut|total))\b/gu;

const colour = (html: string): string =>
  html.replaceAll(/<pre><code>[\s\S]*?<\/code><\/pre>/gu, (block) =>
    block.replaceAll(
      words,
      (found, clause: string | undefined) =>
        `<span class="${clause === undefined ? 'k' : 'c'}">${found}</span>`,
    ),
  );

const style = [
  'body{font-family:var(--vscode-font-family);line-height:1.5}',
  'th{text-align:left}',
  '.k{color:var(--vscode-charts-blue)}',
  '.c{color:var(--vscode-charts-purple)}',
].join('');

export const pageHtml = (body: string): string =>
  [
    '<!DOCTYPE html><html><head><meta charset="utf-8">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">',
    `<style>${style}</style>`,
    `</head><body>${colour(safeHtml(body))}</body></html>`,
  ].join('');

const isVersion = ({ id }: Node): boolean => id.startsWith('version ');
const isReason = ({ id }: Node): boolean => id.startsWith('why ');

// The package page is asked for as name@version, which is the version in use.
const inUse = ({ node = '' }: ViewAsk): string => node.slice(node.lastIndexOf('@') + 1);

const versionsOf = (nodes: readonly Node[], used: string): string[] => {
  const versions = nodes.filter(isVersion).map(({ label, detail }) => {
    const notes = [
      ...(label === used ? ['in use'] : []),
      ...(detail === undefined ? [] : [detail]),
    ];
    return notes.length === 0 ? label : `${label} (${notes.join(', ')})`;
  });
  return versions.length === 0 ? [] : ['## Versions', versions.join(', ')];
};

// A page runs no links, so what it offers is behind the button in its title bar.
const hintOf = (nodes: readonly Node[]): string[] => {
  if (nodes.every(({ acts = [] }) => acts.length === 0)) {
    return [];
  }
  const prove = nodes.some(({ id }) => id === 'prove') ? ' or to prove this one again here' : '';
  const to = nodes.some(isVersion) ? `To use another version${prove}` : 'To act on this';
  return [`${to}, press Package actions at the top right.`];
};

const sections = ({ nodes = [] }: Page, ask: ViewAsk): string[] => {
  const reasons = nodes.filter(isReason).map(({ label }) => `- ${label}`);
  const rest = nodes.filter((node) => !isReason(node) && (node.acts ?? []).length === 0);
  return [
    rest.map(line).join('\n'),
    ...versionsOf(nodes, inUse(ask)),
    ...hintOf(nodes),
    ...(reasons.length === 0 ? [] : ['## Why it is here', reasons.join('\n')]),
  ];
};

const render = async (page: Page, ask: ViewAsk): Promise<string> => {
  const { markdown = '', asOf } = page;
  const text = [markdown, ...sections(page, ask), asOf === undefined ? '' : `As of ${asOf}`].join(
    '\n\n',
  );
  return pageHtml(await vscode.commands.executeCommand<string>('markdown.api.render', text));
};

interface Offer extends vscode.QuickPickItem {
  readonly act: Act;
}

const offer = (node: Node, act: Act, used: string): Offer[] => {
  if (isVersion(node)) {
    return node.label === used
      ? []
      : [
          {
            label: plain(`Use ${node.label} and pin it`),
            description: plain(node.detail ?? ''),
            act,
          },
        ];
  }
  const label = node.id === 'prove' ? `Prove ${used} again on this machine` : act.title;
  return [{ label: plain(label), act }];
};

export class Pages implements vscode.Disposable {
  private readonly session: Session;
  private panel: vscode.WebviewPanel | undefined;
  private shown: ViewAsk | undefined;
  private page: Page | undefined;

  public constructor(session: Session) {
    this.session = session;
  }

  public async open(ask: ViewAsk, front = true): Promise<void> {
    try {
      const page = await askView(this.session, ask);
      const html = await render(page, ask);
      // A page closed during its redraw stays closed.
      if (!front && this.panel === undefined) {
        return;
      }
      this.shown = ask;
      this.page = page;
      this.show(page.title, html, front);
    } catch (error) {
      await vscode.window.showErrorMessage(plain(said(error)));
    }
  }

  public async act(): Promise<void> {
    const { page, shown } = this;
    const used = inUse(shown ?? { id: 'page' });
    const offers = (page?.nodes ?? []).flatMap((node) =>
      (node.acts ?? []).flatMap((act) => offer(node, act, used)),
    );
    if (page === undefined || offers.length === 0) {
      await vscode.window.showInformationMessage('This page offers nothing to do.');
      return;
    }
    const picked = await vscode.window.showQuickPick(offers, { title: plain(page.title) });
    if (picked !== undefined) {
      await runAct(this.session, picked.act);
    }
  }

  public async refresh(): Promise<void> {
    if (this.shown !== undefined) {
      await this.open(this.shown, false);
    }
  }

  public dispose(): void {
    this.panel?.dispose();
  }

  private show(title: string, html: string, front: boolean): void {
    if (this.panel === undefined) {
      this.panel = vscode.window.createWebviewPanel(
        'rattlery.page',
        title,
        vscode.ViewColumn.Active,
        { enableScripts: false, enableCommandUris: false, localResourceRoots: [] },
      );
      this.panel.onDidDispose(() => {
        this.panel = undefined;
        this.shown = undefined;
        this.page = undefined;
      });
    }
    this.panel.title = title;
    this.panel.webview.html = html;
    if (front) {
      this.panel.reveal();
    }
  }
}
