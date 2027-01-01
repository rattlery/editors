export const serverCommand = 'lsp';
export const whyCommand = 'rattlery.server.why';
export const outdatedCommand = 'rattlery.server.outdated';
export const settingsSection = 'rattlery';

export interface ServerSettings {
  readonly offline: boolean;
  readonly language: 'auto' | 'on' | 'off';
  readonly check: {
    readonly on: 'save' | 'typing' | 'demand' | 'off';
    readonly timeout: number;
    readonly threads: number;
    readonly arguments: readonly string[];
  };
  readonly hints: boolean;
  readonly lint: boolean;
  readonly lintRules: Readonly<Record<string, 'off' | 'hint' | 'warning'>>;
  readonly prereleases: boolean;
}

export const methods = {
  view: 'rattlery/view',
  viewChanged: 'rattlery/viewChanged',
  tests: 'rattlery/tests',
  runTests: 'rattlery/runTests',
  testEvent: 'rattlery/testEvent',
} as const;

export interface Position {
  readonly line: number;
  readonly character: number;
}

export interface Location {
  readonly uri: string;
  readonly range: { readonly start: Position; readonly end: Position };
}

export interface ViewAsk {
  readonly id: string;
  readonly uri?: string;
  readonly node?: string;
  readonly position?: Position;
}

export interface Act {
  readonly title: string;
  readonly command: string;
  readonly ask?: string;
  readonly args?: unknown;
}

export interface Node {
  readonly id: string;
  readonly label: string;
  readonly detail?: string;
  readonly icon?: string;
  readonly tip?: string;
  readonly open?: Location;
  readonly acts?: readonly Act[];
  readonly children?: readonly Node[];
  readonly more?: boolean;
}

export interface Page {
  readonly title: string;
  readonly markdown?: string;
  readonly asOf?: string;
  readonly took?: string;
  // Unix time in milliseconds at which the check that took so long ended.
  readonly tookAt?: number;
  readonly nodes?: readonly Node[];
}

export interface ViewChanged {
  readonly id: string;
}

export interface TestId {
  readonly target: string;
  readonly name: string;
}

export interface Test extends TestId {
  readonly state: 'checked' | 'open' | 'failed' | 'changed' | 'notRun';
  readonly output?: string;
  readonly took?: number;
  readonly open?: Location;
}

export interface TestsAsk {
  readonly uri: string;
}

export interface TestsReply {
  readonly tests: readonly Test[];
}

export interface RunTestsAsk extends TestsAsk {
  readonly tests?: readonly TestId[];
}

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

export const checkFunctionCommand = 'rattlery.server.checkFunction';
export const contractGapsCommand = 'rattlery.server.contractGaps';
export const tryContractCommand = 'rattlery.server.tryContract';

// What the lens above a function hands over.
export interface ContractArgs {
  readonly uri: string;
  readonly name: string;
  readonly container?: string;
}

export interface Parameter {
  readonly name: string;
  readonly type: string;
}

export interface ContractPage extends Page {
  readonly params?: readonly Parameter[];
}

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
