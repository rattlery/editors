import type { Rtly } from './find';
import { serverCommands } from './contract';

export interface Capabilities {
  readonly hoverProvider?: unknown;
  readonly inlayHintProvider?: unknown;
  readonly completionProvider?: unknown;
  readonly codeActionProvider?: unknown;
  readonly executeCommandProvider?: { readonly commands: readonly string[] };
}

export const missingLine = (rtly: Rtly, offered: Capabilities): string | undefined => {
  if (rtly.olderThan === undefined) {
    return undefined;
  }
  const commands = new Set(offered.executeCommandProvider?.commands);
  const lacking = [
    ...(offered.hoverProvider === undefined ? ['hovers'] : []),
    ...(offered.inlayHintProvider === undefined ? ['hints'] : []),
    ...(offered.completionProvider === undefined ? ['completion'] : []),
    ...(offered.codeActionProvider === undefined ? ['quick fixes'] : []),
    ...Object.entries(serverCommands)
      .filter(([, id]) => !commands.has(id))
      .map(([name]) => name),
  ];
  return lacking.length === 0
    ? undefined
    : `rtly ${rtly.version} at ${rtly.path} is older than the bundled ${rtly.olderThan} and lacks: ${lacking.join(', ')}.`;
};
