import * as vscode from 'vscode';

interface Way {
  readonly label: string;
  readonly command: string;
  readonly extension: string;
  readonly windowsOnly?: true;
}

const ways: readonly Way[] = [
  {
    label: 'Reopen in WSL',
    command: 'remote-wsl.reopenInWSL',
    extension: 'ms-vscode-remote.remote-wsl',
    windowsOnly: true,
  },
  {
    label: 'Reopen in a container',
    command: 'remote-containers.reopenInContainer',
    extension: 'ms-vscode-remote.remote-containers',
  },
  {
    label: 'Connect over SSH',
    command: 'opensshremotes.openEmptyWindow',
    extension: 'ms-vscode-remote.remote-ssh',
  },
];

export const reopenElsewhere = async (): Promise<void> => {
  const known = new Set(await vscode.commands.getCommands(true));
  const items = ways
    .filter((way) => way.windowsOnly !== true || process.platform === 'win32')
    .map((way) => ({
      label: way.label,
      ...(!known.has(way.command) && {
        detail: `Needs the extension ${way.extension}. Picking this shows it.`,
      }),
      way,
    }));
  const picked = await vscode.window.showQuickPick(items, {
    title: 'Proofs run on x86-64 Linux only',
  });
  if (picked === undefined) {
    return;
  }
  const { command, extension } = picked.way;
  await (known.has(command)
    ? vscode.commands.executeCommand(command)
    : vscode.commands.executeCommand('extension.open', extension));
};
