import * as vscode from 'vscode';
import type { Node, Page, ViewAsk } from '../contract';
import type { Session } from '../session';
import { askView, said } from './tree';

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

export const pageHtml = (body: string): string =>
  [
    '<!DOCTYPE html><html><head><meta charset="utf-8">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">',
    '<style>body{font-family:var(--vscode-font-family);line-height:1.5}</style>',
    `</head><body>${safeHtml(body)}</body></html>`,
  ].join('');

const render = async ({ markdown = '', asOf, nodes = [] }: Page): Promise<string> => {
  const text = [
    markdown,
    nodes.map(line).join('\n'),
    asOf === undefined ? '' : `As of ${asOf}`,
  ].join('\n\n');
  return pageHtml(await vscode.commands.executeCommand<string>('markdown.api.render', text));
};

export class Pages implements vscode.Disposable {
  private readonly session: Session;
  private panel: vscode.WebviewPanel | undefined;
  private shown: ViewAsk | undefined;

  public constructor(session: Session) {
    this.session = session;
  }

  public async open(ask: ViewAsk): Promise<void> {
    try {
      const page = await askView(this.session, ask);
      const html = await render(page);
      this.shown = ask;
      this.show(page.title, html);
    } catch (error) {
      await vscode.window.showErrorMessage(said(error));
    }
  }

  public async refresh(): Promise<void> {
    if (this.shown !== undefined) {
      await this.open(this.shown);
    }
  }

  public dispose(): void {
    this.panel?.dispose();
  }

  private show(title: string, html: string): void {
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
      });
    }
    this.panel.title = title;
    this.panel.webview.html = html;
    this.panel.reveal();
  }
}
