import * as vscode from 'vscode';
import { serverCommands } from './contract';
import type { CommandName } from './said';
import type { Session } from './session';
import { neighbours } from './status';

type Needs = CommandName | 'rtly' | 'nothing';

const entries: readonly (readonly [string, string, Needs])[] = [
  ['Check proofs', 'rattlery.checkProofs', 'rtly'],
  ['Run tests', 'rattlery.runTests', 'rtly'],
  ['Next hole', 'rattlery.nextHole', 'rtly'],
  ['Previous hole', 'rattlery.previousHole', 'rtly'],
  ['Pick a symbol', 'rattlery.insertSymbol', 'rtly'],
  ['Fold contracts and proofs', 'rattlery.foldContracts', 'rtly'],
  ['Add package', 'rattlery.addPackage', 'add'],
  ['Remove package', 'rattlery.removePackage', 'remove'],
  ['Update packages', 'rattlery.updatePackages', 'update'],
  ['Search packages', 'rattlery.search', 'search'],
  ['Search by contract', 'rattlery.searchContracts', 'searchContracts'],
  ['Audit packages', 'rattlery.audit', 'audit'],
  ['Fetch packages', 'rattlery.fetch', 'fetch'],
  ['Verify packages', 'rattlery.verify', 'verify'],
  ['Restart rtly', 'rattlery.restartServer', 'nothing'],
  ['Show output', 'rattlery.showOutput', 'nothing'],
];

const canRun = (session: Session, needs: Needs): boolean => {
  if (needs === 'nothing') {
    return true;
  }
  if ((vscode.workspace.workspaceFolders ?? []).length === 0) {
    return false;
  }
  if (needs === 'rtly') {
    return session.rtly !== undefined;
  }
  const offered = session.server?.initializeResult?.capabilities.executeCommandProvider;
  return offered?.commands.includes(serverCommands[needs]) === true;
};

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
    ...entries
      .filter(([, , needs]) => canRun(session, needs))
      .map(([label, run]) => ({ label, run })),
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
  if (picked !== undefined) {
    await vscode.commands.executeCommand(
      picked.run,
      ...('argument' in picked ? [picked.argument] : []),
    );
  }
};
