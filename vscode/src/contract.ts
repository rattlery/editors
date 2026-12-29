export const serverCommand = 'lsp';
export const settingsSection = 'rattlery';

export const serverCommands = {
  search: 'rattlery.server.search',
  searchContracts: 'rattlery.server.searchContracts',
  add: 'rattlery.server.add',
  remove: 'rattlery.server.remove',
  update: 'rattlery.server.update',
  audit: 'rattlery.server.audit',
  fetch: 'rattlery.server.fetch',
  verify: 'rattlery.server.verify',
} as const;

export interface CommandArgs {
  readonly folder: string;
  readonly query?: string;
  readonly packages?: readonly string[];
  readonly limit?: number;
  readonly dev?: boolean;
  readonly dryRun?: boolean;
  readonly latest?: boolean;
}

export interface Failure {
  readonly code: string;
  readonly message: string;
  readonly exit: number;
}

export interface Updated {
  readonly name: string;
  readonly to: string;
  readonly weaker?: number;
}

export interface Reply {
  readonly error?: Failure;
  readonly warnings?: readonly string[];
  readonly added?: readonly { readonly name: string; readonly version: string }[];
  readonly removed?: readonly string[];
  readonly updated?: readonly Updated[];
  // eslint-disable-next-line @typescript-eslint/naming-convention -- the name rtly replies with
  readonly held_back?: readonly unknown[];
  readonly checked?: number;
  readonly findings?: readonly unknown[];
  readonly notes?: readonly string[];
  readonly verified?: number;
  readonly fetched?: number;
  readonly functions?: readonly unknown[];
}

export interface Listed {
  readonly name: string;
  readonly version: string;
  readonly kind: string;
}

export interface ListReply extends Reply {
  readonly packages?: readonly Listed[];
}

export interface Found {
  readonly name: string;
  readonly owner: string;
  readonly latest: string;
  readonly description?: string;
  readonly proof?: string;
  readonly trust?: string;
  readonly recheck?: string;
}

export interface SearchReply extends Reply {
  readonly packages?: readonly Found[];
}
