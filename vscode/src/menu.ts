import * as vscode from 'vscode';
import type { CommandName } from './said';
import type { Session } from './session';
import { neighbours } from './status';

type Needs =
  | CommandName
  | 'dryRun'
  | 'ciPreview'
  | 'login'
  | 'newProject'
  | 'why'
  | 'outdated'
  | 'rtly'
  | 'nothing';

type Entry = readonly [string, string, Needs];

const groups: readonly (readonly [string, readonly Entry[]])[] = [
  [
    'Code',
    [
      ['Check proofs', 'rattlery.checkProofs', 'rtly'],
      ['Run tests', 'rattlery.runTests', 'rtly'],
      ['Next todo!()', 'rattlery.nextHole', 'rtly'],
      ['Previous todo!()', 'rattlery.previousHole', 'rtly'],
      ['Pick a symbol', 'rattlery.insertSymbol', 'rtly'],
      ['Fold contracts and proofs', 'rattlery.foldContracts', 'rtly'],
    ],
  ],
  [
    'Packages',
    [
      ['Add package', 'rattlery.addPackage', 'add'],
      ['Remove package', 'rattlery.removePackage', 'remove'],
      ['Update packages', 'rattlery.updatePackages', 'update'],
      ['Search packages', 'rattlery.search', 'search'],
      ['Search by contract', 'rattlery.searchContracts', 'searchContracts'],
      ['Why is this package here', 'rattlery.whyHere', 'why'],
      ['What is outdated', 'rattlery.showOutdated', 'outdated'],
      ['Audit packages', 'rattlery.audit', 'audit'],
      ['Fetch packages', 'rattlery.fetch', 'fetch'],
      ['Verify packages', 'rattlery.verify', 'verify'],
    ],
  ],
  [
    'Project and publishing',
    [
      ['New project', 'rattlery.newProject', 'newProject'],
      ['Dry run of a publish', 'rattlery.dryRun', 'dryRun'],
      ['Set up publishing from CI', 'rattlery.setUpCi', 'ciPreview'],
      ['Log in', 'rattlery.logIn', 'login'],
    ],
  ],
  [
    'rtly',
    [
      ['Restart rtly', 'rattlery.restartServer', 'nothing'],
      ['Show output', 'rattlery.showOutput', 'nothing'],
    ],
  ],
];

const canRun = (session: Session, needs: Needs): boolean => {
  if (needs === 'nothing') {
    return true;
  }
  // A new project is the one thing that needs no open folder.
  if (needs !== 'newProject' && (vscode.workspace.workspaceFolders ?? []).length === 0) {
    return false;
  }
  if (needs === 'rtly') {
    return session.rtly !== undefined;
  }
  const offered = session.server?.initializeResult?.capabilities.executeCommandProvider;
  return offered?.commands.includes(`rattlery.server.${needs}`) === true;
};

const grouped = (session: Session): (vscode.QuickPickItem & { readonly run?: string })[] =>
  groups.flatMap(([group, entries]) => {
    const offered = entries
      .filter(([, , needs]) => canRun(session, needs))
      .map(([label, run]) => ({ label, run }));
    const heading = { label: group, kind: vscode.QuickPickItemKind.Separator };
    return offered.length === 0 ? [] : [heading, ...offered];
  });

// An rtly that checks shows goals and errors itself.
const suggestsNeighbour = (session: Session): boolean =>
  session.server?.initializeResult?.capabilities.executeCommandProvider?.commands.includes(
    'rattlery.server.check',
  ) !== true &&
  vscode.workspace.textDocuments.some((document) => document.languageId === 'rattle') &&
  neighbours.every((id) => vscode.extensions.getExtension(id) === undefined);

export const showMenu = async (session: Session): Promise<void> => {
  const items = [
    ...(session.notice === undefined
      ? []
      : [{ label: session.notice, run: 'rattlery.showOutput' }]),
    ...grouped(session),
    ...(suggestsNeighbour(session)
      ? [
          {
            label: `Goals and errors in .rt files come from ${neighbours.join(' or ')}`,
            run: 'workbench.extensions.search',
            argument: neighbours[0],
          },
        ]
      : []),
  ];
  const picked = await vscode.window.showQuickPick(items, { title: 'Rattlery' });
  if (picked?.run !== undefined) {
    await vscode.commands.executeCommand(
      picked.run,
      ...('argument' in picked ? [picked.argument] : []),
    );
  }
};
