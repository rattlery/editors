import * as vscode from 'vscode';
import { type CommandArgs, type Reply, serverCommands } from './contract';
import { plain } from './plain';

export type CommandName = keyof typeof serverCommands;

const isName = (name: string): name is CommandName => Object.hasOwn(serverCommands, name);

export const commandName = (id: string): CommandName | undefined =>
  Object.keys(serverCommands)
    .filter(isName)
    .find((name) => serverCommands[name] === id);

export interface Done {
  readonly command: CommandName;
  readonly args: CommandArgs;
  readonly reply: Reply;
}

const count = (number: number, one: string, many = `${one}s`): string =>
  `${String(number)} ${number === 1 ? one : many}`;

const added = ({ added: all = [] }: Reply): string => {
  const [first, ...rest] = all;
  if (first === undefined) {
    return 'Nothing to add.';
  }
  const more = rest.length === 0 ? '' : ` and ${count(rest.length, 'package')} it needs`;
  return `Added ${first.name} ${first.version}${more}.`;
};

const removed = ({ removed: all = [] }: Reply): string => {
  const [first, ...rest] = all;
  if (first === undefined) {
    return 'Taken out of rtly.toml. It stays in rtly.lock for now.';
  }
  return rest.length === 0 ? `Removed ${first}.` : `Removed ${count(all.length, 'package')}.`;
};

const updated = ({ updated: all = [], held_back: held = [] }: Reply): string => {
  const [first, ...rest] = all;
  if (first === undefined) {
    return held.length === 0
      ? 'Everything is up to date.'
      : `Nothing updated: ${count(held.length, 'package stays', 'packages stay')} behind a newer version.`;
  }
  const weaker = all.some((one) => (one.weaker ?? 0) > 0) ? ' A contract got weaker.' : '';
  const what = rest.length === 0 ? `${first.name} to ${first.to}` : count(all.length, 'package');
  return `Updated ${what}.${weaker}`;
};

const audited = ({ checked = 0, findings = [], notes = [] }: Reply): string => {
  if (checked === 0) {
    return 'No packages to audit.';
  }
  const more = findings.length + notes.length === 0 ? '' : ' There are notes in the output.';
  return `No problems found in ${count(checked, 'package')}.${more}`;
};

const sentences: Readonly<Record<CommandName, (reply: Reply, args: CommandArgs) => string>> = {
  search: () => '',
  add: added,
  remove: removed,
  update: updated,
  audit: audited,
  verify: ({ verified = 0 }) =>
    verified === 0 ? 'No packages to verify.' : `Verified ${count(verified, 'package')}.`,
  fetch: ({ fetched = 0 }) =>
    fetched === 0 ? 'Nothing new to fetch.' : `Fetched ${count(fetched, 'package')}.`,
  searchContracts: ({ functions = [] }, { query = '' }) =>
    functions.length === 0
      ? `No functions match "${query}".`
      : `Found ${count(functions.length, 'function')} matching "${query}".`,
};

export const sayDone = async (
  output: vscode.OutputChannel,
  { command, args, reply }: Done,
): Promise<void> => {
  const warnings = reply.warnings?.length ?? 0;
  const counted = warnings === 0 ? '' : ` ${count(warnings, 'warning')} in the output.`;
  const more = command === 'add' ? ['', ...(reply.warnings ?? [])].join(' ') : counted;
  const show = 'Show output';
  const picked = await vscode.window.showInformationMessage(
    plain(`${sentences[command](reply, args)}${more}`),
    show,
  );
  if (picked === show) {
    output.show(true);
  }
};
